import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { CreateProfile } from '@/components/create-profile';
import { colors } from '@/constants/colors';
import { useNotifications } from '@/lib/notifications';
import { useGroups } from '@/lib/use-groups';
import { UserProvider, useUser } from '@/lib/user-context';

/**
 * The bottom tabs: Home, Find Ride, Groups, Messages and Friends. Profile is
 * here too but hidden from the bar. Loads the signed in person's profile for
 * all of them (see UserProvider).
 */
export default function TabLayout() {
  return (
    <UserProvider>
      <UserTabs />
    </UserProvider>
  );
}

// New people fill in their profile before they get the tabs. Once it's saved,
// useUser() updates and the tabs show up by themselves.
function UserTabs() {
  const { loading, needsProfile } = useUser();

  // Wait to find out if there's a profile, so a new person doesn't see the
  // tabs flash before the form.
  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.green} size="large" />
      </View>
    );
  }

  if (needsProfile) {
    return <CreateProfile />;
  }

  return <Notified />;
}

// Notifications start once someone has a profile, so the server has somewhere
// to send them. Ride reminders follow the groups you're in.
function Notified() {
  const { groups } = useGroups();
  useNotifications(groups);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.green,
        tabBarInactiveTintColor: colors.textLight,
        tabBarStyle: {
          backgroundColor: colors.white,
          borderTopColor: colors.border,
        },
      }}
    >
      {/* Since the Expo 58 update, the icon color's type also allows numbers,
          which Ionicons won't take. It's always one of our colors from
          tabBarActiveTintColor, so "as string" is safe. */}
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'home' : 'home-outline'}
              size={22}
              color={color as string}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="find-ride"
        options={{
          title: 'Find Ride',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'search' : 'search-outline'}
              size={22}
              color={color as string}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="groups"
        options={{
          title: 'Groups',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'car' : 'car-outline'}
              size={22}
              color={color as string}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="messages"
        options={{
          title: 'Messages',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'chatbubble' : 'chatbubble-outline'}
              size={22}
              color={color as string}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="friends"
        options={{
          title: 'Friends',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'people' : 'people-outline'}
              size={22}
              color={color as string}
            />
          ),
        }}
      />

      {/* Not in the tab bar. You get here by tapping your initial at the top
          of Home. It stays a tab so it can read useUser() like the others.
          display: 'none' hides its spot in the tab bar. Don't use href: null,
          since after the Expo 58 update that sends you back to Home. */}
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarItemStyle: { display: 'none' },
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
});
