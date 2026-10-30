package main

import (
	"errors"
	"net/http"
	"sort"
	"strings"

	"github.com/gorilla/mux"
)

// Friends work like most apps: you send a request, they accept, and then
// you're on each other's lists. Everything is saved as lists of user IDs in
// the database:
//
//	friends/{a}/{b}: true              a and b are friends (saved both ways)
//	friendRequests/{to}/{from}: true   requests someone has received
//	sentFriendRequests/{from}/{to}: true  the same requests, from the sender's side
//
// Requests are saved twice so both people can load theirs without reading
// everyone's. Changes that touch more than one list go through updatePaths so
// they all happen together or not at all.

// Friend statuses, from the signed in person's point of view.
const (
	friendStatusNone      = "none"      // nothing between you
	friendStatusFriends   = "friends"   // you're friends
	friendStatusRequested = "requested" // you sent them a request
	friendStatusIncoming  = "incoming"  // they sent you a request
)

// maxSearchResults is the most people one search returns.
const maxSearchResults = 20

// PublicUser is what other people can see about someone. No home address.
type PublicUser struct {
	ID        string `json:"id"`
	FirstName string `json:"firstName"`
	LastName  string `json:"lastName"`
	Email     string `json:"email"`
	HasCar    bool   `json:"hasCar"`
}

// SearchResult is one person from searchUsersHandler, with where the signed in
// person stands with them.
type SearchResult struct {
	PublicUser
	FriendStatus string `json:"friendStatus"`
}

// FriendsResponse is what getFriendsHandler sends. Each list is sorted by name.
type FriendsResponse struct {
	Friends  []PublicUser `json:"friends"`
	Incoming []PublicUser `json:"incoming"` // requests to you
	Outgoing []PublicUser `json:"outgoing"` // requests you sent
}

// friendLists is everything about one person's friends, loaded together.
type friendLists struct {
	friends  map[string]bool
	incoming map[string]bool
	outgoing map[string]bool
}

// statusWith returns one of the friendStatus constants for otherID.
func (lists friendLists) statusWith(otherID string) string {
	switch {
	case lists.friends[otherID]:
		return friendStatusFriends
	case lists.outgoing[otherID]:
		return friendStatusRequested
	case lists.incoming[otherID]:
		return friendStatusIncoming
	default:
		return friendStatusNone
	}
}

// searchUsersHandler finds people by name or email for the Friends tab, with
// ?q=. Matches anywhere in the name or email and ignores capitals.
func searchUsersHandler(w http.ResponseWriter, r *http.Request) {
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

	query := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("q")))
	if len(query) < 2 {
		writeError(w, http.StatusBadRequest, "Search needs at least 2 characters")
		return
	}

	var users map[string]User
	if err := db.NewRef("users").Get(ctx, &users); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load users")
		return
	}

	lists, err := loadFriendLists(userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load friends")
		return
	}

	results := make([]SearchResult, 0)
	for id, user := range users {
		if id == userID {
			continue
		}

		name := strings.ToLower(user.FirstName + " " + user.LastName)
		if !strings.Contains(name, query) && !strings.Contains(strings.ToLower(user.Email), query) {
			continue
		}

		results = append(results, SearchResult{
			PublicUser:   toPublicUser(id, user),
			FriendStatus: lists.statusWith(id),
		})
	}

	sort.Slice(results, func(i, j int) bool {
		return fullName(results[i].PublicUser) < fullName(results[j].PublicUser)
	})
	if len(results) > maxSearchResults {
		results = results[:maxSearchResults]
	}

	writeJSON(w, http.StatusOK, results)
}

// getFriendsHandler returns your friends and your requests both ways.
func getFriendsHandler(w http.ResponseWriter, r *http.Request) {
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

	lists, err := loadFriendLists(userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load friends")
		return
	}

	var response FriendsResponse
	for _, part := range []struct {
		ids  map[string]bool
		into *[]PublicUser
	}{
		{lists.friends, &response.Friends},
		{lists.incoming, &response.Incoming},
		{lists.outgoing, &response.Outgoing},
	} {
		people, err := loadPublicUsers(part.ids)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load users")
			return
		}
		*part.into = people
	}

	writeJSON(w, http.StatusOK, response)
}

// sendFriendRequestHandler sends a friend request to {userID}. If they had
// already sent you one, you just become friends.
func sendFriendRequestHandler(w http.ResponseWriter, r *http.Request) {
	userID, otherID, ok := friendRequestSetup(w, r)
	if !ok {
		return
	}

	if _, exists, err := loadUser(otherID); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load user")
		return
	} else if !exists {
		writeError(w, http.StatusNotFound, "User not found")
		return
	}

	lists, err := loadFriendLists(userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load friends")
		return
	}

	switch lists.statusWith(otherID) {
	case friendStatusFriends:
		writeError(w, http.StatusConflict, "You're already friends")
		return
	case friendStatusRequested:
		writeError(w, http.StatusConflict, "You already sent them a request")
		return
	case friendStatusIncoming:
		if err := makeFriends(userID, otherID); err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to add friend")
			return
		}
		notifyFriendAccepted(userID, otherID)
		writeJSON(w, http.StatusOK, map[string]string{"friendStatus": friendStatusFriends})
		return
	}

	err = updatePaths(map[string]interface{}{
		"friendRequests/" + otherID + "/" + userID:     true,
		"sentFriendRequests/" + userID + "/" + otherID: true,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to send friend request")
		return
	}

	notifyLater(func() ([]string, PushNotification) {
		return []string{otherID}, PushNotification{
			Title: "Friend request",
			Body:  firstNameOf(userID) + " sent you a friend request.",
			URL:   "/friends",
		}
	})

	writeJSON(w, http.StatusOK, map[string]string{"friendStatus": friendStatusRequested})
}

// acceptFriendRequestHandler accepts the request {userID} sent you.
func acceptFriendRequestHandler(w http.ResponseWriter, r *http.Request) {
	userID, otherID, ok := friendRequestSetup(w, r)
	if !ok {
		return
	}

	lists, err := loadFriendLists(userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load friends")
		return
	}
	if !lists.incoming[otherID] {
		writeError(w, http.StatusNotFound, "No friend request from that user")
		return
	}

	if err := makeFriends(userID, otherID); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to accept friend request")
		return
	}

	notifyFriendAccepted(userID, otherID)
	writeJSON(w, http.StatusOK, map[string]string{"friendStatus": friendStatusFriends})
}

// notifyFriendAccepted tells requesterID that userID said yes to their friend request.
func notifyFriendAccepted(userID, requesterID string) {
	notifyLater(func() ([]string, PushNotification) {
		return []string{requesterID}, PushNotification{
			Title: "New friend",
			Body:  firstNameOf(userID) + " accepted your friend request.",
			URL:   "/friends",
		}
	})
}

// deleteFriendRequestHandler declines a request from {userID} or cancels one
// you sent them. Whichever exists gets removed.
func deleteFriendRequestHandler(w http.ResponseWriter, r *http.Request) {
	userID, otherID, ok := friendRequestSetup(w, r)
	if !ok {
		return
	}

	err := updatePaths(map[string]interface{}{
		// Declining their request.
		"friendRequests/" + userID + "/" + otherID:     nil,
		"sentFriendRequests/" + otherID + "/" + userID: nil,
		// Cancelling yours.
		"friendRequests/" + otherID + "/" + userID:     nil,
		"sentFriendRequests/" + userID + "/" + otherID: nil,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to remove friend request")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{"friendStatus": friendStatusNone})
}

// removeFriendHandler takes {userID} off your friends list and you off
// theirs. It doesn't remove anyone from groups.
func removeFriendHandler(w http.ResponseWriter, r *http.Request) {
	userID, otherID, ok := friendRequestSetup(w, r)
	if !ok {
		return
	}

	err := updatePaths(map[string]interface{}{
		"friends/" + userID + "/" + otherID: nil,
		"friends/" + otherID + "/" + userID: nil,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to remove friend")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{"friendStatus": friendStatusNone})
}

// friendRequestSetup does the checks every friend endpoint with {userID}
// starts with. It writes the error response itself, so callers just return
// when ok is false.
func friendRequestSetup(w http.ResponseWriter, r *http.Request) (userID string, otherID string, ok bool) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return "", "", false
	}

	// Must be signed in. This also tells us who's asking (see auth.go).
	userID, _, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return "", "", false
	}

	otherID = mux.Vars(r)["userID"]
	if err := validateID(otherID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return "", "", false
	}
	if otherID == userID {
		writeError(w, http.StatusBadRequest, "You can't friend yourself")
		return "", "", false
	}

	return userID, otherID, true
}

// makeFriends saves a and b as friends and clears any requests between them.
func makeFriends(a, b string) error {
	return updatePaths(map[string]interface{}{
		"friends/" + a + "/" + b:            true,
		"friends/" + b + "/" + a:            true,
		"friendRequests/" + a + "/" + b:     nil,
		"friendRequests/" + b + "/" + a:     nil,
		"sentFriendRequests/" + a + "/" + b: nil,
		"sentFriendRequests/" + b + "/" + a: nil,
	})
}

// loadFriendLists reads userID's friends and requests both ways.
func loadFriendLists(userID string) (friendLists, error) {
	var lists friendLists
	var err error
	if lists.friends, err = loadIDSet("friends/" + userID); err != nil {
		return lists, err
	}
	if lists.incoming, err = loadIDSet("friendRequests/" + userID); err != nil {
		return lists, err
	}
	if lists.outgoing, err = loadIDSet("sentFriendRequests/" + userID); err != nil {
		return lists, err
	}
	return lists, nil
}

// areFriends reports whether a and b are friends.
func areFriends(a, b string) (bool, error) {
	var isFriend bool
	if err := db.NewRef("friends").Child(a).Child(b).Get(ctx, &isFriend); err != nil {
		return false, err
	}
	return isFriend, nil
}

// canContact keeps strangers from messaging people. You have to be friends or
// in a group together.
func canContact(a, b string) (bool, error) {
	isFriend, err := areFriends(a, b)
	if err != nil {
		return false, err
	}
	if isFriend {
		return true, nil
	}
	return shareGroup(a, b)
}

// shareGroup says if a and b are in at least one group together.
func shareGroup(a, b string) (bool, error) {
	groupsA, err := loadIDSet("userGroups/" + a)
	if err != nil {
		return false, err
	}
	groupsB, err := loadIDSet("userGroups/" + b)
	if err != nil {
		return false, err
	}

	for groupID := range groupsA {
		if groupsB[groupID] {
			return true, nil
		}
	}
	return false, nil
}

// loadIDSet reads a list of IDs saved as {id: true}. Missing means empty.
func loadIDSet(path string) (map[string]bool, error) {
	var ids map[string]bool
	if err := db.NewRef(path).Get(ctx, &ids); err != nil {
		return nil, err
	}
	if ids == nil {
		ids = make(map[string]bool)
	}
	return ids, nil
}

// loadUser reads one profile. exists is false if they haven't made one.
func loadUser(id string) (user User, exists bool, err error) {
	if err := db.NewRef("users").Child(id).Get(ctx, &user); err != nil {
		return User{}, false, err
	}
	exists = user.ID != "" || user.FirstName != "" || user.LastName != ""
	return user, exists, nil
}

// loadPublicUsers loads everyone in ids, sorted by name. People without a
// profile are left out.
func loadPublicUsers(ids map[string]bool) ([]PublicUser, error) {
	people := make([]PublicUser, 0, len(ids))
	for id := range ids {
		user, exists, err := loadUser(id)
		if err != nil {
			return nil, err
		}
		if exists {
			people = append(people, toPublicUser(id, user))
		}
	}

	sort.Slice(people, func(i, j int) bool {
		return fullName(people[i]) < fullName(people[j])
	})
	return people, nil
}

// toPublicUser keeps only what other people can see. id is passed separately
// because older profiles don't always have their ID saved inside them.
func toPublicUser(id string, user User) PublicUser {
	return PublicUser{
		ID:        id,
		FirstName: user.FirstName,
		LastName:  user.LastName,
		Email:     user.Email,
		HasCar:    user.HasCar,
	}
}

// fullName is the lowercase "first last" name, for sorting.
func fullName(user PublicUser) string {
	return strings.ToLower(user.FirstName + " " + user.LastName)
}

// updatePaths writes several places in the database in one go, so either all
// of them change or none do. A nil value deletes that path.
func updatePaths(changes map[string]interface{}) error {
	return db.NewRef("/").Update(ctx, changes)
}

// validateID checks an ID from the URL is safe to use as a database key.
// Firebase keys can't contain . $ # [ ] or /.
func validateID(id string) error {
	if strings.TrimSpace(id) == "" {
		return errors.New("user ID is required")
	}
	if strings.ContainsAny(id, ".$#[]/") {
		return errors.New("invalid ID")
	}
	return nil
}
