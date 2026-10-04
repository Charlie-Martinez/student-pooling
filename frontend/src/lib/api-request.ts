// The one way the app talks to the Go API. It adds the login token so the
// server knows who's asking (see getSignedInUser in backend/src/auth.go).
//
// Does not: define the API address or data shapes. Those are in api.ts.

import { API_URL } from './api';
import { auth } from './firebase';

// Thrown when the server answers with an error. status is the HTTP status, so
// callers can tell apart things like "not found" (404) and "not allowed" (403).
export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown; // sent as JSON
};

// Calls the API and returns the JSON it sends back. Throws an Error if nobody
// is logged in or the network fails, and an ApiError if the server answers
// with an error. The ApiError's message is the server's own error text when it
// sends one.
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const firebaseUser = auth.currentUser;
  if (!firebaseUser) {
    throw new Error('Not logged in');
  }

  // getIdToken gets a fresh token if the saved one has expired.
  const token = await firebaseUser.getIdToken();

  const headers: Record<string, string> = { Authorization: 'Bearer ' + token };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(API_URL + path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  // fetch only fails on network problems so a 500 or 503 still lands here
  // looking like success. Check the status ourselves.
  if (!response.ok) {
    let message = 'Request to ' + path + ' failed with status ' + response.status;
    try {
      // The server sends errors as {"error": "..."} (see writeError in handlers.go).
      const data = await response.json();
      if (typeof data?.error === 'string') {
        message = data.error;
      }
    } catch {
      // Not JSON, so keep the status message.
    }
    throw new ApiError(message, response.status);
  }

  // 204 means it worked but there's nothing to send back (like leaving a group).
  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}
