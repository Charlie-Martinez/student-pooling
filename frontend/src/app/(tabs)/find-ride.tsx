import { Feather, Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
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

import { ChoiceChip, formatClock, formatDays } from '@/components/schedule';
import { colors } from '@/constants/colors';
import { type FindRideResult, type GroupMatch } from '@/lib/api';
import { apiRequest, errorMessage } from '@/lib/api-request';
import { useUser } from '@/lib/user-context';

// A group matches when its times are this close to yours.
const LEEWAY_OPTIONS = [
  { minutes: 15, label: '15 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 hour' },
];

/**
 * The Find Ride tab: groups that fit your schedule, best first, with a button
 * to ask to join.
 */
export default function FindRideScreen() {
  const router = useRouter();
  const { user } = useUser();

  const [leeway, setLeeway] = useState(30);
  const [result, setResult] = useState<FindRideResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Which group's button is loading
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const loadMatches = useCallback(async () => {
    try {
      setResult(await apiRequest<FindRideResult>('/groups/matches?leeway=' + leeway));
      setError('');
    } catch (err) {
      console.log('Failed to load Find Ride matches:', err);
      setError('Something went wrong finding rides.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [leeway]);

  useFocusEffect(
    useCallback(() => {
      loadMatches();
    }, [loadMatches])
  );

  function pickLeeway(minutes: number) {
    if (minutes !== leeway) {
      setLoading(true);
      setLeeway(minutes);
    }
  }

  // POST asks to join, DELETE cancels
  async function changeRequest(match: GroupMatch, method: 'POST' | 'DELETE') {
    let path = '/groups/' + match.id + '/requests';
    if (method === 'DELETE') {
      path = path + '/' + user?.id;
    }

    setBusyId(match.id);
    setActionError('');
    try {
      await apiRequest(path, { method });
      await loadMatches();
    } catch (err) {
      console.log('Failed to change join request:', err);
      setActionError(errorMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusyId(null);
    }
  }

  let results;
  if (loading) {
    results = <ActivityIndicator color={colors.green} />;
  } else if (error !== '' || result === null) {
    results = (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Couldn&apos;t load rides</Text>
        <Text style={styles.cardText}>{error} Pull down to retry.</Text>
      </View>
    );
  } else if (!result.hasSchedule) {
    results = (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Add your campus schedule</Text>
        <Text style={styles.cardText}>
          Tell us which days you go to campus and when, and we&apos;ll show groups going your way.
        </Text>
        <Pressable
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          onPress={() => router.push('/schedule')}
        >
          <Text style={styles.primaryButtonText}>Set up my schedule</Text>
        </Pressable>
      </View>
    );
  } else if (result.matches.length === 0) {
    results = (
      <View style={styles.card}>
        <Text style={styles.cardTitle}>No groups match yet</Text>
        <Text style={styles.cardText}>
          Try a wider time window, or start your own group so riders can find you.
        </Text>
        <Pressable
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          onPress={() => router.push('/create-group')}
        >
          <Text style={styles.primaryButtonText}>Start a group</Text>
        </Pressable>
      </View>
    );
  } else {
    results = (
      <View style={styles.section}>
        {result.matches.map((match) => (
          <MatchCard
            key={match.id}
            match={match}
            busy={busyId === match.id}
            onAskToJoin={() => changeRequest(match, 'POST')}
            onCancelRequest={() => changeRequest(match, 'DELETE')}
          />
        ))}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadMatches();
            }}
          />
        }
      >
        <View style={styles.heading}>
          <Text style={styles.title}>Find a Ride</Text>
          <Text style={styles.subtitle}>Carpool groups that match your campus schedule</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Times within</Text>
          <View style={styles.chips}>
            {LEEWAY_OPTIONS.map((option) => (
              <ChoiceChip
                key={option.minutes}
                label={option.label}
                selected={leeway === option.minutes}
                // Wait for one to load before picking another
                disabled={loading}
                onPress={() => pickLeeway(option.minutes)}
              />
            ))}
          </View>
        </View>

        {actionError !== '' ? <Text style={styles.errorText}>{actionError}</Text> : null}

        {results}

        <Text style={styles.footnote}>
          Group members stay anonymous until the owner lets you in. Once you&apos;re in, the
          driver can see your address for pickups.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

// No names, since members stay hidden until you're let in.
function MatchCard({
  match,
  busy,
  onAskToJoin,
  onCancelRequest,
}: {
  match: GroupMatch;
  busy: boolean;
  onAskToJoin: () => void;
  onCancelRequest: () => void;
}) {
  const schedule = match.schedule;

  let decks = 'Parks at ' + schedule.arrivalDeck;
  if (schedule.departureDeck !== schedule.arrivalDeck) {
    decks = decks + ', picks up at ' + schedule.departureDeck;
  }

  let driverText = 'Still needs a driver';
  if (match.hasDriver) {
    driverText = 'Has a driver';
  }
  if (match.detourMinutes !== undefined) {
    driverText = driverText + ' · up to ' + match.detourMinutes + ' min out of their way';
  }

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {match.name}
        </Text>
        <Text style={styles.cardText}>
          {match.memberCount} of {schedule.maxMembers} spots filled
        </Text>
      </View>

      <View style={styles.infoRow}>
        <Feather name="calendar" size={14} color={colors.textLight} />
        <Text style={styles.cardText}>
          {formatDays(schedule.days)} · Arrives {formatClock(schedule.arriveBy)} · Leaves{' '}
          {formatClock(schedule.leaveAt)}
        </Text>
      </View>

      <View style={styles.infoRow}>
        <Feather name="map-pin" size={14} color={colors.textLight} />
        <Text style={styles.cardText}>{decks}</Text>
        {match.decksMatch ? <Text style={styles.badge}>Your deck</Text> : null}
      </View>

      <View style={styles.infoRow}>
        <Feather name="truck" size={14} color={colors.textLight} />
        <Text style={styles.cardText}>{driverText}</Text>
      </View>

      {/* Can be empty if the group's schedule changed after you asked */}
      {match.matchingDays.length > 0 ? (
        <View style={styles.infoRow}>
          <Ionicons name="checkmark-circle" size={14} color={colors.green} />
          <Text style={styles.fitText}>Fits your schedule on {formatDays(match.matchingDays)}</Text>
        </View>
      ) : null}

      {match.requested ? (
        <View style={styles.requestedRow}>
          <Text style={styles.requestedText}>Asked to join. Waiting on the owner.</Text>
          <Pressable
            style={({ pressed }) => [styles.secondaryButton, (pressed || busy) && styles.pressed]}
            onPress={onCancelRequest}
            disabled={busy}
          >
            <Text style={styles.secondaryButtonText}>Cancel</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          style={({ pressed }) => [styles.primaryButton, (pressed || busy) && styles.pressed]}
          onPress={onAskToJoin}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.primaryButtonText}>Ask to join</Text>
          )}
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 16 },

  heading: { gap: 2 },
  title: { fontSize: 24, fontWeight: 'bold', color: colors.text },
  subtitle: { fontSize: 13, color: colors.textLight },

  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: 'bold', color: colors.textLight },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  errorText: { fontSize: 13, color: colors.red },
  footnote: { fontSize: 12, color: colors.textLight, textAlign: 'center' },

  card: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: 'bold', color: colors.text },
  cardText: { flexShrink: 1, fontSize: 13, color: colors.textLight },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fitText: { flexShrink: 1, fontSize: 13, fontWeight: 'bold', color: colors.green },
  badge: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.gold,
    backgroundColor: colors.goldTint,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },

  primaryButton: {
    backgroundColor: colors.green,
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryButtonText: { fontSize: 15, fontWeight: 'bold', color: colors.white },
  requestedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  requestedText: { flex: 1, fontSize: 13, fontWeight: 'bold', color: colors.gold },
  secondaryButton: {
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  secondaryButtonText: { fontSize: 13, fontWeight: 'bold', color: colors.text },
  pressed: { opacity: 0.6 },
});
