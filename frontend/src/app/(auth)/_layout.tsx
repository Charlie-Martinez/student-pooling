import { Stack } from 'expo-router';

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="/login.tsx" />
      <Stack.Screen name="/signup.tsx" />
    </Stack>
  );
}
