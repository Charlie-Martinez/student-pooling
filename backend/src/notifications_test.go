package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
)

func TestSendPushes(t *testing.T) {
	var sent []map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := json.NewDecoder(r.Body).Decode(&sent); err != nil {
			t.Fatalf("bad request body: %v", err)
		}
		// The second phone deleted the app.
		w.Write([]byte(`{"data":[
			{"status":"ok","id":"a"},
			{"status":"error","message":"not registered","details":{"error":"DeviceNotRegistered"}}
		]}`))
	}))
	t.Cleanup(server.Close)
	expoPushURL = server.URL

	tokens := []string{"ExponentPushToken[good]", "ExponentPushToken[gone]"}
	dead, err := sendPushes(tokens, PushNotification{
		Title:  "Alice",
		Body:   strings.Repeat("a", 500),
		URL:    "/chat/alice?name=Alice",
		ChatID: "alice",
	})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(dead, []string{"ExponentPushToken[gone]"}) {
		t.Errorf("wrong dead tokens: %v", dead)
	}

	if len(sent) != 2 || sent[0]["to"] != tokens[0] || sent[0]["title"] != "Alice" {
		t.Fatalf("wrong messages sent: %v", sent)
	}
	if body := sent[0]["body"].(string); len(body) != maxPushBody || !strings.HasSuffix(body, "...") {
		t.Errorf("long body wasn't shortened: %d characters", len(body))
	}
	data := sent[0]["data"].(map[string]any)
	if data["url"] != "/chat/alice?name=Alice" || data["chatId"] != "alice" {
		t.Errorf("wrong data: %v", data)
	}
}

func TestSendPushesExpoDown(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
	}))
	t.Cleanup(server.Close)
	expoPushURL = server.URL

	if _, err := sendPushes([]string{"ExponentPushToken[x]"}, PushNotification{Title: "hi"}); err == nil {
		t.Error("want an error")
	}
}

func TestIsExpoPushToken(t *testing.T) {
	for token, want := range map[string]bool{
		"ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]": true,
		"ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]":     true,
		"ExponentPushToken[":                        false,
		"some-fcm-token":                            false,
		"":                                          false,
	} {
		if got := isExpoPushToken(token); got != want {
			t.Errorf("isExpoPushToken(%q) = %v, want %v", token, got, want)
		}
	}
}

func TestChatURL(t *testing.T) {
	if got := chatURL("g1", "Uptown Crew", true); got != "/chat/g1?group=true&name=Uptown+Crew" {
		t.Errorf("wrong group chat URL: %s", got)
	}
	if got := chatURL("u1", "Bob Johnson", false); got != "/chat/u1?name=Bob+Johnson" {
		t.Errorf("wrong chat URL: %s", got)
	}
}
