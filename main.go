package main

import (
	"context"
	"fmt"
	"log"
	"net/http"

	firebase "firebase.google.com/go"
	"github.com/gorilla/mux"
	"google.golang.org/api/option"
)

const (
	firebaseConfigFile = "./config.json"
	firebaseDBURL      = "firebase-database-url" // Replace with our Firebase Realtime Database URL
)

var (
	ctx context.Context
	app *firebase.App
)

func main() {
	// Initialize Firebase
	ctx = context.Background()
	opt := option.WithCredentialsFile(firebaseConfigFile)
	app, err := firebase.NewApp(ctx, nil, opt)
	if err != nil {
		log.Fatalf("Firebase initialization error: %v\n", err)
	}

	// Initialize Firestore
	client, err := app.DatabaseWithURL(ctx, firebaseDBURL)
	if err != nil {
		log.Fatalf("Firestore initialization error: %v\n", err)
	}

	// Initialize the Router
	router := mux.NewRouter()

	// Define API routes (e.g., /api/groups)
	router.HandleFunc("/api/groups", getGroups).Methods("GET")

	// Start the API server
	port := ":8080"
	fmt.Printf("Server is running on port %s...\n", port)
	log.Fatal(http.ListenAndServe(port, router))
	fmt.Printf("client: %v\n", client) // placeholder to clear the client not used error
}

// Define API handlers (getGroups, getGroup, createGroup, updateGroup, deleteGroup)
