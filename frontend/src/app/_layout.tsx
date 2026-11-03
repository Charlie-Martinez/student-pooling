import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { AuthProvider, useAuth } from '@/lib/auth-context';
import { LiveProvider } from '@/lib/live';

SplashScreen.preventAutoHideAsync();

/**
 * The whole app. Tracks the Firebase login for every screen (see
 * AuthProvider) and keeps the live connection open while logged in (see
 * LiveProvider).
 */
export default function RootLayout() {
  return (
    <AuthProvider>
      <LiveProvider>
        <RootStack />
      </LiveProvider>
    </AuthProvider>
  );
}

// Shows the login screens or the logged in screens depending on whether
// someone is logged in, and keeps the splash screen up until we know.
function RootStack() {
  const { firebaseUser, checking } = useAuth();

  // Keep the splash screen up until Firebase knows if there's a saved login,
  // so a logged in person doesn't see the login screen flash first.
  useEffect(() => {
    if (!checking) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [checking]);

  if (checking) {
    return null;
  }

  // Logged in people only get the tabs and everyone else only gets the login
  // screens. When someone logs in or out, Expo Router switches over by itself.
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={firebaseUser !== null}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="chat/[userId]" />
        <Stack.Screen name="add-to-group/[userId]" />
        <Stack.Screen name="create-group" />
        <Stack.Screen name="group/[groupId]" />
        <Stack.Screen name="schedule" />
      </Stack.Protected>
      <Stack.Protected guard={firebaseUser === null}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}
