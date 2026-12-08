import { Feather, Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatClock, formatDays, WEEKDAYS } from '@/components/schedule';
import { colors } from '@/constants/colors';
import { type PreferenceSet, type User } from '@/lib/api';
import { apiRequest } from '@/lib/api-request';
import { useAuth } from '@/lib/auth-context';
import { confirmAction } from '@/lib/confirm';
import {
  arePhoneNotificationsBlocked,
  getNotificationsEnabled,
  setNotificationsEnabled,
} from '@/lib/notifications';
import { useUser } from '@/lib/user-context';

/**
 * Not in the tab bar. Opened by tapping your initial at the top of Home.
 * Shows your details, your campus schedules, the notifications switch, and
 * log out.
 */
export default function ProfileScreen() {
  const { user, loading, error } = useUser();
  const [editing, setEditing] = useState(false);

  if (loading) {
    return (
      <SafeAreaView style={styles.page}>
        <TopBar />
        <Text style={styles.message}>Loading...</Text>
      </SafeAreaView>
    );
  }

  // Still show log out when the profile can't load, so nobody gets stuck.
  if (error !== '') {
    return (
      <SafeAreaView style={styles.page}>
        <TopBar />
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
        <TopBar />
        <View style={styles.content}>
          <Text style={styles.message}>No user to show.</Text>
          <LogOutButton />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <TopBar />
      <KeyboardAvoidingView style={styles.page} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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

          {editing ? (
            <EditProfile user={user} onDone={() => setEditing(false)} />
          ) : (
            <>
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

              <Pressable
                style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}
                onPress={() => setEditing(true)}
              >
                <Feather name="edit-2" size={16} color={colors.green} />
                <Text style={styles.outlineButtonText}>Edit profile</Text>
              </Pressable>
            </>
          )}

          <CampusSchedule />

          {/* The web version doesn't get notifications, so there's nothing to turn off. */}
          {Platform.OS !== 'web' ? <NotificationSettings /> : null}

          <LogOutButton />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Back arrow and title. Profile isn't in the tab bar, so this is the obvious
// way out. It always goes to Home since that's the only way in.
function TopBar() {
  const router = useRouter();

  return (
    <View style={styles.topBar}>
      <Pressable onPress={() => router.navigate('/')} hitSlop={12} accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={26} color={colors.green} />
      </Pressable>
      <Text style={styles.topBarTitle}>Profile</Text>
    </View>
  );
}

// --- Edit profile ---

function EditProfile({ user, onDone }: { user: User; onDone: () => void }) {
  const { updateProfile } = useUser();

  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [homeAddress, setHomeAddress] = useState(user.homeAddress);
  const [hasCar, setHasCar] = useState(user.hasCar);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSave() {
    if (!firstName.trim() || !lastName.trim() || !homeAddress.trim()) {
      setError('Fill in your name and home address.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await updateProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        homeAddress: homeAddress.trim(),
        hasCar,
      });
      onDone();
    } catch (err) {
      console.log('Failed to update profile:', err);
      setError("Couldn't save your changes. Please try again.");
      setSaving(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.label}>First name</Text>
      <TextInput style={styles.input} value={firstName} onChangeText={setFirstName} />

      <Text style={styles.label}>Last name</Text>
      <TextInput style={styles.input} value={lastName} onChangeText={setLastName} />

      <Text style={styles.label}>Home address</Text>
      <TextInput style={styles.input} value={homeAddress} onChangeText={setHomeAddress} />
      <Text style={styles.label}>
        Only your group&apos;s driver and people you agree to share with can see this.
      </Text>

      <View style={styles.switchRow}>
        <Text style={styles.value}>I have a car</Text>
        <Switch
          value={hasCar}
          onValueChange={setHasCar}
          trackColor={{ false: colors.border, true: colors.green }}
          thumbColor={colors.white}
        />
      </View>

      {error !== '' ? <Text style={styles.errorText}>{error}</Text> : null}

      <View style={styles.buttonRow}>
        <Pressable
          style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
          onPress={onDone}
          disabled={saving}
        >
          <Text style={styles.value}>Cancel</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.saveButton, (pressed || saving) && styles.pressed]}
          onPress={handleSave}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color={colors.white} />
          ) : (
            <Text style={styles.saveText}>Save</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

// --- Campus schedule ---

function CampusSchedule() {
  const router = useRouter();

  const [sets, setSets] = useState<PreferenceSet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadSets = useCallback(async () => {
    try {
      setSets(await apiRequest<PreferenceSet[]>('/users/me/preference-sets'));
      setError('');
    } catch (err) {
      console.log('Failed to load preference sets:', err);
      setError("Couldn't load your campus schedule.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSets();
    }, [loadSets])
  );

  async function deleteSet(set: PreferenceSet) {
    const confirmed = await confirmAction({
      title: 'Delete schedule',
      message: `Delete your ${formatDays(set.days)} schedule?`,
      confirmText: 'Delete',
    });
    if (!confirmed) {
      return;
    }

    try {
      await apiRequest('/users/me/preference-sets/' + set.id, { method: 'DELETE' });
      await loadSets();
    } catch (err) {
      console.log('Failed to delete preference set:', err);
      setError("Couldn't delete that schedule. Please try again.");
    }
  }

  // Hide Add days once all 7 days are used
  let daysUsed = 0;
  for (const set of sets) {
    daysUsed = daysUsed + set.days.length;
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Campus schedule</Text>
      {loading ? <ActivityIndicator color={colors.green} /> : null}
      {error !== '' ? <Text style={styles.errorText}>{error}</Text> : null}

      {!loading && sets.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.value}>No schedule yet</Text>
          <Text style={styles.label}>
            Add the days you go to campus and when, so Find Ride can match you with groups.
          </Text>
        </View>
      ) : null}

      {sets.map((set) => (
        <View key={set.id} style={styles.card}>
          <View style={styles.cardTop}>
            <Text style={[styles.value, styles.grow]}>{formatDays(set.days)}</Text>
            <Pressable
              onPress={() => router.push({ pathname: '/schedule', params: { setId: set.id } })}
              hitSlop={8}
              accessibilityLabel="Edit schedule"
            >
              <Feather name="edit-2" size={18} color={colors.green} />
            </Pressable>
            <Pressable onPress={() => deleteSet(set)} hitSlop={8} accessibilityLabel="Delete schedule">
              <Feather name="trash-2" size={18} color={colors.red} />
            </Pressable>
          </View>
          <Text style={styles.label}>
            Arrive by {formatClock(set.arriveBy)} at {set.arrivalDecks.join(', ')}
          </Text>
          <Text style={styles.label}>
            Leave at {formatClock(set.leaveAt)} from {set.departureDecks.join(', ')}
          </Text>
        </View>
      ))}

      {!loading && daysUsed < WEEKDAYS.length ? (
        <Pressable
          style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}
          onPress={() => router.push('/schedule')}
        >
          <Feather name="plus" size={18} color={colors.green} />
          <Text style={styles.outlineButtonText}>Add days</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// --- Notifications ---

// One switch for every notification on this phone: messages, friend and join
// requests, and ride reminders. The work is in lib/notifications.ts.
function NotificationSettings() {
  // null until the saved setting loads, so the switch doesn't flash on then off.
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getNotificationsEnabled().then(setEnabled);
    arePhoneNotificationsBlocked().then(setBlocked);
  }, []);

  async function toggle(value: boolean) {
    setEnabled(value);
    setSaving(true);
    setError('');
    try {
      await setNotificationsEnabled(value);
      // Turning them on can show the phone's permission prompt, so check again.
      setBlocked(await arePhoneNotificationsBlocked());
    } catch (err) {
      console.log('Failed to change notifications:', err);
      setEnabled(!value);
      setError("Couldn't change your notifications. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Notifications</Text>
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <View style={styles.grow}>
            <Text style={styles.value}>Notifications</Text>
            <Text style={styles.label}>Messages, friend and join requests, and ride reminders</Text>
          </View>
          {enabled === null ? (
            <ActivityIndicator color={colors.green} />
          ) : (
            <Switch
              value={enabled}
              onValueChange={toggle}
              disabled={saving}
              trackColor={{ false: colors.border, true: colors.green }}
              thumbColor={colors.white}
            />
          )}
        </View>
        {enabled && blocked ? (
          <Text style={styles.label}>
            Notifications are blocked in your phone&apos;s settings. Allow them there to get them.
          </Text>
        ) : null}
      </View>
      {error !== '' ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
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

  async function confirmLogOut() {
    const confirmed = await confirmAction({
      title: 'Log out',
      message: 'Are you sure you want to log out?',
      confirmText: 'Log out',
    });
    if (confirmed) {
      logOut();
    }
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

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.white,
    borderBottomColor: colors.border,
    borderBottomWidth: 1,
  },
  topBarTitle: { flex: 1, fontSize: 18, fontWeight: 'bold', color: colors.text },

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
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  grow: { flex: 1 },
  label: { fontSize: 12, color: colors.textLight },
  value: { fontSize: 15, fontWeight: 'bold', color: colors.text },

  section: { gap: 8, paddingTop: 8 },
  sectionTitle: { fontSize: 13, fontWeight: 'bold', color: colors.textLight },
  errorText: { fontSize: 13, color: colors.red },

  outlineButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderColor: colors.green,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  outlineButtonText: { fontSize: 15, fontWeight: 'bold', color: colors.green },
  pressed: { opacity: 0.6 },

  input: {
    backgroundColor: colors.greenTint,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    color: colors.text,
    marginBottom: 6,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  buttonRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  cancelButton: {
    flex: 1,
    alignItems: 'center',
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
  },
  saveButton: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.green,
    borderRadius: 10,
    padding: 14,
  },
  saveText: { fontSize: 15, fontWeight: 'bold', color: colors.white },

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
