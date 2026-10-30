package main

import (
	"errors"
	"net/http"
	"strings"
)

// requireLogin is false (dev mode) unless the server is started with
// REQUIRE_LOGIN=true, in the terminal or in .env. main sets it after loading
// .env. See "Testing without logging in" in README.md.
var requireLogin bool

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
//     email. I decided to scrap email verification links, because
//     the school's email filter seems to blocks Firebase's emails.
//
// Dev mode (the default): a request without a real login token acts as a made up test 
// user instead so we can test without logging in. See getDevUser at the bottom of this file.
func getSignedInUser(r *http.Request) (string, string, error) {
	return checkAuthorization(r.Header.Get("Authorization"))
}

// checkAuthorization does getSignedInUser's checks on an Authorization value
// like "Bearer <token>". The live connection (live.go) uses it directly, since
// the app sends its token in the first message there instead of a header.
func checkAuthorization(header string) (string, string, error) {
	// authClient is set up in initFirebase (main.go) so if Firebase didn't
	// start then there's nothing to check tokens with.
	if authClient == nil {
		return "", "", errors.New("Firebase Auth is not configured yet")
	}

	// First we need to take the token out of the "Authorization: Bearer <token>" value.

	// Dev mode: no real login token means we use a made-up test user instead.
	if !requireLogin && !strings.HasPrefix(header, "Bearer ") {
		return getDevUser(header)
	}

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
	// If the email is missing we get "" and the check below fails.
	email, _ := token.Claims["email"].(string)

	// Firebase lets anyone sign up with any email so we need to only allow school ones.
	email = strings.ToLower(email)
	if !strings.HasSuffix(email, "@charlotte.edu") && !strings.HasSuffix(email, "@uncc.edu") {
		return "", "", errors.New("only charlotte.edu and uncc.edu emails can use the app")
	}

	return token.UID, email, nil
}

// defaultDevUserID is who a request with no login token acts as in dev mode.
// It's the demo user already in our database, so the app shows a real profile
// until the login screens exist. Find the ID in the Firebase console under
// Realtime Database > Data > users.
const defaultDevUserID = "305609ab-7ec5-40bc-9013-dbf4e2251d5a"

// getDevUser picks the made up test user for a request in dev mode:
//
//	no Authorization header    -> acts as the demo user (defaultDevUserID)
//	Authorization: Dev alice   -> acts as "alice"
//
// The email is made up too (alice@charlotte.edu), so it passes the same school
// email rule a real user's would. It returns an error like getSignedInUser
// does, but never actually has one.
func getDevUser(header string) (string, string, error) {
	userID := strings.TrimSpace(strings.TrimPrefix(header, "Dev "))
	if userID == "" {
		userID = defaultDevUserID
	}

	return userID, userID + "@charlotte.edu", nil
}
