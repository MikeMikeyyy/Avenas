// utils/widgetSnapshot.ts
//
// What the home screen and lock screen widgets show (user request and canvas
// picks, 2026-11-26, "Home Screen Widget" canvas: small C, medium E, large F,
// and the lock screen's), worked out here and handed to the widget as it is.
// The widget (targets/workout-widget/HomeWidget.swift) only draws: like the
// Live Activity, it never works anything out (tasks/live-activity.md).
//
// The widget can't run the app's code, and the app isn't open while it shows,
// so the snapshot carries what it will show from now on, moment by moment:
// now, then each midnight and 3am for the days ahead, read as if nothing more
// is logged (anything logged opens the app, which writes a new one). So it
// moves on to the next day by itself, at 3am when last night's workout is
// still to do (getEffectiveToday), and a missed workout day reads missed, as
// Home would read it.
//
// Everything comes from what Home and the Workout tab read today: the day by
// resolveWorkoutForDate (a Change Workout Day pick included), the week by
// buildWeekSchedule (Home's This Week's Schedule), the streak by utils/streak.ts
// (as it stands at the last open, gone once two workout days pass unopened).
//
// A set ticked on the lock screen's Live Activity opens nothing, so a workout
// under way reads its sets as they were when the app was last left, till it's
// opened again; the Live Activity has them as they are.
//
// Pure: no RN imports (scripts/verify-widget.ts).

import { getCurrentWeek, normaliseSets, type CompletedWorkout, type Exercise, type SavedProgram } from "../constants/programs";
import { MAX_TIER_DAYS, STREAK_TIERS, getTier } from "../constants/streakTiers";
import { addDaysYMD, fromYMD, toYMD } from "./dates";
import { displayWorkoutName } from "./programDays";
import { startsLabel, startsLater } from "./programStart";
import { dropSetCount, effortTargetOf, effortTargetText, type EffortScale } from "./setMarks";
import { STREAK_GRACE_DAYS, isStreakRiskDay, missedStreakDays, type StreakRecord } from "./streak";
import type { SavedClock, WorkoutDraft } from "./unfinishedSession";
import { buildWeekSchedule, weekStartFor } from "./weekSchedule";
import { LATE_NIGHT_GRACE_HOUR, getEffectiveToday, resolveWorkoutForDate, type DayOverride } from "./workout";

/** A day of the week strip: trained, the day the app is on (trained, a
 *  workout still to do, or a rest day), a workout to come, one gone by
 *  untrained, or a rest day. */
export type WidgetDot = "done" | "todayDone" | "today" | "todayRest" | "planned" | "missed" | "rest";

export type WidgetKind = "workout" | "done" | "rest" | "inProgress" | "paused" | "noProgram";

export type WidgetEntry = {
  /** When it starts showing (epoch ms). */
  at: number;
  kind: WidgetKind;
  /** The line over the title: "TODAY", "DONE TODAY", "IN PROGRESS", "ON HOLD". */
  label: string;
  title: string;
  /** Under the title (the medium widget, and the large under its program line). */
  detail: string;
  /** The large widget's program line ("Strength · Week 3 of 8"), "" for none. */
  programLine: string;
  /** The lock screen's rectangular widget, its second line. */
  short: string;
  /** The lock screen's line beside the date, after the flame and the count. */
  inline: string;
  /** The large widget's lifts: today's, or the session's. */
  exercises: { name: string; sets: string }[];
  /** Those past `exercises`, for "+2 more". */
  moreExercises: number;
  week: { labels: string[]; dots: WidgetDot[]; done: number; planned: number };
  /** `flame`: which tier's flame (STREAK_TIERS index), as Home's badge wears it. */
  streak: { count: number; flame: number; atRisk: boolean; lost: boolean };
  /** The Widget Streak Reminder's line, "" for none, and the lock screen's
   *  shorter one. */
  nudge: string;
  nudgeShort: string;
  /** A workout under way: its clock (running from `startMs`, else stopped at
   *  `pausedSec`) and its sets. */
  session: { startMs: number; pausedSec: number; done: number; total: number } | null;
};

export type WidgetSnapshot = { v: 1; isDark: boolean; entries: WidgetEntry[] };

export type WidgetInputs = {
  programs: SavedProgram[];
  history: CompletedWorkout[];
  override: DayOverride | null;
  /** The stored streak (avenas_streak_data), null when there's none. */
  streak: StreakRecord | null;
  /** The flame picked on the streak page once every one is unlocked (FLAME_PREF_KEY). */
  flamePick: string | null;
  draft: WorkoutDraft | null;
  clock: SavedClock;
  /** The app's own light or dark, as the Live Activity: its Appearance
   *  (Automatic as the phone was when the app last wrote the snapshot). */
  isDark: boolean;
  /** Settings' Widget Streak Reminder. */
  nudge: boolean;
  /** Effort As (RPE or RIR), for a lift's target. */
  scale: EffortScale;
  now: Date;
};

/** How many days ahead the snapshot reads: a week away, and the day after. */
export const WIDGET_DAYS = 8;
/** The large widget lists this many lifts, then "+N more". */
export const WIDGET_EXERCISES = 6;

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const NUDGE_KEEP = "Open Avenas today to keep your streak";
export const NUDGE_START = "Open Avenas to start a new streak";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The moments the widget changes on its own: now, and each midnight and 3am
 *  for WIDGET_DAYS days (3am tonight too, when it's before 3am now). */
export function widgetMoments(now: Date, days: number = WIDGET_DAYS): Date[] {
  const at = (dayOffset: number, hour: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, hour, 0, 0, 0);
  const out: Date[] = [now];
  if (now.getHours() < LATE_NIGHT_GRACE_HOUR) out.push(at(0, LATE_NIGHT_GRACE_HOUR));
  for (let d = 1; d <= days; d++) out.push(at(d, 0), at(d, LATE_NIGHT_GRACE_HOUR));
  return out;
}

/** A lift's sets as the program has them: "4 × 5", "3 × 10–12", "3 × 30s",
 *  "3 × 12 + drop set", "3 × 12 + 2 drop sets", with its target ("· RPE 8").
 *  "" for none. */
export function setsText(ex: Exercise, scale: EffortScale): string {
  const sets = normaliseSets(ex);
  const straight = sets.filter(s => s.type === "working" && !s.drop);
  if (straight.length === 0) return "";
  const repsOf = (s: (typeof straight)[number]) => {
    if (s.repMode === "range" && s.repsMin && s.repsMax) return `${s.repsMin}–${s.repsMax}`;
    const r = (s.reps ?? "").trim();
    return r && ex.isIsometric ? `${r}s` : r;
  };
  const reps = new Set(straight.map(repsOf));
  const one = reps.size === 1 ? [...reps][0] : "";
  const base = one ? `${straight.length} × ${one}` : plural(straight.length, "set");
  const drops = dropSetCount(sets);
  const drop = drops === 0 ? "" : drops === 1 ? " + drop set" : ` + ${drops} drop sets`;
  const target = ex.isIsometric ? null : effortTargetOf(sets);
  const effort = typeof target === "number" ? ` · ${effortTargetText(target, scale)}` : "";
  return `${base}${drop}${effort}`;
}

function dotFor(day: { completed: boolean; isToday: boolean; isPast: boolean; isRest: boolean }): WidgetDot {
  if (day.isToday) return day.completed ? "todayDone" : day.isRest ? "todayRest" : "today";
  if (day.completed) return "done";
  if (day.isRest) return "rest";
  return day.isPast ? "missed" : "planned";
}

/** The streak on calendar day `ymd`, opened last on its `lastOpenedDate`: as
 *  it stands, the last day to keep it (the second workout day missed, today
 *  one), or gone (that day gone by). utils/streak.ts streakOnOpen's rule. */
function streakOn(record: StreakRecord | null, program: SavedProgram | null, ymd: string, flamePick: string | null): WidgetEntry["streak"] {
  const flameOf = (count: number) => {
    const picked = count >= MAX_TIER_DAYS && flamePick ? STREAK_TIERS.findIndex(t => t.name === flamePick) : -1;
    return picked >= 0 ? picked : Math.max(0, STREAK_TIERS.indexOf(getTier(count)));
  };
  if (!record) return { count: 0, flame: 0, atRisk: false, lost: false };
  if (ymd <= record.lastOpenedDate) return { count: record.count, flame: flameOf(record.count), atRisk: false, lost: false };
  const missed = missedStreakDays(program, record.lastOpenedDate, ymd);
  if (missed > STREAK_GRACE_DAYS) return { count: 0, flame: 0, atRisk: false, lost: true };
  const atRisk = missed === STREAK_GRACE_DAYS && isStreakRiskDay(program, ymd);
  return { count: record.count, flame: flameOf(record.count), atRisk, lost: false };
}

/** The next workout after `today` this coming week: its name, and "tomorrow"
 *  or its weekday. */
function nextWorkout(inputs: WidgetInputs, active: SavedProgram | null, today: string): { name: string; when: string } | null {
  if (!active) return null;
  for (let i = 1; i <= 6; i++) {
    const ymd = addDaysYMD(today, i);
    const r = resolveWorkoutForDate(active, inputs.override, ymd, inputs.programs);
    const d = fromYMD(ymd);
    if (r && d) return { name: displayWorkoutName(r.name), when: i === 1 ? "tomorrow" : FULL_DAYS[d.getDay()] };
  }
  return null;
}

/** A workout under way on `today`: begun, its clock going or stopped, and not shaped and left. */
function sessionUnderWay(inputs: WidgetInputs, today: string): WorkoutDraft | null {
  const { draft, clock } = inputs;
  if (!draft || draft.planned || draft.date !== today) return null;
  return clock.startMs !== null || clock.pausedMs !== null ? draft : null;
}

/** What the widget shows at `at`. */
export function widgetEntryAt(inputs: WidgetInputs, at: Date): WidgetEntry {
  const { programs, history } = inputs;
  const active = programs.find(p => p.status === "active") ?? null;
  const today = getEffectiveToday(active, history, at);
  const resolved = resolveWorkoutForDate(active, inputs.override, today, programs);

  const schedule = buildWeekSchedule({
    program: active,
    history,
    weekStartYMD: weekStartFor(today),
    effectiveToday: today,
    resolvedTodayName: resolved?.name ?? null,
    override: inputs.override,
    allPrograms: programs,
  });
  const week: WidgetEntry["week"] = {
    labels: schedule.days.map(d => SHORT_DAYS[fromYMD(d.dateYMD)?.getDay() ?? 0]),
    dots: schedule.days.map(dotFor),
    done: schedule.completedCount,
    planned: schedule.plannedCount,
  };

  const streak = streakOn(inputs.streak, active, toYMD(at), inputs.flamePick);
  const nudge = !inputs.nudge ? "" : streak.atRisk ? NUDGE_KEEP : streak.lost ? NUDGE_START : "";
  const nudgeShort = !nudge ? "" : streak.atRisk ? "Open today to keep your streak" : "Open to start a new streak";

  const todayDate = fromYMD(today) ?? at;
  const weekOf = (p: SavedProgram) => `Week ${getCurrentWeek(p, todayDate)} of ${p.totalWeeks}`;
  // Set to start later, its start where its week would be ("Week 0").
  const startsOn = active ? startsLater(active, today) : null;
  const runLine = !active ? "" : startsOn ? `${active.name} · ${startsLabel(startsOn)}` : `${active.name} · ${weekOf(active)}`;
  const base = { at: at.getTime(), week, streak, nudge, nudgeShort, programLine: runLine, exercises: [], moreExercises: 0, session: null };

  const listOf = (rows: { name: string; sets: string }[]) => ({
    exercises: rows.slice(0, WIDGET_EXERCISES),
    moreExercises: Math.max(0, rows.length - WIDGET_EXERCISES),
  });

  // Under way, which a session done earlier today doesn't stop.
  const going = sessionUnderWay(inputs, today);
  if (going) {
    const rows = going.workoutInfo.exercises.map(ex => {
      const log = going.log[ex.id];
      const sets = log ? [...log.warmup, ...log.working] : [];
      return { name: ex.name, done: sets.filter(s => s.done).length, total: sets.length };
    });
    const done = rows.reduce((n, r) => n + r.done, 0);
    const total = rows.reduce((n, r) => n + r.total, 0);
    const title = displayWorkoutName(going.workoutInfo.name);
    const { startMs, pausedMs } = inputs.clock;
    return {
      ...base,
      kind: "inProgress",
      label: "IN PROGRESS",
      title,
      detail: `${done} of ${plural(total, "set")}`,
      short: `${done} of ${plural(total, "set")}`,
      inline: `${title} under way`,
      ...listOf(rows.map(r => ({ name: r.name, sets: `${r.done} of ${r.total}` }))),
      session: { startMs: startMs ?? 0, pausedSec: startMs === null ? Math.round((pausedMs ?? 0) / 1000) : 0, done, total },
    };
  }

  // Done: the newest session logged on the day, as the Workout tab shows it.
  const sessionsToday = history.filter(w => w.date === today);
  if (sessionsToday.length > 0) {
    const w = sessionsToday.reduce((a, b) => (b.completedAt > a.completedAt ? b : a));
    const mins = Math.max(1, Math.round((w.durationSeconds ?? 0) / 60));
    const sets = w.exercises.reduce((n, ex) => n + ex.sets.filter(s => s.done).length, 0);
    const next = nextWorkout(inputs, active, today);
    const title = displayWorkoutName(w.workoutName);
    return {
      ...base,
      kind: "done",
      label: "DONE TODAY",
      title,
      detail: [`${mins} min`, plural(sets, "set"), next ? `Next: ${next.name}, ${next.when}` : ""].filter(Boolean).join(" · "),
      short: `Done · ${mins} min`,
      inline: `${title} done`,
      ...listOf(w.exercises.map(ex => ({ name: ex.name, sets: plural(ex.sets.filter(s => s.done).length, "set") }))),
    };
  }

  // A workout today: the program's day, a day picked from another program, or
  // a custom workout begun.
  if (resolved) {
    const title = displayWorkoutName(resolved.name);
    const lifts = resolved.exercises.filter(ex => !!ex.name);
    const n = lifts.length;
    const own = !!active && resolved.programId === active.id && !resolved.custom;
    const from = !own && resolved.programId ? programs.find(p => p.id === resolved.programId) ?? null : null;
    const where = own ? weekOf(active!) : from ? from.name : resolved.custom ? "Custom workout" : "";
    return {
      ...base,
      kind: "workout",
      label: "TODAY",
      title,
      detail: [where, n > 0 ? plural(n, "exercise") : ""].filter(Boolean).join(" · "),
      programLine: own ? runLine : where,
      short: [own ? `Week ${getCurrentWeek(active!, todayDate)}` : resolved.custom ? "Custom workout" : "", n > 0 ? plural(n, "exercise") : ""]
        .filter(Boolean).join(" · "),
      inline: `${title} today`,
      ...listOf(lifts.map(ex => ({ name: ex.name, sets: setsText(ex, inputs.scale) }))),
    };
  }

  // A held program schedules nothing till it's resumed.
  if (active?.pausedAt && today >= active.pausedAt) {
    return {
      ...base,
      kind: "paused",
      label: "ON HOLD",
      title: "Program paused",
      detail: `${active.name} is on hold`,
      programLine: active.name,
      short: `${active.name} on hold`,
      inline: "Program paused",
    };
  }

  if (active) {
    const starts = startsOn;
    const next = starts ? null : nextWorkout(inputs, active, today);
    return {
      ...base,
      kind: "rest",
      label: "TODAY",
      title: "Rest day",
      detail: starts ? `${active.name} · ${startsLabel(starts)}` : next ? `Next: ${next.name}, ${next.when}` : "Nothing planned this week",
      programLine: starts ? `${active.name} · ${startsLabel(starts)}` : runLine,
      short: starts ? startsLabel(starts) : next ? `Next: ${next.name}` : "",
      inline: "Rest day",
    };
  }

  return {
    ...base,
    kind: "noProgram",
    label: "TODAY",
    title: "No program running",
    detail: "Tap to start a workout",
    programLine: "",
    short: "Tap to start a workout",
    inline: "No workout planned",
  };
}

/** The snapshot the widget reads: an entry for each moment it changes on its
 *  own (widgetMoments), the same one twice in a row kept once. */
export function buildWidgetSnapshot(inputs: WidgetInputs): WidgetSnapshot {
  const entries: WidgetEntry[] = [];
  let last = "";
  for (const at of widgetMoments(inputs.now)) {
    const entry = widgetEntryAt(inputs, at);
    const key = JSON.stringify({ ...entry, at: 0 });
    if (key === last) continue;
    last = key;
    entries.push(entry);
  }
  return { v: 1, isDark: inputs.isDark, entries };
}
