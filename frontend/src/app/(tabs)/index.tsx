import { Feather } from '@expo/vector-icons';
import { Link, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GroupCard } from '@/components/group-card';
import { clockToMinutes, formatClock, WEEKDAYS } from '@/components/schedule';
import { colors } from '@/constants/colors';
import { type Group } from '@/lib/api';
import { useGroups } from '@/lib/use-groups';
import { useUser } from '@/lib/user-context';

/**
 * The first tab: a greeting, your next ride, buttons to find or start a
 * group, and your groups. Tapping your initial at the top opens your profile.
 */
export default function HomeScreen() {
  const { user, loading, error } = useUser();
  const router = useRouter();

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
          {/* Not a <Link asChild>: it drops a style written as a function, like
              this pressed style, so the circle wouldn't show. */}
          <Pressable
            style={({ pressed }) => [styles.avatar, pressed && styles.avatarPressed]}
            onPress={() => router.navigate('/profile')}
            accessibilityRole="button"
            accessibilityLabel="Your profile"
            hitSlop={8}
          >
            <Text style={styles.avatarLetter}>{user.firstName[0]}</Text>
          </Pressable>
        </View>

        <NextRideCard />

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

          <Link href="/create-group" asChild>
            <Pressable style={styles.actionCard}>
              <View style={styles.iconSquareGold}>
                <Feather name="plus" size={20} color={colors.gold} />
              </View>
              <Text style={styles.actionTitle}>Start a Group</Text>
              <Text style={styles.actionSub}>Drive others</Text>
            </Pressable>
          </Link>
        </View>

        <YourGroups myId={user.id} />
      </ScrollView>
    </SafeAreaView>
  );
}

function NextRideCard() {
  const { groups } = useGroups();
  const ride = findNextRide(groups);

  let title = 'Nothing yet';
  let subtitle = 'Join a carpool group and your next ride shows up here.';
  if (ride !== null) {
    title = ride.day + ' · ' + formatClock(ride.time);
    subtitle = (ride.toCampus ? 'To campus' : 'Home') + ' with ' + ride.group.name;
  }

  return (
    <View style={styles.greenCard}>
      <Text style={styles.overline}>YOUR NEXT RIDE</Text>
      <Text style={styles.greenCardTitle}>{title}</Text>
      <Text style={styles.greenCardSub}>{subtitle}</Text>
    </View>
  );
}

// Checks today first, then each day after, up to a week out.
function findNextRide(groups: Group[]) {
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  for (let daysAhead = 0; daysAhead <= 7; daysAhead++) {
    // getDay() starts on Sunday, but WEEKDAYS starts on Monday
    const weekday = WEEKDAYS[(now.getDay() + 6 + daysAhead) % 7];
    let day = weekday.short;
    if (daysAhead === 0) {
      day = 'Today';
    } else if (daysAhead === 1) {
      day = 'Tomorrow';
    }

    let next: { group: Group; time: string; toCampus: boolean; day: string } | null = null;
    for (const group of groups) {
      const schedule = group.schedule;
      if (!schedule || !schedule.days.includes(weekday.code)) {
        continue;
      }
      for (const time of [schedule.arriveBy, schedule.leaveAt]) {
        // Already happened
        if (daysAhead === 0 && clockToMinutes(time) <= nowMinutes) {
          continue;
        }
        if (next === null || clockToMinutes(time) < clockToMinutes(next.time)) {
          next = { group, time, toCampus: time === schedule.arriveBy, day };
        }
      }
    }

    if (next !== null) {
      return next;
    }
  }
  return null;
}

// The groups you're in. Reloads whenever Home comes into view, so a group
// made on the Start a Group screen shows up as soon as you come back.
function YourGroups({ myId }: { myId: string }) {
  const { groups, loading, error } = useGroups();

  return (
    <View style={styles.groupsSection}>
      <Text style={styles.sectionTitle}>Your groups</Text>
      {loading ? (
        <ActivityIndicator color={colors.green} />
      ) : error !== '' ? (
        <Text style={styles.groupsNote}>{error}</Text>
      ) : groups.length === 0 ? (
        <Text style={styles.groupsNote}>
          You&apos;re not in any groups yet. Start one above.
        </Text>
      ) : (
        groups.map((group) => <GroupCard key={group.id} group={group} myId={myId} />)
      )}
    </View>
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
    // The grey ring makes it look like a button (it opens your profile).
    borderWidth: 2,
    borderColor: colors.grey,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPressed: { opacity: 0.6 },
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

  groupsSection: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: 'bold', color: colors.textLight },
  groupsNote: { fontSize: 14, color: colors.textLight },

});
