package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"

	firebase "firebase.google.com/go"
	rtdb "firebase.google.com/go/db"
	"github.com/gorilla/mux"
	"google.golang.org/api/option"
)

const defaultFirebaseConfigFile = "studentpoolingtest-firebase-adminsdk-fbsvc-b641c4f56f.json"
const defaultFirebaseDBURL = "https://studentpoolingtest-default-rtdb.firebaseio.com/"

var (
	ctx context.Context
	app *firebase.App
	db  *rtdb.Client
)

func main() {
	ctx = context.Background()

	if err := initFirebase(); err != nil {
		log.Printf("Firebase database not initialized: %v", err)
		log.Println("Server started in configuration-pending mode. Set FIREBASE_DB_URL and a valid Firebase service account file to enable database-backed endpoints.")
	}

	router := mux.NewRouter()
	api := router.PathPrefix("/api").Subrouter()

	api.HandleFunc("/health", healthHandler).Methods("GET")
	api.HandleFunc("/users", getUsersHandler).Methods("GET")
	api.HandleFunc("/users/{userID}", getUserHandler).Methods("GET")
	api.HandleFunc("/users", createUserHandler).Methods("POST")
	api.HandleFunc("/users/{userID}", updateUserHandler).Methods("PUT")
	api.HandleFunc("/messages", createMessageHandler).Methods("POST")
	api.HandleFunc("/messages/{userA}/{userB}", getMessagesHandler).Methods("GET")

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	fmt.Printf("Server is running on port %s...\n", port)
	log.Fatal(http.ListenAndServe(":"+port, router))
}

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

	opt := option.WithCredentialsFile(firebaseConfigFile)
	app, err := firebase.NewApp(ctx, nil, opt)
	if err != nil {
		return fmt.Errorf("Firebase initialization error: %w", err)
	}

	db, err = app.DatabaseWithURL(ctx, firebaseDBURL)
	if err != nil {
		return fmt.Errorf("Realtime Database initialization error: %w", err)
	}

	return nil
}
