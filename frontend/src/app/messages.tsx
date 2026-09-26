import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';
import { useUser } from '@/lib/user-context';

// This shows the other people signed up, which is real data and the same shape the inbox will 
// be, but it's not real since it'll change when there's an API to pull the actual conversations.
export default function MessagesScreen() {
  const { others, loading, error } = useUser();

  if (loading) {
    return (
      <SafeAreaView style={styles.page}>
        <Text style={styles.message}>Loading...</Text>
      </SafeAreaView>
    );
  }

  if (error !== '') {
    return (
      <SafeAreaView style={styles.page}>
        <Text style={styles.message}>{error}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.heading}>
          <Text style={styles.title}>Messages</Text>
          <Text style={styles.subtitle}>Your conversations</Text>
        </View>

        {others.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>No messages yet</Text>
            <Text style={styles.cardText}>
              When you join a carpool group, your conversations show up here.
            </Text>
          </View>
        ) : (
          others.map((person) => (
            <View key={person.id} style={styles.row}>
              <View style={styles.avatar}>
                <Text style={styles.avatarLetter}>{person.firstName[0]}</Text>
              </View>
              <View style={styles.rowText}>
                <Text style={styles.name}>
                  {person.firstName} {person.lastName}
                </Text>
                <Text style={styles.email}>{person.email}</Text>
              </View>
            </View>
          ))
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
});
