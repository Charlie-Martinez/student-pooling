import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/colors';
import { type Group } from '@/lib/api';

/**
 * One group in a list: its name, who's in it, and who owns it. Tapping it
 * opens the group's screen (app/group/[groupId].tsx). Used on Home and the
 * Groups tab.
 *
 * @param myId - The signed in person's ID, to show "You own this".
 */
export function GroupCard({ group, myId }: { group: Group; myId: string }) {
  const router = useRouter();

  const owner = group.members.find((member) => member.id === group.ownerId);
  const ownedBy = group.ownerId === myId ? 'You own this' : `Owned by ${owner?.firstName ?? 'someone'}`;

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      onPress={() =>
        router.push({ pathname: '/group/[groupId]', params: { groupId: group.id } })
      }
    >
      <View style={styles.text}>
        <View style={styles.top}>
          <Text style={styles.name} numberOfLines={1}>
            {group.name}
          </Text>
          <Text style={styles.count}>
            {group.members.length} {group.members.length === 1 ? 'person' : 'people'}
          </Text>
        </View>
        <Text style={styles.members} numberOfLines={2}>
          {group.members.map((member) => member.firstName).join(', ')}
        </Text>
        <Text style={styles.ownedBy}>{ownedBy}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textLight} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
  },
  pressed: { backgroundColor: colors.greenTint },
  text: { flex: 1, gap: 4 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: 'bold', color: colors.text },
  count: { fontSize: 12, color: colors.textLight },
  members: { fontSize: 13, color: colors.text },
  ownedBy: { fontSize: 12, color: colors.gold, fontWeight: 'bold' },
});
