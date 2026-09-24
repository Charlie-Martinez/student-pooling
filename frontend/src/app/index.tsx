import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';

function getApiUrl() {
  // The ?. means "only look at hostUri if expoConfig exists".
  const hostUri = Constants.expoConfig?.hostUri;

  if (hostUri) {
    const host = hostUri.split(':')[0];
    return 'http://' + host + ':8080/api';
  }

  return 'http://localhost:8080/api';
}

const API_URL = getApiUrl();

// User shape which matches Go API.
type User = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  homeAddress: string;
  hasCar: boolean;
};

export default function HomeScreen() {
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState('');

  // Runs once when the screen first loads.
  useEffect(() => {
    fetch(API_URL + '/users')
      .then((response) => response.json())
      // There's no login yet, so we just show the first user in the list. 
      // Keep in mind Go API loops over a map to build the list and Go randomizes map order 
      // so with more than one user in the database it's gonna pick a different person each refresh.
      // When auth is added we'll change it to ask for the signed in user by ID to avoid this.
      .then((users) => setUser(users[0]))
      .catch(() => setError('Could not reach the server. Is the Go API running?'));
  }, []);

  if (error !== '') {
    return (
      <SafeAreaView style={styles.page}>
        <Text style={styles.message}>{error}</Text>
      </SafeAreaView>
    );
  }

  if (user === null) {
    return (
      <SafeAreaView style={styles.page}>
        <Text style={styles.message}>Loading...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.greetingRow}>
          <View>
            <Text style={styles.greeting}>Hey, {user.firstName}!</Text>
            <Text style={styles.greetingSmall}>Ready to share a ride today?</Text>
          </View>
          <View style={styles.avatar}>
            <Text style={styles.avatarLetter}>{user.firstName[0]}</Text>
          </View>
        </View>

        <View style={styles.greenCard}>
          <Text style={styles.overline}>YOUR PROFILE</Text>
          <Text style={styles.greenCardTitle}>
            {user.firstName} {user.lastName}
          </Text>
          <Text style={styles.greenCardSub}>{user.email}</Text>
        </View>

        <View style={styles.whiteCard}>
          <Text style={styles.label}>Home address</Text>
          <Text style={styles.value}>{user.homeAddress}</Text>
        </View>

        <View style={styles.whiteCard}>
          <Text style={styles.label}>Has a car</Text>
          <Text style={styles.value}>{user.hasCar ? 'Yes' : 'No'}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: 20,
    gap: 16,
  },
  message: {
    padding: 20,
    fontSize: 16,
    color: colors.textLight,
  },

  greetingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  greeting: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text,
  },
  greetingSmall: {
    fontSize: 13,
    color: colors.textLight,
    marginTop: 2,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.greenTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontSize: 20,
    fontWeight: 'bold',
    color: colors.green,
  },

  greenCard: {
    backgroundColor: colors.green,
    borderRadius: 16,
    padding: 20,
    gap: 4,
  },
  overline: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.gold,
  },
  greenCardTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: colors.white,
  },
  greenCardSub: {
    fontSize: 13,
    color: colors.greenTint,
  },

  whiteCard: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 4,
  },
  label: {
    fontSize: 12,
    color: colors.textLight,
  },
  value: {
    fontSize: 15,
    fontWeight: 'bold',
    color: colors.text,
  },
});
