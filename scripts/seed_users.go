// Seed_users fills the test Firebase project with users you can log in as,
// plus messages, friends, groups, schedules and the rest, so every screen has
// something to show. Safe to run again: it resets what's already there
// instead of making copies.
//
// From the project root run:
//
//	make seed
//
// or from this folder:
//
//	go run seed_users.go
//
// Every test user gets the same password: SEED_PASSWORD if it's set,
// otherwise defaultTestPassword below.
//
// The "Test users" section of README.md lists these users and messages, so
// update it when you change them here.
package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"time"

	firebase "firebase.google.com/go/v4"
	"firebase.google.com/go/v4/auth"
	"firebase.google.com/go/v4/db"
	"google.golang.org/api/option"
)

// User matches the User type in backend/src/handlers.go.
type User struct {
	ID                     string `json:"id"`
	FirstName              string `json:"firstName"`
	LastName               string `json:"lastName"`
	Email                  string `json:"email"`
	HomeAddress            string `json:"homeAddress"`
	HasCar                 bool   `json:"hasCar"`
	GoogleCalendarSchedule string `json:"googleCalendarSchedule"`
}

// Message matches the Message type in backend/src/handlers.go.
type Message struct {
	ID         string    `json:"id"`
	SenderID   string    `json:"senderId"`
	ReceiverID string    `json:"receiverId"`
	Content    string    `json:"content"`
	SentAt     time.Time `json:"sentAt"`
}

const (
	defaultFirebaseConfigFile = "firedb_config.json"
	defaultFirebaseDBURL      = "https://studentpoolingtest-default-rtdb.firebaseio.com/"

	// Only for the test project. Firebase needs at least 6 characters.
	defaultTestPassword = "TestPass123!"
)

// testUsers are the people to seed. Their emails all start with "test." so
// they can't be a real student's address. If a real student's email was taken
// here, they couldn't sign up.
var testUsers = []User{
	{
		ID:                     "test_user_001",
		FirstName:              "Alice",
		LastName:               "Smith",
		Email:                  "test.asmith@charlotte.edu",
		HomeAddress:            "9201 University City Blvd, Charlotte, NC 28223",
		HasCar:                 true,
		GoogleCalendarSchedule: "https://calendar.google.com/calendar/embed?src=test.asmith%40charlotte.edu",
	},
	{
		ID:          "test_user_002",
		FirstName:   "Bob",
		LastName:    "Johnson",
		Email:       "test.bjohnson@uncc.edu",
		HomeAddress: "1000 N Tryon St, Charlotte, NC 28206",
		HasCar:      false,
	},
	{
		ID:          "test_user_003",
		FirstName:   "Charlie",
		LastName:    "Davis",
		Email:       "test.cdavis@charlotte.edu",
		HomeAddress: "8800 J M Keynes Dr, Charlotte, NC 28262",
		HasCar:      true,
	},
	{
		ID:                     "test_user_004",
		FirstName:              "Diana",
		LastName:               "Prince",
		Email:                  "test.dprince@charlotte.edu",
		HomeAddress:            "400 South Tryon St, Charlotte, NC 28202",
		HasCar:                 true,
		GoogleCalendarSchedule: "https://calendar.google.com/calendar/embed?src=test.dprince%40charlotte.edu",
	},
	{
		ID:          "test_user_005",
		FirstName:   "Evan",
		LastName:    "Wright",
		Email:       "test.ewright@charlotte.edu",
		HomeAddress: "9500 JW Clay Blvd, Charlotte, NC 28262",
		HasCar:      false,
	},
	{
		ID:          "test_user_006",
		FirstName:   "Fiona",
		LastName:    "Gallagher",
		Email:       "test.fgallagher@charlotte.edu",
		HomeAddress: "1300 South Blvd, Charlotte, NC 28203",
		HasCar:      true,
	},
	{
		ID:                     "test_user_007",
		FirstName:              "George",
		LastName:               "Harris",
		Email:                  "test.gharris@charlotte.edu",
		HomeAddress:            "600 W Trade St, Charlotte, NC 28202",
		HasCar:                 true,
		GoogleCalendarSchedule: "https://calendar.google.com/calendar/embed?src=test.gharris%40charlotte.edu",
	},
	{
		ID:          "test_user_008",
		FirstName:   "Hannah",
		LastName:    "Lee",
		Email:       "test.hlee@charlotte.edu",
		HomeAddress: "2900 Eastway Dr, Charlotte, NC 28205",
		HasCar:      false,
	},
	{
		ID:          "test_user_009",
		FirstName:   "Isaac",
		LastName:    "Martin",
		Email:       "test.imartin@charlotte.edu",
		HomeAddress: "200 S Cedar St, Charlotte, NC 28202",
		HasCar:      true,
	},
	{
		ID:          "test_user_010",
		FirstName:   "Julia",
		LastName:    "Nguyen",
		Email:       "test.jnguyen@charlotte.edu",
		HomeAddress: "5100 Park Rd, Charlotte, NC 28209",
		HasCar:      false,
	},
	{
		ID:                     "test_user_011",
		FirstName:              "Kevin",
		LastName:               "Owens",
		Email:                  "test.kowens@charlotte.edu",
		HomeAddress:            "5400 Central Ave, Charlotte, NC 28205",
		HasCar:                 true,
		GoogleCalendarSchedule: "https://calendar.google.com/calendar/embed?src=test.kowens%40charlotte.edu",
	},
	{
		ID:          "test_user_012",
		FirstName:   "Laura",
		LastName:    "Patel",
		Email:       "test.lpatel@charlotte.edu",
		HomeAddress: "7700 Pineville-Matthews Rd, Charlotte, NC 28226",
		HasCar:      false,
	},
	{
		ID:          "test_user_013",
		FirstName:   "Michael",
		LastName:    "Quinn",
		Email:       "test.mquinn@charlotte.edu",
		HomeAddress: "2600 W Mallard Creek Church Rd, Charlotte, NC 28262",
		HasCar:      true,
	},
}

// testMessage is a message before it gets a real time. ago is how long before
// the script runs it was "sent", so conversations always look recent.
type testMessage struct {
	id         string
	senderID   string
	receiverID string
	content    string
	ago        time.Duration
}

// testMessages are riders without cars (002, 005, 008) asking drivers (001,
// 003, 004) for rides.
var testMessages = []testMessage{
	{"seed_msg_001", "test_user_002", "test_user_001", "Hey! Are you driving to campus Monday morning?", 26 * time.Hour},
	{"seed_msg_002", "test_user_001", "test_user_002", "Yeah, leaving around 8:15. Want a ride?", 25 * time.Hour},
	{"seed_msg_003", "test_user_002", "test_user_001", "That would be great, thanks! I'm on N Tryon.", 24 * time.Hour},
	{"seed_msg_004", "test_user_001", "test_user_002", "No problem, I'll text you when I'm close.", 23 * time.Hour},

	{"seed_msg_005", "test_user_005", "test_user_003", "Do you have room for one more on Wednesdays?", 5 * time.Hour},
	{"seed_msg_006", "test_user_003", "test_user_005", "Sure, my class is at 10 so I head out at 9:30.", 4 * time.Hour},

	{"seed_msg_007", "test_user_008", "test_user_004", "Hi Diana, any chance you're going home after 5 today?", 30 * time.Minute},
}

// testFriendships are pairs of test users who are friends. Saved both ways,
// like the backend does.
var testFriendships = [][2]string{
	{"test_user_001", "test_user_002"}, // Alice and Bob
	{"test_user_001", "test_user_003"}, // Alice and Charlie
	{"test_user_001", "test_user_004"}, // Alice and Diana
	{"test_user_003", "test_user_005"}, // Charlie and Evan
	{"test_user_004", "test_user_008"}, // Diana and Hannah, so they can keep messaging
	{"test_user_011", "test_user_012"}, // Kevin and Laura
}

// testFriendRequests are requests that haven't been answered yet, as
// {from, to}.
var testFriendRequests = [][2]string{
	{"test_user_005", "test_user_001"}, // Evan asked Alice
	{"test_user_008", "test_user_001"}, // Hannah asked Alice
	{"test_user_001", "test_user_007"}, // Alice asked George
}

// Group matches the Group type in backend/src/groups.go.
type Group struct {
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	OwnerID   string          `json:"ownerId"`
	CreatedAt time.Time       `json:"createdAt"`
	MemberIDs map[string]bool `json:"memberIds"`
	Schedule  *GroupSchedule  `json:"schedule,omitempty"`
}

// GroupSchedule matches the GroupSchedule type in backend/src/schedules.go.
type GroupSchedule struct {
	Days          []string `json:"days"`
	ArriveBy      string   `json:"arriveBy"`
	ArrivalDeck   string   `json:"arrivalDeck"`
	LeaveAt       string   `json:"leaveAt"`
	DepartureDeck string   `json:"departureDeck"`
	MaxMembers    int      `json:"maxMembers"`
	Listed        bool     `json:"listed"`
}

// testGroup is a group before it gets a real time, like testMessage.
type testGroup struct {
	id        string
	name      string
	ownerID   string
	memberIDs []string // includes the owner
	ago       time.Duration
	schedule  *GroupSchedule
}

// testGroups are the groups to seed. Every member besides the owner is one of
// the owner's friends, which the backend requires when adding people.
var testGroups = []testGroup{
	{"seed_group_001", "Monday Morning Commute", "test_user_001", []string{"test_user_001", "test_user_002"}, 48 * time.Hour,
		&GroupSchedule{[]string{"mon", "wed"}, "08:30", "Union Deck", "15:00", "Union Deck", 4, true}},
	{"seed_group_002", "Uptown Crew", "test_user_004", []string{"test_user_004", "test_user_001"}, 72 * time.Hour,
		&GroupSchedule{[]string{"tue", "thu"}, "09:30", "Cone Deck 1", "17:00", "Cone Deck 1", 4, true}},
	{"seed_group_003", "Early Birds", "test_user_007", []string{"test_user_007"}, 96 * time.Hour,
		&GroupSchedule{[]string{"mon", "wed", "fri"}, "07:45", "East Deck 1", "13:00", "East Deck 1", 4, true}},
	{"seed_group_004", "North Side Riders", "test_user_011", []string{"test_user_011", "test_user_012"}, 120 * time.Hour,
		&GroupSchedule{[]string{"tue", "thu"}, "10:00", "North Deck", "16:30", "North Deck", 3, true}},
}

// PreferenceSet matches the PreferenceSet type in backend/src/schedules.go.
type PreferenceSet struct {
	ID             string   `json:"id"`
	Days           []string `json:"days"`
	ArriveBy       string   `json:"arriveBy"`
	ArrivalDecks   []string `json:"arrivalDecks"`
	LeaveAt        string   `json:"leaveAt"`
	DepartureDecks []string `json:"departureDecks"`
}

// testPreferenceSets are everyone's campus schedules. Charlie doesn't get one,
// so he acts like a brand new user.
var testPreferenceSets = map[string][]PreferenceSet{
	"test_user_001": { // Alice
		{"seed_set_001", []string{"mon", "wed"}, "08:30", []string{"Union Deck"}, "15:00", []string{"Union Deck"}},
		{"seed_set_002", []string{"tue", "thu"}, "09:30", []string{"Cone Deck 1"}, "17:00", []string{"Cone Deck 1"}},
	},
	"test_user_002": { // Bob
		{"seed_set_003", []string{"mon", "wed"}, "08:30", []string{"Union Deck"}, "15:00", []string{"Union Deck"}},
		{"seed_set_004", []string{"tue", "thu"}, "09:30", []string{"Cone Deck 1", "Union Deck"}, "17:00", []string{"Cone Deck 1"}},
	},
	"test_user_004": { // Diana
		{"seed_set_005", []string{"tue", "thu"}, "09:30", []string{"Cone Deck 1"}, "17:00", []string{"Cone Deck 1"}},
	},
	"test_user_005": { // Evan
		{"seed_set_006", []string{"tue", "thu"}, "10:00", []string{"North Deck"}, "16:30", []string{"North Deck"}},
	},
	"test_user_007": { // George
		{"seed_set_007", []string{"mon", "wed", "fri"}, "07:45", []string{"East Deck 1"}, "13:00", []string{"East Deck 1"}},
	},
	"test_user_008": { // Hannah
		{"seed_set_008", []string{"mon", "wed"}, "08:15", []string{"Union Deck"}, "15:00", []string{"Union Deck"}},
	},
	"test_user_010": { // Julia
		{"seed_set_009", []string{"mon", "wed", "fri"}, "08:00", []string{"East Deck 1"}, "13:30", []string{"East Deck 1"}},
	},
	"test_user_011": { // Kevin
		{"seed_set_010", []string{"tue", "thu"}, "10:00", []string{"North Deck"}, "16:30", []string{"North Deck"}},
	},
	"test_user_012": { // Laura
		{"seed_set_011", []string{"tue", "thu"}, "10:00", []string{"North Deck"}, "16:30", []string{"North Deck"}},
	},
	"test_user_006": { // Fiona
		{"seed_set_012", []string{"mon", "wed", "fri"}, "09:00", []string{"Union Deck"}, "15:00", []string{"Union Deck"}},
	},
	"test_user_009": { // Isaac
		{"seed_set_013", []string{"tue", "thu"}, "10:00", []string{"North Deck", "Central Deck"}, "16:30", []string{"North Deck"}},
	},
	"test_user_013": { // Michael
		{"seed_set_014", []string{"mon", "wed", "fri"}, "07:45", []string{"East Deck 1"}, "13:00", []string{"East Deck 1"}},
	},
}

// testJoinRequests are {userID, groupID}.
var testJoinRequests = [][2]string{
	{"test_user_008", "seed_group_001"}, // Hannah asked to join Alice's Monday Morning Commute
	{"test_user_005", "seed_group_004"}, // Evan asked to join Kevin's North Side Riders
}

// testAddressShares are pairs who share addresses.
var testAddressShares = [][2]string{
	{"test_user_001", "test_user_002"}, // Alice and Bob
}

// testAddressOffers are {from, to}.
var testAddressOffers = [][2]string{
	{"test_user_004", "test_user_001"}, // Diana offered to Alice
}

// GroupMessage matches the GroupMessage type in backend/src/group_extras.go.
type GroupMessage struct {
	ID       string    `json:"id"`
	SenderID string    `json:"senderId"`
	Content  string    `json:"content"`
	SentAt   time.Time `json:"sentAt"`
}

// testGroupMessage is like testMessage, but for group chats.
type testGroupMessage struct {
	id       string
	groupID  string
	senderID string
	content  string
	ago      time.Duration
}

// testGroupMessages are the group chat messages to seed.
var testGroupMessages = []testGroupMessage{
	{"seed_gmsg_001", "seed_group_001", "test_user_001", "Morning! I'll pull up around 8:05 on Monday.", 20 * time.Hour},
	{"seed_gmsg_002", "seed_group_001", "test_user_002", "Perfect, I'll be outside.", 19 * time.Hour},
	{"seed_gmsg_003", "seed_group_002", "test_user_004", "Heads up, I'm running 10 minutes late tomorrow.", 2 * time.Hour},
}

// main runs the seeding and stops with the error if any of it fails.
func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

// run connects to Firebase and seeds everything: logins and profiles first,
// then messages, then friends and groups.
func run() error {
	ctx := context.Background()

	firebaseConfigFile := resolveFirebaseConfigFile()
	firebaseDBURL := os.Getenv("FIREBASE_DB_URL")
	if firebaseDBURL == "" {
		firebaseDBURL = defaultFirebaseDBURL
	}

	password := os.Getenv("SEED_PASSWORD")
	if password == "" {
		password = defaultTestPassword
	}
	if len(password) < 6 {
		return fmt.Errorf("SEED_PASSWORD must be at least 6 characters")
	}

	credBytes, err := os.ReadFile(firebaseConfigFile)
	if err != nil {
		return fmt.Errorf("failed to read service account file %s: %w", firebaseConfigFile, err)
	}

	// Same as the backend: only accept a service account file, not any kind of credential.
	opt := option.WithAuthCredentialsJSON(option.ServiceAccount, credBytes)
	conf := &firebase.Config{DatabaseURL: firebaseDBURL}
	app, err := firebase.NewApp(ctx, conf, opt)
	if err != nil {
		return fmt.Errorf("error initializing Firebase app: %w", err)
	}

	dbClient, err := app.Database(ctx)
	if err != nil {
		return fmt.Errorf("error initializing database client: %w", err)
	}

	authClient, err := app.Auth(ctx)
	if err != nil {
		return fmt.Errorf("error initializing auth client: %w", err)
	}

	for _, user := range testUsers {
		if err := seedLogin(ctx, authClient, user, password); err != nil {
			return err
		}

		ref := dbClient.NewRef("users").Child(user.ID)
		if err := ref.Set(ctx, user); err != nil {
			return fmt.Errorf("failed to save user %s: %w", user.ID, err)
		}
		fmt.Printf("Seeded user: %s %s (%s)\n", user.FirstName, user.LastName, user.Email)
	}

	if err := seedMessages(ctx, dbClient); err != nil {
		return err
	}

	if err := seedFriendsAndGroups(ctx, dbClient); err != nil {
		return err
	}

	fmt.Println()
	fmt.Printf("Seeded %d users, %d messages, %d friendships, %d friend requests and %d groups.\n",
		len(testUsers), len(testMessages), len(testFriendships), len(testFriendRequests), len(testGroups))
	fmt.Printf("Log in as any of them with their email and the password %q.\n", password)
	return nil
}

// seedLogin makes a Firebase login for the user with the same ID as their
// profile, so logging in as them loads their profile. If the login already
// exists it's reset to match.
func seedLogin(ctx context.Context, authClient *auth.Client, user User, password string) error {
	displayName := user.FirstName + " " + user.LastName

	_, err := authClient.GetUser(ctx, user.ID)
	if auth.IsUserNotFound(err) {
		newUser := (&auth.UserToCreate{}).
			UID(user.ID).
			Email(user.Email).
			Password(password).
			DisplayName(displayName)
		if _, err := authClient.CreateUser(ctx, newUser); err != nil {
			return fmt.Errorf("failed to create login for %s (%s): %w", user.ID, user.Email, err)
		}
		return nil
	}
	if err != nil {
		return fmt.Errorf("failed to look up login for %s: %w", user.ID, err)
	}

	update := (&auth.UserToUpdate{}).
		Email(user.Email).
		Password(password).
		DisplayName(displayName)
	if _, err := authClient.UpdateUser(ctx, user.ID, update); err != nil {
		return fmt.Errorf("failed to update login for %s (%s): %w", user.ID, user.Email, err)
	}
	return nil
}

// seedMessages saves the test conversations. Each message has a fixed ID, so
// running the script again replaces them instead of adding duplicates.
func seedMessages(ctx context.Context, dbClient *db.Client) error {
	now := time.Now().UTC()
	messagesRef := dbClient.NewRef("messages")

	for _, m := range testMessages {
		message := Message{
			ID:         m.id,
			SenderID:   m.senderID,
			ReceiverID: m.receiverID,
			Content:    m.content,
			SentAt:     now.Add(-m.ago),
		}
		if err := messagesRef.Child(message.ID).Set(ctx, message); err != nil {
			return fmt.Errorf("failed to save message %s: %w", message.ID, err)
		}
	}
	return nil
}

// seedFriendsAndGroups resets everything between the test users to what's
// listed above, so whatever people did while testing gets undone. Links to
// anyone who isn't a test user are left alone.
// It's all one update, so it either all saves or none of it does.
func seedFriendsAndGroups(ctx context.Context, dbClient *db.Client) error {
	now := time.Now().UTC()
	changes := make(map[string]interface{})

	// First clear everything between test users. nil deletes.
	for _, a := range testUsers {
		for _, b := range testUsers {
			if a.ID == b.ID {
				continue
			}
			changes["friends/"+a.ID+"/"+b.ID] = nil
			changes["friendRequests/"+a.ID+"/"+b.ID] = nil
			changes["sentFriendRequests/"+a.ID+"/"+b.ID] = nil
			changes["addressShares/"+a.ID+"/"+b.ID] = nil
			changes["addressShareRequests/"+a.ID+"/"+b.ID] = nil
			changes["sentAddressShareRequests/"+a.ID+"/"+b.ID] = nil
		}
		for _, g := range testGroups {
			changes["userGroups/"+a.ID+"/"+g.id] = nil
			changes["userJoinRequests/"+a.ID+"/"+g.id] = nil
			changes["groupJoinRequests/"+g.id+"/"+a.ID] = nil
		}
		// Their schedules get added back below.
		changes["preferenceSets/"+a.ID] = nil
	}

	// Then add back what's listed. These replace the nils above.
	for _, pair := range testFriendships {
		changes["friends/"+pair[0]+"/"+pair[1]] = true
		changes["friends/"+pair[1]+"/"+pair[0]] = true
	}
	for _, request := range testFriendRequests {
		from, to := request[0], request[1]
		changes["friendRequests/"+to+"/"+from] = true
		changes["sentFriendRequests/"+from+"/"+to] = true
	}
	for _, g := range testGroups {
		group := Group{
			ID:        g.id,
			Name:      g.name,
			OwnerID:   g.ownerID,
			CreatedAt: now.Add(-g.ago),
			MemberIDs: make(map[string]bool),
			Schedule:  g.schedule,
		}
		for _, memberID := range g.memberIDs {
			group.MemberIDs[memberID] = true
			changes["userGroups/"+memberID+"/"+g.id] = true
		}
		changes["groups/"+g.id] = group
	}

	for userID, sets := range testPreferenceSets {
		saved := make(map[string]PreferenceSet)
		for _, set := range sets {
			saved[set.ID] = set
		}
		changes["preferenceSets/"+userID] = saved
	}

	for _, request := range testJoinRequests {
		userID, groupID := request[0], request[1]
		changes["groupJoinRequests/"+groupID+"/"+userID] = true
		changes["userJoinRequests/"+userID+"/"+groupID] = true
	}
	for _, m := range testGroupMessages {
		changes["groupMessages/"+m.groupID+"/"+m.id] = GroupMessage{
			ID:       m.id,
			SenderID: m.senderID,
			Content:  m.content,
			SentAt:   now.Add(-m.ago),
		}
	}

	for _, pair := range testAddressShares {
		changes["addressShares/"+pair[0]+"/"+pair[1]] = true
		changes["addressShares/"+pair[1]+"/"+pair[0]] = true
	}
	for _, offer := range testAddressOffers {
		from, to := offer[0], offer[1]
		changes["addressShareRequests/"+to+"/"+from] = true
		changes["sentAddressShareRequests/"+from+"/"+to] = true
	}

	if err := dbClient.NewRef("/").Update(ctx, changes); err != nil {
		return fmt.Errorf("failed to save friends and groups: %w", err)
	}
	return nil
}

// resolveFirebaseConfigFile finds the service account file: from
// FIREBASE_SERVICE_ACCOUNT_FILE if it's set, otherwise by looking in the
// usual places so the script works from the project root or this folder.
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
