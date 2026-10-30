// Days, decks, times and the chip and stepper buttons that the schedule form,
// Find Ride, Home, Profile and the group screen share.

import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/colors';
import { type Weekday } from '@/lib/api';

/** The days of the week in order, starting Monday. */
export const WEEKDAYS: { code: Weekday; short: string }[] = [
  { code: 'mon', short: 'Mon' },
  { code: 'tue', short: 'Tue' },
  { code: 'wed', short: 'Wed' },
  { code: 'thu', short: 'Thu' },
  { code: 'fri', short: 'Fri' },
  { code: 'sat', short: 'Sat' },
  { code: 'sun', short: 'Sun' },
];

/** The decks people can pick. Keep it the same as parkingDecks in backend/src/schedules.go. */
export const PARKING_DECKS = [
  'Central Deck',
  'Cone Deck 1',
  'Cone Deck 2',
  'East Deck 1',
  'East Deck 2',
  'East Deck 3',
  'North Deck',
  'Snyder Deck',
  'South Village Deck',
  'Union Deck',
];

// The forms keep times as minutes after midnight, so 8:30 AM is 510.

/** How many minutes the time buttons move by. */
export const TIME_STEP = 15;
/** 5:00 AM, the earliest time you can pick. */
export const EARLIEST_TIME = 5 * 60;
/** 11:45 PM, the latest time you can pick. */
export const LATEST_TIME = 23 * 60 + 45;

/** Turns "08:30" into 510. */
export function clockToMinutes(clock: string) {
  const parts = clock.split(':');
  return Number(parts[0]) * 60 + Number(parts[1]);
}

/** Turns 510 into "08:30". */
export function minutesToClock(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return String(hours).padStart(2, '0') + ':' + String(mins).padStart(2, '0');
}

/** Turns "17:00" into "5:00 PM". */
export function formatClock(clock: string) {
  const parts = clock.split(':');
  const hours = Number(parts[0]);

  let hours12 = hours % 12;
  if (hours12 === 0) {
    hours12 = 12;
  }
  const suffix = hours < 12 ? 'AM' : 'PM';
  return hours12 + ':' + parts[1] + ' ' + suffix;
}

/** Turns ["wed", "mon"] into "Mon, Wed". */
export function formatDays(days: Weekday[]) {
  const names: string[] = [];
  for (const weekday of WEEKDAYS) {
    if (days.includes(weekday.code)) {
      names.push(weekday.short);
    }
  }
  return names.join(', ');
}

/** Adds value to the list, or takes it out if it's already there. */
export function toggle<T>(list: T[], value: T): T[] {
  if (list.includes(value)) {
    return list.filter((item) => item !== value);
  }
  return [...list, value];
}

/** A pill button you can turn on and off, like a day or a deck. */
export function ChoiceChip({
  label,
  selected,
  onPress,
  disabled = false,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      style={[styles.chip, selected && styles.chipSelected, disabled && styles.disabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
    >
      <Text style={selected ? styles.chipTextSelected : styles.chipText}>{label}</Text>
    </Pressable>
  );
}

/** A value with - and + buttons on each side, like a time or the group size. */
export function Stepper({
  label,
  value,
  onDecrease,
  onIncrease,
  canDecrease,
  canIncrease,
}: {
  label: string;
  value: string;
  onDecrease: () => void;
  onIncrease: () => void;
  canDecrease: boolean;
  canIncrease: boolean;
}) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <Pressable
        style={[styles.stepButton, !canDecrease && styles.disabled]}
        onPress={onDecrease}
        disabled={!canDecrease}
        accessibilityLabel={'Less ' + label}
        hitSlop={6}
      >
        <Ionicons name="remove" size={20} color={colors.green} />
      </Pressable>
      <Text style={styles.stepperValue}>{value}</Text>
      <Pressable
        style={[styles.stepButton, !canIncrease && styles.disabled]}
        onPress={onIncrease}
        disabled={!canIncrease}
        accessibilityLabel={'More ' + label}
        hitSlop={6}
      >
        <Ionicons name="add" size={20} color={colors.green} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  chipSelected: { backgroundColor: colors.green, borderColor: colors.green },
  chipText: { fontSize: 14, fontWeight: 'bold', color: colors.text },
  chipTextSelected: { fontSize: 14, fontWeight: 'bold', color: colors.white },
  disabled: { opacity: 0.4 },

  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  stepperLabel: { flex: 1, fontSize: 14, fontWeight: 'bold', color: colors.text },
  stepButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.greenTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    minWidth: 80,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
  },
});
