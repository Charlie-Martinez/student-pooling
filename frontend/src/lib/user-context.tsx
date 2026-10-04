// This finds who's signed in and holds that for the whole app so only one fetch.
//
// Does not: define the API address or the User type - those are in api.ts.
//
// If a screen ever needs fresh data, like after editing a profile, then we can
// just add a refresh() function here.

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { API_URL, type User } from './api';
import { auth } from './firebase';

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
    // This only runs once someone is logged in, since the tabs (which this
    // wraps) are hidden until then. Send their login token so the server knows
    // who's asking (see getSignedInUser in auth.go). getIdToken gets a fresh
    // one if the saved token has expired.
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) {
      return;
    }

    firebaseUser
      .getIdToken()
      .then((token) =>
        fetch(API_URL + '/users/me', {
          headers: { Authorization: 'Bearer ' + token },
        })
      )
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
