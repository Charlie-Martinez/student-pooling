package main

import (
	"errors"
	"net/http"
	"strings"
)

// getSignedInUser figures out who sent a request and whether they're allowed
// to use the app. It returns their user ID and email. Every endpoint except
// /health calls it first.
//
// Check the README.md ("How login works") for the full explanation of how logging
// in and getting user data fit together.
//
// Short version: when someone logs in, Firebase checks their email and
// password. If they match, Firebase gives the app a login token, a signed pass
// that says who the person is. If they don't match, there's no token. The app
// sends the token with every request in a header that looks like this:
//
//	Authorization: Bearer eyJhbGciOi...
//
// This function makes two checks:
//  1. Is the token real? Firebase signs every token, so a fake or edited one
//     fails. This is the actual login check.
//  2. Is this person allowed in? The email in the token has to be a school
//     email, and its owner has to have clicked the link Firebase emailed them.
func getSignedInUser(r *http.Request) (string, string, error) {
	// authClient is set up in initFirebase (main.go) so if Firebase didn't
	// start then there's nothing to check tokens with.
	if authClient == nil {
		return "", "", errors.New("Firebase Auth is not configured yet")
	}

	// First we need to take the token out of the "Authorization: Bearer <token>" header.
	header := r.Header.Get("Authorization")
	if !strings.HasPrefix(header, "Bearer ") {
		return "", "", errors.New("no login token was sent")
	}
	idToken := strings.TrimPrefix(header, "Bearer ")

	// Now we need to ask Firebase whether the token is real and not expired (tokens
	// last about an hour).
	token, err := authClient.VerifyIDToken(ctx, idToken)
	if err != nil {
		return "", "", errors.New("login token is invalid or expired")
	}

	// Now we have to read facts from the token to decide if this person is allowed in.
	// Each fact in a token is called a "claim". Firebase puts the user ID in
	// token.UID and the other facts in token.Claims which is a lookup table of
	// name -> value.
	//
	// If a fact is missing we get "" or false and the checks below fail.
	email, _ := token.Claims["email"].(string)
	verified, _ := token.Claims["email_verified"].(bool)

	// Firebase lets anyone sign up with any email so we need to only allow school ones.
	email = strings.ToLower(email)
	if !strings.HasSuffix(email, "@charlotte.edu") && !strings.HasSuffix(email, "@uncc.edu") {
		return "", "", errors.New("only charlotte.edu and uncc.edu emails can use the app")
	}

	// Firebase actually handles verifying emails for us so here the verified means the person 
	// clicked the link Firebase emailed them which proves they own that inbox.
	if !verified {
		return "", "", errors.New("email has not been verified yet")
	}

	return token.UID, email, nil
}
