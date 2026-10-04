import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';
import { type FriendsList, type Group, type PublicUser } from '@/lib/api';
import { apiRequest } from '@/lib/api-request';

// Same limit as maxGroupNameLength in backend/src/groups.go.
const MAX_GROUP_NAME_LENGTH = 60;

/**
 * Make a carpool group and pick which friends to add. Opened from "Start a
 * Group" on the Home tab. You become the group's owner, so you're the one who
 * can add more people later.
 */
export default function CreateGroupScreen() {
  const router = useRouter();

  const [name, setName] = useState('');
  const [friends, setFriends] = useState<PublicUser[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [friendsError, setFriendsError] = useState('');

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  // Set if the group was made but some friends couldn't be added, so the
  // button turns into "Done" instead of making a second group.
  const [createdGroup, setCreatedGroup] = useState<Group | null>(null);

  useEffect(() => {
    apiRequest<FriendsList>('/friends')
      .then((data) => setFriends(data.friends))
      .catch((err) => {
        console.log('Failed to load friends:', err);
        setFriendsError("Couldn't load your friends. You can still make the group and add them later.");
      })
      .finally(() => setLoadingFriends(false));
  }, []);

  function toggleFriend(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  async function handleCreate() {
    const groupName = name.trim();
    if (groupName === '') {
      setError('Give the group a name.');
      return;
    }

    setCreating(true);
    setError('');

    let group: Group;
    try {
      group = await apiRequest<Group>('/groups', { method: 'POST', body: { name: groupName } });
    } catch (err) {
      console.log('Failed to create group:', err);
      setError(err instanceof Error ? err.message : "Couldn't make the group. Please try again.");
      setCreating(false);
      return;
    }

    // Add everyone picked. Keep going if one fails so the rest still get in.
    const failed: string[] = [];
    for (const friend of friends.filter((f) => selectedIds.has(f.id))) {
      try {
        await apiRequest('/groups/' + encodeURIComponent(group.id) + '/members', {
          method: 'POST',
          body: { userId: friend.id },
        });
      } catch (err) {
        console.log('Failed to add', friend.id, 'to group:', err);
        failed.push(friend.firstName || friend.email);
      }
    }

    setCreating(false);

    if (failed.length === 0) {
      // Home reloads its groups when it comes back into view.
      router.back();
      return;
    }

    setCreatedGroup(group);
    setError(
      `Made ${group.name}, but couldn't add ${failed.join(', ')}. ` +
        'You can try again from their Group button on the Friends tab.'
    );
  }

  const selectedCount = selectedIds.size;
  const buttonLabel =
    selectedCount === 0
      ? 'Create group'
      : `Create group with ${selectedCount} friend${selectedCount === 1 ? '' : 's'}`;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.page}>
      <KeyboardAvoidingView style={styles.page} behavior="padding">
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={colors.green} />
          </Pressable>
          <Text style={styles.headerTitle}>Start a Group</Text>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Group name</Text>
            <TextInput
              style={styles.input}
              placeholder="Like Monday Morning Commute"
              placeholderTextColor={colors.textLight}
              value={name}
              onChangeText={setName}
              maxLength={MAX_GROUP_NAME_LENGTH}
              editable={createdGroup === null}
            />
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Add friends</Text>
            {loadingFriends ? (
              <ActivityIndicator color={colors.green} />
            ) : friendsError !== '' ? (
              <Text style={styles.noteText}>{friendsError}</Text>
            ) : friends.length === 0 ? (
              <Text style={styles.noteText}>
                You don&apos;t have any friends to add yet. Find classmates on the Friends tab,
                then add them from there.
              </Text>
            ) : (
              friends.map((friend) => {
                const selected = selectedIds.has(friend.id);
                return (
                  <Pressable
                    key={friend.id}
                    style={[styles.friendRow, selected && styles.friendRowSelected]}
                    onPress={() => toggleFriend(friend.id)}
                    disabled={creating || createdGroup !== null}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: selected }}
                  >
                    <View style={styles.avatar}>
                      <Text style={styles.avatarLetter}>
                        {(friend.firstName || friend.email)[0]?.toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.friendText}>
                      <Text style={styles.friendName} numberOfLines={1}>
                        {friend.firstName} {friend.lastName}
                      </Text>
                      <Text style={styles.friendEmail} numberOfLines={1}>
                        {friend.email}
                      </Text>
                    </View>
                    <Ionicons
                      name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={24}
                      color={selected ? colors.green : colors.border}
                    />
                  </Pressable>
                );
              })
            )}
          </View>

          {error !== '' ? <Text style={styles.errorText}>{error}</Text> : null}

          {createdGroup !== null ? (
            <Pressable style={styles.button} onPress={() => router.back()}>
              <Text style={styles.buttonText}>Done</Text>
            </Pressable>
          ) : (
            <Pressable
              style={({ pressed }) => [styles.button, (pressed || creating) && styles.pressed]}
              onPress={handleCreate}
              disabled={creating}
            >
              {creating ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.buttonText}>{buttonLabel}</Text>
              )}
            </Pressable>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 20 },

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

  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: 'bold', color: colors.textLight },

  input: {
    backgroundColor: colors.greenTint,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    color: colors.text,
  },

  noteText: { fontSize: 14, color: colors.textLight },
  errorText: { fontSize: 13, color: colors.red },

  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  friendRowSelected: { borderColor: colors.green, backgroundColor: colors.greenTint },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.greenTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { fontSize: 16, fontWeight: 'bold', color: colors.green },
  friendText: { flex: 1, gap: 2 },
  friendName: { fontSize: 14, fontWeight: 'bold', color: colors.text },
  friendEmail: { fontSize: 12, color: colors.textLight },

  button: {
    backgroundColor: colors.green,
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
  },
  buttonText: { fontSize: 16, fontWeight: 'bold', color: colors.white },
  pressed: { opacity: 0.6 },
});
