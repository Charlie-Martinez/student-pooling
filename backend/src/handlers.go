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
)

type User struct {
	ID                     string `json:"id"`
	FirstName              string `json:"firstName"`
	LastName               string `json:"lastName"`
	Email                  string `json:"email"`
	HomeAddress            string `json:"homeAddress"`
	HasCar                 bool   `json:"hasCar"`
	GoogleCalendarSchedule string `json:"googleCalendarSchedule"`
}

type Message struct {
	ID         string    `json:"id"`
	SenderID   string    `json:"senderId"`
	ReceiverID string    `json:"receiverId"`
	Content    string    `json:"content"`
	SentAt     time.Time `json:"sentAt"`
}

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

	// if user.ID == "" {
	// 	writeError(w, http.StatusNotFound, "Profile not created yet")
	// 	return
	// }

	writeJSON(w, http.StatusOK, user)
}

func getUserHandler(w http.ResponseWriter, r *http.Request) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return
	}

	// Must be signed in (see auth.go).
	_, _, err := getSignedInUser(r)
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

	writeJSON(w, http.StatusOK, user)
}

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

	writeJSON(w, http.StatusCreated, message)
}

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

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
