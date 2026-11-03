package main

import (
	"encoding/json"
	"errors"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/mux"
	"golang.org/x/oauth2"
	"google.golang.org/api/calendar/v3"
	"google.golang.org/api/googleapi"
	"google.golang.org/api/option"
)

// User is someone's profile, saved at users/{id}. Other people see a
// PublicUser instead, which leaves out the home address.
type User struct {
	ID        string `json:"id"`
	FirstName string `json:"firstName"`
	LastName  string `json:"lastName"`
	// Email always comes from the login token and is a charlotte.edu or
	// uncc.edu address (see validateUser).
	Email       string `json:"email"`
	HomeAddress string `json:"homeAddress"`
	HasCar      bool   `json:"hasCar"`
	// GoogleCalendarSchedule is an optional link to their calendar. The live
	// calendar comes from getMyCalendarsHandler instead.
	GoogleCalendarSchedule string `json:"googleCalendarSchedule"`
}

// Message is one chat message, saved at messages/{id}.
type Message struct {
	ID         string    `json:"id"`
	SenderID   string    `json:"senderId"`
	ReceiverID string    `json:"receiverId"`
	Content    string    `json:"content"`
	SentAt     time.Time `json:"sentAt"`
}

// Conversation is one row in the Messages tab: who it's with and the newest message.
type Conversation struct {
	OtherUser   ConversationUser `json:"otherUser"`
	LastMessage Message          `json:"lastMessage"`
}

// ConversationUser is just enough about the other person to show their name.
type ConversationUser struct {
	ID        string `json:"id"`
	FirstName string `json:"firstName"`
	LastName  string `json:"lastName"`
}

// Calendar is one of someone's Google calendars and its events, as
// getMyCalendarsHandler sends it.
type Calendar struct {
	ID      string          `json:"id"`
	Name    string          `json:"name"`
	Primary bool            `json:"primary"`
	Events  []CalendarEvent `json:"events"`
}

// CalendarEvent is one event on a Calendar. Repeating events come as one
// CalendarEvent per day.
type CalendarEvent struct {
	ID       string    `json:"id"`
	Summary  string    `json:"summary"`
	Location string    `json:"location"`
	Start    time.Time `json:"start"`
	End      time.Time `json:"end"`
	AllDay   bool      `json:"allDay"`
	// Busy is false when the event is marked "Free" in Google Calendar.
	Busy bool `json:"busy"`
}

// googleTokenHeader is the header the app sends the user's Google access token in.
// It's separate from the Firebase login token in Authorization.
const googleTokenHeader = "X-Google-Access-Token"

// maxCalendarRange is the longest time window one request can ask for.
const maxCalendarRange = 31 * 24 * time.Hour

// healthHandler answers {"status": "ok"} so you can check the server is up.
// It's the only endpoint that doesn't need a login.
func healthHandler(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// getMyUserHandler returns the signed in person's profile. The app calls this
// right after login (see "How login works" in README.md). A 404 means they
// have a login but haven't filled in their profile yet so the app shows the
// create-profile form.
func getMyUserHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return
	}

	// Must be signed in. This also tells us who's asking (see auth.go).
	userID, _, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	userRef := db.NewRef("users").Child(userID)

	var user User
	if err := userRef.Get(ctx, &user); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load user")
		return
	}

	// Firebase returns an empty user instead of an error when there's nothing
	// saved, so check for that ourselves.
	if user.ID == "" && user.FirstName == "" && user.LastName == "" {
		writeError(w, http.StatusNotFound, "Profile not created yet")
		return
	}

	writeJSON(w, http.StatusOK, user)
}

// getUserHandler returns {userID}'s profile to anyone signed in. Their home
// address and calendar link stay hidden unless you both agreed to share
// addresses.
func getUserHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return
	}

	// Must be signed in. This also tells us who's asking (see auth.go).
	signedInID, _, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	userID := mux.Vars(r)["userID"]
	if strings.TrimSpace(userID) == "" {
		writeError(w, http.StatusBadRequest, "User ID is required")
		return
	}

	userRef := db.NewRef("users").Child(userID)

	var user User
	if err := userRef.Get(ctx, &user); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load user")
		return
	}

	if user.ID == "" && user.FirstName == "" && user.LastName == "" {
		writeError(w, http.StatusNotFound, "User not found")
		return
	}

	// Addresses stay private until both people agree
	if userID != signedInID {
		shared, err := sharesAddress(signedInID, userID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load user")
			return
		}
		if !shared {
			user.HomeAddress = ""
			user.GoogleCalendarSchedule = ""
		}
	}

	writeJSON(w, http.StatusOK, user)
}

// createUserHandler saves the signed in person's profile from the create
// profile form. The ID and email come from their login token, not the body.
// Calling it again replaces the profile.
func createUserHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return
	}

	// Must be signed in. This also tells us who's asking (see auth.go).
	userID, email, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	var user User
	if err := decodeJSON(w, r, &user); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	// The ID and email come from the login token, not the request body
	user.ID = userID
	user.Email = email

	if err := validateUser(&user); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	userRef := db.NewRef("users").Child(user.ID)
	if err := userRef.Set(ctx, user); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to save user")
		return
	}

	writeJSON(w, http.StatusCreated, user)
}

// updateUserHandler replaces the signed in person's whole profile with the
// body, so send every field, not just the ones that changed. The ID and email
// come from their login token.
func updateUserHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return
	}

	// Must be signed in. This also tells us who's asking (see auth.go).
	userID, email, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	var user User
	if err := decodeJSON(w, r, &user); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	// The email always comes from the login token, not the request body.
	user.Email = email

	if err := validateUser(&user); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	user.ID = userID
	userRef := db.NewRef("users").Child(userID)
	if err := userRef.Set(ctx, user); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to update user")
		return
	}

	writeJSON(w, http.StatusOK, user)
}

// createMessageHandler sends a message from the signed in person. Body:
// {"receiverId": "...", "content": "..."}. The ID and time are filled in if
// they're missing. You can only message friends and people in your groups.
func createMessageHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return
	}

	// Must be signed in. This also tells us who's asking (see auth.go).
	userID, _, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	var message Message
	if err := decodeJSON(w, r, &message); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	// The sender is whoever is signed in.
	message.SenderID = userID

	if err := validateMessage(&message); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if message.ReceiverID == message.SenderID {
		writeError(w, http.StatusBadRequest, "You can't message yourself")
		return
	}

	allowed, err := canContact(message.SenderID, message.ReceiverID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to send message")
		return
	}
	if !allowed {
		writeError(w, http.StatusForbidden, "You can only message friends and people in your groups")
		return
	}

	if message.ID == "" {
		message.ID = uuid.NewString()
	}
	if message.SentAt.IsZero() {
		message.SentAt = time.Now().UTC()
	}

	messagesRef := db.NewRef("messages")
	if err := messagesRef.Child(message.ID).Set(ctx, message); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to save message")
		return
	}

	// The sender gets it too, in case they have the chat open somewhere else.
	live.send([]string{message.SenderID, message.ReceiverID}, LiveEvent{Type: liveEventMessage, Message: message})

	notifyLater(func() ([]string, PushNotification) {
		sender, _, _ := loadUser(message.SenderID)
		title := sender.FirstName
		if title == "" {
			title = "New message"
		}
		return []string{message.ReceiverID}, PushNotification{
			Title:  title,
			Body:   message.Content,
			URL:    chatURL(message.SenderID, strings.TrimSpace(sender.FirstName+" "+sender.LastName), false),
			ChatID: message.SenderID,
		}
	})

	writeJSON(w, http.StatusCreated, message)
}

// getMessagesHandler returns every message between {userA} and {userB},
// oldest first. The signed in person has to be one of the two.
func getMessagesHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return
	}

	// Must be signed in. This also tells us who's asking (see auth.go).
	userID, _, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	vars := mux.Vars(r)
	userA := strings.TrimSpace(vars["userA"])
	userB := strings.TrimSpace(vars["userB"])

	if userA == "" || userB == "" {
		writeError(w, http.StatusBadRequest, "Both user IDs are required")
		return
	}

	// Makes sure you can only read conversations you're part of.
	if userID != userA && userID != userB {
		writeError(w, http.StatusForbidden, "You can only read your own conversations")
		return
	}

	messagesRef := db.NewRef("messages")
	var messages map[string]Message

	if err := messagesRef.Get(ctx, &messages); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load messages")
		return
	}

	filtered := make([]Message, 0)
	for _, message := range messages {
		if (message.SenderID == userA && message.ReceiverID == userB) ||
			(message.SenderID == userB && message.ReceiverID == userA) {
			filtered = append(filtered, message)
		}
	}

	sort.Slice(filtered, func(i, j int) bool {
		return filtered[i].SentAt.Before(filtered[j].SentAt)
	})

	writeJSON(w, http.StatusOK, filtered)
}

// getConversationsHandler lists everyone the signed in person has messaged or
// been messaged by, with the newest message from each conversation. Newest
// conversations come first.
func getConversationsHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return
	}

	// Must be signed in. This also tells us who's asking (see auth.go).
	userID, _, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	var messages map[string]Message
	if err := db.NewRef("messages").Get(ctx, &messages); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load messages")
		return
	}

	// Keep only the newest message with each other person.
	latest := make(map[string]Message)
	for _, message := range messages {
		var otherID string
		switch userID {
		case message.SenderID:
			otherID = message.ReceiverID
		case message.ReceiverID:
			otherID = message.SenderID
		default:
			continue
		}

		if current, ok := latest[otherID]; !ok || message.SentAt.After(current.SentAt) {
			latest[otherID] = message
		}
	}

	conversations := make([]Conversation, 0, len(latest))
	for otherID, message := range latest {
		var other User
		if err := db.NewRef("users").Child(otherID).Get(ctx, &other); err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load user")
			return
		}

		// If their profile is gone the name stays empty and the app shows a placeholder.
		conversations = append(conversations, Conversation{
			OtherUser: ConversationUser{
				ID:        otherID,
				FirstName: other.FirstName,
				LastName:  other.LastName,
			},
			LastMessage: message,
		})
	}

	sort.Slice(conversations, func(i, j int) bool {
		return conversations[i].LastMessage.SentAt.After(conversations[j].LastMessage.SentAt)
	})

	writeJSON(w, http.StatusOK, conversations)
}

// getMyCalendarsHandler returns the signed in person's Google calendars and the
// events on them between ?start= and ?end= (RFC3339, e.g. 2026-10-04T00:00:00Z).
// With no range given it returns the next 7 days.
//
// The Firebase login token can't read Google Calendar, so the app also has to
// send a Google access token with the calendar.readonly scope in the
// X-Google-Access-Token header. The app gets that token when the person signs in
// with Google. We never save it. Google tokens last about an hour, same as
// Firebase ones.
//
// Only calendars the person has turned on in Google Calendar are included, so
// hidden ones like "Holidays in United States" don't show up.
func getMyCalendarsHandler(w http.ResponseWriter, r *http.Request) {
	// Must be signed in. This also tells us who's asking (see auth.go).
	_, email, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return
	}

	googleToken := strings.TrimSpace(r.Header.Get(googleTokenHeader))
	if googleToken == "" {
		writeError(w, http.StatusBadRequest, "A Google access token is required in the "+googleTokenHeader+" header")
		return
	}

	start, end, err := parseCalendarRange(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	tokenSource := oauth2.StaticTokenSource(&oauth2.Token{AccessToken: googleToken})
	service, err := calendar.NewService(r.Context(), option.WithTokenSource(tokenSource))
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to connect to Google Calendar")
		return
	}

	calendarList, err := service.CalendarList.List().Context(r.Context()).Do()
	if err != nil {
		writeGoogleError(w, err)
		return
	}

	calendars := make([]Calendar, 0)
	for _, entry := range calendarList.Items {
		// A person's primary calendar ID is their email. If they don't match,
		// the Google token belongs to someone other than whoever is signed in.
		// Dev mode users have made up emails, so only check with real logins.
		if entry.Primary && requireLogin && !strings.EqualFold(entry.Id, email) {
			writeError(w, http.StatusForbidden, "Google account does not match the signed in user")
			return
		}

		if !entry.Selected && !entry.Primary {
			continue
		}

		events, err := getCalendarEvents(r, service, entry.Id, start, end)
		if err != nil {
			writeGoogleError(w, err)
			return
		}

		name := entry.SummaryOverride
		if name == "" {
			name = entry.Summary
		}

		calendars = append(calendars, Calendar{
			ID:      entry.Id,
			Name:    name,
			Primary: entry.Primary,
			Events:  events,
		})
	}

	writeJSON(w, http.StatusOK, calendars)
}

// getCalendarEvents loads every event on one calendar between start and end.
// Repeating events (like a class every Tuesday) come back as one event per day.
func getCalendarEvents(r *http.Request, service *calendar.Service, calendarID string, start, end time.Time) ([]CalendarEvent, error) {
	call := service.Events.List(calendarID).
		TimeMin(start.Format(time.RFC3339)).
		TimeMax(end.Format(time.RFC3339)).
		SingleEvents(true).
		OrderBy("startTime").
		MaxResults(250)

	events := make([]CalendarEvent, 0)
	err := call.Pages(r.Context(), func(page *calendar.Events) error {
		for _, item := range page.Items {
			if item.Status == "cancelled" {
				continue
			}

			startTime, allDay, err := parseEventTime(item.Start)
			if err != nil {
				continue
			}
			endTime, _, err := parseEventTime(item.End)
			if err != nil {
				continue
			}

			events = append(events, CalendarEvent{
				ID:       item.Id,
				Summary:  item.Summary,
				Location: item.Location,
				Start:    startTime,
				End:      endTime,
				AllDay:   allDay,
				Busy:     item.Transparency != "transparent",
			})
		}
		return nil
	})

	return events, err
}

// parseEventTime reads a Google event time. Timed events have a DateTime and
// all day events only have a Date like "2026-10-04".
func parseEventTime(eventTime *calendar.EventDateTime) (time.Time, bool, error) {
	if eventTime == nil {
		return time.Time{}, false, errors.New("event has no time")
	}
	if eventTime.DateTime != "" {
		t, err := time.Parse(time.RFC3339, eventTime.DateTime)
		return t, false, err
	}
	t, err := time.Parse("2006-01-02", eventTime.Date)
	return t, true, err
}

// parseCalendarRange reads ?start= and ?end= and defaults to the next 7 days.
func parseCalendarRange(r *http.Request) (time.Time, time.Time, error) {
	start := time.Now().UTC()
	if value := r.URL.Query().Get("start"); value != "" {
		parsed, err := time.Parse(time.RFC3339, value)
		if err != nil {
			return time.Time{}, time.Time{}, errors.New("start must be an RFC3339 time like 2026-10-04T00:00:00Z")
		}
		start = parsed
	}

	end := start.Add(7 * 24 * time.Hour)
	if value := r.URL.Query().Get("end"); value != "" {
		parsed, err := time.Parse(time.RFC3339, value)
		if err != nil {
			return time.Time{}, time.Time{}, errors.New("end must be an RFC3339 time like 2026-10-11T00:00:00Z")
		}
		end = parsed
	}

	if !end.After(start) {
		return time.Time{}, time.Time{}, errors.New("end must be after start")
	}
	if end.Sub(start) > maxCalendarRange {
		return time.Time{}, time.Time{}, errors.New("time range can be at most 31 days")
	}

	return start, end, nil
}

// writeGoogleError turns an error from the Google Calendar API into a response.
func writeGoogleError(w http.ResponseWriter, err error) {
	var googleErr *googleapi.Error
	if errors.As(err, &googleErr) {
		switch googleErr.Code {
		case http.StatusUnauthorized:
			writeError(w, http.StatusUnauthorized, "Google access token is invalid or expired")
			return
		case http.StatusForbidden:
			writeError(w, http.StatusForbidden, "Google access token doesn't have permission to read calendars")
			return
		}
	}
	writeError(w, http.StatusBadGateway, "Failed to load Google Calendar")
}

// validateUser trims spaces from every field, lowercases the email, and checks
// the required fields are there and the email is a school one. It changes user
// in place.
func validateUser(user *User) error {
	user.FirstName = strings.TrimSpace(user.FirstName)
	user.LastName = strings.TrimSpace(user.LastName)
	user.Email = strings.TrimSpace(user.Email)
	user.HomeAddress = strings.TrimSpace(user.HomeAddress)
	user.GoogleCalendarSchedule = strings.TrimSpace(user.GoogleCalendarSchedule)

	if user.FirstName == "" {
		return errors.New("firstName is required")
	}
	if user.LastName == "" {
		return errors.New("lastName is required")
	}
	if user.Email == "" {
		return errors.New("email is required")
	}
	emailLower := strings.ToLower(user.Email)
	if !strings.HasSuffix(emailLower, "@charlotte.edu") && !strings.HasSuffix(emailLower, "@uncc.edu") {
		return errors.New("email must be a charlotte.edu or uncc.edu address")
	}
	if user.HomeAddress == "" {
		return errors.New("homeAddress is required")
	}

	user.Email = emailLower

	return nil
}

// validateMessage trims spaces and checks the sender, receiver and content are
// there. It changes message in place.
func validateMessage(message *Message) error {
	message.Content = strings.TrimSpace(message.Content)
	message.SenderID = strings.TrimSpace(message.SenderID)
	message.ReceiverID = strings.TrimSpace(message.ReceiverID)

	if message.SenderID == "" {
		return errors.New("senderId is required")
	}
	if message.ReceiverID == "" {
		return errors.New("receiverId is required")
	}
	if message.Content == "" {
		return errors.New("content is required")
	}

	return nil
}

// decodeJSON reads the request body as JSON into target. The error is safe to
// send back to the app as is.
func decodeJSON(w http.ResponseWriter, r *http.Request, target any) error {
	if r.Body == nil {
		return errors.New("request body is required")
	}
	defer r.Body.Close()

	if err := json.NewDecoder(r.Body).Decode(target); err != nil {
		return errors.New("invalid JSON payload")
	}

	return nil
}

// writeJSON sends payload as JSON with the given status. A nil payload sends
// no body.
func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)

	if payload == nil {
		return
	}

	if err := json.NewEncoder(w).Encode(payload); err != nil {
		http.Error(w, "Failed to encode response", http.StatusInternalServerError)
	}
}

// writeError sends {"error": message} with the given status. The app shows
// message to people, so keep it readable.
func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
