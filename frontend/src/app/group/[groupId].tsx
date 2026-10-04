import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';
import { type Group, type PublicUser } from '@/lib/api';
import { ApiError, apiRequest } from '@/lib/api-request';
import { confirmAction } from '@/lib/confirm';
import { auth } from '@/lib/firebase';

/**
 * One group: its members, and what you can do with it.
 * - Owner: remove people, make someone else the owner, delete the group
 * - Everyone else: leave the group
 *
 * Everyone can message the other members. Opened from a group card on Home
 * or the Groups tab.
 */
export default function GroupScreen() {
  const router = useRouter();
  const { groupId } = useLocalSearchParams<{ groupId: string }>();

  // With real logins the Firebase account ID is the same as our user ID.
  const myId = auth.currentUser?.uid ?? '';

  const [group, setGroup] = useState<Group | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // What's being saved right now, like "remove:test_user_002", so only that
  // button shows a spinner and nothing else can be pressed.
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const groupPath = '/groups/' + encodeURIComponent(groupId);

  useEffect(() => {
    apiRequest<Group>(groupPath)
      .then(setGroup)
      .catch((err) => {
        console.log('Failed to load group:', err);
        setLoadError(
          err instanceof ApiError && err.status === 404
            ? "This group doesn't exist anymore, or you're not in it."
            : 'Something went wrong loading this group.'
        );
      })
      .finally(() => setLoading(false));
  }, [groupPath]);

  // Runs one change. If it gives back the updated group, show that. If it
  // returns nothing, the group is gone for us (left or deleted), so go back.
  async function run(key: string, action: () => Promise<Group | undefined>) {
    setBusy(key);
    setError('');
    try {
      const updated = await action();
      if (updated) {
        setGroup(updated);
      } else {
        router.back();
      }
    } catch (err) {
      console.log('Group action failed:', err);
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  async function removeMember(member: PublicUser) {
    const confirmed = await confirmAction({
      title: 'Remove from group',
      message: `Remove ${member.firstName} from ${group?.name}?`,
      confirmText: 'Remove',
    });
    if (confirmed) {
      run('remove:' + member.id, () =>
        apiRequest<Group>(groupPath + '/members/' + encodeURIComponent(member.id), {
          method: 'DELETE',
        })
      );
    }
  }

  async function makeOwner(member: PublicUser) {
    const confirmed = await confirmAction({
      title: 'Give group away',
      message:
        `Make ${member.firstName} the owner of ${group?.name}? You'll stay in the group, ` +
        `but only ${member.firstName} will be able to add or remove people.`,
      confirmText: 'Make owner',
    });
    if (confirmed) {
      run('owner:' + member.id, () =>
        apiRequest<Group>(groupPath + '/owner', { method: 'PUT', body: { userId: member.id } })
      );
    }
  }

  async function leaveGroup() {
    const confirmed = await confirmAction({
      title: 'Leave group',
      message: `Leave ${group?.name}? Only the owner can add you back.`,
      confirmText: 'Leave',
    });
    if (confirmed) {
      run('leave', () => apiRequest<undefined>(groupPath + '/leave', { method: 'POST' }));
    }
  }

  async function deleteGroup() {
    const confirmed = await confirmAction({
      title: 'Delete group',
      message: `Delete ${group?.name} for everyone in it? This can't be undone.`,
      confirmText: 'Delete',
    });
    if (confirmed) {
      run('delete', () => apiRequest<undefined>(groupPath, { method: 'DELETE' }));
    }
  }

  function openChat(member: PublicUser) {
    router.push({
      pathname: '/chat/[userId]',
      params: { userId: member.id, name: `${member.firstName} ${member.lastName}`.trim() },
    });
  }

  const iOwnIt = group?.ownerId === myId;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.page}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={colors.green} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {group?.name ?? 'Group'}
        </Text>
      </View>

      {loading ? (
        <ActivityIndicator style={styles.loading} color={colors.green} />
      ) : group === null ? (
        <Text style={styles.message}>{loadError}</Text>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {error !== '' ? <Text style={styles.errorText}>{error}</Text> : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              {group.members.length} {group.members.length === 1 ? 'member' : 'members'}
            </Text>

            {group.members.map((member) => {
              const isOwner = member.id === group.ownerId;
              const isMe = member.id === myId;
              return (
                <View key={member.id} style={styles.memberRow}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarLetter}>{member.firstName[0]?.toUpperCase()}</Text>
                  </View>
                  <View style={styles.memberText}>
                    <View style={styles.nameRow}>
                      <Text style={styles.memberName} numberOfLines={1}>
                        {member.firstName} {member.lastName}
                        {isMe ? ' (you)' : ''}
                      </Text>
                      {isOwner ? <Text style={styles.ownerBadge}>Owner</Text> : null}
                    </View>
                    <Text style={styles.memberEmail} numberOfLines={1}>
                      {member.email}
                    </Text>

                    {/* Only the owner gets these, and not for themselves. */}
                    {iOwnIt && !isOwner ? (
                      <View style={styles.memberActions}>
                        <SmallButton
                          label="Make owner"
                          busy={busy === 'owner:' + member.id}
                          disabled={busy !== null}
                          onPress={() => makeOwner(member)}
                        />
                        <SmallButton
                          label="Remove"
                          danger
                          busy={busy === 'remove:' + member.id}
                          disabled={busy !== null}
                          onPress={() => removeMember(member)}
                        />
                      </View>
                    ) : null}
                  </View>

                  {!isMe ? (
                    <Pressable
                      onPress={() => openChat(member)}
                      hitSlop={8}
                      accessibilityLabel={`Message ${member.firstName}`}
                    >
                      <Ionicons name="chatbubble-outline" size={22} color={colors.green} />
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>

          {iOwnIt ? (
            <Text style={styles.note}>
              Add friends to this group from their Group button on the Friends tab. To leave,
              make someone else the owner first, or delete the group.
            </Text>
          ) : null}

          <Pressable
            style={({ pressed }) => [styles.dangerButton, (pressed || busy !== null) && styles.pressed]}
            onPress={iOwnIt ? deleteGroup : leaveGroup}
            disabled={busy !== null}
          >
            {busy === 'delete' || busy === 'leave' ? (
              <ActivityIndicator color={colors.red} />
            ) : (
              <Text style={styles.dangerButtonText}>{iOwnIt ? 'Delete group' : 'Leave group'}</Text>
            )}
          </Pressable>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function SmallButton({
  label,
  onPress,
  danger = false,
  busy = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
}) {
  const color = danger ? colors.red : colors.green;
  return (
    <Pressable
      style={({ pressed }) => [
        styles.smallButton,
        { borderColor: color },
        (pressed || disabled) && styles.pressed,
      ]}
      onPress={onPress}
      disabled={disabled}
    >
      {busy ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        <Text style={[styles.smallButtonText, { color }]}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 16 },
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

  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: 'bold', color: colors.textLight },
  errorText: { fontSize: 13, color: colors.red },
  note: { fontSize: 13, color: colors.textLight },

  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.greenTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { fontSize: 16, fontWeight: 'bold', color: colors.green },
  memberText: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  memberName: { flexShrink: 1, fontSize: 14, fontWeight: 'bold', color: colors.text },
  ownerBadge: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.gold,
    backgroundColor: colors.goldTint,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  memberEmail: { fontSize: 12, color: colors.textLight },
  memberActions: { flexDirection: 'row', gap: 8, marginTop: 6 },

  smallButton: {
    minWidth: 70,
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: colors.white,
  },
  smallButtonText: { fontSize: 12, fontWeight: 'bold' },

  dangerButton: {
    backgroundColor: colors.white,
    borderColor: colors.red,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
  },
  dangerButtonText: { fontSize: 15, fontWeight: 'bold', color: colors.red },

  pressed: { opacity: 0.5 },
});
