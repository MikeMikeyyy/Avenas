// Single source of truth for two things every workout-facing screen needs:
//   1. Resolving which workout an active program schedules on a given day
//      (the "active program → today's workout" contract documented in CLAUDE.md).
//   2. Building the "previous values" map (last logged sets per exercise) from
//      completed-workout history.
//
// This module is RN-free: it imports only pure helpers, plain data and *types*,
// so it can be unit-tested under plain node/tsx (see scripts/verify-data-layer.ts).
// Previously this logic was copy-pasted across home.tsx, workout.tsx and
// log-workout.tsx; keeping one copy stops the screens from drifting.

import { parseStoredDate, toYMD, todayYMD } from "./dates";
import { cycleDrift, realignedFrom } from "./cycleDrift";
import { cycleOn, heldOn, programAsOf } from "./programHolds";
import { dayIdAt, indexOfDayId, normalizeDayName, programDays, readsAsRest, workoutKey } from "./programDays";
import { exerciseIdentity, sameExercise, type ExerciseRef } from "./exerciseNames";
import { wasDone as didExercise } from "./exerciseChanges";
import type { RowKind } from "./setRows";
import { isDropSet } from "./setMarks";
import { programFinishDate, type CompletedExercise, type CompletedSet, type CompletedWorkout, type Exercise, type SavedProgram } from "../constants/programs";

export type ResolvedWorkout = {
  /** Index into cyclePattern. -1 when resolved from a free-workout override
   *  whose name isn't a day in the program (so there are no program exercises). */
  dayIndex: number;
  name: string;
  exercises: Exercise[];
  /** Id of the program the exercises came from. Undefined when the workout
   *  matched no program (free-workout override, or its source program is gone). */
  programId?: string;
  /** Stable id of the cycle slot these exercises came from — what a completed
   *  session records so it stays attached to this day across a rename, and so
   *  two same-named days never share progress. Undefined alongside programId. */
  dayId?: string;
  /** The day's pick is a custom workout begun on the Workout tab (DayOverride
   *  `custom`): its own exercises, none of a program's. */
  custom?: true;
};

export type DayOverride = {
  date: string;
  workoutName: string;
  /** The program the chosen day belongs to. Set by change-day when the user
   *  picks a day (possibly from a NON-active program); absent on free-workout
   *  overrides and on overrides written before this field existed — those
   *  resolve against the active program, as before. */
  programId?: string;
  /** The chosen day's stable slot id. Set by change-day so a cycle with two
   *  same-named days resolves to the slot the user actually tapped — a name
   *  lookup always returned the first one. Absent on free-workout overrides
   *  and legacy records, which fall back to matching by name. */
  dayId?: string;
  /** A custom workout begun on the Workout tab (utils/customWorkout.ts
   *  customPick), named `workoutName`. Never a program's day, even one it
   *  shares a name with, and what keeps the custom workout on the tab before
   *  it's started (utils/heldSession.ts): whatever takes the pick (another day
   *  picked, a program made active) takes the custom workout with it. Absent on
   *  a custom workout's pick from before 2026-11-21. */
  custom?: true;
};

/**
 * The negative-safe cycle-day index for `dateYMD`, matching the documented
 * formula: `(((daysPassed + cycleOffset) mod cycleDays) + cycleDays) mod cycleDays`.
 * Returns null when the program's startDate is unparseable (never the Jan-year-0
 * fallback), when `dateYMD` is before the program started, and after its last
 * day (programFinishDate).
 */
export function resolveDayIndex(program: SavedProgram, dateYMD: string): number | null {
  // A held program schedules nothing from the pause date onward. This is the
  // single chokepoint: getWorkoutForDate, getTodaysWorkout, resolveWorkoutForDate
  // and resolveTodayWorkout all funnel through here, and Home, the Workout tab
  // and the notification scheduler funnel through those.
  //
  // Bounded at >= pausedAt rather than blanket-null so dates BEFORE the pause
  // still resolve — Home's weekly strip and history must not rewrite themselves
  // when a program is paused. Both sides are "YYYY-MM-DD", so a string compare
  // is a date compare.
  if (program.pausedAt && dateYMD >= program.pausedAt) return null;
  // And nothing in a hold it has come back from (SavedProgram.holds).
  if (heldOn(program, dateYMD)) return null;
  // A date the user explicitly marked as rest. Checked HERE and not in
  // cycleIndexForDate for the same reason the hold is: the dayId backfill asks
  // "which slot was this already-logged session performed on", and marking a
  // date off afterwards must not erase that answer.
  if (program.skippedDates?.includes(dateYMD)) return null;
  // Nothing after the run's last day. A program ends by itself there
  // (utils/programLifecycle.ts runFinishedOn), so the cycle doesn't run on past
  // it: scheduled on, Home's week, the reminders and the calendars showed
  // workouts past the end that never came round. The program's own page and
  // the session dots already stopped there.
  const finish = programFinishDate(program);
  if (finish && dateYMD > toYMD(finish)) return null;
  return cycleIndexForDate(program, dateYMD);
}

/**
 * The raw cycle index for `dateYMD`, ignoring any hold on the program.
 *
 * Scheduling must respect a hold — that's `resolveDayIndex` above — but the
 * one-shot dayId backfill asks a different question: "which slot was this
 * session, already logged on this date, performed on?" A hold applied later
 * must not erase the answer, so the backfill reads the cycle math directly.
 */
export function cycleIndexForDate(program: SavedProgram, dateYMD: string): number | null {
  // The timeline the date was on. Resuming a hold moves startDate (and for
  // "Today" cycleOffset) on, which would re-label every day before the hold:
  // a past day must read as it did (utils/programHolds.ts). A date after every
  // hold reads the program as it is.
  const asOf = programAsOf(program, dateYMD);
  const daysPassed = daysSinceStart(asOf, dateYMD);
  if (daysPassed === null || daysPassed < 0) return null;
  // Shift the calendar by the net drift: pushed days held the cycle still,
  // pulled days spent a rest to catch it back up. Counting against DATES rather
  // than nudging cycleOffset is what keeps this local — an offset is a phase
  // shift over the whole timeline, which re-labelled days BEFORE the change and
  // swallowed a completed workout. See utils/cycleDrift.ts.
  return slotFor(asOf, daysPassed - cycleDrift(asOf, dateYMD));
}

/**
 * The day `program`'s cycle had on `dateYMD`, as cycleIndexForDate reads it:
 * its place, name and id in the cycle the program ran with that day, which is
 * the one it has now unless its days were changed since (SavedProgram.cycles,
 * programAsOf; user request, 2026-12-03). Anything reading a date's day by
 * its place reads it here, never `program.cyclePattern[cycleIndexForDate(...)]`:
 * a place in the cycle before a change is no place in the one after. Null as
 * cycleIndexForDate is (no hold, mark or end is read; resolveDayIndex does).
 */
export function cycleDayOn(program: SavedProgram, dateYMD: string): { index: number; name: string; dayId: string } | null {
  const asOf = programAsOf(program, dateYMD);
  const index = cycleIndexForDate(asOf, dateYMD);
  if (index === null) return null;
  return { index, name: asOf.cyclePattern[index] ?? "", dayId: dayIdAt(asOf, index) };
}

/**
 * Whole days from the program's start to `dateYMD`, or null when either end is
 * unparseable. Negative before the program started.
 *
 * Rounds rather than floors. Both ends are LOCAL midnights, and a span that
 * crosses a daylight-saving transition is 23 or 25 hours on that day — flooring
 * the millisecond quotient silently drops a day, which shifted the whole cycle
 * one slot early for every date between the spring and autumn transitions.
 * `utils/dates.ts:daysBetweenYMD` has always done it this way; this is the same
 * arithmetic against a display-format start date.
 */
function daysSinceStart(program: SavedProgram, dateYMD: string): number | null {
  const start = parseStoredDate(program.startDate);
  const target = ymdToLocalDate(dateYMD);
  if (!start || !target) return null;
  start.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

/** The cycle slot `effectiveDays` lands on. Negative-safe, per CLAUDE.md. */
function slotFor(program: SavedProgram, effectiveDays: number): number {
  return ((effectiveDays + (program.cycleOffset ?? 0)) % program.cycleDays + program.cycleDays) % program.cycleDays;
}

/** Parse a "YYYY-MM-DD" string to a local Date at midnight, or null. */
function ymdToLocalDate(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * Bring a program's skip/push/pull marks back into a legal state.
 *
 * Every path that PERSISTS a program must run this, exactly as every path that
 * rebuilds a `WorkoutMap` must run `canonicalizeWorkouts` — same failure mode
 * (a stored date silently invalidated by a neighbouring edit) and same remedy.
 *
 * The invariant it restores: **every pulled date sits on a Rest**. A pull is
 * recorded against a rest day, but adding a push in front of it, editing the
 * cycle, changing the offset or resuming from a hold can all slide a workout
 * onto that date — and a pull there would delete a session. Rather than letting
 * the reader second-guess (which breaks the cycleOffset solve, see
 * utils/cycleDrift.ts), a stale pull is RE-TARGETED to the next rest day within
 * one cycle, and only dropped if the cycle has none. Re-targeting keeps the
 * user's intent — "I want that day back" — which going inert would silently
 * discard.
 *
 * Also keeps a pull off any date that is also a push, where the two are
 * meaningless together. A skip and a pull on one date are fine: the skip
 * empties the day, the pull still shifts the days after it.
 *
 * Pure. Returns the SAME object when nothing needed fixing, so callers can use
 * identity to skip a write.
 */
export function normalizeDriftDates(program: SavedProgram): SavedProgram {
  const pulled = program.pulledDates ?? [];
  if (pulled.length === 0) return program;

  const skipped = new Set(program.skippedDates ?? []);
  const pushed = new Set(program.pushedDates ?? []);
  const next: string[] = [];
  let changed = false;
  // How far a pull may travel. A cycle with a rest day has one in every cycle,
  // but several pulls can be after the same ones, and each needs its own: a
  // cycle per pull before giving up. One cycle, and a pull crowded out by
  // another move's was dropped, leaving the program a day late. Counted in
  // days the cycle moves on: a moved day or a held one holds it still, so
  // passing one uses none of the reach (utils/skippedDates.ts freeRestDate).
  const reach = program.cycleDays * pulled.length;

  for (const ymd of [...pulled].sort()) {
    // A pull dated before the start is history from before a resume, which
    // moves the start past the days it held: it has no slot to check, and it
    // still pays for the move before it, which still counts (cycleDrift counts
    // every push before a date). Re-targeted or dropped, a long hold left that
    // move unpaid and the program resumed a day behind where it stopped. With
    // the hold recorded (SavedProgram.holds), a pull from before it is checked
    // on the timeline it was made on (cycleIndexForDate reads that), which is
    // where it still sits on a rest: read on the shifted one, every pull
    // before a "Carry on" resume looked stale and moved, re-labelling the days
    // already lived through.
    const days = daysSinceStart(programAsOf(program, ymd), ymd);
    if (days !== null && days < 0) { next.push(ymd); continue; }
    // A pull can't share a date with a PUSH — the push says "nothing happens
    // here, wait a day", the pull says "a rest was spent here, catch up a day",
    // and together they're meaningless. That happens when a day an earlier move
    // was absorbed into is itself moved, and the pull is RE-TARGETED to the next
    // rest day like any other stale pull (the push's date is never a candidate,
    // below): dropping it un-absorbed the earlier move, so the program ran a day
    // late and the next day showed the wrong workout. A SKIP is different and
    // may stay: it just empties that one day, while the pull still shifts the
    // days after. Dropping the pull there would silently un-absorb the move it
    // belongs to and push the rest of the program a day late.
    //
    // Evaluate candidates WITHOUT this pull applied. The question is "what does
    // this day hold today?" — a rest we may spend, or a session we must not —
    // and `cycleDrift` counts pulls inclusively, so including the candidate
    // would answer the day's content AFTER spending it, which is circular.
    const asIs = { ...program, pulledDates: next };
    let target: string | null = null;
    // Search from the date itself outward: if the cycle has no rest at all
    // there is none to find, and the pull goes.
    let left = reach + 1;
    for (let candidate: string | null = ymd; left > 0; candidate = addDaysYMD(candidate, 1)) {
      if (candidate === null) break;
      // Never onto a moved day (above), nor a held one: a hold scheduled
      // nothing, so there's no rest there to spend.
      if (pushed.has(candidate) || heldOn(program, candidate)) continue;
      left--;
      if (next.includes(candidate)) continue;
      // Re-targeting must not LAND a pull on a skipped day; a pull that was
      // already there when the day got skipped stays put.
      if (candidate !== ymd && skipped.has(candidate)) continue;
      // The day as the cycle had it then (a change of days since keeps it).
      const day = cycleDayOn(asIs, candidate);
      if (day === null) continue;
      if (!day.name || day.name === "Rest") { target = candidate; break; }
    }
    if (target === null) { changed = true; continue; }
    if (target !== ymd) changed = true;
    next.push(target);
  }

  if (!changed) return program;
  return { ...program, pulledDates: next.length > 0 ? next.sort() : undefined };
}

/** `ymd` plus `days`, as "YYYY-MM-DD". Null when `ymd` is unparseable. */
function addDaysYMD(ymd: string, days: number): string | null {
  const d = ymdToLocalDate(ymd);
  if (!d) return null;
  d.setDate(d.getDate() + days);
  return toYMD(d);
}

/** The program's scheduled workout for `dateYMD`, or null for Rest/empty days,
 *  pre-start dates, or unparseable startDate. */
export function getWorkoutForDate(program: SavedProgram, dateYMD: string): ResolvedWorkout | null {
  if (resolveDayIndex(program, dateYMD) === null) return null;
  // The day the cycle had on the date: before a change of the program's days,
  // the day it had then (cycleDayOn).
  const day = cycleDayOn(program, dateYMD);
  if (!day || !day.name || day.name === "Rest") return null;
  // Its exercises as the program has the day now, found by its id; none when
  // the day's gone since.
  const now = cycleOn(program, dateYMD) ? indexOfDayId(program, day.dayId) : day.index;
  const exercises = now >= 0 ? program.workouts[workoutKey(now, program.cyclePattern[now])] ?? [] : [];
  return { dayIndex: now >= 0 ? now : day.index, name: day.name, exercises, programId: program.id, dayId: day.dayId };
}

/** The program's scheduled workout for today (local date). */
export function getTodaysWorkout(program: SavedProgram): ResolvedWorkout | null {
  return getWorkoutForDate(program, todayYMD());
}

/**
 * The workout scheduled for `dateYMD`, taking a change-day / free-workout
 * override into account. The override is honored only when its date matches
 * `dateYMD` (stale overrides from another day are ignored). A `"Rest"` override
 * resolves to null (the user explicitly changed today onto a rest day).
 *
 * The override's day is resolved against its SOURCE program: `override.programId`
 * looked up in `allPrograms` when it names a non-active program (change-day can
 * pick a day from any program), else the active `program`. A pick whose day is
 * gone is no pick, and the day is the active program's own: its program
 * deleted (here or on the account's other phone), or the day taken out of it or
 * made a rest day by an edit or a trainer's update (2026-12-23: the first two
 * read as the day's name with no exercises, an empty workout on the Workout
 * tab, and the last as a workout called "Rest"). When there's no source
 * to look in (a free-workout override, no programId, or `allPrograms` not
 * supplied) the name is surfaced with no exercises, or against the active
 * program's same-named day, matching pre-programId behavior.
 *
 * Inside that program the slot is found by `override.dayId` when the override
 * carries one. Falling back to `cyclePattern.indexOf(name)` — the only option
 * for a free-workout or pre-dayId override — always lands on the FIRST day with
 * that name, which is wrong whenever a cycle schedules the same name twice.
 *
 * A custom workout's pick (`custom`) is the custom workout, with none of a
 * program's exercises even when it shares a day's name: without the flag, a
 * custom "Push" read as the program's Push day, its exercises and all.
 *
 * Callers should pass the effective training date (see getEffectiveToday) as
 * `dateYMD`, not the raw calendar date, so late-night sessions resolve to the
 * right day.
 */
export function resolveWorkoutForDate(
  program: SavedProgram | null,
  override: DayOverride | null,
  dateYMD: string,
  allPrograms?: SavedProgram[],
): ResolvedWorkout | null {
  if (override && override.date === dateYMD) {
    const name = override.workoutName;
    // A custom workout's pick before the name: one called "Rest" (from
    // before names reading as a rest day's were turned away,
    // utils/programDays.ts readsAsRest) made today a rest day.
    if (override.custom) return { dayIndex: -1, name, exercises: [], custom: true };
    if (name === "Rest") return null;
    const elsewhere = !!override.programId && override.programId !== program?.id;
    const src = elsewhere ? allPrograms?.find(p => p.id === override.programId) ?? null : program;
    // Its program is gone: no pick.
    if (elsewhere && !src && allPrograms) return program ? getWorkoutForDate(program, dateYMD) : null;
    if (src) {
      const byId = override.dayId ? indexOfDayId(src, override.dayId) : -1;
      // Its day is gone from its program: no pick.
      if (override.dayId && (byId < 0 || readsAsRest(src.cyclePattern[byId] ?? ""))) {
        return program ? getWorkoutForDate(program, dateYMD) : null;
      }
      const dayIndex = byId >= 0 ? byId : src.cyclePattern.indexOf(name);
      const label = dayIndex >= 0 ? (src.cyclePattern[dayIndex] ?? name) : name;
      const exercises = dayIndex >= 0 ? (src.workouts[workoutKey(dayIndex, label)] ?? []) : [];
      return {
        dayIndex,
        // A day resolved by id shows its CURRENT name, so a rename since the
        // override was written surfaces the new label rather than the stale one.
        name: label,
        exercises,
        programId: dayIndex >= 0 ? src.id : undefined,
        dayId: dayIndex >= 0 ? dayIdAt(src, dayIndex) : undefined,
      };
    }
    return { dayIndex: -1, name, exercises: [] };
  }
  return program ? getWorkoutForDate(program, dateYMD) : null;
}

/**
 * Today's workout taking a change-day / free-workout override into account.
 * Thin wrapper over resolveWorkoutForDate for the raw calendar date — prefer
 * resolveWorkoutForDate(program, override, getEffectiveToday(...)) so late-night
 * sessions are handled.
 */
export function resolveTodayWorkout(
  program: SavedProgram | null,
  override: DayOverride | null,
  allPrograms?: SavedProgram[],
): ResolvedWorkout | null {
  return resolveWorkoutForDate(program, override, todayYMD(), allPrograms);
}

/**
 * Local hour before which a session still "belongs" to the previous calendar
 * day. A workout logged or in progress between midnight and this hour counts as
 * the prior day's training, matching how late-night lifters think about it.
 */
export const LATE_NIGHT_GRACE_HOUR = 3;

/** The session a day shows (the Workout tab's done banner, Home's card, its
 *  strip and the widget): the newest finished, when the day has more than one.
 *  By `completedAt`, never the history's order: a session put back after an
 *  import's Undo (utils/importStore.ts broughtBack) or merged in from the
 *  account's other phone isn't at the front, and the Workout tab showed it
 *  while Home's strip said the other (found by the solo flows, 2026-12-23).
 *  A tie keeps the first. */
export function sessionShownOn(history: readonly CompletedWorkout[], ymd: string): CompletedWorkout | null {
  let shown: CompletedWorkout | null = null;
  for (const w of history) if (w.date === ymd && (!shown || w.completedAt > shown.completedAt)) shown = w;
  return shown;
}

/**
 * The training day the app should treat as "today" for scheduling and for the
 * completed-workout lookup. This is the local calendar date, with one twist for
 * the small hours: before LATE_NIGHT_GRACE_HOUR we keep treating the session as
 * *yesterday* while yesterday's scheduled workout is still unfinished, so a 1-2am
 * lifter isn't bumped onto the next day mid-session.
 *
 * It uses the real calendar date as soon as any of these hold:
 *   - it's at/after the grace cutoff,
 *   - there's no active program, or yesterday was a rest day (nothing to hold), or
 *   - yesterday's workout has already been logged, or
 *   - Set Workout Date was used on the calendar day: the user said where they
 *     are today (utils/programLifecycle.ts setWorkoutDay), and it holds
 *     whatever is logged since. Without this, yesterday's session taken away
 *     after it (an import undone, a delete) slid the app back onto yesterday,
 *     under the re-alignment, and a move made there read as one the
 *     re-alignment had settled: it couldn't be put back (found by the solo
 *     flows, 2026-11-26).
 *   - the program's days were changed as of today (marksAfterEdit with today
 *     as its first day keeps the old cycle for yesterday, cycleOn): slid back
 *     after a delete, today read the cycle the program no longer has, and a
 *     move made there was planned on it and landed on the new one's rest day,
 *     the workout gone (found by the solo flows, 2026-12-23).
 *
 * That last rule is what makes "finished last night → today is a rest day" roll
 * over immediately instead of pinning yesterday's completed workout in place.
 *
 * Pure + RN-free so it can be unit-tested (see scripts/verify-data-layer.ts).
 */
export function getEffectiveToday(
  program: SavedProgram | null,
  /** The workout history, or anything with its dates (only the dates are read). */
  history: readonly Pick<CompletedWorkout, "date">[],
  now: Date = new Date(),
): string {
  const todayStr = toYMD(now);
  if (now.getHours() >= LATE_NIGHT_GRACE_HOUR) return todayStr;
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const yStr = toYMD(yesterday);
  // Nothing to extend if there's no program or yesterday wasn't a training day.
  if (!program || !getWorkoutForDate(program, yStr)) return todayStr;
  // Today set as a day of the program: today it is.
  if (realignedFrom(program) >= todayStr) return todayStr;
  // Its days changed as of today: yesterday is on the cycle it had before.
  if (cycleOn(program, yStr)) return todayStr;
  // Already trained yesterday → don't keep showing it; roll over now.
  if (history.some(w => w.date === yStr)) return todayStr;
  return yStr;
}

/**
 * The workout day a previous-values lookup is scoped to. A narrow view of
 * `ProgramDayRef` so the two screens that build one don't have to synthesize a
 * full ref — but the matching rules follow `workoutMatchesDay`
 * (utils/progressStats.ts), because "which day was this session performed on"
 * must have exactly one answer app-wide. One deliberate difference: a free
 * workout (programId "") still answers for a workout of its name here, since
 * last time's numbers don't depend on which program owns the session, while
 * the Progress page counts it on no program's day.
 */
export type PrevDayScope = {
  /** Display name of the day. The only handle for sessions with no `dayId`. */
  name: string;
  /** The day's stable slot id, when it has one (absent for a free workout). */
  dayId?: string;
  /** The program the day belongs to. Required to scope the positional fallback
   *  ids (`d0`, `d1`, …), which are only unique WITHIN one program — without it
   *  an old program's slot `d3` matches the current program's slot `d3`. */
  programId?: string;
  /** False when an earlier day of the program already carries this name, so a
   *  session that recorded no `dayId` attaches to that day and not to this one.
   *  See `ProgramDayRef.absorbsUnidentified`. */
  absorbsUnidentified?: boolean;
  /** The day's program exercises, each place (its id, a session exercise's
   *  programExerciseId) to the lift it holds (exerciseIdentity): which other
   *  places on the day hold a card's lift (a heavy and a back-off Bench Press),
   *  whose numbers are theirs, never that card's. Filled by prevDayScopeFor. */
  places?: Record<string, string>;
  /** The saved workout a custom workout was begun from or saved as
   *  (CompletedWorkout.savedId): its sessions are its own whatever they were
   *  called, so a renamed one keeps last time's numbers (user request,
   *  2026-11-22), and another saved workout's never are. */
  savedId?: string;
};

/** Was completed session `w` performed on `day`? Mirrors `workoutMatchesDay`.
 *  Also the workout story's "your last Push Day" (utils/workoutStory.ts). */
export function sessionIsOnDay(w: CompletedWorkout, day: PrevDayScope): boolean {
  // Both a saved workout's: the same one, whatever either is called. One with
  // none (done before it was saved, or a program day's) goes by its name below.
  if (day.savedId && w.savedId) return w.savedId === day.savedId;
  // Program scoping first, so it covers both branches below. "" = free workout:
  // it belongs to no program, so it isn't excluded by the guard.
  if (w.programId && day.programId && w.programId !== day.programId) return false;
  // Both sides identified → exact slot match. Two days sharing a name never
  // trade numbers, and a renamed day still finds its own history.
  if (w.dayId && day.dayId) return w.dayId === day.dayId;
  if (normalizeDayName(w.workoutName ?? "") !== normalizeDayName(day.name)) return false;
  // The session can't say WHICH same-named day it was performed on (legacy
  // record the backfill couldn't attribute, or a free workout). It attaches to
  // the first day carrying the name and to no other — otherwise the second
  // "Upper" would show numbers that were actually lifted on the first.
  return day.absorbsUnidentified !== false;
}

/**
 * The previous-values scope for a resolved workout, resolving
 * `absorbsUnidentified` against the day's own program. Pass the program the
 * workout came from (`resolvedWorkout.programId` looked up in the stored list);
 * a free workout, or a day whose program is gone, absorbs unidentified sessions
 * since there is no sibling day to lose them to.
 */
export function prevDayScopeFor(
  workout: { name: string; programId?: string; dayId?: string; savedId?: string },
  program?: SavedProgram | null,
): PrevDayScope {
  const scope: PrevDayScope = {
    name: workout.name,
    dayId: workout.dayId,
    programId: workout.programId,
    absorbsUnidentified: true,
    ...(workout.savedId ? { savedId: workout.savedId } : {}),
  };
  if (!program || !workout.dayId) return scope;
  // programDays() comes back already marked, in cycle order.
  const ref = programDays(program).find(d => d.dayId === workout.dayId);
  if (ref) {
    scope.absorbsUnidentified = ref.absorbsUnidentified;
    // The day's exercises under its key as saved (trainingDayKeys trims the
    // label), or as the Workout tab reads it.
    const exercises = program.workouts[workoutKey(ref.index, ref.label.trim() || "Workout")]
      ?? program.workouts[workoutKey(ref.index, ref.label)] ?? [];
    scope.places = Object.fromEntries(exercises.filter(e => !!e.id && !!e.name).map(e => [e.id, exerciseIdentity(e)]));
  }
  return scope;
}

/**
 * Map of normalized exercise name → that exercise's sets from the most recent
 * prior session that did it (wasDone), warm-ups and working sets apart
 * (PrevSets), each formatted as "weight×reps", either side blank when it was
 * ("×8", "80×"), or "—" for an empty set (formatPrevSets).
 * History is sorted newest-first, so the first time a name is seen wins.
 * When `beforeDate` (a "YYYY-MM-DD") is given, only sessions strictly before it
 * are considered — used when logging a past workout. We compare on the workout's
 * local `date` (also "YYYY-MM-DD"), NOT the ISO `completedAt` timestamp: in a
 * positive-UTC timezone a session's completedAt can roll back to the previous
 * UTC day, so a string compare against the local `beforeDate` would wrongly
 * include a same-day session. Comparing local date to local date is exact.
 *
 * When `day` is given the walk is restricted to sessions performed on THAT day
 * (see `sessionIsOnDay`), strictly: an exercise programmed on two days (Lateral
 * Raise on both Push and Arms, or a push movement on both of two days called
 * "Upper") reads the numbers it was last lifted at on the day in front of the
 * user, never the other day's newer ones. A lift the day has never had is
 * missing here; the cards' lookups (buildPrevSetsLookup, buildPrevNoteLookup)
 * then read its last time anywhere else and say where it came from
 * (PrevSource; user request, 2026-11-25: a new program's first week read "—"
 * on every card). Unlabelled, another day's numbers read like the day's own,
 * which is how the second "Upper" came to show the first one's weights.
 *
 * Omit `day` for the day-agnostic map (most recent appearance anywhere).
 */
/**
 * Map of normalized exercise name → the note written on it LAST TIME, for the
 * "Last time" hint under an exercise's notes box.
 *
 * Same walk and same day scoping as `buildPrevByName`, and deliberately only
 * the MOST RECENT session that did the exercise: if you wrote a note in
 * week 1 and none in week 2, week 3 shows nothing. Older notes aren't lost, they
 * live in the journal with the session that recorded them. Carrying the newest
 * note forward instead would make a one-off remark ("shoulder twinge today")
 * follow you for months.
 *
 * A session that did the exercise with an empty note therefore BLOCKS the
 * older one rather than being skipped over. One that left it as it was found
 * didn't do it, and blocks nothing (doneOrNoted).
 *
 * A note is the exercise's it was written on, never the place's it was done in
 * (user request, 2026-12-21: "today for my 5th exercise it had the note on it
 * for an exercise I swapped out last week. I dont think it should do that").
 * Until then a swap-in stood for the exercise it replaced as well: "seat 5"
 * written on a Pec Deck came up under Cable Fly the week after, and a swap-in
 * with no note hid the one Cable Fly had.
 */
export function buildPrevNotesByName(
  history: CompletedWorkout[],
  beforeDate?: string,
  day?: PrevDayScope,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, note] of noteClaims(hintSessions(history, beforeDate, day))) {
    if (note) out[key] = note;
  }
  return out;
}

/** Each lift's note from the newest of `sessions` (newest first) that did it,
 *  "" where that one had none (it still blocks an older note). */
function noteClaims(sessions: readonly CompletedWorkout[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const workout of sessions) {
    for (const ex of workout.exercises) {
      const key = ex.name ? exerciseIdentity(ex) : "";
      if (!key || out.has(key) || !doneOrNoted(ex)) continue; // newest session wins, note or no note
      out.set(key, (ex.notes ?? "").trim());
    }
  }
  return out;
}

/**
 * Whether a session did this exercise: a set of it ticked, or with a number in
 * it. "Finish Anyway" saves a card nobody got to as it stood, every set empty,
 * and that's no last time: read as one, it put "—" in place of the numbers from
 * the week before and hid the note written then (found with the notes,
 * 2026-12-21).
 */
function wasDone(ex: CompletedExercise): boolean {
  return didExercise(ex);
}

/** Whether it answers for last time's note, written or left empty: it was
 *  done, or it wasn't and has a note saying so ("shoulder sore, left it"). */
function doneOrNoted(ex: CompletedExercise): boolean {
  return wasDone(ex) || !!(ex.notes ?? "").trim();
}

/** The exercise a swap-in stood in for (CompletedExercise.swappedFrom), as an
 *  exercise, with which custom one of that name it was. */
function originOf(ex: { swappedFrom?: string; swappedFromId?: string }): ExerciseRef | null {
  return ex.swappedFrom ? { name: ex.swappedFrom, customId: ex.swappedFromId } : null;
}

/** The other places on `day` holding the lift on card `ex`: a heavy and a
 *  back-off Bench Press are each the other's. What's done in them is theirs.
 *  From the day's program (`day.places`); without it, from `sessions`: a
 *  place where the lift was done in the same session as in the card's own. */
function siblingPlaces(ex: PrevExerciseKey, day: PrevDayScope | undefined, sessions: readonly CompletedWorkout[]): ReadonlySet<string> {
  const out = new Set<string>();
  const own = ex.programExerciseId;
  if (!own) return out;
  const lift = exerciseIdentity(ex);
  if (day?.places) {
    for (const [place, held] of Object.entries(day.places)) {
      if (place !== own && held === lift) out.add(place);
    }
    return out;
  }
  for (const w of sessions) {
    const places = w.exercises.filter(x => x.programExerciseId && sameExercise(x, ex)).map(x => x.programExerciseId!);
    if (!places.includes(own)) continue;
    for (const place of places) if (place !== own) out.add(place);
  }
  return out;
}

/**
 * Where session `w` did the lift on card `ex`, as itself: in the card's own
 * place, or else anywhere but another card's place for the same lift
 * (`siblings`). Null when it didn't do the lift, or did it only as a sibling.
 * `counts` is what makes one of its exercises a last time: wasDone for the
 * numbers, doneOrNoted for the note.
 *
 * Anywhere, because the lift is the lift wherever it was done: added back
 * during the session or afterwards in the Journal (no place), saved under an
 * id the program has since given up, or swapped in for another exercise. The
 * walk used to take only a session whose PLACE held the lift, and went past
 * one like that to the place's older numbers (user report, 2026-11-12: two
 * weeks ago's numbers under Previous, last week's in the Journal).
 */
function liftIn(
  w: CompletedWorkout,
  ex: PrevExerciseKey,
  siblings: ReadonlySet<string>,
  counts: (x: CompletedExercise) => boolean,
): CompletedExercise | null {
  const done = w.exercises.filter(x => sameExercise(x, ex) && counts(x));
  return done.find(x => x.programExerciseId === ex.programExerciseId)
    ?? done.find(x => !x.programExerciseId || !siblings.has(x.programExerciseId))
    ?? null;
}

/** What an exercise card asks the note lookup with. */
export type PrevExerciseKey = {
  name: string;
  /** Which custom exercise of that name it is (utils/exerciseNames.ts
   *  exerciseIdentity): a new one given a deleted one's name has no history. */
  customId?: string;
  /** Which program exercise the card is (its id in the day's WorkoutMap).
   *  Absent for one added during the session, which has no place in the
   *  program. */
  programExerciseId?: string;
  /** Set on a swap-in (see CompletedExercise.swappedFrom): it's looked up by
   *  its own name, the place being another exercise's. */
  swappedFrom?: string;
  swappedFromId?: string;
};

/** The sessions a hint may draw on, newest first: strictly before
 *  `beforeDate` when given, and only those performed on `day` when given. The
 *  same filter `buildPrevByName` and `buildPrevNotesByName` apply inline. */
function hintSessions(history: CompletedWorkout[], beforeDate?: string, day?: PrevDayScope): CompletedWorkout[] {
  return [...history]
    .sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime())
    .filter(w => (!beforeDate || w.date < beforeDate) && (!day || sessionIsOnDay(w, day)));
}

/** Where a card's Previous was read from when its day had none of the lift
 *  (user request, 2026-11-25): the session, which the card names
 *  (prevFromName: "Previous from Upper Lower"). Absent when it's the day's own. */
export type PrevSource = {
  /** The session's id (CompletedWorkout.id). */
  id: string;
  date: string;
  workoutName: string;
  /** "" for a workout in no program. */
  programId: string;
  dayId?: string;
  /** The name kept on it once its program was deleted
   *  (CompletedWorkout.programName). */
  programName?: string;
};

function sourceOf(w: CompletedWorkout): PrevSource {
  return {
    id: w.id,
    date: w.date,
    // Never trusted to be there: an old record without one would throw where
    // it's named (prevFromName).
    workoutName: w.workoutName ?? "",
    programId: w.programId ?? "",
    ...(w.dayId ? { dayId: w.dayId } : {}),
    ...(w.programName ? { programName: w.programName } : {}),
  };
}

/**
 * The lift's last time anywhere but `day`, for a card its day has none of
 * (user request, 2026-11-25: a new program's first week read "—" on every card,
 * and so did a lift swapped in that the day had never had): the newest session
 * not on the day that did it (`counts`, as liftIn's), the first time it comes
 * in that session. Never the day's own sessions, so a heavy and a back-off
 * Bench Press on one day still never read each other's.
 * Built the first time a card asks, so a day with numbers of its own costs
 * nothing. Without a day there's nowhere else: that walk read everywhere.
 */
function elsewhereLookup(
  history: CompletedWorkout[],
  beforeDate: string | undefined,
  day: PrevDayScope | undefined,
  counts: (x: CompletedExercise) => boolean,
): (ex: ExerciseRef) => { ex: CompletedExercise; from: CompletedWorkout } | undefined {
  if (!day) return () => undefined;
  let found: Map<string, { ex: CompletedExercise; from: CompletedWorkout }> | null = null;
  return ex => {
    if (!found) {
      found = new Map();
      for (const w of hintSessions(history, beforeDate)) {
        if (sessionIsOnDay(w, day)) continue;
        for (const x of w.exercises) {
          const key = x.name ? exerciseIdentity(x) : "";
          if (key && !found.has(key) && counts(x)) found.set(key, { ex: x, from: w });
        }
      }
    }
    return ex.name ? found.get(exerciseIdentity(ex)) : undefined;
  };
}

/** Last time's sets of one exercise as hints (formatPrevSets), the warm-ups,
 *  the working sets and the drop sets apart, each in the order they were
 *  lifted: a card's rows are matched to their own kind (prevHintsForRows).
 *  `drop` absent: none. `from` when they came from another day (PrevSource). */
export type PrevSets = { warmup: string[]; working: string[]; drop?: string[]; from?: PrevSource };

/** Last time's note on an exercise (buildPrevNoteLookup), and `from` when it
 *  came from another day (PrevSource). */
export type PrevNote = { text: string; from?: PrevSource };

/** One logged exercise's sets as "weight×reps" hints, either side left blank
 *  when it was ("×8" a bodyweight set, "80×" one with no reps), or "—" for an
 *  empty set. Always both sides: a lone "8" couldn't say which it was, so a
 *  tick (utils/setRows.ts prevFillFor) put a pull-up's 8 reps in the weight
 *  box, and an lbs screen showed a weight-only set in raw kilos (formatPrevHint
 *  converts the part before the ×). */
function formatPrevSets(ex: CompletedExercise): PrevSets {
  const hint = (s: CompletedSet) => (s.weight || s.reps ? `${s.weight}×${s.reps}` : "—");
  const drop = ex.sets.filter(s => isDropSet(s)).map(hint);
  return {
    warmup: ex.sets.filter(s => s.type === "warmup").map(hint),
    // A drop set is never a working set's last time (utils/setMarks.ts): 3
    // working sets and a drop set last time, and today's 4th working set read
    // the lighter drop set as its own. A drop set reads last time's drop sets.
    working: ex.sets.filter(s => s.type !== "warmup" && !isDropSet(s)).map(hint),
    ...(drop.length > 0 ? { drop } : {}),
  };
}

/**
 * Last time's sets lined up with a card's rows: one hint per row, in the order
 * the rows stand, "—" for a row with none. A warm-up row reads last time's
 * warm-ups and a working row its working sets, each by its number among its
 * own kind (a drop set among last time's drop sets). They went by position alone, so doing one warm-up fewer moved
 * every working set's numbers up a row and lost the last one, usually the top
 * set (user request, 2026-10-28).
 *
 * With fewer rows of a kind than last time had sets of it, the weakest of that
 * kind give way and the rest keep their order: the lightest, and at the same
 * weight the fewest reps, as a session's top set is picked
 * (utils/exerciseHistory.ts). Two warm-ups down to one shows the heavier; two
 * working sets down to one, the better (user decision, 2026-10-28). A row
 * beyond last time's sets of its kind reads "—": there was no such set.
 */
export function prevHintsForRows(prev: PrevSets | undefined, rows: readonly RowKind[]): string[] {
  const kept = {
    warmup: strongest(prev?.warmup ?? [], rows.filter(r => r === "warmup").length),
    working: strongest(prev?.working ?? [], rows.filter(r => r === "working").length),
    drop: strongest(prev?.drop ?? [], rows.filter(r => r === "drop").length),
  };
  const next = { warmup: 0, working: 0, drop: 0 };
  return rows.map(kind => kept[kind][next[kind]++] ?? "—");
}

/** `hints` down to `n`, the weakest dropped first (the later of two equal
 *  ones), the rest in their order. */
function strongest(hints: readonly string[], n: number): string[] {
  const kept = [...hints];
  while (kept.length > n) {
    let weakest = kept.length - 1;
    for (let i = weakest - 1; i >= 0; i--) if (weaker(kept[i], kept[weakest])) weakest = i;
    kept.splice(weakest, 1);
  }
  return kept;
}

/** Whether hint `a` was a weaker set than `b`: lighter, or as heavy with fewer
 *  reps (a hold's seconds). An empty set ("—") is the weakest of all. */
function weaker(a: string, b: string): boolean {
  const [aKg, aReps] = hintNumbers(a);
  const [bKg, bReps] = hintNumbers(b);
  return aKg !== bKg ? aKg < bKg : aReps < bReps;
}

/** A hint's weight and reps, 0 for a side left blank. */
function hintNumbers(hint: string): [number, number] {
  const [weight = "", reps = ""] = hint.split("×");
  return [parseFloat(weight) || 0, parseFloat(reps) || 0];
}

/**
 * The "Previous:" note for each exercise card, under the same rules as
 * `buildPrevNotesByName` (last session only, an empty note blocks, day-scoped),
 * with a program exercise's PLACE in the program deciding which of a session's
 * exercises answers for it.
 *
 * Why: a day can list the same exercise twice (a heavy and a back-off Bench
 * Press). By name both would show whichever note came first last week; by
 * place each shows its own, and moving exercises around in the session changes
 * nothing. The last session that did the lift answers, the lift done in its
 * place or anywhere but a same-lift sibling's place (`liftIn`: added back, or
 * under an id the program has since dropped), as it does for the numbers. A
 * place never passes a note on: not from an exercise swapped in there for the
 * day (user request, 2026-12-21: buildPrevNotesByName), nor from the one it
 * held before the program gave it another.
 *
 * A session saved before places were recorded (no programExerciseId anywhere in
 * it) is read by name exactly as before, so existing history keeps working;
 * two same-named exercises share its note until a newer session separates them.
 *
 * A swap-in, or an exercise added during the session, has no place of its own,
 * and looks itself up by name (`buildPrevNotesByName`).
 *
 * A card no session of the day answers for reads the note from the lift's
 * last time anywhere else, as its numbers do (elsewhereLookup), with `from`
 * saying where (user request, 2026-11-25). One that a session of the day does
 * answer for with no note reads none: the day's empty note still blocks.
 */
export function buildPrevNoteLookup(
  history: CompletedWorkout[],
  beforeDate?: string,
  day?: PrevDayScope,
): (ex: PrevExerciseKey) => PrevNote | undefined {
  const sessions = hintSessions(history, beforeDate, day);
  const byName = noteClaims(sessions);
  const elsewhere = elsewhereLookup(history, beforeDate, day, doneOrNoted);
  const noteOf = (notes: string | undefined, from?: CompletedWorkout): PrevNote | undefined => {
    const text = (notes ?? "").trim();
    if (!text) return undefined;
    return from ? { text, from: sourceOf(from) } : { text };
  };
  return ex => {
    if (!ex.programExerciseId || ex.swappedFrom) {
      const key = exerciseIdentity(ex);
      if (byName.has(key)) return noteOf(byName.get(key));
    } else {
      const siblings = siblingPlaces(ex, day, sessions);
      for (const w of sessions) {
        const hit = liftIn(w, ex, siblings, doneOrNoted);
        if (hit) return noteOf(hit.notes);
      }
    }
    const other = elsewhere(ex);
    return other ? noteOf(other.ex.notes, other.from) : undefined;
  };
}

/**
 * The "Previous:" hint in the SESSION notes box: the session note written the
 * last time this day was done, under the same rules as an exercise's note. Only
 * the most recent session counts, and one with no session note blocks the older
 * ones, so a one-off remark doesn't follow you for months.
 *
 * Scoped by `day` exactly as the exercise notes are, which is what makes it
 * follow the DAY rather than the date: do Monday's Upper on Tuesday (Change Day,
 * Move to Tomorrow, or a journal log) and it's the same slot, so last week's
 * note is there.
 */
/** The most recent session of `day` (before `beforeDate` when given): the one
 *  the hints above are read from, and the one the Workout tab's "Last session"
 *  lines describe (utils/exerciseChanges.ts), so the two never point at
 *  different sessions. A lift the day has never had reads another day's, and
 *  its card says whose (PrevSource). */
export function lastSessionOfDay(
  history: CompletedWorkout[],
  beforeDate: string | undefined,
  day: PrevDayScope,
): CompletedWorkout | null {
  return hintSessions(history, beforeDate, day)[0] ?? null;
}

export function buildPrevSessionNote(
  history: CompletedWorkout[],
  beforeDate?: string,
  day?: PrevDayScope,
): string | undefined {
  const last = hintSessions(history, beforeDate, day)[0];
  return (last?.sessionNotes ?? "").trim() || undefined;
}

/**
 * What `swappedFrom` (and `swappedFromId`) become when the exercise `current`
 * is swapped for `next`: the FIRST exercise in that place, so swapping A for B
 * and then B for C still records A (the one the program has). Swapping back to
 * the original records nothing, since nothing was replaced. Both keys always
 * come back, so spreading the result over the exercise clears an old one.
 */
export function swapOrigin(
  current: { name: string; customId?: string; swappedFrom?: string; swappedFromId?: string },
  next: ExerciseRef,
): { swappedFrom: string | undefined; swappedFromId: string | undefined } {
  const origin: ExerciseRef = originOf(current) ?? { name: current.name, customId: current.customId };
  if (sameExercise(origin, next)) return { swappedFrom: undefined, swappedFromId: undefined };
  return { swappedFrom: origin.name, swappedFromId: origin.customId };
}

export function buildPrevByName(
  history: CompletedWorkout[],
  beforeDate?: string,
  day?: PrevDayScope,
): Record<string, PrevSets> {
  const sorted = [...history].sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime(),
  );
  const out: Record<string, PrevSets> = {};
  for (const workout of sorted) {
    if (beforeDate && !(workout.date < beforeDate)) continue;
    if (day && !sessionIsOnDay(workout, day)) continue;
    for (const ex of workout.exercises) {
      const key = exerciseIdentity(ex);
      if (out[key] || !wasDone(ex)) continue; // newest session that did it wins
      out[key] = formatPrevSets(ex);
    }
  }
  return out;
}

/**
 * The previous sets ("Previous: 100×5") for each exercise card: the LAST
 * session of the day (`day`, as `buildPrevByName` scopes it) that did the
 * card's lift, with a program exercise's PLACE in the program
 * (programExerciseId) deciding which of that session's exercises it was, as
 * `buildPrevNoteLookup` does for notes: a day that lists Bench Press twice
 * shows the heavy numbers on the heavy one and the back-off numbers on the
 * back-off one, whatever order the session was done in.
 *
 * Last time is the last time the lift itself was done (`liftIn`): in the
 * card's place, or anywhere but a same-lift sibling's place, so a lift added
 * back during the session or afterwards in the Journal, or saved under an id
 * the program has since dropped, is still last time (user report, 2026-11-12:
 * it was passed over for the place's numbers from the week before). A week it
 * was swapped out is passed over (the swap-in's weights were for another
 * lift), and so is one that left it as it was found (wasDone). A card no
 * session did its lift for, as itself, falls back to the lift's last numbers
 * from anywhere on this day, by name.
 *
 * Sessions saved before places were recorded are read by name, as before. A
 * swap-in, or an exercise added during the session, is looked up by name.
 *
 * A lift the day has never had at all (a new program's first week, one swapped
 * in or added, one new to the day in the builder) reads its last time anywhere
 * else (elsewhereLookup), with `from` saying where, so the card can name it
 * (user request, 2026-11-25: Previous read "—" until the day had been done
 * with it). Once the day has its own, they win, however much newer another
 * day's are: the lift done on another day never replaces this day's.
 *
 * Comes back as the sets were lifted, warm-ups and working sets apart; a
 * screen lines them up with the card's rows as they stand through
 * `prevHintsForRows`.
 */
export function buildPrevSetsLookup(
  history: CompletedWorkout[],
  beforeDate?: string,
  day?: PrevDayScope,
): (ex: PrevExerciseKey) => PrevSets | undefined {
  const sessions = hintSessions(history, beforeDate, day);
  const byName = buildPrevByName(history, beforeDate, day);
  const elsewhere = elsewhereLookup(history, beforeDate, day, wasDone);
  return ex => {
    if (ex.programExerciseId && !ex.swappedFrom) {
      const siblings = siblingPlaces(ex, day, sessions);
      for (const w of sessions) {
        const hit = liftIn(w, ex, siblings, wasDone);
        if (hit) return formatPrevSets(hit);
      }
    }
    const own = byName[exerciseIdentity(ex)];
    if (own) return own;
    const other = elsewhere(ex);
    return other ? { ...formatPrevSets(other.ex), from: sourceOf(other.from) } : undefined;
  };
}

/**
 * What a card calls the session a borrowed Previous came from (PrevSource), as
 * in "Previous from Upper Lower" (user request, 2026-11-25: say it's from
 * another program or workout): another program by its name now, or the name
 * kept for it once deleted; another day of the card's own program by the day's
 * name; a workout in no program by its own name. A day or workout of the card's
 * own day's name is "another Upper": two days called Upper read alike.
 */
export function prevFromName(
  from: PrevSource,
  programs: readonly SavedProgram[],
  current: { programId?: string; name: string },
): string {
  const another = (label: string) =>
    (normalizeDayName(label) === normalizeDayName(current.name) ? `another ${label}` : label);
  const program = from.programId ? programs.find(p => p.id === from.programId) : undefined;
  if (program && program.id === current.programId) {
    const day = from.dayId ? programDays(program).find(d => d.dayId === from.dayId) : undefined;
    return another(day?.label.trim() || from.workoutName);
  }
  if (program) return program.name;
  if (from.programName) return from.programName;
  return from.workoutName.trim() ? another(from.workoutName.trim()) : "another workout";
}

/**
 * The "Previous" column of a FINISHED session's cards, the Workout tab's once
 * today's workout is done: what the cards read while it ran, so finishing
 * doesn't empty it (user report, 2026-11-06: it went blank). That's the day's
 * last session before this one, by the same rules as a live card
 * (buildPrevSetsLookup, scoped to the day this session was logged against, so
 * a day picked with Change Day reads its own), lined up with each card's rows
 * by kind (prevHintsForRows). The session itself, and anything finished after
 * it, are left out; next time the day comes round, this session is its cards'
 * "Previous", as any other last session is.
 *
 * One per exercise, index-aligned with `session.exercises`: its hints, warm-up
 * rows first as the cards draw them, unformatted ("80×8", "—" for none), and
 * `from` when they were borrowed from another day, which the card names as it
 * did while the session ran.
 */
export function finishedSessionPrev(
  session: CompletedWorkout,
  history: readonly CompletedWorkout[],
  program?: SavedProgram | null,
): { hints: string[]; from?: PrevSource }[] {
  const { before, scope } = sessionsBefore(session, history, program);
  const setsOf = buildPrevSetsLookup(before, undefined, scope);
  return session.exercises.map(ex => {
    const rows: RowKind[] = [
      ...ex.sets.filter(s => s.type === "warmup").map((): RowKind => "warmup"),
      ...ex.sets.filter(s => s.type !== "warmup").map((s): RowKind => (isDropSet(s) ? "drop" : "working")),
    ];
    const prev = setsOf(ex);
    const hints = prevHintsForRows(prev, rows);
    return prev?.from ? { hints, from: prev.from } : { hints };
  });
}

/** The sessions a finished one reads its last time from: every other one
 *  finished no later than it (the same day's earlier one included), scoped to
 *  the day it was logged against. */
function sessionsBefore(
  session: CompletedWorkout,
  history: readonly CompletedWorkout[],
  program?: SavedProgram | null,
): { before: CompletedWorkout[]; scope: PrevDayScope } {
  const finished = Date.parse(session.completedAt);
  const before = history.filter(w => w.id !== session.id && !(Date.parse(w.completedAt) > finished));
  const scope = prevDayScopeFor({ name: session.workoutName, programId: session.programId, dayId: session.dayId, savedId: session.savedId }, program);
  return { before, scope };
}

/** The note each exercise of a FINISHED session had the time before it, by
 *  the same rules as a live card's (buildPrevNoteLookup) and from the same
 *  sessions as its Previous column (finishedSessionPrev): what a logged
 *  workout's page offers in its exercises' notes while it's edited, the
 *  Previous Note card with Reuse (components/ExerciseNotesField.tsx; user
 *  request, 2026-12-23). A lookup by exercise, never by place, so an exercise
 *  added, moved or changed in the edit reads its own. */
export function finishedSessionPrevNotes(
  session: CompletedWorkout,
  history: readonly CompletedWorkout[],
  program?: SavedProgram | null,
): (ex: PrevExerciseKey) => PrevNote | undefined {
  const { before, scope } = sessionsBefore(session, history, program);
  return buildPrevNoteLookup(before, undefined, scope);
}

/** finishedSessionPrev's hints alone. */
export function finishedSessionPrevSets(
  session: CompletedWorkout,
  history: readonly CompletedWorkout[],
  program?: SavedProgram | null,
): string[][] {
  return finishedSessionPrev(session, history, program).map(p => p.hints);
}
