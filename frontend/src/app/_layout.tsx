import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // Hide the splash screen once the app is ready.
  let isAuth = true; // Todo: link up auth cred from backend
  const router = useRouter();

  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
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
