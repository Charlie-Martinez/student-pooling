import { Feather } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';
import { useUser } from '@/lib/user-context';

export default function HomeScreen() {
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
        <View style={styles.greetingRow}>
          <View>
            <Text style={styles.greeting}>Hey, {user.firstName}!</Text>
            <Text style={styles.greetingSmall}>Ready to share a ride today?</Text>
          </View>
          <View style={styles.avatar}>
            <Text style={styles.avatarLetter}>{user.firstName[0]}</Text>
          </View>
        </View>

        {/* The hero card which is empty for now until groups exist in the backend. */}
        <View style={styles.greenCard}>
          <Text style={styles.overline}>YOUR NEXT RIDE</Text>
          <Text style={styles.greenCardTitle}>Nothing yet</Text>
          <Text style={styles.greenCardSub}>
            Join a carpool group and your next ride shows up here.
          </Text>
        </View>

        <View style={styles.actionRow}>
          <Link href="/find-ride" asChild>
            <Pressable style={styles.actionCard}>
              <View style={styles.iconSquareGreen}>
                <Feather name="search" size={20} color={colors.green} />
              </View>
              <Text style={styles.actionTitle}>Find a Group</Text>
              <Text style={styles.actionSub}>Browse rides</Text>
            </Pressable>
          </Link>

          <Link href="/offer-ride" asChild>
            <Pressable style={styles.actionCard}>
              <View style={styles.iconSquareGold}>
                <Feather name="plus" size={20} color={colors.gold} />
              </View>
              <Text style={styles.actionTitle}>Start a Group</Text>
              <Text style={styles.actionSub}>Drive others</Text>
            </Pressable>
          </Link>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 16 },
  message: { padding: 20, fontSize: 16, color: colors.textLight },

  greetingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  greeting: { fontSize: 24, fontWeight: 'bold', color: colors.text },
  greetingSmall: { fontSize: 13, color: colors.textLight, marginTop: 2 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.greenTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { fontSize: 20, fontWeight: 'bold', color: colors.green },

  greenCard: {
    backgroundColor: colors.green,
    borderRadius: 16,
    padding: 20,
    gap: 4,
  },
  overline: { fontSize: 12, fontWeight: 'bold', color: colors.gold },
  greenCardTitle: { fontSize: 28, fontWeight: 'bold', color: colors.white },
  greenCardSub: { fontSize: 13, color: colors.greenTint },

  actionRow: { flexDirection: 'row', gap: 12 },
  actionCard: {
    flex: 1,
    gap: 6,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  iconSquareGreen: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.greenTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSquareGold: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.goldTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTitle: { fontSize: 15, fontWeight: 'bold', color: colors.text },
  actionSub: { fontSize: 11, color: colors.textLight },

});
