import { Feather, Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RouteMap } from '@/components/route-map';
import { clockToMinutes, formatClock, formatDays, minutesToClock } from '@/components/schedule';
import { colors } from '@/constants/colors';
import {
  type AddressShares,
  type AddressStatus,
  type Group,
  type PublicUser,
  type RoutePlan,
} from '@/lib/api';
import { ApiError, apiRequest, errorMessage } from '@/lib/api-request';
import { confirmAction } from '@/lib/confirm';
import { auth } from '@/lib/firebase';

/**
 * One group: its schedule, its members, and what you can do with it.
 * - Owner: set the schedule, let people in, remove people, make someone else
 *   the owner, delete the group
 * - Everyone else: leave the group
 *
 * Everyone can open the group chat, message the other members, share
 * addresses, and see the pickup order. Opened from a group card on Home or the
 * Groups tab.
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

  const [addressShares, setAddressShares] = useState<AddressShares>({});

  const groupPath = '/groups/' + encodeURIComponent(groupId);

  const loadAddressShares = useCallback(async () => {
    try {
      setAddressShares(await apiRequest<AddressShares>('/address-shares'));
    } catch (err) {
      // Not a big deal, the address lines just won't show
      console.log('Failed to load address shares:', err);
    }
  }, []);

  // Reloads when you come back, like after editing the schedule
  useFocusEffect(
    useCallback(() => {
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
      loadAddressShares();
    }, [groupPath, loadAddressShares])
  );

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

  // POST offers to share (or says yes), DELETE stops it
  async function changeAddressShare(member: PublicUser, method: 'POST' | 'DELETE') {
    setBusy('address:' + member.id);
    setError('');
    try {
      await apiRequest('/address-shares/' + member.id, { method });
      await loadAddressShares();
    } catch (err) {
      console.log('Address sharing failed:', err);
      setError(errorMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusy(null);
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

          <ScheduleCard
            group={group}
            isOwner={iOwnIt}
            onEdit={() =>
              router.push({ pathname: '/schedule', params: { groupId: group.id } })
            }
          />

          <Pressable
            style={({ pressed }) => [styles.chatButton, pressed && styles.pressed]}
            onPress={() =>
              router.push({
                pathname: '/chat/[userId]',
                params: { userId: group.id, name: group.name, group: 'true' },
              })
            }
          >
            <Ionicons name="chatbubbles-outline" size={20} color={colors.white} />
            <Text style={styles.chatButtonText}>Group chat</Text>
          </Pressable>

          {iOwnIt ? <JoinRequests groupId={group.id} onGroupChange={setGroup} /> : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              {group.members.length} {group.members.length === 1 ? 'member' : 'members'}
            </Text>

            {group.members.map((member) => {
              const isOwner = member.id === group.ownerId;
              const isMe = member.id === myId;
              const share = addressShares[member.id];

              // Riders don't need the driver's address
              let showAddressLine = !isMe;
              if (isOwner && share === undefined) {
                showAddressLine = false;
              }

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
                      {isOwner && member.hasCar ? (
                        <Text style={styles.driverBadge}>Driver</Text>
                      ) : null}
                    </View>
                    <Text style={styles.memberEmail} numberOfLines={1}>
                      {member.email}
                    </Text>

                    {showAddressLine ? (
                      <AddressLine
                        status={share?.status ?? 'none'}
                        address={share?.homeAddress ?? ''}
                        busy={busy === 'address:' + member.id}
                        onShare={() => changeAddressShare(member, 'POST')}
                        onStop={() => changeAddressShare(member, 'DELETE')}
                      />
                    ) : null}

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

          <Text style={styles.note}>
            The driver can see riders&apos; addresses. Everyone else&apos;s stay private until you
            both agree to share.
          </Text>

          {group.schedule ? <PickupOrder group={group} /> : null}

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

// --- Schedule card ---

function ScheduleCard({
  group,
  isOwner,
  onEdit,
}: {
  group: Group;
  isOwner: boolean;
  onEdit: () => void;
}) {
  const schedule = group.schedule;

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Schedule</Text>

      {schedule ? (
        <>
          <Text style={styles.scheduleDays}>{formatDays(schedule.days)}</Text>
          <Text style={styles.cardText}>
            Arrives by {formatClock(schedule.arriveBy)} at {schedule.arrivalDeck}
          </Text>
          <Text style={styles.cardText}>
            Leaves at {formatClock(schedule.leaveAt)} from {schedule.departureDeck}
          </Text>
          <Text style={styles.cardText}>
            {group.members.length} of {schedule.maxMembers} spots filled ·{' '}
            {schedule.listed ? 'Shown on Find Ride' : 'Hidden from Find Ride'}
          </Text>
        </>
      ) : (
        <Text style={styles.cardText}>
          {isOwner
            ? 'No schedule yet. Set one so riders going your way can find this group on Find Ride.'
            : "The owner hasn't set a schedule yet."}
        </Text>
      )}

      {isOwner ? (
        <Pressable
          style={({ pressed }) => [styles.outlineButton, pressed && styles.pressed]}
          onPress={onEdit}
        >
          <Feather name="calendar" size={16} color={colors.green} />
          <Text style={styles.outlineButtonText}>{schedule ? 'Edit schedule' : 'Set schedule'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// --- Requests to join (owner only) ---

function JoinRequests({
  groupId,
  onGroupChange,
}: {
  groupId: string;
  onGroupChange: (group: Group) => void;
}) {
  const [people, setPeople] = useState<PublicUser[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const requestsPath = '/groups/' + groupId + '/requests';

  useFocusEffect(
    useCallback(() => {
      apiRequest<PublicUser[]>(requestsPath)
        .then(setPeople)
        .catch((err) => console.log('Failed to load join requests:', err));
    }, [requestsPath])
  );

  async function answer(person: PublicUser, accept: boolean) {
    setBusyId(person.id);
    setError('');
    try {
      if (accept) {
        const updated = await apiRequest<Group>(requestsPath + '/' + person.id + '/accept', {
          method: 'POST',
        });
        onGroupChange(updated);
      } else {
        await apiRequest(requestsPath + '/' + person.id, { method: 'DELETE' });
      }
      setPeople((current) => current.filter((p) => p.id !== person.id));
    } catch (err) {
      console.log('Failed to answer join request:', err);
      setError(errorMessage(err, 'Something went wrong. Please try again.'));
    } finally {
      setBusyId(null);
    }
  }

  if (people.length === 0 && error === '') {
    return null;
  }

  return (
    <View style={styles.section}>
      <Text style={styles.requestsTitle}>Asked to join ({people.length})</Text>
      {error !== '' ? <Text style={styles.errorText}>{error}</Text> : null}

      {people.map((person) => (
        <View key={person.id} style={styles.requestRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarLetter}>{person.firstName[0]?.toUpperCase()}</Text>
          </View>
          <View style={styles.memberText}>
            <Text style={styles.memberName} numberOfLines={1}>
              {person.firstName} {person.lastName}
            </Text>
            <Text style={styles.memberEmail}>{person.hasCar ? 'Has a car' : 'Rider'}</Text>
          </View>

          {busyId === person.id ? (
            <ActivityIndicator color={colors.green} />
          ) : (
            <>
              <SmallButton label="Let in" disabled={busyId !== null} onPress={() => answer(person, true)} />
              <SmallButton label="No" danger disabled={busyId !== null} onPress={() => answer(person, false)} />
            </>
          )}
        </View>
      ))}
    </View>
  );
}

// --- Pickup order ---
// Only loads when tapped, since every Google Maps check costs money.

function PickupOrder({ group }: { group: Group }) {
  const [plan, setPlan] = useState<RoutePlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadPlan() {
    setLoading(true);
    setError('');
    try {
      setPlan(await apiRequest<RoutePlan>('/groups/' + group.id + '/route'));
    } catch (err) {
      console.log('Failed to load pickup order:', err);
      if (err instanceof ApiError && err.status === 503) {
        setError("Pickup order isn't available yet.");
      } else {
        setError(errorMessage(err, "Couldn't work out the pickup order. Please try again later."));
      }
    } finally {
      setLoading(false);
    }
  }

  const driver = group.members.find((member) => member.id === group.ownerId);

  // When the driver should leave home
  let leaveHome = '';
  if (plan !== null && group.schedule && plan.minutes > 0) {
    const leaveMinutes = clockToMinutes(group.schedule.arriveBy) - plan.minutes;
    leaveHome = formatClock(minutesToClock(Math.max(leaveMinutes, 0)));
  }

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>Pickup order</Text>

      {error !== '' ? <Text style={styles.note}>{error}</Text> : null}
      {plan !== null && plan.stops.length === 0 ? (
        <Text style={styles.note}>Nobody to pick up yet.</Text>
      ) : null}

      {plan !== null && plan.stops.length > 0 ? (
        <>
          {leaveHome !== '' ? (
            <Text style={styles.cardText}>
              {driver?.firstName ?? 'The driver'} leaves around {leaveHome} (about {plan.minutes}{' '}
              min total).
            </Text>
          ) : null}
          {plan.stops.map((stop, index) => (
            <Text key={stop.userId} style={styles.cardText}>
              {index + 1}. Pick up {stop.firstName}
            </Text>
          ))}
          <Text style={styles.cardText}>
            {plan.stops.length + 1}. Campus, {group.schedule?.arrivalDeck}
          </Text>
          <RouteMap plan={plan} />
          {plan.map ? (
            <Text style={styles.note}>Only you can see the map, since it shows where everyone lives.</Text>
          ) : null}
        </>
      ) : null}

      <Pressable
        style={({ pressed }) => [styles.outlineButton, (pressed || loading) && styles.pressed]}
        onPress={loadPlan}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color={colors.green} />
        ) : (
          <Text style={styles.outlineButtonText}>
            {plan === null ? 'Plan the pickup order' : 'Plan again'}
          </Text>
        )}
      </Pressable>
    </View>
  );
}

// --- Address line under each member ---

function AddressLine({
  status,
  address,
  busy,
  onShare,
  onStop,
}: {
  status: AddressStatus;
  address: string;
  busy: boolean;
  onShare: () => void;
  onStop: () => void;
}) {
  if (busy) {
    return <ActivityIndicator style={styles.addressSpinner} size="small" color={colors.green} />;
  }

  if (status === 'rider') {
    return (
      <View style={styles.addressRow}>
        <Feather name="map-pin" size={13} color={colors.green} />
        <Text style={styles.address}>{address}</Text>
      </View>
    );
  }

  if (status === 'shared') {
    return (
      <View style={styles.addressRow}>
        <Feather name="map-pin" size={13} color={colors.green} />
        <Text style={styles.address}>{address}</Text>
        <Pressable onPress={onStop} hitSlop={6}>
          <Text style={styles.addressLink}>Stop</Text>
        </Pressable>
      </View>
    );
  }

  if (status === 'requested') {
    return (
      <View style={styles.addressRow}>
        <Text style={styles.addressWaiting}>You offered to share addresses</Text>
        <Pressable onPress={onStop} hitSlop={6}>
          <Text style={styles.addressLink}>Cancel</Text>
        </Pressable>
      </View>
    );
  }

  if (status === 'incoming') {
    return (
      <View style={styles.addressRow}>
        <Text style={styles.addressWaiting}>Wants to share addresses</Text>
        <Pressable onPress={onShare} hitSlop={6}>
          <Text style={styles.addressAccept}>Accept</Text>
        </Pressable>
        <Pressable onPress={onStop} hitSlop={6}>
          <Text style={styles.addressLink}>No</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <Pressable style={styles.addressRow} onPress={onShare} hitSlop={6}>
      <Feather name="map-pin" size={13} color={colors.textLight} />
      <Text style={styles.addressLink}>Share addresses</Text>
    </Pressable>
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

  card: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  cardTitle: { fontSize: 13, fontWeight: 'bold', color: colors.textLight },
  cardText: { fontSize: 14, color: colors.text },
  scheduleDays: { fontSize: 17, fontWeight: 'bold', color: colors.green },
  outlineButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderColor: colors.green,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    marginTop: 6,
  },
  outlineButtonText: { fontSize: 14, fontWeight: 'bold', color: colors.green },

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
  requestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.goldTint,
    borderColor: colors.gold,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  requestsTitle: { fontSize: 13, fontWeight: 'bold', color: colors.gold },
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
  driverBadge: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.green,
    backgroundColor: colors.greenTint,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  memberEmail: { fontSize: 12, color: colors.textLight },

  addressSpinner: { alignSelf: 'flex-start', marginTop: 4 },
  addressRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  address: { flexShrink: 1, fontSize: 12, fontWeight: 'bold', color: colors.green },
  addressWaiting: { flexShrink: 1, fontSize: 12, fontWeight: 'bold', color: colors.gold },
  addressLink: { fontSize: 12, fontWeight: 'bold', color: colors.textLight },
  addressAccept: { fontSize: 12, fontWeight: 'bold', color: colors.green },

  chatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.green,
    borderRadius: 16,
    padding: 14,
  },
  chatButtonText: { fontSize: 15, fontWeight: 'bold', color: colors.white },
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
