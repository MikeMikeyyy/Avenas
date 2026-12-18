// constants/notifications.ts
//
// Notification preferences — the single source of truth for which categories of
// notification Avenas is allowed to send. Read by app/notifications.tsx (the
// Settings > Notifications page) and by utils/notifications.ts, which every
// delivery site (utils/notificationScheduler.ts for local, the push_tokens
// categories column for server push) consults before firing.
//
// Storage: a single JSON blob at NOTIF_PREFS_KEY, written through utils/storage
// (getJSON/setJSON) and surfaced reactively by contexts/NotificationPrefsContext.
//
// Delivery: local categories are scheduled on-device by
// utils/notificationScheduler.ts (resynced on launch/background/prefs change);
// PUSH_CATEGORIES are sent server-side (migration 0012) to the Expo push tokens
// registered in lib/push.ts, which mirrors the effective category values to the
// push_tokens row so the server never pushes a silenced category.

import type { ComponentProps } from "react";
import type { Ionicons } from "@expo/vector-icons";
import { TROPHY_ICON } from "./icons";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

export const NOTIF_PREFS_KEY = "@avenas/notification_prefs";

/** Every category the user can independently silence. Add new keys here AND to
 *  DEFAULT_NOTIFICATION_PREFS.categories + NOTIFICATION_SECTIONS below. */
export type NotificationCategory =
  | "coachMessages"
  | "groupMessages"
  | "groupBoard"
  | "workoutReminders"
  | "streakReminders"
  | "restTimerAlerts"
  | "programShared"
  | "groupPrograms"
  | "coachingRequests"
  | "achievements"
  | "weeklySummary";

/** Categories delivered by the SERVER as Expo push (another account triggers
 *  them). Everything else is scheduled locally on-device. lib/push.ts mirrors
 *  the effective value (master && category) of exactly these keys into the
 *  push_tokens.categories column that migration 0012's triggers check.
 *  coachMessages and programShared are one to one since 0068: group chats and
 *  programs sent in groups are groupMessages and groupPrograms. groupBoard is
 *  what's put on a group's board (0081), sent only to phones that know it. */
export const PUSH_CATEGORIES = ["coachMessages", "groupMessages", "groupBoard", "programShared", "groupPrograms", "coachingRequests"] as const;

/** A category split out of another (2026-11-22, migration 0068: group chats
 *  out of messages, programs in groups out of programs shared; a group's board
 *  out of its chat, 0081): until it's been set, it's whatever the one it came
 *  out of was, so someone who'd turned messages off doesn't start getting
 *  group chats with the update (utils/notificationPrefs.ts). The server asks
 *  the same parent of a phone that has never sent the new one
 *  (send_expo_push). */
export const SPLIT_FROM: Partial<Record<NotificationCategory, NotificationCategory>> = {
  groupMessages: "coachMessages",
  groupBoard: "groupMessages",
  groupPrograms: "programShared",
};

/** { owner, people: string[], groups: string[] }: the people and groups the
 *  account `owner` has muted, as the server last said
 *  (utils/notificationMutes.ts), so their pages show it offline. The server's
 *  notification_mutes (0068) is the truth; this is a copy. */
export const NOTIFICATION_MUTES_KEY = "@avenas/notification_mutes";

/** Wall-clock time of day for the daily workout reminder. */
export type ReminderTime = { hour: number; minute: number };

export type NotificationPrefs = {
  /** Master switch. When false, EVERY category is suppressed regardless of its
   *  own value (the per-category values are preserved so they restore on re-enable). */
  master: boolean;
  categories: Record<NotificationCategory, boolean>;
  /** When the daily workout reminder fires on scheduled (non-Rest) days.
   *  Only meaningful while categories.workoutReminders is on. */
  workoutReminderTime: ReminderTime;
};

/** Sensible defaults on first launch. High-signal categories default ON; the
 *  opt-in ones (workout reminders — a per-user time preference — streak
 *  reminders, rest timer, weekly summary) default OFF for new accounts. */
export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  master: true,
  categories: {
    coachMessages: true,
    groupMessages: true,
    groupBoard: true,
    workoutReminders: false,
    streakReminders: false,
    restTimerAlerts: false,
    programShared: true,
    groupPrograms: true,
    coachingRequests: true,
    achievements: true,
    weeklySummary: false,
  },
  workoutReminderTime: { hour: 17, minute: 0 },
};

/** Render catalog for the page: grouped sections with copy + icon per category.
 *  Domain data (not presentation logic), so it lives beside the type it indexes.
 *  An icon is an Ionicons name, or a full-colour image from constants/icons. */
export const NOTIFICATION_SECTIONS: {
  title: string;
  items: { key: NotificationCategory; label: string; description: string; icon: IoniconName | number }[];
}[] = [
  {
    title: "Messages",
    items: [
      {
        key: "coachMessages",
        label: "Trainers & clients",
        description: "Messages from people you're connected with.",
        icon: "chatbubble-ellipses-outline",
      },
      {
        key: "groupMessages",
        label: "Group chats",
        description: "Messages in your groups.",
        icon: "chatbubbles-outline",
      },
      {
        key: "groupBoard",
        label: "Group boards",
        description: "Posts and polls your groups' trainers let everyone know about.",
        icon: "pin-outline",
      },
    ],
  },
  {
    title: "Programs",
    items: [
      {
        key: "programShared",
        label: "Shared with you",
        description: "Programs and reviews sent straight to you, and reviews sent back.",
        icon: "clipboard-outline",
      },
      {
        key: "groupPrograms",
        label: "Shared in groups",
        description: "Programs and reviews sent in your groups.",
        icon: "people-outline",
      },
    ],
  },
  {
    title: "Coaching",
    items: [
      {
        key: "coachingRequests",
        label: "New client or coach request",
        description: "When someone asks to connect with you.",
        icon: "person-add-outline",
      },
    ],
  },
  {
    title: "Training",
    items: [
      {
        key: "workoutReminders",
        label: "Workout reminders",
        description: "A nudge on training days at a time you choose.",
        icon: "barbell-outline",
      },
      {
        key: "streakReminders",
        label: "Streak reminders",
        description: "A heads-up before your streak resets for the day.",
        icon: "flame-outline",
      },
      {
        key: "restTimerAlerts",
        label: "Rest timer alerts",
        description: "Tells you when a rest timer finishes in the background.",
        icon: "timer-outline",
      },
    ],
  },
  {
    title: "Progress",
    items: [
      {
        key: "achievements",
        label: "Achievements & milestones",
        description: "New personal records, workout milestones, finished programs and streaks.",
        icon: TROPHY_ICON,
      },
      {
        key: "weeklySummary",
        label: "Weekly summary",
        description: "A recap of your training each week.",
        icon: "stats-chart-outline",
      },
    ],
  },
];
