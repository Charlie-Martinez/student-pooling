import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';
import { type Group, type GroupMessage } from '@/lib/api';
import { apiRequest, errorMessage } from '@/lib/api-request';
import { auth } from '@/lib/firebase';
import { useLiveConnected, useLiveEvent } from '@/lib/live';
import { setOpenChat } from '@/lib/notifications';
import { formatMessageTime } from '@/lib/time';

// New messages normally come over the live connection (see lib/live.tsx).
// While it's down, we check this often instead.
const POLL_INTERVAL_MS = 5000;

/**
 * One conversation, opened from the Messages tab with the other person's ID
 * and name (see app/(tabs)/messages.tsx).
 *
 * Group chats use this too: pass the group's ID as `userId` and `group: 'true'`.
 */
export default function ChatScreen() {
  const router = useRouter();
  const { userId, name, group } = useLocalSearchParams<{
    userId: string;
    name?: string;
    group?: string;
  }>();
  const isGroup = group === 'true';

  // With real logins the Firebase account ID is the same as our user ID.
  const myId = auth.currentUser?.uid ?? '';

  let messagesPath = '/messages/' + myId + '/' + userId;
  let sendPath = '/messages';
  if (isGroup) {
    messagesPath = '/groups/' + userId + '/messages';
    sendPath = '/groups/' + userId + '/messages';
  }

  const [names, setNames] = useState<Record<string, string>>({});
  // Works for both kinds of messages
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  const loadMessages = useCallback(async () => {
    try {
      setMessages(await apiRequest<GroupMessage[]>(messagesPath));
      setLoadError('');
    } catch (err) {
      console.log('Failed to load messages:', err);
      setLoadError('Something went wrong loading this conversation.');
    } finally {
      setLoading(false);
    }
  }, [messagesPath]);

  // Adds a message unless it's already there. Your own messages come back over
  // the live connection too, sometimes before the send finishes.
  const addMessage = useCallback((message: GroupMessage) => {
    setMessages((current) =>
      current.some((existing) => existing.id === message.id) ? current : [...current, message]
    );
  }, []);

  useLiveEvent((event) => {
    if (isGroup && event.type === 'groupMessage' && event.groupId === userId) {
      addMessage(event.message);
    }
    if (!isGroup && event.type === 'message') {
      const { senderId, receiverId } = event.message;
      if (
        (senderId === userId && receiverId === myId) ||
        (senderId === myId && receiverId === userId)
      ) {
        addMessage(event.message);
      }
    }
  });

  const connected = useLiveConnected();

  // Don't pop up notifications for this chat while it's open.
  useFocusEffect(
    useCallback(() => {
      setOpenChat(userId);
      return () => setOpenChat(null);
    }, [userId])
  );

  // Load right away, and again whenever the live connection comes back in
  // case something was missed while it was down. Without it, keep checking
  // while this screen is open. Stops when you leave the screen.
  useFocusEffect(
    useCallback(() => {
      if (isGroup) {
        apiRequest<Group>('/groups/' + userId)
          .then((loaded) => {
            const byId: Record<string, string> = {};
            for (const member of loaded.members) {
              byId[member.id] = member.firstName;
            }
            setNames(byId);
          })
          .catch((err) => console.log('Failed to load group for chat:', err));
      }

      loadMessages();
      if (connected) {
        return;
      }
      const timer = setInterval(loadMessages, POLL_INTERVAL_MS);
      return () => clearInterval(timer);
    }, [isGroup, userId, loadMessages, connected])
  );

  async function handleSend() {
    const content = draft.trim();
    if (content === '' || sending) {
      return;
    }

    let body: object = { receiverId: userId, content };
    if (isGroup) {
      body = { content };
    }

    setSending(true);
    setSendError('');
    try {
      const sent = await apiRequest<GroupMessage>(sendPath, { method: 'POST', body });
      addMessage(sent);
      setDraft('');
    } catch (err) {
      console.log('Failed to send message:', err);
      setSendError(errorMessage(err, "Couldn't send. Please try again."));
    } finally {
      setSending(false);
    }
  }

  const canSend = draft.trim() !== '' && !sending;

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.page}>
      <KeyboardAvoidingView style={styles.page} behavior="padding">
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={26} color={colors.green} />
          </Pressable>
          <Text style={styles.headerName} numberOfLines={1}>
            {name || 'Conversation'}
          </Text>
        </View>

        {loading ? (
          <Text style={styles.message}>Loading...</Text>
        ) : loadError !== '' && messages.length === 0 ? (
          <Text style={styles.message}>{loadError}</Text>
        ) : (
          // inverted keeps the list pinned to the newest message at the
          // bottom, so the data goes in newest first.
          <FlatList
            inverted
            data={[...messages].reverse()}
            keyExtractor={(message) => message.id}
            contentContainerStyle={styles.list}
            ListEmptyComponent={<Text style={styles.emptyText}>No messages yet. Say hi!</Text>}
            renderItem={({ item }) => {
              const mine = item.senderId === myId;
              return (
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                  {isGroup && !mine ? (
                    <Text style={styles.sender}>{names[item.senderId] ?? 'Former member'}</Text>
                  ) : null}
                  <Text style={mine ? styles.bubbleTextMine : styles.bubbleTextTheirs}>
                    {item.content}
                  </Text>
                  <Text style={mine ? styles.bubbleTimeMine : styles.bubbleTimeTheirs}>
                    {formatMessageTime(item.sentAt)}
                  </Text>
                </View>
              );
            }}
          />
        )}

        {sendError !== '' ? <Text style={styles.sendError}>{sendError}</Text> : null}

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="Message"
            placeholderTextColor={colors.textLight}
            value={draft}
            onChangeText={setDraft}
            multiline
          />
          <Pressable
            style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
            onPress={handleSend}
            disabled={!canSend}
            accessibilityLabel="Send"
          >
            {sending ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <Ionicons name="send" size={18} color={colors.white} />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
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
  headerName: { flex: 1, fontSize: 18, fontWeight: 'bold', color: colors.text },

  list: { padding: 16, gap: 8, flexGrow: 1 },
  emptyText: {
    fontSize: 14,
    color: colors.textLight,
    textAlign: 'center',
    // The list is upside down, so flip this back so it reads normally.
    transform: [{ scaleY: -1 }],
  },

  bubble: { maxWidth: '80%', borderRadius: 16, paddingVertical: 8, paddingHorizontal: 12, gap: 2 },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: colors.green, borderBottomRightRadius: 4 },
  bubbleTheirs: {
    alignSelf: 'flex-start',
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderBottomLeftRadius: 4,
  },
  sender: { fontSize: 12, fontWeight: 'bold', color: colors.gold },
  bubbleTextMine: { fontSize: 15, color: colors.white },
  bubbleTextTheirs: { fontSize: 15, color: colors.text },
  bubbleTimeMine: { fontSize: 11, color: colors.greenTint, alignSelf: 'flex-end' },
  bubbleTimeTheirs: { fontSize: 11, color: colors.textLight, alignSelf: 'flex-end' },

  sendError: { color: colors.red, fontSize: 13, textAlign: 'center', paddingTop: 6 },

  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    padding: 12,
    backgroundColor: colors.white,
    borderTopColor: colors.border,
    borderTopWidth: 1,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    backgroundColor: colors.greenTint,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
  },
  sendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: { opacity: 0.5 },
});
