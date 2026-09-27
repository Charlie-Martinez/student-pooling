import { Ionicons } from '@expo/vector-icons';
import { Stack, Tabs } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { colors } from '@/constants/colors';
import { UserProvider } from '@/lib/user-context';

SplashScreen.preventAutoHideAsync();

export default function AuthLayout() {
  // Hide the splash screen once the app is ready.
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="/login.tsx" />
      <Stack.Screen name="/signup.tsx" />
    </Stack>
  );
}
