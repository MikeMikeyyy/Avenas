// utils/heldSession.ts
//
// Whether the Workout tab keeps the session it's holding when it resolves the
// training day again (on focus, on coming back to the front, at the day's
// rollover), or starts that day afresh from the program.
//
// A session belongs to the day it was built for. Its exercises' order, and any
// swap or add made in it, were for that day (a machine was taken, so the user
// did it another way round), and the next time that program day comes round it
// starts again in the program's own order. Notes and previous numbers don't
// depend on this: they follow each exercise itself (utils/workout.ts), whatever
// order a session ran in.
//
// The tab used to keep any session it judged in progress, whatever day it was
// built for, so a session left held in the app carried its swapped order into
// the same day a week later (user report, 2026-10-05). Now one from another day
// is kept only while it's still going: its clock running (or paused) AND
// something ticked or typed in it within the hour (stillGoing): a late-night
// session carried past midnight, which getEffectiveToday mostly keeps on its
// own day anyway. A clock alone used to be enough, so a workout forgotten with
// the app left open stayed open all night, its clock counting, and was filed
// under the next day when finished (user decision, 2026-10-15). One that isn't
// still going goes to the Journal (utils/unfinishedSession.ts). On the same day
// it's kept while live or started, as before.
//
// A session SHAPED before it started is kept as well: exercises moved, swapped,
// added or removed, sets added or removed, a Hold switched, an exercise note
// written, all before the first set. None of that counted, so it went the
// moment the tab looked at the day again (user report, 2026-10-07). Unstarted,
// it stays only while the day still schedules the workout it was shaped from:
// change the day under it (Change Workout Day, Set Workout Date, Make Rest Day,
// Move to Tomorrow) and the new day starts in the program's own order. A
// program edit to that same day leaves it be, and shows the next time the day
// comes round, as it does for a started session (user decision, 2026-10-07).
//
// A custom workout isn't started by being begun (user request, 2026-11-21: it
// went to the lock screen the moment it was named): it starts as any session
// does. Until then nothing schedules it but the day's pick it wrote as it was
// begun (utils/customWorkout.ts customPick), so it stays while that pick does,
// whatever's in it. Whatever takes the pick (Change Workout Day, Set Workout
// Date, a program made active, Make Rest Day) takes the custom workout too.
//
// Pure, so scripts/verify-data-layer.ts covers it.

/** How long a workout can go with nothing ticked or typed in it before it
 *  counts as forgotten: rest between sets is minutes, so an hour of nothing
 *  almost always means the person has left (user decision, 2026-10-15). */
export const FORGOTTEN_AFTER_MS = 60 * 60 * 1000;

/** Whether a workout is still being done: its clock is going (or paused) and
 *  something was ticked or typed in it within FORGOTTEN_AFTER_MS of `now`. */
export function stillGoing(live: boolean, lastActivityAt: number | null, now: number): boolean {
  return live && lastActivityAt !== null && now - lastActivityAt < FORGOTTEN_AFTER_MS;
}

/** Which workout a session is: its program and day, by the day's id where it
 *  has one. `custom` on what the day schedules: its pick is a custom workout. */
export type SessionWorkout = { name: string; programId?: string; dayId?: string; custom?: boolean };

export type HeldSession = {
  /** The training day (YYYY-MM-DD) the held session was built or restored
   *  for, null when the tab holds none. */
  day: string | null;
  /** Its workout clock is running or paused. */
  live: boolean;
  /** When something was last ticked or typed in it (epoch ms), null if never. */
  lastActivityAt: number | null;
  /** It has started: its clock, a set ticked or typed, a session note. */
  started: boolean;
  /** It was shaped before it started (see above). */
  shaped: boolean;
  /** It's a custom workout (see above). */
  custom?: boolean;
  /** The workout it is, null when the tab shows none. */
  workout: SessionWorkout | null;
};

/** Whether the tab keeps the session it holds on `today`, rather than starting
 *  the day again from the program. `scheduled` is the workout the day resolves
 *  to now, null for a rest day. */
export function keepsHeldSession(
  held: HeldSession,
  today: string,
  scheduled: SessionWorkout | null,
  now: number = Date.now(),
): boolean {
  if (held.day === null) return false;
  if (held.day !== today) return stillGoing(held.live, held.lastActivityAt, now);
  if (held.live || held.started) return true;
  if (held.custom) return scheduled?.custom === true;
  return held.shaped && held.workout !== null && scheduled !== null && sameWorkout(held.workout, scheduled);
}

/** The same workout: the same program's day, by id when both carry one (so a
 *  rename keeps it), else by name. */
export function sameWorkout(a: SessionWorkout, b: SessionWorkout): boolean {
  if ((a.programId ?? "") !== (b.programId ?? "")) return false;
  if (a.dayId && b.dayId) return a.dayId === b.dayId;
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
}

/** What the Workout tab asks before another workout takes the place of one
 *  under way (user request, 2026-12-08: Workout Options stays on a workout
 *  that's running, so Change Workout Day and Custom Workout can be reached
 *  with sets logged). Asked as the change is made, a day picked or a custom
 *  workout begun, never on the way there (utils/sessionPrompts.ts). `name` as
 *  the tab shows it. */
export function workoutGoesMessage(name: string): string {
  return `Your current workout, "${name}", will be deleted with everything logged in it. Do you want to continue?`;
}

/** The workout the tab holds as a day is picked over it. */
export type WorkoutPickedOver = SessionWorkout & {
  /** Something in it to lose: it has started, or a note is typed on an
   *  exercise (utils/unfinishedSession.ts somethingToLose). */
  logged: boolean;
  /** It was shaped before it started (see the top). */
  shaped: boolean;
};

/** What a day picked on Change Workout Day means for the workout the tab
 *  holds, null when it holds none. `picked`: the day picked, null for Rest Day.
 *   - "pick": the pick goes ahead as it always has. Nothing's been done to the
 *     workout, or it was only shaped before it started and another day was
 *     picked, which goes without a word (user decision, 2026-12-08).
 *   - "same": the day it's on already was picked again. Nothing to change, and
 *     putting it on today afresh would empty it: before the first set too,
 *     when that took the notes typed on its exercises, and any swap or move
 *     (user request, 2026-12-21: nothing tapped may touch a note).
 *   - "ask": another workout would take the place of one with something in it:
 *     workoutGoesMessage first. An exercise note typed before the first set is
 *     something: it went without a word.
 *  A custom workout is never a program's day, even one of its name. */
export function dayPickOver(held: WorkoutPickedOver | null, picked: SessionWorkout | null): "pick" | "same" | "ask" {
  if (!held || !(held.logged || held.shaped)) return "pick";
  if (picked && !held.custom && sameWorkout(held, picked)) return "same";
  return held.logged ? "ask" : "pick";
}
