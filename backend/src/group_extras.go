package main

import (
	"log"
	"math"
	"net/http"
	"os"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/mux"
)

// Group chat, pickup order (needs GOOGLE_MAPS_API_KEY), and address sharing.
//
// Addresses stay hidden until both people agree, except the driver (owner)
// always sees their riders' addresses for pickups. Sharing is saved like
// friend requests: addressShares, addressShareRequests and
// sentAddressShareRequests.

// campusAddress is where every pickup route ends.
const campusAddress = "9201 University City Blvd, Charlotte, NC 28223"

// What GET /address-shares says about each person.
const (
	addressStatusNone      = "none"
	addressStatusShared    = "shared"    // you both agreed
	addressStatusRequested = "requested" // you offered
	addressStatusIncoming  = "incoming"  // they offered
	addressStatusRider     = "rider"     // they ride in a group you drive
)

// GroupMessage is one message in a group chat.
type GroupMessage struct {
	ID       string    `json:"id"`
	SenderID string    `json:"senderId"`
	Content  string    `json:"content"`
	SentAt   time.Time `json:"sentAt"`
}

// RoutePlan is the pickup order for a group. Riders only get first names,
// never addresses.
type RoutePlan struct {
	Stops []RouteStop `json:"stops"`
	// Minutes is how long the whole drive to campus takes.
	Minutes int `json:"minutes"`
	// Map is only for the driver, since it shows where everyone lives. It's
	// left out for riders, and if Google didn't send what it needs.
	Map *RouteMap `json:"map,omitempty"`
}

// RouteStop is one rider to pick up.
type RouteStop struct {
	UserID    string `json:"userId"`
	FirstName string `json:"firstName"`
	// Location is where they get picked up. Only in the driver's map.
	Location *LatLng `json:"location,omitempty"`
}

// RouteMap is what the driver's app needs to draw the route.
type RouteMap struct {
	// Path is the road to drive, from the driver's home to campus.
	Path []LatLng `json:"path"`
	// Start is the driver's home.
	Start LatLng `json:"start"`
	// Campus is where the drive ends.
	Campus LatLng `json:"campus"`
}

// AddressShare is where you stand with one person on sharing addresses.
type AddressShare struct {
	Status string `json:"status"`
	// HomeAddress is only filled in if you're allowed to see it.
	HomeAddress string `json:"homeAddress,omitempty"`
}

// --- Group chat ---

// getGroupMessagesHandler returns group {groupID}'s chat, oldest first. Only
// members can see it.
func getGroupMessagesHandler(w http.ResponseWriter, r *http.Request) {
	_, group, ok := groupSetup(w, r)
	if !ok {
		return
	}

	var saved map[string]GroupMessage
	if err := db.NewRef("groupMessages").Child(group.ID).Get(ctx, &saved); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load messages")
		return
	}

	messages := []GroupMessage{}
	for _, message := range saved {
		messages = append(messages, message)
	}
	sort.Slice(messages, func(i, j int) bool {
		return messages[i].SentAt.Before(messages[j].SentAt)
	})
	writeJSON(w, http.StatusOK, messages)
}

// sendGroupMessageHandler sends a message to group {groupID}. Only members can
// send. Body: {"content": "..."}.
func sendGroupMessageHandler(w http.ResponseWriter, r *http.Request) {
	userID, group, ok := groupSetup(w, r)
	if !ok {
		return
	}

	var body struct {
		Content string `json:"content"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	content := strings.TrimSpace(body.Content)
	if content == "" {
		writeError(w, http.StatusBadRequest, "content is required")
		return
	}

	// The server fills these in so nobody can pretend to be someone else
	message := GroupMessage{
		ID:       uuid.NewString(),
		SenderID: userID,
		Content:  content,
		SentAt:   time.Now().UTC(),
	}
	if err := db.NewRef("groupMessages").Child(group.ID).Child(message.ID).Set(ctx, message); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to send message")
		return
	}
	live.send(memberIDList(group), LiveEvent{Type: liveEventGroupMessage, GroupID: group.ID, Message: message})

	// Everyone but the sender
	notifyLater(func() ([]string, PushNotification) {
		others := []string{}
		for memberID := range group.MemberIDs {
			if memberID != userID {
				others = append(others, memberID)
			}
		}
		return others, PushNotification{
			Title:  group.Name,
			Body:   firstNameOf(userID) + ": " + content,
			URL:    chatURL(group.ID, group.Name, true),
			ChatID: group.ID,
		}
	})

	writeJSON(w, http.StatusCreated, message)
}

// --- Pickup order ---

// getGroupRouteHandler gets the quickest order for the driver to pick
// everyone up in group {groupID}. Only members can see it, and only the driver
// (the owner) gets the map. It answers 503 without GOOGLE_MAPS_API_KEY.
func getGroupRouteHandler(w http.ResponseWriter, r *http.Request) {
	userID, group, ok := groupSetup(w, r)
	if !ok {
		return
	}

	if mapsAPIKey() == "" {
		writeError(w, http.StatusServiceUnavailable, "Pickup order isn't set up on this server yet. It needs GOOGLE_MAPS_API_KEY.")
		return
	}
	if group.Schedule == nil {
		writeError(w, http.StatusBadRequest, "Set the group's schedule first")
		return
	}

	driver, _, err := loadUser(group.OwnerID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load the driver")
		return
	}
	if !driver.HasCar || driver.HomeAddress == "" {
		writeError(w, http.StatusBadRequest, "This group needs a driver first. The owner drives, so they need a car on their profile.")
		return
	}

	riders := []User{}
	addresses := []string{}
	for memberID := range group.MemberIDs {
		if memberID == group.OwnerID {
			continue
		}
		rider, _, err := loadUser(memberID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load group members")
			return
		}
		rider.ID = memberID
		riders = append(riders, rider)
		addresses = append(addresses, rider.HomeAddress)
	}
	if len(riders) == 0 {
		writeJSON(w, http.StatusOK, RoutePlan{Stops: []RouteStop{}, Minutes: 0})
		return
	}

	route, err := FindFastestRoute(mapsAPIKey(), driver.HomeAddress, campusAddress, addresses)
	if err != nil {
		log.Printf("Google Maps couldn't plan group %s's route: %v", group.ID, err)
		writeError(w, http.StatusBadGateway, "Couldn't work out the pickup order. Please try again later.")
		return
	}

	// Maps gives back addresses in order, so match each one back to its rider.
	// picked is in case two riders live together.
	plan := RoutePlan{Stops: []RouteStop{}, Minutes: int(math.Round(route.Duration.Minutes()))}
	// The driver already sees every rider's address, so they can have the map.
	// route.Points is the driver's home, each stop, then campus.
	showMap := userID == group.OwnerID && len(route.Path) > 0 && len(route.Points) == len(route.Locations)+2
	picked := make(map[string]bool)
	for i, location := range route.Locations {
		for _, rider := range riders {
			if !picked[rider.ID] && rider.HomeAddress == location {
				picked[rider.ID] = true
				stop := RouteStop{UserID: rider.ID, FirstName: rider.FirstName}
				if showMap {
					stop.Location = &route.Points[i+1]
				}
				plan.Stops = append(plan.Stops, stop)
				break
			}
		}
	}
	if showMap {
		plan.Map = &RouteMap{
			Path:   route.Path,
			Start:  route.Points[0],
			Campus: route.Points[len(route.Points)-1],
		}
	}
	writeJSON(w, http.StatusOK, plan)
}

// mapsAPIKey is GOOGLE_MAPS_API_KEY, or "" if it isn't set.
func mapsAPIKey() string {
	return strings.TrimSpace(os.Getenv("GOOGLE_MAPS_API_KEY"))
}

// --- Address sharing ---

// getAddressSharesHandler answers a map by user ID of everyone the signed in
// person has offered to, been offered by, or shares with. The owner of a
// group also gets their riders' addresses.
func getAddressSharesHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := signedInSetup(w, r)
	if !ok {
		return
	}

	outgoingIDs, err := loadIDSet("sentAddressShareRequests/" + userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load shared addresses")
		return
	}
	incomingIDs, err := loadIDSet("addressShareRequests/" + userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load shared addresses")
		return
	}
	sharedIDs, err := loadIDSet("addressShares/" + userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load shared addresses")
		return
	}

	shares := make(map[string]AddressShare)
	for otherID := range outgoingIDs {
		shares[otherID] = AddressShare{Status: addressStatusRequested}
	}
	for otherID := range incomingIDs {
		shares[otherID] = AddressShare{Status: addressStatusIncoming}
	}
	for otherID := range sharedIDs {
		other, _, err := loadUser(otherID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load shared addresses")
			return
		}
		shares[otherID] = AddressShare{Status: addressStatusShared, HomeAddress: other.HomeAddress}
	}

	// The driver sees everyone in their group
	groupIDs, err := loadIDSet("userGroups/" + userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load shared addresses")
		return
	}
	for groupID := range groupIDs {
		group, exists, err := loadGroup(groupID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load shared addresses")
			return
		}
		if !exists || group.OwnerID != userID {
			continue
		}
		for memberID := range group.MemberIDs {
			if memberID == userID {
				continue
			}
			rider, _, err := loadUser(memberID)
			if err != nil {
				writeError(w, http.StatusInternalServerError, "Failed to load shared addresses")
				return
			}
			shares[memberID] = AddressShare{Status: addressStatusRider, HomeAddress: rider.HomeAddress}
		}
	}

	writeJSON(w, http.StatusOK, shares)
}

// offerAddressShareHandler offers to share addresses with {userID}, or says
// yes if they already offered. Only friends and group-mates.
func offerAddressShareHandler(w http.ResponseWriter, r *http.Request) {
	userID, otherID, ok := addressShareSetup(w, r)
	if !ok {
		return
	}

	allowed, err := canContact(userID, otherID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to check who you can share with")
		return
	}
	if !allowed {
		writeError(w, http.StatusForbidden, "You can only share addresses with friends and people in your groups")
		return
	}

	shared, err := sharesAddress(userID, otherID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load shared addresses")
		return
	}
	if shared {
		writeError(w, http.StatusConflict, "You already share addresses")
		return
	}

	incomingIDs, err := loadIDSet("addressShareRequests/" + userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load shared addresses")
		return
	}

	if !incomingIDs[otherID] {
		err = updatePaths(map[string]interface{}{
			"addressShareRequests/" + otherID + "/" + userID:     true,
			"sentAddressShareRequests/" + userID + "/" + otherID: true,
		})
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to offer to share addresses")
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"addressStatus": addressStatusRequested})
		return
	}

	// They already offered, so now you both agreed
	err = updatePaths(map[string]interface{}{
		"addressShares/" + userID + "/" + otherID:            true,
		"addressShares/" + otherID + "/" + userID:            true,
		"addressShareRequests/" + userID + "/" + otherID:     nil,
		"sentAddressShareRequests/" + otherID + "/" + userID: nil,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to share addresses")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"addressStatus": addressStatusShared})
}

// stopAddressShareHandler clears everything between you and {userID}, so it
// works for saying no, taking back your offer, or stopping.
func stopAddressShareHandler(w http.ResponseWriter, r *http.Request) {
	userID, otherID, ok := addressShareSetup(w, r)
	if !ok {
		return
	}

	err := updatePaths(map[string]interface{}{
		"addressShares/" + userID + "/" + otherID:            nil,
		"addressShares/" + otherID + "/" + userID:            nil,
		"addressShareRequests/" + userID + "/" + otherID:     nil,
		"sentAddressShareRequests/" + otherID + "/" + userID: nil,
		"addressShareRequests/" + otherID + "/" + userID:     nil,
		"sentAddressShareRequests/" + userID + "/" + otherID: nil,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to stop sharing addresses")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"addressStatus": addressStatusNone})
}

// addressShareSetup is like friendRequestSetup in friends.go.
func addressShareSetup(w http.ResponseWriter, r *http.Request) (userID string, otherID string, ok bool) {
	userID, ok = signedInSetup(w, r)
	if !ok {
		return "", "", false
	}

	otherID = mux.Vars(r)["userID"]
	if err := validateID(otherID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return "", "", false
	}
	if otherID == userID {
		writeError(w, http.StatusBadRequest, "You can't share an address with yourself")
		return "", "", false
	}
	return userID, otherID, true
}

// sharesAddress says if a and b both agreed to share addresses.
func sharesAddress(a, b string) (bool, error) {
	var shared bool
	err := db.NewRef("addressShares").Child(a).Child(b).Get(ctx, &shared)
	return shared, err
}
