package main

import (
	"context"
	"fmt"
	"time"

	"googlemaps.github.io/maps"
)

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
}

// FindPeopleNearUser works out how many minutes each point would add to a
// drive from start to end, by comparing start -> point -> end against driving
// straight there. Use it to find riders worth picking up.
//
// start, end and points can be anything Google Maps understands, like
// addresses. It returns one WaypointResult per point, in the same order.
// It makes three Google Maps API calls however many points there are.
func FindPeopleNearUser(
	apiKey string,
	start string,
	end string,
	points []string,
	maxDetourMinutes float64,
) ([]WaypointResult, error) {
	c, err := maps.NewClient(maps.WithAPIKey(apiKey))
	if err != nil {
		return nil, err
	}

	// 1. Get baseline duration from Start -> End
	baseReq := &maps.DirectionsRequest{
		Origin:      start,
		Destination: end,
		Mode:        maps.TravelModeDriving,
	}
	baseRoutes, _, err := c.Directions(context.Background(), baseReq)
	if err != nil || len(baseRoutes) == 0 {
		return nil, fmt.Errorf("could not fetch baseline route: %w", err)
	}
	baselineDuration := baseRoutes[0].Legs[0].Duration

	// 2. Fetch Start -> All Points
	fromStartReq := &maps.DistanceMatrixRequest{
		Origins:      []string{start},
		Destinations: points,
		Mode:         maps.TravelModeDriving,
	}
	matrixFromStart, err := c.DistanceMatrix(context.Background(), fromStartReq)
	if err != nil {
		return nil, err
	}

	// 3. Fetch All Points -> End
	toEndReq := &maps.DistanceMatrixRequest{
		Origins:      points,
		Destinations: []string{end},
		Mode:         maps.TravelModeDriving,
	}
	matrixToEnd, err := c.DistanceMatrix(context.Background(), toEndReq)
	if err != nil {
		return nil, err
	}

	// 4. Calculate added detour time for each point
	var results []WaypointResult
	for i, pt := range points {
		element1 := matrixFromStart.Rows[0].Elements[i]
		element2 := matrixToEnd.Rows[i].Elements[0]

		// Google Maps says "OK" when it found a route. This is so when an address can't be found
		// it doesn't look like a 0 minute detour.
		if element1.Status != "OK" || element2.Status != "OK" {
			results = append(results, WaypointResult{Location: pt, Found: false})
			continue
		}

		leg1 := element1.Duration
		leg2 := element2.Duration
		totalTripWithStop := leg1 + leg2

		detour := totalTripWithStop - baselineDuration
		detourMinutes := detour.Minutes()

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

	c, err := maps.NewClient(maps.WithAPIKey(apiKey))
	if err != nil {
		return FastestRouteResult{}, err
	}

	waypoints := append([]string{"optimize:true"}, points...)
	request := &maps.DirectionsRequest{
		Origin:      start,
		Destination: end,
		Waypoints:   waypoints,
		Mode:        maps.TravelModeDriving,
	}
	routes, _, err := c.Directions(context.Background(), request)
	if err != nil {
		return FastestRouteResult{}, err
	}
	if len(routes) == 0 {
		return FastestRouteResult{}, fmt.Errorf("could not find a route")
	}

	route := routes[0]
	orderedLocations := make([]string, 0, len(points))
	for _, index := range route.WaypointOrder {
		orderedLocations = append(orderedLocations, points[index])
	}

	var duration time.Duration
	for _, leg := range route.Legs {
		duration += leg.Duration
	}

	return FastestRouteResult{
		Locations: orderedLocations,
		Duration:  duration,
	}, nil
}
