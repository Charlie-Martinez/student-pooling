// Sets up Firebase login for the phone app (iOS and Android).
// The web version is firebase.web.ts, and Expo picks the right file by itself.
//
// Firebase only handles logging in. All our data still goes through the Go API.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeApp } from 'firebase/app';
// eslint-disable-next-line import/no-duplicates -- kept separate so the @ts-ignore below only covers one import
import { initializeAuth } from 'firebase/auth';
// @ts-ignore: getReactNativePersistence exists when the app runs, but Firebase
// left it out of their TypeScript types (a known Firebase bug), so TypeScript
// thinks it's missing.
// eslint-disable-next-line import/no-duplicates
import { getReactNativePersistence } from 'firebase/auth';

import { firebaseConfig } from './firebase-config';

const app = initializeApp(firebaseConfig);

/**
 * Firebase login for the phone app. Most code should use `useAuth()` from
 * auth-context.tsx instead of this.
 *
 * Logins are saved in AsyncStorage (the phone's storage), which keeps people
 * logged in after they close the app.
 */
export const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage),
});
