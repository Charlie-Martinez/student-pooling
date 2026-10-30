import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';
import { type Conversation } from '@/lib/api';
import { apiRequest } from '@/lib/api-request';
import { useLiveEvent } from '@/lib/live';
import { formatMessageTime } from '@/lib/time';
import { useGroups } from '@/lib/use-groups';

/**
 * Your group chats, then everyone you've messaged with, newest first. Tapping
 * one opens that chat.
 */
export default function MessagesScreen() {
  const router = useRouter();
  const { groups } = useGroups();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiRequest<Conversation[]>('/messages');
      setConversations(data);
      setError('');
    } catch (err) {
      console.log('Failed to load conversations:', err);
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Reload every time this tab is opened, so coming back from a chat shows
  // the newest messages.
  useFocusEffect(
    useCallback(() => {
      loadConversations();
    }, [loadConversations])
  );

  // And whenever a direct message is sent to or by you, so the list stays
  // current while you're looking at it.
  useLiveEvent((event) => {
    if (event.type === 'message') {
      loadConversations();
    }
  });

  function handleRefresh() {
    setRefreshing(true);
    loadConversations();
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.page}>
        <Text style={styles.message}>Loading...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        <View style={styles.heading}>
          <Text style={styles.title}>Messages</Text>
          <Text style={styles.subtitle}>Your conversations</Text>
        </View>

        {groups.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Group chats</Text>
            {groups.map((group) => (
              <Pressable
                key={group.id}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                onPress={() =>
                  router.push({
                    pathname: '/chat/[userId]',
                    params: { userId: group.id, name: group.name, group: 'true' },
                  })
                }
              >
                <View style={styles.avatar}>
                  <Ionicons name="people" size={18} color={colors.green} />
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.name} numberOfLines={1}>
                    {group.name}
                  </Text>
                  <Text style={styles.preview}>
                    {group.members.length} {group.members.length === 1 ? 'person' : 'people'}
                  </Text>
                </View>
              </Pressable>
            ))}
            <Text style={styles.sectionTitle}>Direct messages</Text>
          </View>
        ) : null}

        {error !== '' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Couldn&apos;t load messages</Text>
            <Text style={styles.cardText}>{error} Pull down to retry.</Text>
          </View>
        ) : conversations.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No messages yet</Text>
            <Text style={styles.cardText}>
              Message a friend from the Friends tab and your conversations show up here.
            </Text>
          </View>
        ) : (
          conversations.map(({ otherUser, lastMessage }) => {
            const name = `${otherUser.firstName} ${otherUser.lastName}`.trim() || 'Unknown user';
            const fromMe = lastMessage.senderId !== otherUser.id;

            return (
              <Pressable
                key={otherUser.id}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                onPress={() =>
                  router.push({
                    pathname: '/chat/[userId]',
                    params: { userId: otherUser.id, name },
                  })
                }
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarLetter}>{name[0]}</Text>
                </View>
                <View style={styles.rowText}>
                  <View style={styles.rowTop}>
                    <Text style={styles.name} numberOfLines={1}>
                      {name}
                    </Text>
                    <Text style={styles.time}>{formatMessageTime(lastMessage.sentAt)}</Text>
                  </View>
                  <Text style={styles.preview} numberOfLines={1}>
                    {fromMe ? 'You: ' : ''}
                    {lastMessage.content}
                  </Text>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 12 },
  message: { padding: 20, fontSize: 16, color: colors.textLight },

  heading: { gap: 2 },
  section: { gap: 12 },
  sectionTitle: { fontSize: 13, fontWeight: 'bold', color: colors.textLight },
  title: { fontSize: 24, fontWeight: 'bold', color: colors.text },
  subtitle: { fontSize: 13, color: colors.textLight },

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

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  rowPressed: { backgroundColor: colors.greenTint },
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
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 14, fontWeight: 'bold', color: colors.text },
  time: { fontSize: 12, color: colors.textLight },
  preview: { fontSize: 13, color: colors.textLight },
});
