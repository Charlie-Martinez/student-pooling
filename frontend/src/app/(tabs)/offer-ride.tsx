import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/constants/colors';

// Placeholder. Needs the group endpoints before it can do anything real.
export default function OfferRideScreen() {
  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.center}>
        <Text style={styles.title}>Start a Group</Text>
        <Text style={styles.subtitle}>Drive others to campus on your schedule.</Text>
        <Text style={styles.note}>Coming soon</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 8 },
  title: { fontSize: 24, fontWeight: 'bold', color: colors.text },
  subtitle: { fontSize: 14, color: colors.textLight, textAlign: 'center' },
  note: { fontSize: 12, fontWeight: 'bold', color: colors.gold, marginTop: 8 },
});
