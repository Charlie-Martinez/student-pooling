package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

// connectLive opens a live connection to hub as userID, skipping the login,
// and waits for "ready".
func connectLive(t *testing.T, hub *liveHub, userID string) *websocket.Conn {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ws, err := liveUpgrader.Upgrade(w, r, nil)
		if err != nil {
			t.Errorf("upgrade: %v", err)
			return
		}
		hub.serve(userID, ws)
	}))
	t.Cleanup(server.Close)

	ws, _, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http"), nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ws.Close() })

	var ready LiveEvent
	if err := ws.ReadJSON(&ready); err != nil || ready.Type != liveEventReady {
		t.Fatalf("want ready, got %+v (%v)", ready, err)
	}
	return ws
}

func TestLiveSendsOnlyToWhoItsAbout(t *testing.T) {
	hub := newLiveHub()
	alice := connectLive(t, hub, "alice")
	bob := connectLive(t, hub, "bob")
	carol := connectLive(t, hub, "carol")

	hub.send([]string{"alice", "bob"}, LiveEvent{
		Type:    liveEventMessage,
		Message: Message{ID: "m1", SenderID: "alice", ReceiverID: "bob", Content: "hi"},
	})

	for name, ws := range map[string]*websocket.Conn{"alice": alice, "bob": bob} {
		var event struct {
			Type    string  `json:"type"`
			Message Message `json:"message"`
		}
		ws.SetReadDeadline(time.Now().Add(2 * time.Second))
		if err := ws.ReadJSON(&event); err != nil {
			t.Fatalf("%s didn't get the message: %v", name, err)
		}
		if event.Type != liveEventMessage || event.Message.ID != "m1" {
			t.Errorf("%s got the wrong event: %+v", name, event)
		}
	}

	carol.SetReadDeadline(time.Now().Add(200 * time.Millisecond))
	if _, data, err := carol.ReadMessage(); err == nil {
		t.Errorf("carol shouldn't get anything, got %s", data)
	}
}

func TestLiveForgetsClosedConnections(t *testing.T) {
	hub := newLiveHub()
	alice := connectLive(t, hub, "alice")
	alice.Close()

	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		hub.mu.Lock()
		left := len(hub.conns)
		hub.mu.Unlock()
		if left == 0 {
			// Sending to someone who left shouldn't panic.
			hub.send([]string{"alice"}, LiveEvent{Type: liveEventMessage})
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Error("closed connection is still in the hub")
}
