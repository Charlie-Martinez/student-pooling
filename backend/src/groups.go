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

// A carpool group: a name, the person who made it (usually the driver), and
// its members. Saved in the database as:
//
//	groups/{groupID}               the group itself
//	userGroups/{userID}/{groupID}  true for every group someone is in
//
// userGroups lets someone load their groups without reading every group.
// Find Ride and Offer Ride will build on this later.

// maxGroupNameLength is the longest a group name can be.
const maxGroupNameLength = 60

// Group is how a group is saved in the database.
type Group struct {
	ID        string          `json:"id"`
	Name      string          `json:"name"`
	OwnerID   string          `json:"ownerId"`
	CreatedAt time.Time       `json:"createdAt"`
	MemberIDs map[string]bool `json:"memberIds"`
}

// GroupResponse is a group as the app gets it, with members' names filled in.
type GroupResponse struct {
	ID        string       `json:"id"`
	Name      string       `json:"name"`
	OwnerID   string       `json:"ownerId"`
	CreatedAt time.Time    `json:"createdAt"`
	Members   []PublicUser `json:"members"`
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

	response, err := toGroupResponse(group)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load group members")
		return
	}

	writeJSON(w, http.StatusCreated, response)
}

// addGroupMemberHandler adds someone to group {groupID}. Only the group's
// owner can add people, and only their friends. Body: {"userId": "..."}.
func addGroupMemberHandler(w http.ResponseWriter, r *http.Request) {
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

	groupID := mux.Vars(r)["groupID"]
	if err := validateID(groupID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	var body struct {
		UserID string `json:"userId"`
	}
	if err := decodeJSON(w, r, &body); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	newMemberID := strings.TrimSpace(body.UserID)
	if err := validateID(newMemberID); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	group, exists, err := loadGroup(groupID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load group")
		return
	}
	if !exists {
		writeError(w, http.StatusNotFound, "Group not found")
		return
	}
	if group.OwnerID != userID {
		writeError(w, http.StatusForbidden, "Only the person who made the group can add people")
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

	err = updatePaths(map[string]interface{}{
		"groups/" + groupID + "/memberIds/" + newMemberID: true,
		"userGroups/" + newMemberID + "/" + groupID:       true,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to add to group")
		return
	}

	group.MemberIDs[newMemberID] = true
	response, err := toGroupResponse(group)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Failed to load group members")
		return
	}

	writeJSON(w, http.StatusOK, response)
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
	}, nil
}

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
