import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';
import {
  type FriendStatus,
  type FriendsList,
  type PublicUser,
  type SearchResult,
} from '@/lib/api';
import { apiRequest } from '@/lib/api-request';
import { confirmAction } from '@/lib/confirm';

// Searches need at least this many characters (the server checks this too).
const MIN_SEARCH_LENGTH = 2;

// How long to wait after the last key press before searching, so we don't
// search on every letter.
const SEARCH_DELAY_MS = 300;

const emptyFriends: FriendsList = { friends: [], incoming: [], outgoing: [] };

/**
 * Search for people, handle friend requests, and see your friends. From a
 * friend you can message them, add them to a group, or remove them.
 */
export default function FriendsScreen() {
  const router = useRouter();

  const [friendsList, setFriendsList] = useState<FriendsList>(emptyFriends);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  // The person a button was just pressed for, so their buttons wait.
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const trimmedQuery = query.trim();
  const isSearching = trimmedQuery.length >= MIN_SEARCH_LENGTH;

  const loadFriends = useCallback(async () => {
    try {
      setFriendsList(await apiRequest<FriendsList>('/friends'));
      setLoadError('');
    } catch (err) {
      console.log('Failed to load friends:', err);
      setLoadError('Something went wrong loading your friends.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Reload whenever this tab is opened, in case someone accepted a request.
  useFocusEffect(
    useCallback(() => {
      loadFriends();
    }, [loadFriends])
  );

  // Search a moment after they stop typing. If they type again first, the
  // old search is cancelled.
  useEffect(() => {
    if (trimmedQuery.length < MIN_SEARCH_LENGTH) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const data = await apiRequest<SearchResult[]>(
          '/users/search?q=' + encodeURIComponent(trimmedQuery)
        );
        if (!cancelled) {
          setResults(data);
          setSearchError('');
        }
      } catch (err) {
        console.log('Failed to search:', err);
        if (!cancelled) {
          setSearchError('Something went wrong searching. Please try again.');
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, SEARCH_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmedQuery]);

  // Runs one friend action, then updates the search results and lists to match.
  async function runAction(personId: string, action: () => Promise<{ friendStatus: FriendStatus }>) {
    setBusyId(personId);
    setActionError('');
    try {
      const { friendStatus } = await action();
      setResults((current) =>
        current.map((result) => (result.id === personId ? { ...result, friendStatus } : result))
      );
      await loadFriends();
    } catch (err) {
      console.log('Friend action failed:', err);
      setActionError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusyId(null);
    }
  }

  const sendRequest = (person: PublicUser) =>
    runAction(person.id, () =>
      apiRequest('/friends/requests/' + encodeURIComponent(person.id), { method: 'POST' })
    );

  const acceptRequest = (person: PublicUser) =>
    runAction(person.id, () =>
      apiRequest('/friends/requests/' + encodeURIComponent(person.id) + '/accept', {
        method: 'POST',
      })
    );

  // Declines their request, or cancels the one you sent.
  const deleteRequest = (person: PublicUser) =>
    runAction(person.id, () =>
      apiRequest('/friends/requests/' + encodeURIComponent(person.id), { method: 'DELETE' })
    );

  async function removeFriend(person: PublicUser) {
    const confirmed = await confirmAction({
      title: 'Remove friend',
      message: `Remove ${fullName(person)} from your friends?`,
      confirmText: 'Remove',
    });
    if (!confirmed) {
      return;
    }

    runAction(person.id, () =>
      apiRequest('/friends/' + encodeURIComponent(person.id), { method: 'DELETE' })
    );
  }

  function openChat(person: PublicUser) {
    router.push({
      pathname: '/chat/[userId]',
      params: { userId: person.id, name: fullName(person) },
    });
  }

  function openAddToGroup(person: PublicUser) {
    router.push({
      pathname: '/add-to-group/[userId]',
      params: { userId: person.id, name: fullName(person) },
    });
  }

  function handleRefresh() {
    setRefreshing(true);
    loadFriends();
  }

  // The buttons a search result gets, based on where you stand with them.
  function searchResultActions(result: SearchResult) {
    const busy = busyId === result.id;
    switch (result.friendStatus) {
      case 'friends':
        return <Text style={styles.statusText}>Friends</Text>;
      case 'requested':
        return (
          <SmallButton
            label="Cancel request"
            variant="secondary"
            disabled={busy}
            onPress={() => deleteRequest(result)}
          />
        );
      case 'incoming':
        return <SmallButton label="Accept" disabled={busy} onPress={() => acceptRequest(result)} />;
      default:
        return <SmallButton label="Add" disabled={busy} onPress={() => sendRequest(result)} />;
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        <View style={styles.heading}>
          <Text style={styles.title}>Friends</Text>
          <Text style={styles.subtitle}>Find classmates to carpool with</Text>
        </View>

        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textLight} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by name or email"
            placeholderTextColor={colors.textLight}
            autoCapitalize="none"
            autoCorrect={false}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
          />
          {query !== '' ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={colors.textLight} />
            </Pressable>
          ) : null}
        </View>

        {actionError !== '' ? <Text style={styles.errorText}>{actionError}</Text> : null}

        {isSearching ? (
          // Search results replace the lists while there's a search.
          <Section title="Search results">
            {searching && results.length === 0 ? (
              <ActivityIndicator color={colors.green} />
            ) : searchError !== '' ? (
              <Text style={styles.errorText}>{searchError}</Text>
            ) : results.length === 0 ? (
              <Text style={styles.emptyText}>No one found for &quot;{trimmedQuery}&quot;.</Text>
            ) : (
              results.map((result) => (
                <PersonRow key={result.id} person={result}>
                  {searchResultActions(result)}
                </PersonRow>
              ))
            )}
          </Section>
        ) : loading ? (
          <ActivityIndicator color={colors.green} />
        ) : loadError !== '' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Couldn&apos;t load friends</Text>
            <Text style={styles.cardText}>{loadError} Pull down to retry.</Text>
          </View>
        ) : (
          <>
            {friendsList.incoming.length > 0 ? (
              <Section title={`Friend requests (${friendsList.incoming.length})`}>
                {friendsList.incoming.map((person) => (
                  <PersonRow key={person.id} person={person}>
                    <SmallButton
                      label="Accept"
                      disabled={busyId === person.id}
                      onPress={() => acceptRequest(person)}
                    />
                    <SmallButton
                      label="Decline"
                      variant="secondary"
                      disabled={busyId === person.id}
                      onPress={() => deleteRequest(person)}
                    />
                  </PersonRow>
                ))}
              </Section>
            ) : null}

            <Section title={`Your friends (${friendsList.friends.length})`}>
              {friendsList.friends.length === 0 ? (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>No friends yet</Text>
                  <Text style={styles.cardText}>
                    Search for classmates above and send them a friend request.
                  </Text>
                </View>
              ) : (
                friendsList.friends.map((person) => (
                  <PersonRow key={person.id} person={person}>
                    <IconButton icon="chatbubble-outline" label="Message" onPress={() => openChat(person)} />
                    <IconButton icon="people-outline" label="Group" onPress={() => openAddToGroup(person)} />
                    <IconButton
                      icon="trash-outline"
                      label="Remove"
                      color={colors.red}
                      disabled={busyId === person.id}
                      onPress={() => removeFriend(person)}
                    />
                  </PersonRow>
                ))
              )}
            </Section>

            {friendsList.outgoing.length > 0 ? (
              <Section title="Sent requests">
                {friendsList.outgoing.map((person) => (
                  <PersonRow key={person.id} person={person}>
                    <SmallButton
                      label="Cancel"
                      variant="secondary"
                      disabled={busyId === person.id}
                      onPress={() => deleteRequest(person)}
                    />
                  </PersonRow>
                ))}
              </Section>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function fullName(person: PublicUser) {
  return `${person.firstName} ${person.lastName}`.trim() || person.email;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

// One person: their initial, name and email, with buttons on the right.
function PersonRow({ person, children }: { person: PublicUser; children: ReactNode }) {
  const name = fullName(person);
  return (
    <View style={styles.row}>
      <View style={styles.avatar}>
        <Text style={styles.avatarLetter}>{name[0]?.toUpperCase()}</Text>
      </View>
      <View style={styles.rowText}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        <Text style={styles.email} numberOfLines={1}>
          {person.email}
        </Text>
      </View>
      <View style={styles.rowActions}>{children}</View>
    </View>
  );
}

function SmallButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
}) {
  const primary = variant === 'primary';
  return (
    <Pressable
      style={({ pressed }) => [
        styles.smallButton,
        primary ? styles.smallButtonPrimary : styles.smallButtonSecondary,
        (pressed || disabled) && styles.pressed,
      ]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={primary ? styles.smallButtonTextPrimary : styles.smallButtonTextSecondary}>
        {label}
      </Text>
    </Pressable>
  );
}

function IconButton({
  icon,
  label,
  onPress,
  color = colors.green,
  disabled = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.iconButton, (pressed || disabled) && styles.pressed]}
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      hitSlop={4}
    >
      <Ionicons name={icon} size={20} color={color} />
      <Text style={[styles.iconLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 16 },

  heading: { gap: 2 },
  title: { fontSize: 24, fontWeight: 'bold', color: colors.text },
  subtitle: { fontSize: 13, color: colors.textLight },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
  },
  searchInput: { flex: 1, paddingVertical: 12, fontSize: 15, color: colors.text },

  section: { gap: 8 },
  sectionTitle: { fontSize: 13, fontWeight: 'bold', color: colors.textLight },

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

  emptyText: { fontSize: 14, color: colors.textLight },
  errorText: { fontSize: 13, color: colors.red },
  statusText: { fontSize: 13, fontWeight: 'bold', color: colors.textLight },

  row: {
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
  rowText: { flex: 1, gap: 2 },
  name: { fontSize: 14, fontWeight: 'bold', color: colors.text },
  email: { fontSize: 12, color: colors.textLight },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  smallButton: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 12 },
  smallButtonPrimary: { backgroundColor: colors.green },
  smallButtonSecondary: { backgroundColor: colors.white, borderColor: colors.border, borderWidth: 1 },
  smallButtonTextPrimary: { fontSize: 13, fontWeight: 'bold', color: colors.white },
  smallButtonTextSecondary: { fontSize: 13, fontWeight: 'bold', color: colors.text },

  iconButton: { alignItems: 'center', paddingHorizontal: 4, gap: 2 },
  iconLabel: { fontSize: 10, fontWeight: 'bold' },

  pressed: { opacity: 0.5 },
});
