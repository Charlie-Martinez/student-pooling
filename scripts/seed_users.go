package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"path/filepath"

	firebase "firebase.google.com/go/v4"
	"google.golang.org/api/option"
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

const (
	defaultFirebaseConfigFile = "firedb_config.json"
	defaultFirebaseDBURL      = "https://studentpoolingtest-default-rtdb.firebaseio.com/"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	ctx := context.Background()

	firebaseConfigFile := resolveFirebaseConfigFile()
	firebaseDBURL := os.Getenv("FIREBASE_DB_URL")
	if firebaseDBURL == "" {
		firebaseDBURL = defaultFirebaseDBURL
	}

	credBytes, err := os.ReadFile(firebaseConfigFile)
	if err != nil {
		return fmt.Errorf("failed to read service account file %s: %w", firebaseConfigFile, err)
	}

	conf := &firebase.Config{DatabaseURL: firebaseDBURL}
	app, err := firebase.NewApp(ctx, conf, option.WithCredentialsJSON(credBytes))
	if err != nil {
		return fmt.Errorf("error initializing Firebase app: %w", err)
	}

	db, err := app.Database(ctx)
	if err != nil {
		return fmt.Errorf("error initializing database client: %w", err)
	}

	testUsers := []User{
		{
			ID:                     "test_user_001",
			FirstName:              "Alice",
			LastName:               "Smith",
			Email:                  "asmith@charlotte.edu",
			HomeAddress:            "9201 University City Blvd, Charlotte, NC 28223",
			HasCar:                 true,
			GoogleCalendarSchedule: "https://calendar.google.com/calendar/embed?src=asmith%40charlotte.edu",
		},
		{
			ID:                     "test_user_002",
			FirstName:              "Bob",
			LastName:               "Johnson",
			Email:                  "bjohnson@uncc.edu",
			HomeAddress:            "1000 N Tryon St, Charlotte, NC 28206",
			HasCar:                 false,
			GoogleCalendarSchedule: "",
		},
		{
			ID:                     "test_user_003",
			FirstName:              "Charlie",
			LastName:               "Davis",
			Email:                  "cdavis@charlotte.edu",
			HomeAddress:            "8800 J M Keynes Dr, Charlotte, NC 28262",
			HasCar:                 true,
			GoogleCalendarSchedule: "",
		},
		{
			ID:                     "test_user_004",
			FirstName:              "Diana",
			LastName:               "Prince",
			Email:                  "dprince@charlotte.edu",
			HomeAddress:            "400 South Tryon St, Charlotte, NC 28202",
			HasCar:                 true,
			GoogleCalendarSchedule: "https://calendar.google.com/calendar/embed?src=dprince%40charlotte.edu",
		},
		{
			ID:                     "test_user_005",
			FirstName:              "Evan",
			LastName:               "Wright",
			Email:                  "ewright@charlotte.edu",
			HomeAddress:            "9500 JW Clay Blvd, Charlotte, NC 28262",
			HasCar:                 false,
			GoogleCalendarSchedule: "",
		},
		{
			ID:                     "test_user_006",
			FirstName:              "Fiona",
			LastName:               "Gallagher",
			Email:                  "fgallagher@charlotte.edu",
			HomeAddress:            "1300 South Blvd, Charlotte, NC 28203",
			HasCar:                 true,
			GoogleCalendarSchedule: "",
		},
		{
			ID:                     "test_user_007",
			FirstName:              "George",
			LastName:               "Harris",
			Email:                  "gharris@charlotte.edu",
			HomeAddress:            "600 W Trade St, Charlotte, NC 28202",
			HasCar:                 true,
			GoogleCalendarSchedule: "https://calendar.google.com/calendar/embed?src=gharris%40charlotte.edu",
		},
		{
			ID:                     "test_user_008",
			FirstName:              "Hannah",
			LastName:               "Lee",
			Email:                  "hlee@charlotte.edu",
			HomeAddress:            "2900 Eastway Dr, Charlotte, NC 28205",
			HasCar:                 false,
			GoogleCalendarSchedule: "",
		},
		{
			ID:                     "test_user_009",
			FirstName:              "Isaac",
			LastName:               "Martin",
			Email:                  "imartin@charlotte.edu",
			HomeAddress:            "200 S Cedar St, Charlotte, NC 28202",
			HasCar:                 true,
			GoogleCalendarSchedule: "",
		},
		{
			ID:                     "test_user_010",
			FirstName:              "Julia",
			LastName:               "Nguyen",
			Email:                  "jnguyen@charlotte.edu",
			HomeAddress:            "5100 Park Rd, Charlotte, NC 28209",
			HasCar:                 false,
			GoogleCalendarSchedule: "",
		},
		{
			ID:                     "test_user_011",
			FirstName:              "Kevin",
			LastName:               "Owens",
			Email:                  "kowens@charlotte.edu",
			HomeAddress:            "5400 Central Ave, Charlotte, NC 28205",
			HasCar:                 true,
			GoogleCalendarSchedule: "https://calendar.google.com/calendar/embed?src=kowens%40charlotte.edu",
		},
		{
			ID:                     "test_user_012",
			FirstName:              "Laura",
			LastName:               "Patel",
			Email:                  "lpatel@charlotte.edu",
			HomeAddress:            "7700 Pineville-Matthews Rd, Charlotte, NC 28226",
			HasCar:                 false,
			GoogleCalendarSchedule: "",
		},
		{
			ID:                     "test_user_013",
			FirstName:              "Michael",
			LastName:               "Quinn",
			Email:                  "mquinn@charlotte.edu",
			HomeAddress:            "2600 W Mallard Creek Church Rd, Charlotte, NC 28262",
			HasCar:                 true,
			GoogleCalendarSchedule: "",
		},
	}

	for _, user := range testUsers {
		ref := db.NewRef("users").Child(user.ID)
		if err := ref.Set(ctx, user); err != nil {
			return fmt.Errorf("failed to save user %s: %w", user.ID, err)
		}
		fmt.Printf("Successfully added user: %s %s (%s)\n", user.FirstName, user.LastName, user.Email)
	}

	fmt.Println("All test users seeded successfully.")
	return nil
}

func resolveFirebaseConfigFile() string {
	if path := os.Getenv("FIREBASE_SERVICE_ACCOUNT_FILE"); path != "" {
		return path
	}

	candidates := []string{
		defaultFirebaseConfigFile,
		filepath.Join("backend", defaultFirebaseConfigFile),
		filepath.Join("..", defaultFirebaseConfigFile),
		filepath.Join("..", "backend", defaultFirebaseConfigFile),
	}

	for _, candidate := range candidates {
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
	}

	return defaultFirebaseConfigFile
}
