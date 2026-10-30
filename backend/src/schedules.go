package main

import (
	"errors"
	"fmt"
	"net/http"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/mux"
)

// Schedules for people (preference sets) and for groups. Preference sets live
// at preferenceSets/{userID}/{setID} instead of in the profile, since
// PUT /users/me replaces the whole profile. Times look like "08:30".

var weekdays = []string{"mon", "tue", "wed", "thu", "fri", "sat", "sun"}

var dayNames = map[string]string{
	"mon": "Monday",
	"tue": "Tuesday",
	"wed": "Wednesday",
	"thu": "Thursday",
	"fri": "Friday",
	"sat": "Saturday",
	"sun": "Sunday",
}

// Keep this the same as PARKING_DECKS in frontend/src/components/schedule.tsx.
var parkingDecks = []string{
	"Central Deck",
	"Cone Deck 1",
	"Cone Deck 2",
	"East Deck 1",
	"East Deck 2",
	"East Deck 3",
	"North Deck",
	"Snyder Deck",
	"South Village Deck",
	"Union Deck",
}

// Group size limits, driver included.
const (
	minGroupSize = 2
	maxGroupSize = 6
)

type PreferenceSet struct {
	ID             string   `json:"id"`
	Days           []string `json:"days"`
	ArriveBy       string   `json:"arriveBy"`
	ArrivalDecks   []string `json:"arrivalDecks"`
	LeaveAt        string   `json:"leaveAt"`
	DepartureDecks []string `json:"departureDecks"`
}

type GroupSchedule struct {
	Days          []string `json:"days"`
	ArriveBy      string   `json:"arriveBy"`
	ArrivalDeck   string   `json:"arrivalDeck"`
	LeaveAt       string   `json:"leaveAt"`
	DepartureDeck string   `json:"departureDeck"`
	MaxMembers    int      `json:"maxMembers"` // driver included
	Listed        bool     `json:"listed"`     // shows up on Find Ride
}

// --- Preference sets ---

func getMyPreferenceSetsHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := signedInSetup(w, r)
	if !ok {
		return
	}

	sets, err := loadPreferenceSets(userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load your schedule")
		return
	}
	writeJSON(w, http.StatusOK, sets)
}

func createPreferenceSetHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := signedInSetup(w, r)
	if !ok {
		return
	}

	var set PreferenceSet
	if err := decodeJSON(w, r, &set); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	set.ID = uuid.NewString()

	others, err := loadPreferenceSets(userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load your schedule")
		return
	}
	savePreferenceSet(w, userID, set, others, http.StatusCreated)
}

func updatePreferenceSetHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := signedInSetup(w, r)
	if !ok {
		return
	}

	setID := mux.Vars(r)["setID"]
	others, err := loadPreferenceSets(userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load your schedule")
		return
	}

	found := false
	for _, other := range others {
		if other.ID == setID {
			found = true
		}
	}
	if !found {
		writeError(w, http.StatusNotFound, "Schedule not found")
		return
	}

	var set PreferenceSet
	if err := decodeJSON(w, r, &set); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	set.ID = setID

	savePreferenceSet(w, userID, set, others, http.StatusOK)
}

func deletePreferenceSetHandler(w http.ResponseWriter, r *http.Request) {
	userID, ok := signedInSetup(w, r)
	if !ok {
		return
	}

	setID := mux.Vars(r)["setID"]
	if err := validateID(setID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	// nil deletes it.
	err := updatePaths(map[string]interface{}{"preferenceSets/" + userID + "/" + setID: nil})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to delete schedule")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// savePreferenceSet checks the set and makes sure its days aren't taken
// before saving.
func savePreferenceSet(w http.ResponseWriter, userID string, set PreferenceSet, others []PreferenceSet, status int) {
	if err := validatePreferenceSet(&set); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if day := findOverlappingDay(set, others); day != "" {
		writeError(w, http.StatusConflict, "You already have a schedule for "+dayNames[day]+". Each day can only be in one.")
		return
	}

	if err := db.NewRef("preferenceSets").Child(userID).Child(set.ID).Set(ctx, set); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to save schedule")
		return
	}
	writeJSON(w, status, set)
}

func loadPreferenceSets(userID string) ([]PreferenceSet, error) {
	var saved map[string]PreferenceSet
	if err := db.NewRef("preferenceSets").Child(userID).Get(ctx, &saved); err != nil {
		return nil, err
	}

	sets := []PreferenceSet{}
	for id, set := range saved {
		set.ID = id
		sets = append(sets, set)
	}
	sort.Slice(sets, func(i, j int) bool {
		return firstDay(sets[i].Days) < firstDay(sets[j].Days)
	})
	return sets, nil
}

func validatePreferenceSet(set *PreferenceSet) error {
	days := cleanDays(set.Days)
	if len(days) == 0 {
		return errors.New("Pick at least one day")
	}

	arriveBy, leaveAt, err := cleanTimes(set.ArriveBy, set.LeaveAt)
	if err != nil {
		return err
	}

	arrivalDecks := cleanDecks(set.ArrivalDecks)
	if len(arrivalDecks) == 0 {
		return errors.New("Pick at least one arrival deck from the list")
	}
	departureDecks := cleanDecks(set.DepartureDecks)
	if len(departureDecks) == 0 {
		return errors.New("Pick at least one departure deck from the list")
	}

	set.Days = days
	set.ArriveBy = arriveBy
	set.LeaveAt = leaveAt
	set.ArrivalDecks = arrivalDecks
	set.DepartureDecks = departureDecks
	return nil
}

// findOverlappingDay returns a day that's already in another set, or "".
// A set doesn't count against itself, so editing works.
func findOverlappingDay(set PreferenceSet, others []PreferenceSet) string {
	for _, other := range others {
		if other.ID == set.ID {
			continue
		}
		for _, day := range set.Days {
			if slices.Contains(other.Days, day) {
				return day
			}
		}
	}
	return ""
}

// --- Group schedules ---

func updateGroupScheduleHandler(w http.ResponseWriter, r *http.Request) {
	userID, group, ok := groupSetup(w, r)
	if !ok {
		return
	}
	if group.OwnerID != userID {
		writeError(w, http.StatusForbidden, "Only the group's owner can change its schedule")
		return
	}

	var schedule GroupSchedule
	if err := decodeJSON(w, r, &schedule); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := validateGroupSchedule(&schedule, len(group.MemberIDs)); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	if err := db.NewRef("groups").Child(group.ID).Child("schedule").Set(ctx, schedule); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to save schedule")
		return
	}

	group.Schedule = &schedule
	writeGroup(w, http.StatusOK, group)
}

func validateGroupSchedule(schedule *GroupSchedule, memberCount int) error {
	days := cleanDays(schedule.Days)
	if len(days) == 0 {
		return errors.New("Pick at least one day")
	}

	arriveBy, leaveAt, err := cleanTimes(schedule.ArriveBy, schedule.LeaveAt)
	if err != nil {
		return err
	}

	if !slices.Contains(parkingDecks, schedule.ArrivalDeck) {
		return errors.New("Pick an arrival deck from the list")
	}
	if !slices.Contains(parkingDecks, schedule.DepartureDeck) {
		return errors.New("Pick a departure deck from the list")
	}

	if schedule.MaxMembers < minGroupSize || schedule.MaxMembers > maxGroupSize {
		return errors.New("Group size has to be between 2 and 6 people")
	}
	if schedule.MaxMembers < memberCount {
		return errors.New("Group size can't be smaller than the number of people already in it")
	}

	schedule.Days = days
	schedule.ArriveBy = arriveBy
	schedule.LeaveAt = leaveAt
	return nil
}

// Groups without a schedule max out at maxGroupSize.
func isGroupFull(group Group) bool {
	if group.Schedule == nil {
		return len(group.MemberIDs) >= maxGroupSize
	}
	return len(group.MemberIDs) >= group.Schedule.MaxMembers
}

// --- Helpers ---

// cleanDays keeps real days only, in order, no repeats. cleanDecks does the
// same for decks.
func cleanDays(days []string) []string {
	cleaned := []string{}
	for _, day := range weekdays {
		if slices.Contains(days, day) {
			cleaned = append(cleaned, day)
		}
	}
	return cleaned
}

func cleanDecks(decks []string) []string {
	cleaned := []string{}
	for _, deck := range parkingDecks {
		if slices.Contains(decks, deck) {
			cleaned = append(cleaned, deck)
		}
	}
	return cleaned
}

// cleanTimes also turns "9:30" into "09:30".
func cleanTimes(arriveBy, leaveAt string) (string, string, error) {
	arrive, err := parseClock(arriveBy)
	if err != nil {
		return "", "", errors.New("arriveBy must be a time like 08:30")
	}
	leave, err := parseClock(leaveAt)
	if err != nil {
		return "", "", errors.New("leaveAt must be a time like 17:00")
	}
	if leave <= arrive {
		return "", "", errors.New("The leave time has to be after the arrival time")
	}
	return formatClock(arrive), formatClock(leave), nil
}

// parseClock turns "08:30" into 510 (minutes after midnight) so times are
// easy to compare. formatClock goes back the other way.
func parseClock(value string) (int, error) {
	parsed, err := time.Parse("15:04", strings.TrimSpace(value))
	if err != nil {
		return 0, err
	}
	return parsed.Hour()*60 + parsed.Minute(), nil
}

func formatClock(minutes int) string {
	return fmt.Sprintf("%02d:%02d", minutes/60, minutes%60)
}

// firstDay is for sorting sets. 0 is Monday.
func firstDay(days []string) int {
	if len(days) == 0 {
		return len(weekdays)
	}
	return slices.Index(weekdays, days[0])
}

// signedInSetup is like groupSetup in groups.go, but for endpoints without a
// group. It writes the error itself, so just return when ok is false.
func signedInSetup(w http.ResponseWriter, r *http.Request) (userID string, ok bool) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return "", false
	}

	userID, _, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return "", false
	}
	return userID, true
}
