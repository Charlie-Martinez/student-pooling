package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"
)

// Push notifications, sent through Expo's push service so we don't need our
// own Apple and Google accounts. The app sends its Expo push token after
// login and we save it at:
//
//	pushTokens/{userID}/{key}  the token, where key is a hash of it (tokens
//	                           have [ and ], which Firebase keys can't)
//
// One person can have more than one (a phone and a tablet, say). Expo tells us
// when a token stops working and we delete it.
//
// We notify people about direct and group messages, friend requests, and
// requests to join their groups. Ride reminders are scheduled on the phone
// itself instead (see frontend/src/lib/notifications.ts).

// expoPushURL is Expo's push service. It's a variable so tests can point it at
// a fake server.
var expoPushURL = "https://exp.host/--/api/v2/push/send"

// pushClient is shared so every push doesn't open a new connection.
var pushClient = &http.Client{Timeout: 15 * time.Second}

// maxPushBody is how much of a message goes in a notification. Phones cut off
// long ones anyway, and Expo has a size limit.
const maxPushBody = 150

// PushNotification is what shows up on someone's phone.
type PushNotification struct {
	Title string
	Body  string
	// URL is the screen to open when it's tapped, like "/group/abc".
	URL string
	// ChatID is the person or group a message came from, so the app can skip
	// showing it when that chat is already open.
	ChatID string
}

// savePushTokenHandler saves the phone's Expo push token for the signed in
// person. Body: {"token": "ExponentPushToken[...]"}. Saving the same token
// again does nothing. It answers 204 No Content.
func savePushTokenHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := signedInSetup(w, r)
	if !ok {
		return
	}

	var body struct {
		Token string `json:"token"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	token := strings.TrimSpace(body.Token)
	if !isExpoPushToken(token) {
		writeError(w, http.StatusBadRequest, "token must be an Expo push token like ExponentPushToken[...]")
		return
	}

	if err := db.NewRef("pushTokens").Child(userID).Child(pushTokenKey(token)).Set(ctx, token); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to save push token")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// deletePushTokenHandler stops notifications to one of the signed in
// person's phones, like when they log out. The token goes in ?token=. It
// answers 204 No Content even if the token wasn't saved.
func deletePushTokenHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := signedInSetup(w, r)
	if !ok {
		return
	}

	token := strings.TrimSpace(r.URL.Query().Get("token"))
	if token == "" {
		writeError(w, http.StatusBadRequest, "token is required")
		return
	}

	if err := db.NewRef("pushTokens").Child(userID).Child(pushTokenKey(token)).Delete(ctx); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to remove push token")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// notifyLater runs build in the background and sends the notification it
// returns to everyone in the userIDs it returns, if they have the app set up
// for it. It's in the background so the request that caused it doesn't wait
// on loading names or on Expo. Problems are only logged, since a missed
// notification shouldn't fail anything.
//
//	notifyLater(func() ([]string, PushNotification) {
//		return []string{ownerID}, PushNotification{Title: firstNameOf(userID) + " wants to join"}
//	})
func notifyLater(build func() ([]string, PushNotification)) {
	if db == nil {
		return
	}
	go func() {
		userIDs, notification := build()
		notify(userIDs, notification)
	}()
}

// notify sends notification to everyone in userIDs right away. Most code
// should use notifyLater instead.
func notify(userIDs []string, notification PushNotification) {
	// Which user each token belongs to, so dead ones can be deleted.
	owners := make(map[string]string)
	tokens := []string{}
	for _, userID := range userIDs {
		var saved map[string]string
		if err := db.NewRef("pushTokens").Child(userID).Get(ctx, &saved); err != nil {
			log.Printf("Couldn't load push tokens for %s: %v", userID, err)
			continue
		}
		for _, token := range saved {
			owners[token] = userID
			tokens = append(tokens, token)
		}
	}
	if len(tokens) == 0 {
		return
	}

	deadTokens, err := sendPushes(tokens, notification)
	if err != nil {
		log.Printf("Couldn't send push notifications: %v", err)
	}
	for _, token := range deadTokens {
		if err := db.NewRef("pushTokens").Child(owners[token]).Child(pushTokenKey(token)).Delete(ctx); err != nil {
			log.Printf("Couldn't remove a dead push token: %v", err)
		}
	}
}

// sendPushes asks Expo to send notification to every token. It returns the
// tokens Expo says don't work anymore (the app was deleted or notifications
// were turned off), which should be forgotten.
func sendPushes(tokens []string, notification PushNotification) (deadTokens []string, err error) {
	type expoMessage struct {
		To    string            `json:"to"`
		Title string            `json:"title"`
		Body  string            `json:"body"`
		Sound string            `json:"sound"`
		Data  map[string]string `json:"data"`
	}

	data := map[string]string{}
	if notification.URL != "" {
		data["url"] = notification.URL
	}
	if notification.ChatID != "" {
		data["chatId"] = notification.ChatID
	}

	// Expo takes up to 100 at a time.
	for start := 0; start < len(tokens); start += 100 {
		batch := tokens[start:min(start+100, len(tokens))]

		messages := make([]expoMessage, len(batch))
		for i, token := range batch {
			messages[i] = expoMessage{
				To:    token,
				Title: notification.Title,
				Body:  shorten(notification.Body, maxPushBody),
				Sound: "default",
				Data:  data,
			}
		}

		// Expo answers with one ticket per message, in the same order.
		var response struct {
			Data []struct {
				Status  string `json:"status"`
				Message string `json:"message"`
				Details struct {
					Error string `json:"error"`
				} `json:"details"`
			} `json:"data"`
		}
		if err := postJSON(expoPushURL, messages, &response); err != nil {
			return deadTokens, err
		}

		for i, ticket := range response.Data {
			if ticket.Status != "error" || i >= len(batch) {
				continue
			}
			if ticket.Details.Error == "DeviceNotRegistered" {
				deadTokens = append(deadTokens, batch[i])
			} else {
				log.Printf("Expo couldn't send a push notification: %s", ticket.Message)
			}
		}
	}
	return deadTokens, nil
}

// postJSON sends request as JSON to url and reads the JSON answer into response.
func postJSON(url string, request any, response any) error {
	body, err := json.Marshal(request)
	if err != nil {
		return err
	}

	httpRequest, err := http.NewRequestWithContext(context.Background(), http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return err
	}
	httpRequest.Header.Set("Content-Type", "application/json")
	httpRequest.Header.Set("Accept", "application/json")

	httpResponse, err := pushClient.Do(httpRequest)
	if err != nil {
		return err
	}
	defer httpResponse.Body.Close()

	data, err := io.ReadAll(httpResponse.Body)
	if err != nil {
		return err
	}
	if httpResponse.StatusCode != http.StatusOK {
		return fmt.Errorf("expo push: status %d: %s", httpResponse.StatusCode, strings.TrimSpace(string(data)))
	}
	if err := json.Unmarshal(data, response); err != nil {
		return errors.New("expo push: answer wasn't JSON")
	}
	return nil
}

// isExpoPushToken checks token looks like one from getExpoPushTokenAsync.
func isExpoPushToken(token string) bool {
	return (strings.HasPrefix(token, "ExponentPushToken[") || strings.HasPrefix(token, "ExpoPushToken[")) &&
		strings.HasSuffix(token, "]") && len(token) <= 200
}

// pushTokenKey is where token is saved under pushTokens/{userID}. Firebase
// keys can't have [ or ], so it's a hash of the token instead.
func pushTokenKey(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:16])
}

// shorten cuts text down to at most limit characters, adding "..." if it did.
func shorten(text string, limit int) string {
	if utf8.RuneCountInString(text) <= limit {
		return text
	}
	runes := []rune(text)
	return strings.TrimSpace(string(runes[:limit-3])) + "..."
}

// firstNameOf is userID's first name for a notification, or "Someone" if
// their profile can't be loaded.
func firstNameOf(userID string) string {
	user, exists, err := loadUser(userID)
	if err != nil || !exists || user.FirstName == "" {
		return "Someone"
	}
	return user.FirstName
}

// chatURL is the app screen for a chat, like the Messages tab opens it.
func chatURL(chatID string, name string, group bool) string {
	query := url.Values{"name": {name}}
	if group {
		query.Set("group", "true")
	}
	return "/chat/" + url.PathEscape(chatID) + "?" + query.Encode()
}
