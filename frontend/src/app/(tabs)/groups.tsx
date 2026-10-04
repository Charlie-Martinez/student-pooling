import { Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GroupCard } from '@/components/group-card';
import { colors } from '@/constants/colors';
import { useGroups } from '@/lib/use-groups';
import { useUser } from '@/lib/user-context';

/**
 * Every group you're in, plus a way to start a new one. Tapping a group opens
 * it (app/group/[groupId].tsx).
 */
export default function GroupsScreen() {
  const router = useRouter();
  const { user } = useUser();
  const { groups, loading, error, reload } = useGroups();
  const [refreshing, setRefreshing] = useState(false);

  async function handleRefresh() {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        <View style={styles.heading}>
          <Text style={styles.title}>Groups</Text>
          <Text style={styles.subtitle}>Your carpool groups</Text>
        </View>

        {/* Not a <Link asChild>: it drops a style written as a function, like
            this pressed style, so the button would lose its look. */}
        <Pressable
          style={({ pressed }) => [styles.startButton, pressed && styles.pressed]}
          onPress={() => router.push('/create-group')}
        >
          <Feather name="plus" size={18} color={colors.white} />
          <Text style={styles.startButtonText}>Start a group</Text>
        </Pressable>

        {loading ? (
          <ActivityIndicator color={colors.green} />
        ) : error !== '' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Couldn&apos;t load groups</Text>
            <Text style={styles.cardText}>{error} Pull down to retry.</Text>
          </View>
        ) : groups.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No groups yet</Text>
            <Text style={styles.cardText}>
              Start a group and add your friends, or ask a friend to add you to theirs.
            </Text>
          </View>
        ) : (
          groups.map((group) => <GroupCard key={group.id} group={group} myId={user?.id ?? ''} />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12 },

  heading: { gap: 2 },
  title: { fontSize: 24, fontWeight: 'bold', color: colors.text },
  subtitle: { fontSize: 13, color: colors.textLight },

  startButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.green,
    borderRadius: 16,
    padding: 14,
  },
  startButtonText: { fontSize: 15, fontWeight: 'bold', color: colors.white },
  pressed: { opacity: 0.6 },

  card: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  cardTitle: { fontSize: 15, fontWeight: 'bold', color: colors.text },
  cardText: { fontSize: 13, color: colors.textLight },
});
