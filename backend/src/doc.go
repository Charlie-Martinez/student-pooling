// Student_Pooling is the API server for the Student Pooling app, a carpooling
// app for UNC Charlotte students.
//
// It serves a JSON API under /api, saves everything in a Firebase Realtime
// Database, and checks Firebase login tokens on every request. See
// backend/README.md for setup and backend/openapi.yaml for every endpoint.
//
// The code is split by feature:
//
//	main.go          starts the server and lists every route
//	auth.go          checks login tokens (getSignedInUser)
//	handlers.go      profiles, messages, Google Calendar, and shared helpers
//	friends.go       search, friend requests and friends
//	groups.go        carpool groups
//	schedules.go     people's and groups' schedules
//	find_ride.go     Find Ride and asking to join a group
//	group_extras.go  group chat, pickup order, and sharing home addresses
//	live.go          the live connection that sends new messages right away
//	notifications.go push notifications through Expo
//	route_finder.go  Google Maps helpers for matching riders to drivers
//
// Run it from the backend folder with:
//
//	go run ./src
package main
