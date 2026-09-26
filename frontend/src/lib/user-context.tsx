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
    fetch(API_URL + '/users')
      .then((response) => {
        // fetch only fails on network problems so a 500 or 503 still lands
        // here looking like success. Check the status ourselves.
        if (!response.ok) {
          throw new Error('bad status');
        }
        return response.json();
      })
      .then((users: User[]) => {
        // No login yet, so the first user in the list is "me".
        // The list can come back empty, so check before reading from it.
        const me = users.length > 0 ? users[0] : null;

        if (me === null) {
          console.log('The API returned no users.');
        }

        setState({
          user: me,
          others: users.slice(1),
          loading: false,
          error: me === null ? 'Something went wrong. Please try again.' : '',
        });
      })
      .catch(() => {
        // Users see a plain message. The detail goes to the console so we can still debug it.
        console.log('Failed to load users from', API_URL);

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
