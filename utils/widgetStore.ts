// utils/widgetStore.ts
//
// The home and lock screen widgets' snapshot (utils/widgetSnapshot.ts), read
// from the phone and handed to the widget (modules/avenas-live-activity
// setHomeWidgetSnapshot, which keeps it in the app group and redraws every
// widget). Written as the app opens and every time it's left
// (components/HomeWidgetWatcher.tsx): a widget is only seen with the app out
// of the way, and the snapshot carries the days ahead, so between the two it
// moves on by itself. iOS only; never throws.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

import {
  PROGRAMS_KEY, STREAK_DATA_KEY, WIDGET_NUDGE_KEY, WORKOUT_DAY_OVERRIDE_KEY, WORKOUT_HISTORY_KEY,
  type CompletedWorkout, type SavedProgram,
} from "../constants/programs";
import { FLAME_PREF_KEY } from "../constants/streakTiers";
import { setHomeWidgetSnapshot } from "../modules/avenas-live-activity";
import { loadSetLogging } from "./setLoggingStore";
import { getJSON } from "./storage";
import { isStreakRecord } from "./streak";
import { loadDraft, loadSavedClock } from "./unfinishedSessionStore";
import { buildWidgetSnapshot } from "./widgetSnapshot";
import type { DayOverride } from "./workout";

/** The Widget Streak Reminder setting: on unless turned off ("0"). */
export async function loadWidgetNudge(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(WIDGET_NUDGE_KEY)) !== "0";
  } catch (e) {
    if (__DEV__) console.warn("[avenas]", "getItem", WIDGET_NUDGE_KEY, e);
    return true;
  }
}

export function saveWidgetNudge(on: boolean): Promise<void> {
  return AsyncStorage.setItem(WIDGET_NUDGE_KEY, on ? "1" : "0").catch(e => {
    if (__DEV__) console.warn("[avenas]", "setItem", WIDGET_NUDGE_KEY, e);
  });
}

async function readRaw(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(key);
  } catch (e) {
    if (__DEV__) console.warn("[avenas]", "getItem", key, e);
    return null;
  }
}

// The last one sent, its first moment aside: sent again unchanged, every
// widget would be drawn again for nothing.
let lastSent = "";

async function write(isDark: boolean): Promise<void> {
  const [programs, history, override, streakRaw, flamePick, draft, clock, logging, nudge] = await Promise.all([
    getJSON<SavedProgram[]>(PROGRAMS_KEY, []),
    getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []),
    getJSON<DayOverride | null>(WORKOUT_DAY_OVERRIDE_KEY, null),
    getJSON<unknown>(STREAK_DATA_KEY, null),
    readRaw(FLAME_PREF_KEY),
    loadDraft().catch(() => null),
    loadSavedClock().catch(() => ({ startMs: null, pausedMs: null })),
    loadSetLogging(),
    loadWidgetNudge(),
  ]);
  const snapshot = buildWidgetSnapshot({
    programs: Array.isArray(programs) ? programs : [],
    history: Array.isArray(history) ? history : [],
    override,
    streak: isStreakRecord(streakRaw) ? streakRaw : null,
    flamePick,
    draft,
    clock,
    isDark,
    nudge,
    scale: logging.scale,
    now: new Date(),
  });
  const json = JSON.stringify(snapshot);
  const same = JSON.stringify({ ...snapshot, entries: snapshot.entries.map((e, i) => (i === 0 ? { ...e, at: 0 } : e)) });
  if (same === lastSent) return;
  lastSent = same;
  setHomeWidgetSnapshot(json);
}

let queue: Promise<void> = Promise.resolve();

/** Builds the widgets' snapshot from what's on the phone and hands it over,
 *  one write at a time. */
export function refreshHomeWidget(isDark: boolean): Promise<void> {
  if (Platform.OS !== "ios") return Promise.resolve();
  queue = queue.then(() => write(isDark)).catch(e => {
    if (__DEV__) console.warn("[avenas]", "home widget", e);
  });
  return queue;
}
