package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"
)

// fakeRoutesAPI stands in for Google so the tests don't need a key or the
// internet. handle gets the decoded request body and writes the answer.
func fakeRoutesAPI(t *testing.T, handle func(w http.ResponseWriter, body map[string]any)) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Goog-Api-Key") != "test-key" {
			t.Errorf("missing api key header")
		}
		if r.Header.Get("X-Goog-FieldMask") == "" {
			t.Errorf("missing field mask header")
		}
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Fatalf("bad request body: %v", err)
		}
		handle(w, body)
	}))
	t.Cleanup(server.Close)
	return server
}

func TestFindFastestRoute(t *testing.T) {
	server := fakeRoutesAPI(t, func(w http.ResponseWriter, body map[string]any) {
		if body["optimizeWaypointOrder"] != true {
			t.Errorf("optimizeWaypointOrder should be true")
		}
		w.Write([]byte(`{"routes":[{"duration":"1500s","optimizedIntermediateWaypointIndex":[2,0,1]}]}`))
	})
	computeRoutesURL = server.URL

	route, err := FindFastestRoute("test-key", "home", "campus", []string{"a", "b", "c"})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(route.Locations, []string{"c", "a", "b"}) {
		t.Errorf("wrong order: %v", route.Locations)
	}
	if route.Duration != 25*time.Minute {
		t.Errorf("wrong duration: %v", route.Duration)
	}
}

func TestFindFastestRouteOneStop(t *testing.T) {
	// With one stop there's nothing to reorder and Google says -1.
	server := fakeRoutesAPI(t, func(w http.ResponseWriter, body map[string]any) {
		w.Write([]byte(`{"routes":[{"duration":"900s","optimizedIntermediateWaypointIndex":[-1]}]}`))
	})
	computeRoutesURL = server.URL

	route, err := FindFastestRoute("test-key", "home", "campus", []string{"a"})
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(route.Locations, []string{"a"}) {
		t.Errorf("wrong order: %v", route.Locations)
	}
}

func TestFindFastestRouteBadIndex(t *testing.T) {
	server := fakeRoutesAPI(t, func(w http.ResponseWriter, body map[string]any) {
		w.Write([]byte(`{"routes":[{"duration":"900s","optimizedIntermediateWaypointIndex":[5,0]}]}`))
	})
	computeRoutesURL = server.URL

	if _, err := FindFastestRoute("test-key", "home", "campus", []string{"a", "b"}); err == nil {
		t.Error("want an error, not a crash")
	}
}

func TestFindFastestRouteGoogleError(t *testing.T) {
	server := fakeRoutesAPI(t, func(w http.ResponseWriter, body map[string]any) {
		w.WriteHeader(http.StatusForbidden)
		w.Write([]byte(`{"error":{"code":403,"message":"Routes API has not been used in project 123","status":"PERMISSION_DENIED"}}`))
	})
	computeRoutesURL = server.URL

	_, err := FindFastestRoute("test-key", "home", "campus", []string{"a"})
	if err == nil || !strings.Contains(err.Error(), "Routes API has not been used") {
		t.Errorf("want Google's message in the error, got %v", err)
	}
}

func TestFindPeopleNearUser(t *testing.T) {
	// home -> campus is 10 min. Via "near" adds 2 min, "far" can't be routed.
	server := fakeRoutesAPI(t, func(w http.ResponseWriter, body map[string]any) {
		origins := body["origins"].([]any)
		if len(origins) == 1 {
			// From home to [campus, near, far]. Index 0 is left out like Google does.
			w.Write([]byte(`[
				{"duration":"600s","condition":"ROUTE_EXISTS","status":{}},
				{"destinationIndex":1,"duration":"300s","condition":"ROUTE_EXISTS","status":{}},
				{"destinationIndex":2,"condition":"ROUTE_NOT_FOUND","status":{}}
			]`))
			return
		}
		// From [near, far] to campus.
		w.Write([]byte(`[
			{"duration":"420s","condition":"ROUTE_EXISTS","status":{}},
			{"originIndex":1,"condition":"ROUTE_NOT_FOUND","status":{}}
		]`))
	})
	computeRouteMatrixURL = server.URL

	results, err := FindPeopleNearUser("test-key", "home", "campus", []string{"near", "far"}, 5)
	if err != nil {
		t.Fatal(err)
	}
	if len(results) != 2 {
		t.Fatalf("want 2 results, got %d", len(results))
	}
	if !results[0].Found || results[0].DetourMinutes != 2 || !results[0].IsWithinLimit {
		t.Errorf("near: got %+v", results[0])
	}
	if results[1].Found {
		t.Errorf("far should not be found: %+v", results[1])
	}
}
