import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { colors } from '@/constants/colors';
import { UserProvider } from '@/lib/user-context';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Hide the splash screen once the app is ready.
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  let isAuth = false; //
  const router = useRouter();
  useEffect(() => {
    if (!isAuth) {
      router.replace('/(auth)/login');
    } else {
      router.replace('/(tabs)');
    }
  }, []);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="/(tabs)" />
      <Stack.Screen name="/(auth)" />
    </Stack>
  );
}
