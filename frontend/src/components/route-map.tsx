// The driver's route on a map, on the group screen under the pickup order.
// The web version is route-map.web.tsx, since react-native-maps only works on
// phones.

import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

import { colors } from '@/constants/colors';
import { type LatLng, type RoutePlan } from '@/lib/api';

// Extra room around the route so the pins at the ends aren't cut off.
const PADDING = 1.4;

/**
 * Draws the route from `plan.map`: the road, a pin at the driver's home, a
 * numbered pin for each pickup, and campus. Shows nothing if there's no map,
 * which is always the case for riders.
 */
export function RouteMap({ plan }: { plan: RoutePlan }) {
  const map = plan.map;
  if (!map || map.path.length === 0) {
    return null;
  }

  return (
    <MapView
      style={styles.map}
      initialRegion={regionAround([...map.path, map.start, map.campus])}
      // It's inside a scrolling page, so moving the map would fight scrolling.
      // Pinching to zoom still works.
      scrollEnabled={false}
      rotateEnabled={false}
      pitchEnabled={false}
      toolbarEnabled={false}
    >
      <Polyline coordinates={map.path} strokeColor={colors.green} strokeWidth={4} />

      <Marker coordinate={map.start} title="Start" anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
        <View style={[styles.pin, styles.startPin]}>
          <Ionicons name="car" size={14} color={colors.white} />
        </View>
      </Marker>

      {plan.stops.map((stop, index) =>
        stop.location ? (
          <Marker
            key={stop.userId}
            coordinate={stop.location}
            title={index + 1 + '. ' + stop.firstName}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
          >
            <View style={styles.pin}>
              <Text style={styles.pinText}>{index + 1}</Text>
            </View>
          </Marker>
        ) : null
      )}

      <Marker coordinate={map.campus} title="Campus" anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
        <View style={[styles.pin, styles.campusPin]}>
          <Ionicons name="school" size={14} color={colors.white} />
        </View>
      </Marker>
    </MapView>
  );
}

// The smallest map area that shows every point, plus some padding.
function regionAround(points: LatLng[]) {
  const latitudes = points.map((point) => point.latitude);
  const longitudes = points.map((point) => point.longitude);
  const minLatitude = Math.min(...latitudes);
  const maxLatitude = Math.max(...latitudes);
  const minLongitude = Math.min(...longitudes);
  const maxLongitude = Math.max(...longitudes);

  return {
    latitude: (minLatitude + maxLatitude) / 2,
    longitude: (minLongitude + maxLongitude) / 2,
    // At least a little, so a very short drive isn't zoomed in to one street.
    latitudeDelta: Math.max((maxLatitude - minLatitude) * PADDING, 0.01),
    longitudeDelta: Math.max((maxLongitude - minLongitude) * PADDING, 0.01),
  };
}

const styles = StyleSheet.create({
  map: { height: 240, borderRadius: 12, overflow: 'hidden' },
  pin: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.green,
    borderColor: colors.white,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startPin: { backgroundColor: colors.text },
  campusPin: { backgroundColor: colors.gold },
  pinText: { color: colors.white, fontSize: 12, fontWeight: 'bold' },
});
