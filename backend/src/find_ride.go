package main

import (
	"errors"
	"log"
	"math"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"

	"github.com/gorilla/mux"
)

// Find Ride shows groups whose schedule fits yours. Requests to join are saved
// both ways like friend requests: groupJoinRequests/{groupID}/{userID} and
// userJoinRequests/{userID}/{groupID}.

// How close a group's times have to be to yours on Find Ride, in minutes.
const (
	defaultLeewayMinutes = 30
	maxLeewayMinutes     = 120
)

// maxDetourChecks is how many matches get a detour. Google Maps costs money
// per check, so only the top few.
const maxDetourChecks = 10

// detourStepMinutes is what detours get rounded up to. Exact times could give
// away where the driver lives.
const detourStepMinutes = 10

// GroupMatch is one group on Find Ride. Members' names are left out until
// they let you in.
type GroupMatch struct {
	ID          string        `json:"id"`
	Name        string        `json:"name"`
	Schedule    GroupSchedule `json:"schedule"`
	MemberCount int           `json:"memberCount"`
	// HasDriver means the owner has a car.
	HasDriver    bool     `json:"hasDriver"`
	MatchingDays []string `json:"matchingDays"`
	DecksMatch   bool     `json:"decksMatch"`
	// MinutesOff is how far off your times are on matching days, added up.
	MinutesOff int  `json:"minutesOff"`
	Requested  bool `json:"requested"`
	// DetourMinutes is how far out of the way the driver would go. It's left
	// out without a Maps key.
	DetourMinutes int `json:"detourMinutes,omitempty"`
	// DriverHome is only for addDetours. "-" means it's never sent to the app.
	DriverHome string `json:"-"`
}

// FindRideResponse is what GET /groups/matches answers.
type FindRideResponse struct {
	// HasSchedule is false if you haven't made a preference set yet.
	HasSchedule bool         `json:"hasSchedule"`
	Matches     []GroupMatch `json:"matches"`
}

// --- Find Ride ---

// findRideHandler lists listed groups that fit the signed in person's
// schedule, best first. Groups they asked to join always show so they can
// cancel. ?leeway= is in minutes.
func findRideHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := signedInSetup(w, r)
	if !ok {
		return
	}

	leeway, err := parseLeeway(r.URL.Query().Get("leeway"))
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	sets, err := loadPreferenceSets(userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load your schedule")
		return
	}
	if len(sets) == 0 {
		writeJSON(w, http.StatusOK, FindRideResponse{HasSchedule: false, Matches: []GroupMatch{}})
		return
	}

	var groups map[string]Group
	if err := db.NewRef("groups").Get(ctx, &groups); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load groups")
		return
	}
	requested, err := loadIDSet("userJoinRequests/" + userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load your requests")
		return
	}

	matches := []GroupMatch{}
	for groupID, group := range groups {
		if group.Schedule == nil || group.MemberIDs[userID] {
			continue
		}

		match := compareSchedule(*group.Schedule, sets, leeway)

		if !requested[groupID] {
			if !group.Schedule.Listed || isGroupFull(group) || len(match.MatchingDays) == 0 {
				continue
			}
		}

		owner, _, err := loadUser(group.OwnerID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load groups")
			return
		}

		match.ID = groupID
		match.Name = group.Name
		match.Schedule = *group.Schedule
		match.MemberCount = len(group.MemberIDs)
		match.HasDriver = owner.HasCar
		match.Requested = requested[groupID]
		if owner.HasCar {
			match.DriverHome = owner.HomeAddress
		}
		matches = append(matches, match)
	}

	sortMatches(matches)

	if mapsAPIKey() != "" && len(matches) > 0 {
		me, _, err := loadUser(userID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load your profile")
			return
		}
		addDetours(matches, me.HomeAddress)
	}

	writeJSON(w, http.StatusOK, FindRideResponse{HasSchedule: true, Matches: matches})
}

// compareSchedule checks a group's schedule against your sets. A day matches
// if both times are within leeway minutes of yours. Decks don't decide a
// match, they just make it a better one.
func compareSchedule(schedule GroupSchedule, sets []PreferenceSet, leeway int) GroupMatch {
	match := GroupMatch{MatchingDays: []string{}}

	// Times were checked when they were saved, so skip the errors.
	groupArrive, _ := parseClock(schedule.ArriveBy)
	groupLeave, _ := parseClock(schedule.LeaveAt)

	decksMatch := true
	for _, day := range schedule.Days {
		set, found := setForDay(sets, day)
		if !found {
			continue
		}

		arrive, _ := parseClock(set.ArriveBy)
		leave, _ := parseClock(set.LeaveAt)
		arriveOff := absInt(groupArrive - arrive)
		leaveOff := absInt(groupLeave - leave)
		if arriveOff > leeway || leaveOff > leeway {
			continue
		}

		match.MatchingDays = append(match.MatchingDays, day)
		match.MinutesOff += arriveOff + leaveOff
		if !slices.Contains(set.ArrivalDecks, schedule.ArrivalDeck) || !slices.Contains(set.DepartureDecks, schedule.DepartureDeck) {
			decksMatch = false
		}
	}

	match.DecksMatch = decksMatch && len(match.MatchingDays) > 0
	return match
}

// setForDay finds which of your sets has day in it.
func setForDay(sets []PreferenceSet, day string) (PreferenceSet, bool) {
	for _, set := range sets {
		if slices.Contains(set.Days, day) {
			return set, true
		}
	}
	return PreferenceSet{}, false
}

// sortMatches puts groups you asked to join first, then the most matching
// days, then matching decks, then the closest times.
func sortMatches(matches []GroupMatch) {
	sort.Slice(matches, func(i, j int) bool {
		a := matches[i]
		b := matches[j]
		if a.Requested != b.Requested {
			return a.Requested
		}
		if len(a.MatchingDays) != len(b.MatchingDays) {
			return len(a.MatchingDays) > len(b.MatchingDays)
		}
		if a.DecksMatch != b.DecksMatch {
			return a.DecksMatch
		}
		if a.MinutesOff != b.MinutesOff {
			return a.MinutesOff < b.MinutesOff
		}
		return strings.ToLower(a.Name) < strings.ToLower(b.Name)
	})
}

// addDetours asks Google Maps how far out of the way each driver would go.
func addDetours(matches []GroupMatch, riderHome string) {
	if riderHome == "" {
		return
	}

	for i := range matches {
		if i >= maxDetourChecks {
			return
		}
		if matches[i].DriverHome == "" {
			continue
		}

		results, err := FindPeopleNearUser(mapsAPIKey(), matches[i].DriverHome, campusAddress, []string{riderHome}, 0)
		if err != nil || len(results) == 0 || !results[0].Found {
			log.Printf("Couldn't work out the detour for group %s: %v", matches[i].ID, err)
			continue
		}
		matches[i].DetourMinutes = roundUpDetour(results[0].DetourMinutes)
	}
}

// roundUpDetour rounds up to the next detourStepMinutes, so 3.2 becomes 10
// and 12 becomes 20.
func roundUpDetour(minutes float64) int {
	steps := int(math.Ceil(minutes / detourStepMinutes))
	if steps < 1 {
		steps = 1
	}
	return steps * detourStepMinutes
}

// parseLeeway reads ?leeway=, using the default if it's missing.
func parseLeeway(value string) (int, error) {
	if value == "" {
		return defaultLeewayMinutes, nil
	}

	leeway, err := strconv.Atoi(value)
	if err != nil || leeway < 0 || leeway > maxLeewayMinutes {
		return 0, errors.New("leeway must be a number of minutes from 0 to 120")
	}
	return leeway, nil
}

// absInt is math.Abs for ints.
func absInt(n int) int {
	if n < 0 {
		return -n
	}
	return n
}

// --- Asking to join ---

// askToJoinGroupHandler asks to join group {groupID}. Anyone signed in can
// ask, as long as the group is listed on Find Ride and isn't full.
func askToJoinGroupHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := signedInSetup(w, r)
	if !ok {
		return
	}

	groupID := mux.Vars(r)["groupID"]
	if err := validateID(groupID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	group, exists, err := loadGroup(groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load group")
		return
	}
	// Groups hidden from Find Ride act like they don't exist
	if !exists || group.Schedule == nil || !group.Schedule.Listed {
		writeError(w, http.StatusNotFound, "Group not found")
		return
	}
	if group.MemberIDs[userID] {
		writeError(w, http.StatusConflict, "You're already in this group")
		return
	}
	if isGroupFull(group) {
		writeError(w, http.StatusConflict, "This group is full")
		return
	}

	err = updatePaths(map[string]interface{}{
		"groupJoinRequests/" + groupID + "/" + userID: true,
		"userJoinRequests/" + userID + "/" + groupID:  true,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to ask to join")
		return
	}

	notifyLater(func() ([]string, PushNotification) {
		return []string{group.OwnerID}, PushNotification{
			Title: group.Name,
			Body:  firstNameOf(userID) + " asked to join your group.",
			URL:   "/group/" + group.ID,
		}
	})

	writeJSON(w, http.StatusOK, map[string]bool{"requested": true})
}

// getJoinRequestsHandler lists who asked to join group {groupID}. Owner only.
func getJoinRequestsHandler(w http.ResponseWriter, r *http.Request) {
	userID, group, ok := groupSetup(w, r)
	if !ok {
		return
	}
	if group.OwnerID != userID {
		writeError(w, http.StatusForbidden, "Only the group's owner can see requests to join")
		return
	}

	requesterIDs, err := loadIDSet("groupJoinRequests/" + group.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load requests")
		return
	}
	people, err := loadPublicUsers(requesterIDs)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load users")
		return
	}
	writeJSON(w, http.StatusOK, people)
}

// acceptJoinRequestHandler lets {userID} into group {groupID}. Owner only.
func acceptJoinRequestHandler(w http.ResponseWriter, r *http.Request) {
	userID, group, ok := groupSetup(w, r)
	if !ok {
		return
	}
	if group.OwnerID != userID {
		writeError(w, http.StatusForbidden, "Only the group's owner can let people in")
		return
	}

	requesterID := mux.Vars(r)["userID"]
	requesterIDs, err := loadIDSet("groupJoinRequests/" + group.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load requests")
		return
	}
	if !requesterIDs[requesterID] {
		writeError(w, http.StatusNotFound, "They haven't asked to join")
		return
	}
	if isGroupFull(group) {
		writeError(w, http.StatusConflict, "This group is full. Make it bigger in its schedule first.")
		return
	}

	err = updatePaths(map[string]interface{}{
		"groups/" + group.ID + "/memberIds/" + requesterID:  true,
		"userGroups/" + requesterID + "/" + group.ID:        true,
		"groupJoinRequests/" + group.ID + "/" + requesterID: nil,
		"userJoinRequests/" + requesterID + "/" + group.ID:  nil,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to add to group")
		return
	}

	notifyLater(func() ([]string, PushNotification) {
		return []string{requesterID}, PushNotification{
			Title: group.Name,
			Body:  "You're in! " + firstNameOf(userID) + " let you into the group.",
			URL:   "/group/" + group.ID,
		}
	})

	group.MemberIDs[requesterID] = true
	writeGroup(w, http.StatusOK, group)
}

// deleteJoinRequestHandler removes {userID}'s request to join group
// {groupID}. The owner can say no, or you can cancel your own. It answers 204
// No Content.
func deleteJoinRequestHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := signedInSetup(w, r)
	if !ok {
		return
	}

	groupID := mux.Vars(r)["groupID"]
	requesterID := mux.Vars(r)["userID"]
	if err := validateID(groupID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := validateID(requesterID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	if requesterID != userID {
		group, exists, err := loadGroup(groupID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load group")
			return
		}
		if !exists || group.OwnerID != userID {
			writeError(w, http.StatusForbidden, "Only the group's owner can turn down requests")
			return
		}
	}

	err := updatePaths(map[string]interface{}{
		"groupJoinRequests/" + groupID + "/" + requesterID: nil,
		"userJoinRequests/" + requesterID + "/" + groupID:  nil,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to remove request")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
