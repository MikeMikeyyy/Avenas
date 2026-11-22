// utils/notificationPrefs.ts
//
// Notification preferences as stored, made whole: the pure part of
// utils/notifications.ts, apart so scripts/verify-notification-prefs.ts can run
// it without the phone's storage.

import {
  DEFAULT_NOTIFICATION_PREFS,
  SPLIT_FROM,
  type NotificationCategory,
  type NotificationPrefs,
  type ReminderTime,
} from "../constants/notifications";

/** A stored reminder time, validated (records written before the field existed,
 *  or corrupted ones, fall back to the default). */
function validTime(t: Partial<ReminderTime> | undefined): ReminderTime {
  const d = DEFAULT_NOTIFICATION_PREFS.workoutReminderTime;
  if (!t || typeof t.hour !== "number" || typeof t.minute !== "number") return d;
  if (t.hour < 0 || t.hour > 23 || t.minute < 0 || t.minute > 59) return d;
  return { hour: Math.floor(t.hour), minute: Math.floor(t.minute) };
}

/**
 * A stored (possibly older or partial) blob merged over the current defaults,
 * so newly added categories appear as their default rather than `undefined`.
 * A category split out of another (SPLIT_FROM: group chats out of messages,
 * programs in groups out of programs shared) that was never set takes the
 * one it came out of instead: turned off before the split, it stays off.
 */
export function prefsWithDefaults(stored: Partial<NotificationPrefs> | null): NotificationPrefs {
  const saved: Partial<Record<NotificationCategory, unknown>> = stored?.categories ?? {};
  const categories = { ...DEFAULT_NOTIFICATION_PREFS.categories };
  for (const key of Object.keys(categories) as NotificationCategory[]) {
    const own = saved[key];
    const parent = SPLIT_FROM[key];
    const inherited = parent ? saved[parent] : undefined;
    if (typeof own === "boolean") categories[key] = own;
    else if (typeof inherited === "boolean") categories[key] = inherited;
  }
  return {
    master: typeof stored?.master === "boolean" ? stored.master : DEFAULT_NOTIFICATION_PREFS.master,
    categories,
    workoutReminderTime: validTime(stored?.workoutReminderTime),
  };
}
