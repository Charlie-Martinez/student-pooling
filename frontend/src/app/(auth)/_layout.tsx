import { Stack } from 'expo-router';

/** The login and sign up screens, shown while nobody is logged in. */
export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="signup" />
    </Stack>
  );
}
