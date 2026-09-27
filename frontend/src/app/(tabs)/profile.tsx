import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';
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
        <Text style={styles.message}>No user to show.</Text>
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
      </ScrollView>
    </SafeAreaView>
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
});
