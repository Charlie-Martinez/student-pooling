package main

import (
	"errors"
	"net/http"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/gorilla/mux"
)

// A carpool group: a name, an owner (whoever made it, usually the driver,
// until they give it to someone else), and its members. Only the owner can
// add or remove people, give the group away, or delete it. Everyone else can
// leave. Saved in the database as:
//
//	groups/{groupID}               the group itself
//	userGroups/{userID}/{groupID}  true for every group someone is in
//
// userGroups lets someone load their groups without reading every group.
//
// Schedules, Find Ride and group chat are in schedules.go, find_ride.go and
// group_extras.go.

// maxGroupNameLength is the longest a group name can be.
const maxGroupNameLength = 60

// Group is how a group is saved in the database.
type Group struct {
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	OwnerID   string          `json:"ownerId"`
	CreatedAt time.Time       `json:"createdAt"`
	MemberIDs map[string]bool `json:"memberIds"`
	// Schedule is nil until the owner sets one.
	Schedule *GroupSchedule `json:"schedule,omitempty"`
}

// GroupResponse is a group as the app gets it, with members' names filled in.
type GroupResponse struct {
	ID        string       `json:"id"`
	Name      string       `json:"name"`
	OwnerID   string       `json:"ownerId"`
	CreatedAt time.Time    `json:"createdAt"`
	Members   []PublicUser `json:"members"`
	// Schedule is left out until the owner sets one.
	Schedule *GroupSchedule `json:"schedule,omitempty"`
}

// getMyGroupsHandler lists every group the signed in person is in, newest first.
func getMyGroupsHandler(w http.ResponseWriter, r *http.Request) {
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

	groupIDs, err := loadIDSet("userGroups/" + userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load groups")
		return
	}

	groups := make([]GroupResponse, 0, len(groupIDs))
	for groupID := range groupIDs {
		group, exists, err := loadGroup(groupID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load groups")
			return
		}
		if !exists {
			continue
		}

		response, err := toGroupResponse(group)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "Failed to load group members")
			return
		}
		groups = append(groups, response)
	}

	sort.Slice(groups, func(i, j int) bool {
		return groups[i].CreatedAt.After(groups[j].CreatedAt)
	})

	writeJSON(w, http.StatusOK, groups)
}

// createGroupHandler makes a new group with the signed in person as its owner
// and only member. Body: {"name": "..."}.
func createGroupHandler(w http.ResponseWriter, r *http.Request) {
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

	var body struct {
		Name string `json:"name"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	name, err := validateGroupName(body.Name)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	group := Group{
		ID:        uuid.NewString(),
		Name:      name,
		OwnerID:   userID,
		CreatedAt: time.Now().UTC(),
		MemberIDs: map[string]bool{userID: true},
	}

	err = updatePaths(map[string]interface{}{
		"groups/" + group.ID:                    group,
		"userGroups/" + userID + "/" + group.ID: true,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to create group")
		return
	}

	writeGroup(w, http.StatusCreated, group)
}

// getGroupHandler returns group {groupID}. Only its members can see it.
func getGroupHandler(w http.ResponseWriter, r *http.Request) {
	_, group, ok := groupSetup(w, r)
	if !ok {
		return
	}

	writeGroup(w, http.StatusOK, group)
}

// addGroupMemberHandler adds someone to group {groupID}. Only the group's
// owner can add people, and only their friends, and not past the group size
// in its schedule. Body: {"userId": "..."}.
func addGroupMemberHandler(w http.ResponseWriter, r *http.Request) {
	userID, group, ok := groupSetup(w, r)
	if !ok {
		return
	}
	if group.OwnerID != userID {
		writeError(w, http.StatusForbidden, "Only the group's owner can add people")
		return
	}

	newMemberID, ok := decodeUserIDBody(w, r)
	if !ok {
		return
	}
	if group.MemberIDs[newMemberID] {
		writeError(w, http.StatusConflict, "They're already in this group")
		return
	}

	isFriend, err := areFriends(userID, newMemberID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load friends")
		return
	}
	if !isFriend {
		writeError(w, http.StatusForbidden, "You can only add friends to a group")
		return
	}
	if isGroupFull(group) {
		writeError(w, http.StatusConflict, "This group is full. Make it bigger in its schedule first.")
		return
	}

	err = updatePaths(map[string]interface{}{
		"groups/" + group.ID + "/memberIds/" + newMemberID: true,
		"userGroups/" + newMemberID + "/" + group.ID:       true,
		// If they asked to join on Find Ride, clear that too.
		"groupJoinRequests/" + group.ID + "/" + newMemberID: nil,
		"userJoinRequests/" + newMemberID + "/" + group.ID:  nil,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to add to group")
		return
	}

	group.MemberIDs[newMemberID] = true
	writeGroup(w, http.StatusOK, group)
}

// removeGroupMemberHandler takes {userID} out of group {groupID}. Only the
// owner can do this, and they can't remove themselves (see leaveGroupHandler).
func removeGroupMemberHandler(w http.ResponseWriter, r *http.Request) {
	userID, group, ok := groupSetup(w, r)
	if !ok {
		return
	}
	if group.OwnerID != userID {
		writeError(w, http.StatusForbidden, "Only the group's owner can remove people")
		return
	}

	memberID := mux.Vars(r)["userID"]
	if err := validateID(memberID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if memberID == group.OwnerID {
		writeError(w, http.StatusBadRequest, "You can't remove yourself. Give the group to someone else or delete it.")
		return
	}
	if !group.MemberIDs[memberID] {
		writeError(w, http.StatusNotFound, "They're not in this group")
		return
	}

	if err := removeFromGroup(group.ID, memberID); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to remove from group")
		return
	}

	delete(group.MemberIDs, memberID)
	writeGroup(w, http.StatusOK, group)
}

// leaveGroupHandler takes the signed in person out of group {groupID}. The
// owner can't leave, so a group always has one. They have to give it to
// someone else or delete it first.
func leaveGroupHandler(w http.ResponseWriter, r *http.Request) {
	userID, group, ok := groupSetup(w, r)
	if !ok {
		return
	}
	if group.OwnerID == userID {
		writeError(w, http.StatusBadRequest, "You own this group. Give it to someone else or delete it first.")
		return
	}

	if err := removeFromGroup(group.ID, userID); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to leave group")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// transferGroupHandler makes another member the owner of group {groupID}.
// Only the current owner can do this, and they stay in the group as a
// regular member. Body: {"userId": "..."}.
func transferGroupHandler(w http.ResponseWriter, r *http.Request) {
	userID, group, ok := groupSetup(w, r)
	if !ok {
		return
	}
	if group.OwnerID != userID {
		writeError(w, http.StatusForbidden, "Only the group's owner can give it to someone else")
		return
	}

	newOwnerID, ok := decodeUserIDBody(w, r)
	if !ok {
		return
	}
	if newOwnerID == userID {
		writeError(w, http.StatusBadRequest, "You already own this group")
		return
	}
	if !group.MemberIDs[newOwnerID] {
		writeError(w, http.StatusBadRequest, "They have to be in the group first")
		return
	}

	if err := db.NewRef("groups").Child(group.ID).Child("ownerId").Set(ctx, newOwnerID); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to change owner")
		return
	}

	group.OwnerID = newOwnerID
	writeGroup(w, http.StatusOK, group)
}

// deleteGroupHandler deletes group {groupID} for everyone in it, along with
// its chat and any requests to join it. Only the owner can do this.
func deleteGroupHandler(w http.ResponseWriter, r *http.Request) {
	userID, group, ok := groupSetup(w, r)
	if !ok {
		return
	}
	if group.OwnerID != userID {
		writeError(w, http.StatusForbidden, "Only the group's owner can delete it")
		return
	}

	requesterIDs, err := loadIDSet("groupJoinRequests/" + group.ID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to delete group")
		return
	}

	changes := map[string]interface{}{
		"groups/" + group.ID:            nil,
		"groupJoinRequests/" + group.ID: nil,
		"groupMessages/" + group.ID:     nil,
	}
	for memberID := range group.MemberIDs {
		changes["userGroups/"+memberID+"/"+group.ID] = nil
	}
	for requesterID := range requesterIDs {
		changes["userJoinRequests/"+requesterID+"/"+group.ID] = nil
	}
	if err := updatePaths(changes); err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to delete group")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// groupSetup does the checks every endpoint with {groupID} starts with: the
// person is signed in, the group exists, and they're in it. People who aren't
// in a group get the same 404 as a group that doesn't exist, so they can't
// find out which groups exist. It writes the error response itself, so
// callers just return when ok is false.
func groupSetup(w http.ResponseWriter, r *http.Request) (userID string, group Group, ok bool) {
	if db == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase database is not configured yet. Set FIREBASE_DB_URL and a valid service account file first.")
		return "", Group{}, false
	}

	// Must be signed in. This also tells us who's asking (see auth.go).
	userID, _, err := getSignedInUser(r)
	if err != nil {
		writeError(w, http.StatusUnauthorized, err.Error())
		return "", Group{}, false
	}

	groupID := mux.Vars(r)["groupID"]
	if err := validateID(groupID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return "", Group{}, false
	}

	group, exists, err := loadGroup(groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load group")
		return "", Group{}, false
	}
	if !exists || !group.MemberIDs[userID] {
		writeError(w, http.StatusNotFound, "Group not found")
		return "", Group{}, false
	}

	return userID, group, true
}

// decodeUserIDBody reads a {"userId": "..."} body. It writes the error
// response itself, so callers just return when ok is false.
func decodeUserIDBody(w http.ResponseWriter, r *http.Request) (string, bool) {
	var body struct {
		UserID string `json:"userId"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return "", false
	}

	id := strings.TrimSpace(body.UserID)
	if err := validateID(id); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return "", false
	}
	return id, true
}

// removeFromGroup takes one person out of a group, from both sides.
func removeFromGroup(groupID, memberID string) error {
	return updatePaths(map[string]interface{}{
		"groups/" + groupID + "/memberIds/" + memberID: nil,
		"userGroups/" + memberID + "/" + groupID:       nil,
	})
}

// writeGroup sends a group back with its members' names filled in.
func writeGroup(w http.ResponseWriter, status int, group Group) {
	response, err := toGroupResponse(group)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load group members")
		return
	}
	writeJSON(w, status, response)
}

// loadGroup reads one group. exists is false if there's no such group.
func loadGroup(groupID string) (group Group, exists bool, err error) {
	if err := db.NewRef("groups").Child(groupID).Get(ctx, &group); err != nil {
		return Group{}, false, err
	}
	if group.ID == "" {
		return Group{}, false, nil
	}
	if group.MemberIDs == nil {
		group.MemberIDs = make(map[string]bool)
	}
	return group, true, nil
}

// toGroupResponse loads the members' names and emails to send group to the app.
func toGroupResponse(group Group) (GroupResponse, error) {
	members, err := loadPublicUsers(group.MemberIDs)
	if err != nil {
		return GroupResponse{}, err
	}

	return GroupResponse{
		ID:        group.ID,
		Name:      group.Name,
		OwnerID:   group.OwnerID,
		CreatedAt: group.CreatedAt,
		Members:   members,
		Schedule:  group.Schedule,
	}, nil
}

// validateGroupName trims spaces and checks the name isn't empty or longer
// than maxGroupNameLength. It returns the trimmed name.
func validateGroupName(name string) (string, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", errors.New("name is required")
	}
	if len([]rune(name)) > maxGroupNameLength {
		return "", errors.New("name can be at most 60 characters")
	}
	return name, nil
}
