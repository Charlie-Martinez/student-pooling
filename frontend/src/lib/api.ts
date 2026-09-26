// Defines the facts about the Go API like the API address and data shapes.
//
// Does not: make any requests. Nothing in this file calls fetch.
// The app's one request is in user-context.tsx.
// Types for other endpoints (Group, Message) belong here as they're added.

import Constants from 'expo-constants';

// Work out where the Go API is.
//
// Expo knows the address this app was loaded from (for a phone that's
// something like "192.168.0.10:8081"). The Go API runs on the same computer
// at port 8080, so we keep the address and swap the port.
//
// On the web version there's no address to read, so we use localhost
// which already means "this computer".
//
// When we deploy the API this whole function becomes the deployed address.
function getApiUrl() {
  const hostUri = Constants.expoConfig?.hostUri;

  if (hostUri) {
    const host = hostUri.split(':')[0];
    return 'http://' + host + ':8080/api';
  }

  return 'http://localhost:8080/api';
}

export const API_URL = getApiUrl();

// User shape which matches Go API.
export type User = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  homeAddress: string;
  hasCar: boolean;
};
