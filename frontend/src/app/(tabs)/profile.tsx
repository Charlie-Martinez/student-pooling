import { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';
import { useAuth } from '@/lib/auth-context';
import { useUser } from '@/lib/user-context';

export default function ProfileScreen() {
  const { user, loading, error } = useUser();

  if (loading) {
    return (
      <SafeAreaView style={styles.page}>
        <Text style={styles.message}>Loading...</Text>
      </SafeAreaView>
    );
  }

  // Still show log out when the profile can't load, so nobody gets stuck.
  if (error !== '') {
    return (
      <SafeAreaView style={styles.page}>
        <View style={styles.content}>
          <Text style={styles.message}>{error}</Text>
          <LogOutButton />
        </View>
      </SafeAreaView>
    );
  }

  if (user === null) {
    return (
      <SafeAreaView style={styles.page}>
        <View style={styles.content}>
          <Text style={styles.message}>No user to show.</Text>
          <LogOutButton />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.avatar}>
            <Text style={styles.avatarLetters}>
              {user.firstName[0]}
              {user.lastName[0]}
            </Text>
          </View>
          <Text style={styles.name}>
            {user.firstName} {user.lastName}
          </Text>
          <Text style={styles.email}>{user.email}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Home address</Text>
          <Text style={styles.value}>{user.homeAddress}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Has a car</Text>
          <Text style={styles.value}>{user.hasCar ? 'Yes' : 'No'}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Role</Text>
          <Text style={styles.value}>{user.hasCar ? 'Driver' : 'Rider'}</Text>
        </View>

        <Text style={styles.footnote}>
          Editing your profile is coming soon.
        </Text>

        <LogOutButton />
      </ScrollView>
    </SafeAreaView>
  );
}

// Asks first, then logs out. app/_layout.tsx sees nobody is logged in and
// goes back to the login screen by itself.
function LogOutButton() {
  const { signOut } = useAuth();
  const [error, setError] = useState('');

  async function logOut() {
    try {
      await signOut();
    } catch (err) {
      console.log('Failed to log out:', err);
      setError("Couldn't log out. Please try again.");
    }
  }

  function confirmLogOut() {
    // Alert does nothing on the web version, so use the browser's own box there.
    if (Platform.OS === 'web') {
      if (window.confirm('Are you sure you want to log out?')) {
        logOut();
      }
      return;
    }

    Alert.alert('Log out', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: logOut },
    ]);
  }

  return (
    <View style={styles.logOutSection}>
      <Pressable
        style={({ pressed }) => [styles.logOutButton, pressed && styles.logOutButtonPressed]}
        onPress={confirmLogOut}
      >
        <Text style={styles.logOutText}>Log out</Text>
      </Pressable>
      {error !== '' ? <Text style={styles.logOutError}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12 },
  message: { padding: 20, fontSize: 16, color: colors.textLight },

  header: { alignItems: 'center', gap: 6, paddingVertical: 16 },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  avatarLetters: { fontSize: 32, fontWeight: 'bold', color: colors.white },
  name: { fontSize: 24, fontWeight: 'bold', color: colors.text },
  email: { fontSize: 14, color: colors.textLight },

  card: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 4,
  },
  label: { fontSize: 12, color: colors.textLight },
  value: { fontSize: 15, fontWeight: 'bold', color: colors.text },

  footnote: {
    fontSize: 12,
    color: colors.textLight,
    textAlign: 'center',
    paddingTop: 8,
  },

  logOutSection: { paddingTop: 12, gap: 8 },
  logOutButton: {
    backgroundColor: colors.white,
    borderColor: colors.red,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
  },
  logOutButtonPressed: { opacity: 0.6 },
  logOutText: { fontSize: 15, fontWeight: 'bold', color: colors.red },
  logOutError: { fontSize: 13, color: colors.red, textAlign: 'center' },
});
