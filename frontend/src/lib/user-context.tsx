// This finds who's signed in and holds that for the whole app so only one fetch.
//
// Does not: define the API address or the User type - those are in api.ts.
//
// If a screen ever needs fresh data, like after editing a profile, then we can
// just add a refresh() function here.

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { type NewProfile, type User } from './api';
import { ApiError, apiRequest } from './api-request';

type UserState = {
  user: User | null;     // the signed in person
  needsProfile: boolean; // logged in, but hasn't filled in their profile yet
  loading: boolean;
  error: string;
};

type UserContextValue = UserState & {
  // Saves a new person's profile. Throws if the server says no, so the form
  // can show what went wrong.
  createProfile: (profile: NewProfile) => Promise<void>;
};

const startingState: UserState = {
  user: null,
  needsProfile: false,
  loading: true,
  error: '',
};

const UserContext = createContext<UserContextValue | null>(null);

// Wraps the tabs (see app/(tabs)/_layout.tsx) so every tab can read this.
export function UserProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UserState>(startingState);

  useEffect(() => {
    // This only runs once someone is logged in, since the tabs (which this
    // wraps) are hidden until then.
    apiRequest<User>('/users/me')
      .then((me) => {
        setState({ user: me, needsProfile: false, loading: false, error: '' });
      })
      .catch((err) => {
        // 404 means they have a login but no profile yet (see
        // getMyUserHandler), so the tabs layout shows the create profile form.
        if (err instanceof ApiError && err.status === 404) {
          setState({ user: null, needsProfile: true, loading: false, error: '' });
          return;
        }

        // Users see a plain message. The detail goes to the console so we can still debug it.
        console.log('Failed to load /users/me:', err);

        setState({
          user: null,
          needsProfile: false,
          loading: false,
          error: 'Something went wrong. Please try again.',
        });
      });
  }, []);

  async function createProfile(profile: NewProfile) {
    // The server fills in our ID and email from the login token.
    const created = await apiRequest<User>('/users', { method: 'POST', body: profile });
    setState({ user: created, needsProfile: false, loading: false, error: '' });
  }

  return (
    <UserContext.Provider value={{ ...state, createProfile }}>{children}</UserContext.Provider>
  );
}

// Screens call this to read the user so they don't have to fetch
export function useUser() {
  const value = useContext(UserContext);
  if (!value) {
    throw new Error('useUser must be used inside UserProvider');
  }
  return value;
}
