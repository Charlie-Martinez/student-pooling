package main

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

// The live connection: a WebSocket the app keeps open so new messages show up
// right away instead of the app checking every few seconds.
//
// The app opens GET /api/live and its first message has to be its login:
//
//	{"authorization": "Bearer <token>"}
//
// (or "Dev test_user_002" in dev mode, like the Authorization header). The
// server answers {"type": "ready"} and from then on only sends LiveEvents. The
// app doesn't send anything else. It's a WebSocket instead of a header because
// browsers can't add headers to one.
//
// The token is only checked when the connection opens. Tokens last about an
// hour, but the connection is dropped well before that on most phones anyway
// and the app logs in again when it reconnects.

// Live event types.
const (
	liveEventReady        = "ready"
	liveEventMessage      = "message"
	liveEventGroupMessage = "groupMessage"
)

const (
	// liveLoginWait is how long the app has to send its login after connecting.
	liveLoginWait = 10 * time.Second
	// livePingEvery is how often the server checks the app is still there.
	// Phones answer pings by themselves.
	livePingEvery = 30 * time.Second
	// livePongWait is how long without an answer before giving up on the app.
	livePongWait = livePingEvery + 10*time.Second
	// liveWriteWait is how long sending one event can take.
	liveWriteWait = 10 * time.Second
	// liveCloseUnauthorized is the close code when the login is wrong. Codes
	// from 4000 up are for apps to pick.
	liveCloseUnauthorized = 4001
)

// LiveEvent is something that happened, sent to everyone it's about.
type LiveEvent struct {
	// Type is "message" or "groupMessage" ("ready" only once, right after login).
	Type string `json:"type"`
	// GroupID is the group a "groupMessage" was sent to.
	GroupID string `json:"groupId,omitempty"`
	// Message is a Message for "message" and a GroupMessage for "groupMessage".
	Message any `json:"message,omitempty"`
}

// liveUpgrader turns a GET /api/live request into a WebSocket. Any website
// can connect, same as the CORS setting in main.go. That's safe here since the
// login comes in a message, not a cookie a browser would send by itself.
var liveUpgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

// live has everyone who's connected right now. Handlers call live.send after
// saving something.
var live = newLiveHub()

// liveHub keeps track of open connections by user ID. One person can have more
// than one (a phone and the web version, say).
type liveHub struct {
	mu    sync.Mutex
	conns map[string]map[*liveConn]bool
}

// liveConn is one open connection. Events wait in send until writeLoop sends them.
type liveConn struct {
	ws   *websocket.Conn
	send chan []byte
}

func newLiveHub() *liveHub {
	return &liveHub{conns: make(map[string]map[*liveConn]bool)}
}

// liveHandler opens the live connection. It waits for the login message, then
// keeps the connection until the app goes away.
func liveHandler(w http.ResponseWriter, r *http.Request) {
	if authClient == nil {
		writeError(w, http.StatusServiceUnavailable, "Firebase Auth is not configured yet")
		return
	}

	ws, err := liveUpgrader.Upgrade(w, r, nil)
	if err != nil {
		// Upgrade already answered with an error.
		return
	}

	// The login message is small, so anything bigger is a mistake.
	ws.SetReadLimit(8192)
	ws.SetReadDeadline(time.Now().Add(liveLoginWait))
	var login struct {
		Authorization string `json:"authorization"`
	}
	if err := ws.ReadJSON(&login); err != nil {
		ws.Close()
		return
	}

	userID, _, err := checkAuthorization(login.Authorization)
	if err != nil {
		closeMessage := websocket.FormatCloseMessage(liveCloseUnauthorized, err.Error())
		ws.WriteControl(websocket.CloseMessage, closeMessage, time.Now().Add(liveWriteWait))
		ws.Close()
		return
	}

	live.serve(userID, ws)
}

// serve keeps ws open for userID until it closes. It's split out of
// liveHandler so tests can skip the login.
func (hub *liveHub) serve(userID string, ws *websocket.Conn) {
	conn := &liveConn{ws: ws, send: make(chan []byte, 32)}

	hub.mu.Lock()
	if hub.conns[userID] == nil {
		hub.conns[userID] = make(map[*liveConn]bool)
	}
	hub.conns[userID][conn] = true
	hub.mu.Unlock()

	go conn.writeLoop()
	hub.sendTo(conn, LiveEvent{Type: liveEventReady})

	// Reading is just for noticing when the app goes away (and answering
	// pings). It returns once the connection is closed.
	ws.SetReadDeadline(time.Now().Add(livePongWait))
	ws.SetPongHandler(func(string) error {
		ws.SetReadDeadline(time.Now().Add(livePongWait))
		return nil
	})
	for {
		if _, _, err := ws.ReadMessage(); err != nil {
			break
		}
	}

	// Take it out of the hub before closing send, so nothing sends to a
	// closed channel.
	hub.mu.Lock()
	delete(hub.conns[userID], conn)
	if len(hub.conns[userID]) == 0 {
		delete(hub.conns, userID)
	}
	hub.mu.Unlock()
	close(conn.send)
}

// send sends event to every connection of everyone in userIDs. People who
// aren't connected just miss it, since the app loads everything again when it
// reconnects.
func (hub *liveHub) send(userIDs []string, event LiveEvent) {
	data, err := json.Marshal(event)
	if err != nil {
		log.Printf("Couldn't send live %s event: %v", event.Type, err)
		return
	}

	hub.mu.Lock()
	defer hub.mu.Unlock()
	for _, userID := range userIDs {
		for conn := range hub.conns[userID] {
			queue(conn, data)
		}
	}
}

// sendTo sends event to one connection.
func (hub *liveHub) sendTo(conn *liveConn, event LiveEvent) {
	data, err := json.Marshal(event)
	if err != nil {
		return
	}
	hub.mu.Lock()
	defer hub.mu.Unlock()
	queue(conn, data)
}

// queue adds data to conn's waiting events without waiting itself. If the app
// has fallen that far behind, the event is dropped instead of holding up
// everyone else. Call it with hub.mu locked.
func queue(conn *liveConn, data []byte) {
	select {
	case conn.send <- data:
	default:
		log.Println("Live connection is too far behind, dropped an event")
	}
}

// writeLoop sends events from c.send, and a ping every livePingEvery, until
// c.send is closed or sending fails.
func (c *liveConn) writeLoop() {
	ticker := time.NewTicker(livePingEvery)
	defer func() {
		ticker.Stop()
		// Closing also makes serve's read fail, so it cleans up too.
		c.ws.Close()
	}()

	for {
		select {
		case data, open := <-c.send:
			c.ws.SetWriteDeadline(time.Now().Add(liveWriteWait))
			if !open {
				c.ws.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.ws.WriteMessage(websocket.TextMessage, data); err != nil {
				return
			}
		case <-ticker.C:
			c.ws.SetWriteDeadline(time.Now().Add(liveWriteWait))
			if err := c.ws.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

// memberIDList is a group's member IDs as a list, for live.send.
func memberIDList(group Group) []string {
	ids := make([]string, 0, len(group.MemberIDs))
	for id := range group.MemberIDs {
		ids = append(ids, id)
	}
	return ids
}
