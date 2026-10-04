// Sets up Firebase login for the web version of the app.
// The phone version is firebase.ts, and Expo picks the right file by itself.
//
// In a browser, Firebase saves the login on its own, so people stay logged in
// after refreshing the page.

import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

import { firebaseConfig } from './firebase-config';

const app = initializeApp(firebaseConfig);

/**
 * Firebase login for the web version. Most code should use `useAuth()` from
 * auth-context.tsx instead of this.
 */
export const auth = getAuth(app);
