// This finds who's signed in and holds that for the whole app so only one fetch.
//
// Does not: define the API address or the User type - those are in api.ts.
//
// Later: when login exists the fetch moves into the login step instead of
// app start. If a screen ever needs fresh data, like after editing a profile,
// then we can just add a refresh() function here.

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { API_URL, type User } from './api';

type UserState = {
  user: User | null;   // the signed in person
  others: User[];      // everyone else, for the messages list
  loading: boolean;
  error: string;
};

const startingState: UserState = {
  user: null,
  others: [],
  loading: true,
  error: '',
};

const UserContext = createContext<UserState>(startingState);

// Wraps the whole app (see app/_layout.tsx) so every screen can read this.
export function UserProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UserState>(startingState);

  useEffect(() => {
    // There's no login screen yet, so this asks for "me" without a login token.
    // The server's dev mode answers with the demo user (see getDevUser in auth.go).
    fetch(API_URL + '/users/me')
      .then((response) => {
        // fetch only fails on network problems so a 500 or 503 still lands
        // here looking like success. Check the status ourselves.
        if (!response.ok) {
          throw new Error('bad status');
        }
        return response.json();
      })
      .then((me: User) => {
        setState({
          user: me,
          others: [], // the server no longer lists everyone, so Messages shows its empty state
          loading: false,
          error: '',
        });
      })
      .catch(() => {
        // Users see a plain message. The detail goes to the console so we can still debug it.
        console.log('Failed to load /users/me from', API_URL);

        setState({
          user: null,
          others: [],
          loading: false,
          error: 'Something went wrong. Please try again.',
        });
      });
  }, []);

  return <UserContext.Provider value={state}>{children}</UserContext.Provider>;
}

// Screens call this to read the user so they don't have to fetch
export function useUser() {
  return useContext(UserContext);
}
