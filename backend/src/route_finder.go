package main

import (
	"context"
	"fmt"

	"googlemaps.github.io/maps"
)

type WaypointResult struct {
	Location      string
	DetourMinutes float64
	IsWithinLimit bool
}

func FilterPointsByDetour(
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
		leg1 := matrixFromStart.Rows[0].Elements[i].Duration
		leg2 := matrixToEnd.Rows[i].Elements[0].Duration
		totalTripWithStop := leg1 + leg2

		detour := totalTripWithStop - baselineDuration
		detourMinutes := detour.Minutes()

		results = append(results, WaypointResult{
			Location:      pt,
			DetourMinutes: detourMinutes,
			IsWithinLimit: detourMinutes <= maxDetourMinutes,
		})
	}

	return results, nil
}
