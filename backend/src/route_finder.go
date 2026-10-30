package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"
)

// Google's Routes API. It replaced the old Directions and Distance Matrix
// APIs, which new Google Cloud projects can't turn on anymore. The key needs
// "Routes API" enabled. They're variables so tests can point them at a fake
// server.
var (
	computeRoutesURL      = "https://routes.googleapis.com/directions/v2:computeRoutes"
	computeRouteMatrixURL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix"
)

// routesClient is shared so every call doesn't open a new connection.
var routesClient = &http.Client{Timeout: 20 * time.Second}

// WaypointResult is how far out of the way one pickup point is, from
// FindPeopleNearUser.
type WaypointResult struct {
	// Location is the point as it was passed in.
	Location string
	// DetourMinutes is how many minutes stopping here adds to the drive.
	DetourMinutes float64
	// IsWithinLimit is whether DetourMinutes is at most the limit asked for.
	IsWithinLimit bool
	// Found is false if google maps can't find the address.
	Found bool
}

// FastestRouteResult is the best order to make pickups in, from
// FindFastestRoute.
type FastestRouteResult struct {
	// Locations are the points in the order to visit them.
	Locations []string
	// Duration is the whole drive, start to end, with every stop.
	Duration time.Duration
	// Path is the road to drive, start to end, for drawing on a map. Empty
	// if Google didn't send one.
	Path []LatLng
	// Points are where Google put start, then each of Locations in order,
	// then end. Empty if Google didn't send them all.
	Points []LatLng
}

// LatLng is a spot on the map. The JSON names match Google's and
// react-native-maps', so it can go straight to the app.
type LatLng struct {
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}

// FindPeopleNearUser works out how many minutes each point would add to a
// drive from start to end, by comparing start -> point -> end against driving
// straight there. Use it to find riders worth picking up.
//
// start, end and points can be anything Google Maps understands, like
// addresses. It returns one WaypointResult per point, in the same order.
// It makes two Google Maps API calls however many points there are.
func FindPeopleNearUser(
	apiKey string,
	start string,
	end string,
	points []string,
	maxDetourMinutes float64,
) ([]WaypointResult, error) {
	// 1. Start -> End (the baseline) and Start -> every point, in one call.
	// Destination 0 is the end, destination i+1 is points[i].
	fromStart, err := routeMatrix(apiKey, []string{start}, append([]string{end}, points...))
	if err != nil {
		return nil, err
	}
	baseline, ok := fromStart[[2]int{0, 0}]
	if !ok {
		return nil, fmt.Errorf("could not find a route from %q to %q", start, end)
	}

	// 2. Every point -> End
	toEnd, err := routeMatrix(apiKey, points, []string{end})
	if err != nil {
		return nil, err
	}

	// 3. Calculate added detour time for each point
	var results []WaypointResult
	for i, pt := range points {
		leg1, found1 := fromStart[[2]int{0, i + 1}]
		leg2, found2 := toEnd[[2]int{i, 0}]

		// Missing means Google couldn't find a route. This is so when an address
		// can't be found it doesn't look like a 0 minute detour.
		if !found1 || !found2 {
			results = append(results, WaypointResult{Location: pt, Found: false})
			continue
		}

		detourMinutes := (leg1 + leg2 - baseline).Minutes()
		results = append(results, WaypointResult{
			Location:      pt,
			DetourMinutes: detourMinutes,
			IsWithinLimit: detourMinutes <= maxDetourMinutes,
			Found:         true,
		})
	}

	return results, nil
}

// FindFastestRoute finds the quickest order to stop at every point on a drive
// from start to end, using Google Maps' route optimizing. It supports at most
// 5 points and returns an error for more.
func FindFastestRoute(
	apiKey string,
	start string,
	end string,
	points []string,
) (FastestRouteResult, error) {
	if len(points) > 5 {
		return FastestRouteResult{}, fmt.Errorf("a maximum of 5 points is supported")
	}

	intermediates := make([]routesWaypoint, len(points))
	for i, pt := range points {
		intermediates[i] = routesWaypoint{Address: pt}
	}
	request := map[string]any{
		"origin":                routesWaypoint{Address: start},
		"destination":           routesWaypoint{Address: end},
		"intermediates":         intermediates,
		"travelMode":            "DRIVE",
		"optimizeWaypointOrder": true,
	}

	// The field mask says which parts of the answer we want. Google requires it.
	type location struct {
		LatLng LatLng `json:"latLng"`
	}
	var response struct {
		Routes []struct {
			Duration                           string `json:"duration"`
			OptimizedIntermediateWaypointIndex []int  `json:"optimizedIntermediateWaypointIndex"`
			Polyline                           struct {
				EncodedPolyline string `json:"encodedPolyline"`
			} `json:"polyline"`
			// One leg per stretch between stops, in the order they're driven.
			Legs []struct {
				StartLocation location `json:"startLocation"`
				EndLocation   location `json:"endLocation"`
			} `json:"legs"`
		} `json:"routes"`
	}
	fieldMask := "routes.duration,routes.optimizedIntermediateWaypointIndex,routes.polyline.encodedPolyline," +
		"routes.legs.startLocation,routes.legs.endLocation"
	err := callRoutesAPI(apiKey, computeRoutesURL, fieldMask, request, &response)
	if err != nil {
		return FastestRouteResult{}, err
	}
	if len(response.Routes) == 0 {
		return FastestRouteResult{}, fmt.Errorf("could not find a route")
	}

	route := response.Routes[0]
	order := route.OptimizedIntermediateWaypointIndex

	// Google sends [-1] when it didn't reorder anything, like when there's
	// only one stop. Then the stops stay in the order we sent them.
	orderedLocations := slices.Clone(points)
	if !slices.Contains(order, -1) {
		if len(order) != len(points) {
			return FastestRouteResult{}, fmt.Errorf("google maps returned %d stops for %d points", len(order), len(points))
		}
		for i, index := range order {
			if index < 0 || index >= len(points) {
				return FastestRouteResult{}, fmt.Errorf("google maps returned stop %d for %d points", index, len(points))
			}
			orderedLocations[i] = points[index]
		}
	}

	duration, err := parseRoutesDuration(route.Duration)
	if err != nil {
		return FastestRouteResult{}, err
	}

	// The map is extra, so a path Google sent wrong just means no map.
	path, err := decodePolyline(route.Polyline.EncodedPolyline)
	if err != nil {
		path = nil
	}

	// Each leg starts where the last one ended, so the start of the first leg
	// plus the end of every leg is every point in order.
	var routePoints []LatLng
	if len(route.Legs) == len(points)+1 {
		routePoints = append(routePoints, route.Legs[0].StartLocation.LatLng)
		for _, leg := range route.Legs {
			routePoints = append(routePoints, leg.EndLocation.LatLng)
		}
	}

	return FastestRouteResult{
		Locations: orderedLocations,
		Duration:  duration,
		Path:      path,
		Points:    routePoints,
	}, nil
}

// decodePolyline reads one of Google's encoded polylines, a whole path packed
// into a short string. See
// https://developers.google.com/maps/documentation/utilities/polylinealgorithm
func decodePolyline(encoded string) ([]LatLng, error) {
	var path []LatLng
	// Each point is stored as how far it is from the one before.
	latitude, longitude := 0, 0
	for i := 0; i < len(encoded); {
		for _, value := range []*int{&latitude, &longitude} {
			result, shift := 0, 0
			for {
				if i >= len(encoded) {
					return nil, fmt.Errorf("polyline ended in the middle of a point")
				}
				chunk := int(encoded[i]) - 63
				i++
				result |= (chunk & 0x1f) << shift
				shift += 5
				if chunk < 0x20 {
					break
				}
			}
			if result&1 != 0 {
				*value += ^(result >> 1)
			} else {
				*value += result >> 1
			}
		}
		path = append(path, LatLng{Latitude: float64(latitude) / 1e5, Longitude: float64(longitude) / 1e5})
	}
	return path, nil
}

// routesWaypoint is a place in a Routes API request, given by its address.
type routesWaypoint struct {
	Address string `json:"address"`
}

// routeMatrix asks for the drive time from every origin to every destination.
// The answer is keyed by {origin index, destination index}. Pairs Google
// couldn't find a route for are left out.
func routeMatrix(apiKey string, origins []string, destinations []string) (map[[2]int]time.Duration, error) {
	type matrixWaypoint struct {
		Waypoint routesWaypoint `json:"waypoint"`
	}
	toWaypoints := func(addresses []string) []matrixWaypoint {
		waypoints := make([]matrixWaypoint, len(addresses))
		for i, address := range addresses {
			waypoints[i] = matrixWaypoint{routesWaypoint{address}}
		}
		return waypoints
	}
	request := map[string]any{
		"origins":      toWaypoints(origins),
		"destinations": toWaypoints(destinations),
		"travelMode":   "DRIVE",
	}

	// Google leaves out an index when it's 0, so a missing index means 0.
	var elements []struct {
		OriginIndex      int    `json:"originIndex"`
		DestinationIndex int    `json:"destinationIndex"`
		Duration         string `json:"duration"`
		Condition        string `json:"condition"`
		Status           struct {
			Code int `json:"code"`
		} `json:"status"`
	}
	err := callRoutesAPI(apiKey, computeRouteMatrixURL, "originIndex,destinationIndex,duration,condition,status", request, &elements)
	if err != nil {
		return nil, err
	}

	durations := make(map[[2]int]time.Duration)
	for _, element := range elements {
		if element.Status.Code != 0 || element.Condition != "ROUTE_EXISTS" {
			continue
		}
		duration, err := parseRoutesDuration(element.Duration)
		if err != nil {
			return nil, err
		}
		durations[[2]int{element.OriginIndex, element.DestinationIndex}] = duration
	}
	return durations, nil
}

// callRoutesAPI sends request as JSON to a Routes API url and reads the answer
// into response. fieldMask lists the fields we want back.
func callRoutesAPI(apiKey string, url string, fieldMask string, request any, response any) error {
	body, err := json.Marshal(request)
	if err != nil {
		return err
	}

	httpRequest, err := http.NewRequestWithContext(context.Background(), http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return err
	}
	httpRequest.Header.Set("Content-Type", "application/json")
	httpRequest.Header.Set("X-Goog-Api-Key", apiKey)
	httpRequest.Header.Set("X-Goog-FieldMask", fieldMask)

	httpResponse, err := routesClient.Do(httpRequest)
	if err != nil {
		return err
	}
	defer httpResponse.Body.Close()

	data, err := io.ReadAll(httpResponse.Body)
	if err != nil {
		return err
	}

	// Google explains errors like a bad key or the API not being turned on as
	// {"error": {"message": "..."}}.
	if httpResponse.StatusCode != http.StatusOK {
		var googleError struct {
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if json.Unmarshal(data, &googleError) == nil && googleError.Error.Message != "" {
			return fmt.Errorf("routes api: %s (status %d)", googleError.Error.Message, httpResponse.StatusCode)
		}
		return fmt.Errorf("routes api: status %d: %s", httpResponse.StatusCode, strings.TrimSpace(string(data)))
	}

	return json.Unmarshal(data, response)
}

// parseRoutesDuration reads a Routes API duration like "754s".
func parseRoutesDuration(value string) (time.Duration, error) {
	if value == "" {
		return 0, nil
	}
	duration, err := time.ParseDuration(value)
	if err != nil {
		return 0, fmt.Errorf("routes api sent a duration we couldn't read: %q", value)
	}
	return duration, nil
}
