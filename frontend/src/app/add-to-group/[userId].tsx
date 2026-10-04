import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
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
import { type Group } from '@/lib/api';
import { apiRequest } from '@/lib/api-request';
import { auth } from '@/lib/firebase';

// Same limit as maxGroupNameLength in backend/src/groups.go.
const MAX_GROUP_NAME_LENGTH = 60;

// Pick one of your groups to add a friend to, or make a new one for them.
// Opened from a friend's "Group" button on the Friends tab.
//
/**
 * Only groups you own are listed, because only a group's owner can add
 * people to it.
 */
export default function AddToGroupScreen() {
  const router = useRouter();
  const { userId, name } = useLocalSearchParams<{ userId: string; name?: string }>();
  const friendName = name || 'your friend';

  // With real logins the Firebase account ID is the same as our user ID.
  const myId = auth.currentUser?.uid ?? '';

  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [newGroupName, setNewGroupName] = useState('');
  const [busyGroupId, setBusyGroupId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [added, setAdded] = useState('');

  useEffect(() => {
    apiRequest<Group[]>('/groups')
      .then((data) => setGroups(data.filter((group) => group.ownerId === myId)))
      .catch((err) => {
        console.log('Failed to load groups:', err);
        setLoadError('Something went wrong loading your groups.');
      })
      .finally(() => setLoading(false));
  }, [myId]);

  async function addToGroup(groupId: string) {
    const updated = await apiRequest<Group>(
      '/groups/' + encodeURIComponent(groupId) + '/members',
      { method: 'POST', body: { userId } }
    );
    setGroups((current) => current.map((group) => (group.id === updated.id ? updated : group)));
    setAdded(`Added ${friendName} to ${updated.name}.`);
  }

  async function handleAdd(groupId: string) {
    setBusyGroupId(groupId);
    setError('');
    setAdded('');
    try {
      await addToGroup(groupId);
    } catch (err) {
      console.log('Failed to add to group:', err);
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusyGroupId(null);
    }
  }

  // Makes the group, then adds the friend to it straight away.
  async function handleCreate() {
    const groupName = newGroupName.trim();
    if (groupName === '') {
      setError('Give the group a name.');
      return;
    }

    setCreating(true);
    setError('');
    setAdded('');
    try {
      const created = await apiRequest<Group>('/groups', {
        method: 'POST',
        body: { name: groupName },
      });
      setGroups((current) => [created, ...current]);
      setNewGroupName('');
      await addToGroup(created.id);
    } catch (err) {
      console.log('Failed to create group:', err);
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.page}>
      <KeyboardAvoidingView style={styles.page} behavior="padding">
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={colors.green} />
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Add {friendName} to a group
          </Text>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {added !== '' ? (
            <View style={styles.successBox}>
              <Ionicons name="checkmark-circle" size={20} color={colors.green} />
              <Text style={styles.successText}>{added}</Text>
            </View>
          ) : null}
          {error !== '' ? <Text style={styles.errorText}>{error}</Text> : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Your groups</Text>
            {loading ? (
              <ActivityIndicator color={colors.green} />
            ) : loadError !== '' ? (
              <Text style={styles.errorText}>{loadError}</Text>
            ) : groups.length === 0 ? (
              <Text style={styles.emptyText}>
                You don&apos;t own any groups yet. Make one below.
              </Text>
            ) : (
              groups.map((group) => {
                const alreadyIn = group.members.some((member) => member.id === userId);
                return (
                  <View key={group.id} style={styles.groupRow}>
                    <View style={styles.groupText}>
                      <Text style={styles.groupName}>{group.name}</Text>
                      <Text style={styles.groupMembers} numberOfLines={2}>
                        {group.members.map((member) => member.firstName).join(', ')}
                      </Text>
                    </View>
                    {alreadyIn ? (
                      <Text style={styles.statusText}>Already in</Text>
                    ) : (
                      <Pressable
                        style={({ pressed }) => [
                          styles.addButton,
                          (pressed || busyGroupId === group.id) && styles.pressed,
                        ]}
                        onPress={() => handleAdd(group.id)}
                        disabled={busyGroupId !== null || creating}
                      >
                        {busyGroupId === group.id ? (
                          <ActivityIndicator color={colors.white} size="small" />
                        ) : (
                          <Text style={styles.addButtonText}>Add</Text>
                        )}
                      </Pressable>
                    )}
                  </View>
                );
              })
            )}
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>New group</Text>
            <View style={styles.createRow}>
              <TextInput
                style={styles.input}
                placeholder="Group name, like Monday Morning Commute"
                placeholderTextColor={colors.textLight}
                value={newGroupName}
                onChangeText={setNewGroupName}
                maxLength={MAX_GROUP_NAME_LENGTH}
                onSubmitEditing={handleCreate}
                returnKeyType="done"
              />
            </View>
            <Pressable
              style={({ pressed }) => [styles.createButton, (pressed || creating) && styles.pressed]}
              onPress={handleCreate}
              disabled={creating || busyGroupId !== null}
            >
              {creating ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <Text style={styles.createButtonText}>Create group and add {friendName}</Text>
              )}
            </Pressable>
          </View>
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

  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.greenTint,
    borderRadius: 12,
    padding: 12,
  },
  successText: { flex: 1, fontSize: 14, color: colors.green, fontWeight: 'bold' },
  errorText: { fontSize: 13, color: colors.red },
  emptyText: { fontSize: 14, color: colors.textLight },
  statusText: { fontSize: 13, fontWeight: 'bold', color: colors.textLight },

  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  groupText: { flex: 1, gap: 2 },
  groupName: { fontSize: 15, fontWeight: 'bold', color: colors.text },
  groupMembers: { fontSize: 12, color: colors.textLight },

  addButton: {
    minWidth: 60,
    alignItems: 'center',
    backgroundColor: colors.green,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  addButtonText: { fontSize: 13, fontWeight: 'bold', color: colors.white },

  createRow: { flexDirection: 'row' },
  input: {
    flex: 1,
    backgroundColor: colors.greenTint,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    fontSize: 15,
    color: colors.text,
  },
  createButton: {
    backgroundColor: colors.green,
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
  },
  createButtonText: { fontSize: 15, fontWeight: 'bold', color: colors.white },

  pressed: { opacity: 0.5 },
});
