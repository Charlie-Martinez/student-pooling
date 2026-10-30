// The web version of route-map.tsx. react-native-maps only works on phones,
// so the web version just says where to look. Expo picks this file by itself
// on web.

import { StyleSheet, Text } from 'react-native';

import { colors } from '@/constants/colors';
import { type RoutePlan } from '@/lib/api';

/** On web, a note that the map is in the phone app. See route-map.tsx. */
export function RouteMap({ plan }: { plan: RoutePlan }) {
  if (!plan.map) {
    return null;
  }
  return <Text style={styles.note}>Open the app on your phone to see the route on a map.</Text>;
}

const styles = StyleSheet.create({
  note: { fontSize: 13, color: colors.textLight },
});
