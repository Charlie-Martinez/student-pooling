import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  ChoiceChip,
  clockToMinutes,
  EARLIEST_TIME,
  formatClock,
  LATEST_TIME,
  minutesToClock,
  PARKING_DECKS,
  Stepper,
  TIME_STEP,
  toggle,
  WEEKDAYS,
} from '@/components/schedule';
import { colors } from '@/constants/colors';
import { type Group, type PreferenceSet, type Weekday } from '@/lib/api';
import { apiRequest, errorMessage } from '@/lib/api-request';

// Driver included. Same as the backend.
const MAX_GROUP_SIZE = 6;

/**
 * Add or edit a schedule. Opened from Profile and Find Ride for yours, or a
 * group's schedule card for the group's. Pass `setId` to edit one of yours,
 * `groupId` for a group's, or nothing to make a new one of yours.
 */
export default function ScheduleScreen() {
  const router = useRouter();
  const { setId, groupId } = useLocalSearchParams<{ setId?: string; groupId?: string }>();
  const isGroup = groupId !== undefined && groupId !== '';
  const editing = setId !== undefined && setId !== '';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  // A day can only be in one of your schedules
  const [takenDays, setTakenDays] = useState<Weekday[]>([]);
  const [group, setGroup] = useState<Group | null>(null);

  const [days, setDays] = useState<Weekday[]>([]);
  const [arriveBy, setArriveBy] = useState(8 * 60);
  const [leaveAt, setLeaveAt] = useState(17 * 60);
  // Groups only use one deck each way
  const [arrivalDecks, setArrivalDecks] = useState<string[]>([]);
  const [departureDecks, setDepartureDecks] = useState<string[]>([]);
  // Groups only
  const [maxMembers, setMaxMembers] = useState(4);
  const [listed, setListed] = useState(true);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load() {
      try {
        if (isGroup) {
          const loaded = await apiRequest<Group>('/groups/' + groupId);
          setGroup(loaded);
          const schedule = loaded.schedule;
          if (schedule) {
            setDays(schedule.days);
            setArriveBy(clockToMinutes(schedule.arriveBy));
            setLeaveAt(clockToMinutes(schedule.leaveAt));
            setArrivalDecks([schedule.arrivalDeck]);
            setDepartureDecks([schedule.departureDeck]);
            setMaxMembers(schedule.maxMembers);
            setListed(schedule.listed);
          } else {
            setMaxMembers(Math.max(4, loaded.members.length));
          }
        } else {
          const sets = await apiRequest<PreferenceSet[]>('/users/me/preference-sets');
          let found = false;
          const taken: Weekday[] = [];
          for (const set of sets) {
            if (set.id === setId) {
              found = true;
              setDays(set.days);
              setArriveBy(clockToMinutes(set.arriveBy));
              setLeaveAt(clockToMinutes(set.leaveAt));
              setArrivalDecks(set.arrivalDecks);
              setDepartureDecks(set.departureDecks);
            } else {
              for (const day of set.days) {
                taken.push(day);
              }
            }
          }
          setTakenDays(taken);
          if (editing && !found) {
            setLoadError("This schedule doesn't exist anymore.");
          }
        }
      } catch (err) {
        console.log('Failed to load schedule:', err);
        setLoadError("Couldn't load this schedule. Please go back and try again.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [isGroup, groupId, setId, editing]);

  function pickArrivalDeck(deck: string) {
    if (!isGroup) {
      setArrivalDecks(toggle(arrivalDecks, deck));
      return;
    }
    setArrivalDecks([deck]);
    // Most groups go home from where they parked
    if (departureDecks.length === 0) {
      setDepartureDecks([deck]);
    }
  }

  function pickDepartureDeck(deck: string) {
    if (isGroup) {
      setDepartureDecks([deck]);
    } else {
      setDepartureDecks(toggle(departureDecks, deck));
    }
  }

  async function handleSave() {
    if (days.length === 0 || arrivalDecks.length === 0 || departureDecks.length === 0) {
      setError('Pick at least one day, and a deck for each ride.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (isGroup) {
        const body = {
          days,
          arriveBy: minutesToClock(arriveBy),
          arrivalDeck: arrivalDecks[0],
          leaveAt: minutesToClock(leaveAt),
          departureDeck: departureDecks[0],
          maxMembers,
          listed,
        };
        await apiRequest('/groups/' + groupId + '/schedule', { method: 'PUT', body });
      } else {
        const body = {
          days,
          arriveBy: minutesToClock(arriveBy),
          arrivalDecks,
          leaveAt: minutesToClock(leaveAt),
          departureDecks,
        };
        if (editing) {
          await apiRequest('/users/me/preference-sets/' + setId, { method: 'PUT', body });
        } else {
          await apiRequest('/users/me/preference-sets', { method: 'POST', body });
        }
      }
      router.back();
    } catch (err) {
      console.log('Failed to save schedule:', err);
      setError(errorMessage(err, "Couldn't save. Please try again."));
      setSaving(false);
    }
  }

  let title = 'New schedule';
  if (editing) {
    title = 'Edit schedule';
  }
  if (isGroup) {
    title = (group?.name ?? 'Group') + ' schedule';
  }

  const smallestSize = Math.max(2, group?.members.length ?? 0);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.page}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={colors.green} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
      </View>

      {loading ? <ActivityIndicator style={styles.loading} color={colors.green} /> : null}
      {loadError !== '' ? <Text style={styles.message}>{loadError}</Text> : null}

      {!loading && loadError === '' ? (
        <ScrollView contentContainerStyle={styles.content}>
          {!isGroup ? (
            <Text style={styles.hint}>
              Tell us when you need to be on campus so Find Ride can match you with groups going
              your way.
            </Text>
          ) : null}

          <Text style={styles.sectionTitle}>{isGroup ? 'Days you drive' : 'Days'}</Text>
          <View style={styles.chips}>
            {WEEKDAYS.map((weekday) => (
              <ChoiceChip
                key={weekday.code}
                label={weekday.short}
                selected={days.includes(weekday.code)}
                disabled={takenDays.includes(weekday.code)}
                onPress={() => setDays(toggle(days, weekday.code))}
              />
            ))}
          </View>
          {takenDays.length > 0 ? (
            <Text style={styles.hint}>Greyed out days are already in another schedule.</Text>
          ) : null}

          <Text style={styles.sectionTitle}>Getting to campus</Text>
          <Stepper
            label="Arrive by"
            value={formatClock(minutesToClock(arriveBy))}
            onDecrease={() => setArriveBy(arriveBy - TIME_STEP)}
            onIncrease={() => setArriveBy(arriveBy + TIME_STEP)}
            canDecrease={arriveBy - TIME_STEP >= EARLIEST_TIME}
            canIncrease={arriveBy + TIME_STEP < leaveAt}
          />
          <Text style={styles.hint}>
            {isGroup ? 'Where the car parks' : "Decks you're okay being dropped off at"}
          </Text>
          <View style={styles.chips}>
            {PARKING_DECKS.map((deck) => (
              <ChoiceChip
                key={deck}
                label={deck}
                selected={arrivalDecks.includes(deck)}
                onPress={() => pickArrivalDeck(deck)}
              />
            ))}
          </View>

          <Text style={styles.sectionTitle}>Going home</Text>
          <Stepper
            label={isGroup ? 'Leave at' : 'Ready to leave at'}
            value={formatClock(minutesToClock(leaveAt))}
            onDecrease={() => setLeaveAt(leaveAt - TIME_STEP)}
            onIncrease={() => setLeaveAt(leaveAt + TIME_STEP)}
            canDecrease={leaveAt - TIME_STEP > arriveBy}
            canIncrease={leaveAt + TIME_STEP <= LATEST_TIME}
          />
          <Text style={styles.hint}>
            {isGroup
              ? 'Where riders meet the car'
              : "Like when your last class lets out. Decks you're okay being picked up from:"}
          </Text>
          <View style={styles.chips}>
            {PARKING_DECKS.map((deck) => (
              <ChoiceChip
                key={deck}
                label={deck}
                selected={departureDecks.includes(deck)}
                onPress={() => pickDepartureDeck(deck)}
              />
            ))}
          </View>

          {isGroup ? (
            <>
              <Text style={styles.sectionTitle}>Group</Text>
              <Stepper
                label="People, including you"
                value={String(maxMembers)}
                onDecrease={() => setMaxMembers(maxMembers - 1)}
                onIncrease={() => setMaxMembers(maxMembers + 1)}
                canDecrease={maxMembers - 1 >= smallestSize}
                canIncrease={maxMembers + 1 <= MAX_GROUP_SIZE}
              />
              <View style={styles.switchRow}>
                <View style={styles.switchText}>
                  <Text style={styles.switchLabel}>Show on Find Ride</Text>
                  <Text style={styles.hint}>
                    Riders with a matching schedule can ask to join. You decide who gets in.
                  </Text>
                </View>
                <Switch
                  value={listed}
                  onValueChange={setListed}
                  trackColor={{ false: colors.border, true: colors.green }}
                  thumbColor={colors.white}
                />
              </View>
            </>
          ) : null}

          {error !== '' ? <Text style={styles.errorText}>{error}</Text> : null}

          <Pressable
            style={({ pressed }) => [styles.button, (pressed || saving) && styles.pressed]}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Text style={styles.buttonText}>Save schedule</Text>
            )}
          </Pressable>
        </ScrollView>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 10 },
  loading: { marginTop: 40 },
  message: { padding: 20, fontSize: 16, color: colors.textLight },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.white,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
  },
  headerTitle: { flex: 1, fontSize: 18, fontWeight: 'bold', color: colors.text },

  sectionTitle: { fontSize: 13, fontWeight: 'bold', color: colors.textLight, marginTop: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { fontSize: 12, color: colors.textLight },
  errorText: { fontSize: 13, color: colors.red },

  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  switchText: { flex: 1, gap: 2 },
  switchLabel: { fontSize: 14, fontWeight: 'bold', color: colors.text },

  button: {
    backgroundColor: colors.green,
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
    marginTop: 10,
  },
  buttonText: { fontSize: 16, fontWeight: 'bold', color: colors.white },
  pressed: { opacity: 0.6 },
});
