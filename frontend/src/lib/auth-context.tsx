// Keeps track of whether someone is logged in with Firebase, and has the
// functions the login and sign up screens call.
//
// Does not: load the person's profile from the Go API. That's user-context.tsx,
// which only runs once someone is logged in.

import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { auth } from './firebase';
import { forgetPushToken } from './notifications';

/** What {@link useAuth} gives back. */
type AuthState = {
  /** Who's logged in, or `null` if nobody is. */
  firebaseUser: FirebaseUser | null;
  /** `true` until Firebase says whether a saved login exists. */
  checking: boolean;
  /** Logs in. Throws a Firebase error if it fails (see {@link getAuthErrorMessage}). */
  signIn: (email: string, password: string) => Promise<void>;
  /** Makes an account and logs into it. Throws a Firebase error if it fails. */
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/**
 * Tracks the Firebase login for everything inside it. Wraps the whole app
 * (see app/_layout.tsx).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    // Firebase calls this right away with any saved login, then again every
    // time someone logs in or out. Returns a function that stops listening.
    return onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setChecking(false);
    });
  }, []);

  // The screens don't navigate after these. When firebaseUser changes,
  // app/_layout.tsx swaps between the login screens and the tabs by itself.
  async function signIn(email: string, password: string) {
    await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  }

  async function signUp(email: string, password: string) {
    await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
  }

  async function signOut() {
    // Before logging out, while the server still knows who this is.
    await forgetPushToken();
    await firebaseSignOut(auth);
  }

  return (
    <AuthContext.Provider value={{ firebaseUser, checking, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

/**
 * Who's logged in, plus the log in, sign up and log out functions.
 *
 * @throws Error if used outside {@link AuthProvider}.
 */
export function useAuth() {
  const state = useContext(AuthContext);
  if (!state) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return state;
}

/**
 * Whether an email ends in `@charlotte.edu` or `@uncc.edu`, ignoring capitals
 * and spaces. The Go server only lets school emails in (see getSignedInUser in
 * auth.go), so we check here too and tell people before Firebase makes an
 * account.
 */
export function isSchoolEmail(email: string) {
  const lower = email.trim().toLowerCase();
  return lower.endsWith('@charlotte.edu') || lower.endsWith('@uncc.edu');
}

/**
 * Turns a Firebase login error into something a person can read. The full
 * error goes to the console so we can still debug it.
 *
 * @param error - Whatever `signIn` or `signUp` threw.
 */
export function getAuthErrorMessage(error: unknown) {
  console.log('Firebase auth error:', error);

  const code = (error as { code?: string })?.code;
  switch (code) {
    case 'auth/invalid-email':
      return 'That email address is not valid.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email or password is incorrect.';
    case 'auth/email-already-in-use':
      return 'An account with that email already exists. Try logging in.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'Could not connect. Check your internet and try again.';
    default:
      return 'Something went wrong. Please try again.';
  }
}
