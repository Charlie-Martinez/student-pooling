// The web version of notifications.ts. Browsers don't get our push
// notifications or ride reminders, so everything here does nothing. Expo
// picks this file by itself on web.

import { type Group } from './api';

/** Does nothing on web. See notifications.ts. */
export function setOpenChat(chatId: string | null) {}

/** Does nothing on web. See notifications.ts. */
export function useNotifications(groups: Group[]) {}

/** Does nothing on web. See notifications.ts. */
export async function forgetPushToken() {}
