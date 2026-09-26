import { Feather } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import { colors } from '@/constants/colors';
import { UserProvider } from '@/lib/user-context';

SplashScreen.preventAutoHideAsync();

export default function TabLayout() {
  // Hide the splash screen once the app is ready.
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <UserProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.green,
          tabBarInactiveTintColor: colors.textLight,
          tabBarStyle: {
            backgroundColor: colors.white,
            borderTopColor: colors.border,
          },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ color }) => <Feather name="home" size={22} color={color} />,
          }}
        />

        <Tabs.Screen
          name="find-ride"
          options={{
            title: 'Find Ride',
            tabBarIcon: ({ color }) => <Feather name="search" size={22} color={color} />,
          }}
        />

        <Tabs.Screen
          name="offer-ride"
          options={{
            title: 'Offer Ride',
            tabBarIcon: ({ color }) => <Feather name="plus-circle" size={22} color={color} />,
          }}
        />

        <Tabs.Screen
          name="messages"
          options={{
            title: 'Messages',
            tabBarIcon: ({ color }) => <Feather name="message-circle" size={22} color={color} />,
          }}
        />

        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ color }) => <Feather name="user" size={22} color={color} />,
          }}
        />
      </Tabs>
    </UserProvider>
  );
}
