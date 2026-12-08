// Notifications: push notifications from the Go API (messages, friend
// requests, requests to join), and ride reminders the phone schedules itself.
//
// Push notifications need two things Expo Go can't always give us:
// - an EAS project ID in app.json (run `npx eas init` once), and
// - an iPhone, or a development build on Android. Expo Go on Android dropped
//   push notifications in SDK 53.
// Without them, registering just logs why and ride reminders still work.
//
// People can turn all of this off with the switch on the Profile screen. The
// choice is saved on the phone, not on the server, so it's per phone.
//
// Does not: decide who gets notified. That's the server (backend/src/notifications.go).
// The web version is notifications.web.ts, which does nothing.

import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { type Href, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { clockToMinutes, WEEKDAYS } from '@/components/schedule';

import { type Group, type Weekday } from './api';
import { apiRequest } from './api-request';

/** How long before a group's arrive-by time the "ride to campus" reminder goes off. */
export const TO_CAMPUS_REMINDER_MINUTES = 30;
/** How long before a group's leave time the "ride home" reminder goes off. */
export const HOME_REMINDER_MINUTES = 15;

// Ride reminders' IDs start with this, so they can be cleared without
// touching anything else.
const RIDE_REMINDER_PREFIX = 'ride-';

// The push token we gave the server, so logging out can take it back.
let savedPushToken: string | null = null;

// The person or group whose chat is open, so their messages don't pop up on
// top of it.
let openChatId: string | null = null;

// Where the on/off setting is saved on the phone. Holds "false" when
// notifications are off. Anything else, including nothing saved, means on.
const NOTIFICATIONS_ENABLED_KEY = 'notificationsEnabled';

// The groups useNotifications last saw, so turning notifications back on from
// the Profile screen can schedule ride reminders without loading them again.
let currentGroups: Group[] = [];

/**
 * Whether notifications are turned on for this phone. On unless someone
 * turned them off on the Profile screen.
 */
export async function getNotificationsEnabled() {
  try {
    return (await AsyncStorage.getItem(NOTIFICATIONS_ENABLED_KEY)) !== 'false';
  } catch (err) {
    console.log('Failed to read the notifications setting:', err);
    return true;
  }
}

/**
 * Whether the phone's own settings block notifications for this app, so the
 * switch on the Profile screen can't turn them on. Only true once the person
 * said no and the app can't ask again.
 */
export async function arePhoneNotificationsBlocked() {
  try {
    const permission = await Notifications.getPermissionsAsync();
    return !permission.granted && !permission.canAskAgain;
  } catch {
    return false;
  }
}

/**
 * Turns notifications on or off for this phone and remembers the choice.
 *
 * Off tells the server to stop sending push notifications here and cancels
 * ride reminders. On asks for permission if needed, sends the push token
 * again, and schedules ride reminders for your groups.
 */
export async function setNotificationsEnabled(enabled: boolean) {
  await AsyncStorage.setItem(NOTIFICATIONS_ENABLED_KEY, enabled ? 'true' : 'false');

  if (enabled) {
    await registerForPushNotifications();
    await scheduleRideReminders(currentGroups);
  } else {
    await forgetPushToken();
    // forgetPushToken skips this when the phone never got a push token (like
    // in Expo Go on Android), so cancel the reminders here too.
    await cancelRideReminders().catch(() => {});
  }
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const chatId = notification.request.content.data?.chatId;
    const show = chatId === undefined || chatId !== openChatId;
    return {
      shouldShowBanner: show,
      shouldShowList: show,
      shouldPlaySound: show,
      shouldSetBadge: false,
    };
  },
});

/**
 * Tells notifications which chat is on screen, so messages in it don't also
 * pop up as notifications. Pass `null` when it closes.
 *
 * @param chatId - The other person's user ID, or the group's ID for a group chat.
 */
export function setOpenChat(chatId: string | null) {
  openChatId = chatId;
}

/**
 * Sets up notifications for the logged in person: asks permission, sends the
 * phone's push token to the server, opens the right screen when one is
 * tapped, and keeps ride reminders matching `groups`. Used once, in the tabs
 * layout.
 *
 * @param groups - The groups you're in, for ride reminders.
 */
export function useNotifications(groups: Group[]) {
  const router = useRouter();

  useEffect(() => {
    registerForPushNotifications();
  }, []);

  // Tapping a notification opens the screen the server picked.
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const url = response?.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) {
      router.push(url as Href);
      Notifications.clearLastNotificationResponse();
    }
  }, [response, router]);

  // Groups load again every time Home is opened, so only reschedule when a
  // schedule actually changed.
  const scheduleKey = JSON.stringify(
    groups.map((group) => [group.id, group.name, group.schedule?.days, group.schedule?.arriveBy, group.schedule?.leaveAt])
  );
  useEffect(() => {
    currentGroups = groups;
    scheduleRideReminders(groups).catch((err) => console.log('Failed to schedule ride reminders:', err));
    // groups is read through scheduleKey, which changes whenever it matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scheduleKey]);
}

/**
 * Stops push notifications to this phone, for logging out. Never throws,
 * since logging out should work even if this can't.
 */
export async function forgetPushToken() {
  const token = savedPushToken;
  if (token === null) {
    return;
  }
  savedPushToken = null;
  try {
    await apiRequest('/users/me/push-tokens?token=' + encodeURIComponent(token), { method: 'DELETE' });
  } catch (err) {
    console.log('Failed to remove push token:', err);
  }
  await cancelRideReminders().catch(() => {});
}

// Asks permission and gives the server this phone's push token. Logs and
// gives up if anything's missing, since the app works without it. Does
// nothing if notifications are turned off on the Profile screen.
async function registerForPushNotifications() {
  if (!(await getNotificationsEnabled())) {
    return;
  }

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Messages and rides',
        importance: AndroidImportance.HIGH,
      });
    }

    const permission = await Notifications.getPermissionsAsync();
    let granted = permission.granted;
    if (!granted && permission.canAskAgain) {
      granted = (await Notifications.requestPermissionsAsync()).granted;
    }
    if (!granted) {
      console.log('Notifications are turned off for this app.');
      return;
    }

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) {
      console.log('Push notifications need an EAS project ID. Run `npx eas init` in frontend/.');
      return;
    }

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await apiRequest('/users/me/push-tokens', { method: 'PUT', body: { token } });
    savedPushToken = token;
  } catch (err) {
    // Expected in Expo Go on Android, which can't get push tokens.
    console.log('Push notifications are not available:', err);
  }
}

// Replaces every ride reminder with one per group, per day it rides, each way.
// Does nothing if notifications are turned off on the Profile screen.
async function scheduleRideReminders(groups: Group[]) {
  if (!(await getNotificationsEnabled())) {
    return;
  }

  // Reminders need permission too, but asking is registerForPushNotifications' job.
  if (!(await Notifications.getPermissionsAsync()).granted) {
    return;
  }

  await cancelRideReminders();

  for (const group of groups) {
    const schedule = group.schedule;
    if (!schedule) {
      continue;
    }
    for (const day of schedule.days) {
      await scheduleWeekly(
        RIDE_REMINDER_PREFIX + group.id + '-' + day + '-to',
        day,
        clockToMinutes(schedule.arriveBy) - TO_CAMPUS_REMINDER_MINUTES,
        group.name,
        'Ride to campus in ' + TO_CAMPUS_REMINDER_MINUTES + ' minutes.',
        '/group/' + group.id
      );
      await scheduleWeekly(
        RIDE_REMINDER_PREFIX + group.id + '-' + day + '-home',
        day,
        clockToMinutes(schedule.leaveAt) - HOME_REMINDER_MINUTES,
        group.name,
        'Ride home in ' + HOME_REMINDER_MINUTES + ' minutes.',
        '/group/' + group.id
      );
    }
  }
}

async function scheduleWeekly(
  id: string,
  day: Weekday,
  minutesIntoDay: number,
  title: string,
  body: string,
  url: string
) {
  // Schedules start at 5 AM, so this never goes back past midnight, but be safe.
  const minutes = Math.max(minutesIntoDay, 0);
  // Expo counts weekdays from Sunday = 1, and WEEKDAYS starts on Monday.
  const weekday = ((WEEKDAYS.findIndex((weekdayInfo) => weekdayInfo.code === day) + 1) % 7) + 1;

  await Notifications.scheduleNotificationAsync({
    identifier: id,
    content: { title, body, data: { url } },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      weekday,
      hour: Math.floor(minutes / 60),
      minute: minutes % 60,
    },
  });
}

async function cancelRideReminders() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const notification of scheduled) {
    if (notification.identifier.startsWith(RIDE_REMINDER_PREFIX)) {
      await Notifications.cancelScheduledNotificationAsync(notification.identifier);
    }
  }
}
