package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"

	firebase "firebase.google.com/go"
	"firebase.google.com/go/auth"
	rtdb "firebase.google.com/go/db"
	"github.com/gorilla/mux"
	"github.com/joho/godotenv"
	"google.golang.org/api/option"
)

// defaultFirebaseConfigFile is the service account file used when
// FIREBASE_SERVICE_ACCOUNT_FILE isn't set. It is deliberately not in the
// repository: it holds a private key with full admin access to the project.
// Create a Firebase project and download a key from Project settings >
// Service accounts.
const defaultFirebaseConfigFile = "firedb_config.json"

// defaultFirebaseDBURL is the test project's database, used when
// FIREBASE_DB_URL isn't set.
const defaultFirebaseDBURL = "https://studentpoolingtest-default-rtdb.firebaseio.com/"

// Shared by every handler. All of them are set up in main and initFirebase.
// db is nil if Firebase didn't start, so handlers check it before using it.
var (
	ctx context.Context
	app *firebase.App
	db  *rtdb.Client
)

// authClient checks the login tokens the app sends which is set up in initFirebase.
var authClient *auth.Client

// main connects to Firebase, sets up the routes, and starts the server on
// PORT (8080 by default). If Firebase can't start, the server still runs but
// every endpoint except /health answers 503.
func main() {
	ctx = context.Background()

	// Settings like GOOGLE_MAPS_API_KEY can go in backend/.env instead of being
	// set in the terminal each time. Anything already set in the terminal wins.
	if err := godotenv.Load(); err != nil && !errors.Is(err, os.ErrNotExist) {
		log.Printf("Couldn't read .env: %v", err)
	}
	requireLogin = os.Getenv("REQUIRE_LOGIN") == "true"

	if err := initFirebase(); err != nil {
		log.Printf("Firebase database not initialized: %v", err)
		log.Println("Server started in configuration-pending mode. Set FIREBASE_DB_URL and a valid Firebase service account file to enable database-backed endpoints.")
	}

	// This is a little dev mode so we can test the backend without logging in. See "Testing without logging in" in README.md.
	// Say which login mode the server is in (see requireLogin in auth.go).
	if requireLogin {
		log.Println("Real logins required (REQUIRE_LOGIN=true).")
	} else {
		log.Println("Dev mode: requests without a login token act as a test user. Set REQUIRE_LOGIN=true to require real logins.")
	}

	router := mux.NewRouter()
	api := router.PathPrefix("/api").Subrouter()

	api.HandleFunc("/health", healthHandler).Methods("GET")
	// "/users/me" has to come before "/users/{userID}" or mux reads "me" as a user ID

	// START TESTING: This is a temporary endpoint to let the app know if the server is in dev mode or not. The app uses this to decide whether to show the login screen or skip it.
	api.HandleFunc("/users/me", getMyUserHandler).Methods("GET")
	// END TESTING

	api.HandleFunc("/users/me", updateUserHandler).Methods("PUT")
	api.HandleFunc("/users/me/calendars", getMyCalendarsHandler).Methods("GET")
	// Push notifications (see notifications.go)
	api.HandleFunc("/users/me/push-tokens", savePushTokenHandler).Methods("PUT")
	api.HandleFunc("/users/me/push-tokens", deletePushTokenHandler).Methods("DELETE")
	// Same as "/users/me": "/users/search" has to come before "/users/{userID}".
	api.HandleFunc("/users/search", searchUsersHandler).Methods("GET")
	api.HandleFunc("/users/{userID}", getUserHandler).Methods("GET")
	api.HandleFunc("/users", createUserHandler).Methods("POST")
	api.HandleFunc("/messages", getConversationsHandler).Methods("GET")
	api.HandleFunc("/messages", createMessageHandler).Methods("POST")
	api.HandleFunc("/messages/{userA}/{userB}", getMessagesHandler).Methods("GET")

	// New messages as they're sent, over a WebSocket (see live.go)
	api.HandleFunc("/live", liveHandler).Methods("GET")

	// Friends (see friends.go)
	api.HandleFunc("/friends", getFriendsHandler).Methods("GET")
	api.HandleFunc("/friends/{userID}", removeFriendHandler).Methods("DELETE")
	api.HandleFunc("/friends/requests/{userID}", sendFriendRequestHandler).Methods("POST")
	api.HandleFunc("/friends/requests/{userID}", deleteFriendRequestHandler).Methods("DELETE")
	api.HandleFunc("/friends/requests/{userID}/accept", acceptFriendRequestHandler).Methods("POST")

	// Schedules (see schedules.go)
	api.HandleFunc("/users/me/preference-sets", getMyPreferenceSetsHandler).Methods("GET")
	api.HandleFunc("/users/me/preference-sets", createPreferenceSetHandler).Methods("POST")
	api.HandleFunc("/users/me/preference-sets/{setID}", updatePreferenceSetHandler).Methods("PUT")
	api.HandleFunc("/users/me/preference-sets/{setID}", deletePreferenceSetHandler).Methods("DELETE")
	api.HandleFunc("/groups/{groupID}/schedule", updateGroupScheduleHandler).Methods("PUT")

	// Find Ride and asking to join (see find_ride.go). Same as "/users/me":
	// "/groups/matches" has to come before "/groups/{groupID}".
	api.HandleFunc("/groups/matches", findRideHandler).Methods("GET")
	api.HandleFunc("/groups/{groupID}/requests", askToJoinGroupHandler).Methods("POST")
	api.HandleFunc("/groups/{groupID}/requests", getJoinRequestsHandler).Methods("GET")
	api.HandleFunc("/groups/{groupID}/requests/{userID}/accept", acceptJoinRequestHandler).Methods("POST")
	api.HandleFunc("/groups/{groupID}/requests/{userID}", deleteJoinRequestHandler).Methods("DELETE")

	// Groups (see groups.go)
	api.HandleFunc("/groups", getMyGroupsHandler).Methods("GET")
	api.HandleFunc("/groups", createGroupHandler).Methods("POST")
	api.HandleFunc("/groups/{groupID}", getGroupHandler).Methods("GET")
	api.HandleFunc("/groups/{groupID}", deleteGroupHandler).Methods("DELETE")
	api.HandleFunc("/groups/{groupID}/members", addGroupMemberHandler).Methods("POST")
	api.HandleFunc("/groups/{groupID}/members/{userID}", removeGroupMemberHandler).Methods("DELETE")
	api.HandleFunc("/groups/{groupID}/leave", leaveGroupHandler).Methods("POST")
	api.HandleFunc("/groups/{groupID}/owner", transferGroupHandler).Methods("PUT")

	// Group chat, pickup order and address sharing (see group_extras.go)
	api.HandleFunc("/groups/{groupID}/messages", getGroupMessagesHandler).Methods("GET")
	api.HandleFunc("/groups/{groupID}/messages", sendGroupMessageHandler).Methods("POST")
	api.HandleFunc("/groups/{groupID}/route", getGroupRouteHandler).Methods("GET")
	api.HandleFunc("/address-shares", getAddressSharesHandler).Methods("GET")
	api.HandleFunc("/address-shares/{userID}", offerAddressShareHandler).Methods("POST")
	api.HandleFunc("/address-shares/{userID}", stopAddressShareHandler).Methods("DELETE")

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	fmt.Printf("Server is running on port %s...\n", port)
	// addCORS wraps the router instead of going through router.Use, because mux
	// only runs Use middleware on matched routes and no route matches OPTIONS
	log.Fatal(http.ListenAndServe(":"+port, addCORS(router)))
}

// initFirebase connects to Firebase with the service account file and sets
// app, db and authClient. Settings come from FIREBASE_SERVICE_ACCOUNT_FILE
// and FIREBASE_DB_URL, falling back to the defaults above.
func initFirebase() error {
	firebaseConfigFile := os.Getenv("FIREBASE_SERVICE_ACCOUNT_FILE")
	if firebaseConfigFile == "" {
		firebaseConfigFile = defaultFirebaseConfigFile
	}

	firebaseDBURL := os.Getenv("FIREBASE_DB_URL")
	if firebaseDBURL == "" {
		firebaseDBURL = defaultFirebaseDBURL
	}

	info, err := os.Stat(firebaseConfigFile)
	if err != nil {
		if os.IsNotExist(err) {
			return fmt.Errorf("service account file %s does not exist", firebaseConfigFile)
		}
		return fmt.Errorf("failed to access service account file %s: %w", firebaseConfigFile, err)
	}

	if info.Size() == 0 {
		return fmt.Errorf("service account file %s is empty", firebaseConfigFile)
	}

	credBytes, err := os.ReadFile(firebaseConfigFile)
	if err != nil {
		return fmt.Errorf("failed to read service account file %s: %w", firebaseConfigFile, err)
	}
	opt := option.WithAuthCredentialsJSON(option.ServiceAccount, credBytes)

	app, err = firebase.NewApp(ctx, nil, opt)
	if err != nil {
		return fmt.Errorf("Firebase initialization error: %w", err)
	}

	db, err = app.DatabaseWithURL(ctx, firebaseDBURL)
	if err != nil {
		return fmt.Errorf("Realtime Database initialization error: %w", err)
	}

	// authClient is what checks login tokens. See getSignedInUser in auth.go.
	authClient, err = app.Auth(ctx)
	if err != nil {
		return fmt.Errorf("Firebase Auth initialization error: %w", err)
	}

	return nil
}

// addCORS is to let web version access the backend. Server runs on 8080 and app runs on 8081
// so it blocks requests since they're technically different apps
func addCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// The "*" below lets any website call this API which works for now, but should
		// be changed when the app get fleshed out some more
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		// Authorization is the header the app uses to send its login token and
		// X-Google-Access-Token carries the Google token for calendar requests
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Google-Access-Token")

		if r.Method == "OPTIONS" {
			w.WriteHeader(http.StatusOK)
			return
		}

		next.ServeHTTP(w, r)
	})
}
