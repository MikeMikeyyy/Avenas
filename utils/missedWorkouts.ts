// utils/missedWorkouts.ts
//
// Workouts missed since the last session, and what to do about them (user
// request, 2026-12-05). Doing yesterday's missed workout today was Change
// Workout Day and then, on Home's week, tapping yesterday and Make Rest Day:
// few would find that, it left a double up on the week till then, and once a
// new week began the missed day wasn't on the week at all.
//
// ── What the user sees ───────────────────────────────────────────────────────
//
// A card on the Workout tab while workouts missed since the last session are
// waiting (missedCard), until it's answered, closed, or a workout is logged:
//
//   CATCH UP        today is the first workout missed, and the rest follow in
//                   order. The days missed read as moved (one) or held (two
//                   or more), so nowhere counts them missed: not the
//                   calendars, the week, the program's page, a card's dots or
//                   Compare.
//                     One missed: moved, as Move to Tomorrow moves a day
//                   (utils/skippedDates.ts planCatchUpMoves): a rest day ahead
//                   takes it, and the program ends on time.
//                     Two or more: held from the first one up to today, as a
//                   resume where it left off (utils/programLifecycle.ts
//                   resumedFrom): every rest day stays, and the program ends
//                   as many days later. Moved, each would cost a rest day.
//   MAKE REST DAYS  each day missed is made a rest day (Make Rest Day, a plain
//                   skip), today stays as planned, and it ends on time.
//   X               they stay missed, and the card doesn't come back for that
//                   run of days (MissedDismissal).
//
// Change Workout Day asks the same as a day is picked (missedPickQuestion):
// the first workout missed asks Catch Up or Just Today, another workout asks
// whether the ones missed were rest days.
//
// After a week with nothing logged the app holds the program from the day it's
// next opened (utils/programPause.ts autoPauseIfIdle). Resumed that day, a hold
// of no days, the card then asks about the week before it. A resume never
// holds those days itself: Carry On held from the first workout missed before
// the hold for a while, and someone logging in Hevy who resumed and then
// imported had their workouts land on held days, which take no session, so
// they came in as custom workouts (found by verify-training-months,
// 2026-12-05). Asked on the card, it's their answer, and an import first
// settles the days it fills.
//
// ── Which days ───────────────────────────────────────────────────────────────
//
// Read by date, back from yesterday (missedRun): the days with a workout
// planned and nothing logged, up to the first day that stops it. A day with
// anything logged (a custom workout is training too), a day marked off (a rest
// day made, or a move: the user has said what that day was), a held day, a Set
// Workout Date (from it the user said where they were), a day read on a cycle
// the program no longer has (its days changed since, utils/programCycles.ts:
// Catch Up moves or holds the days it has now, so it would bring today
// whatever that day's place holds now, Lower for an Upper since made a rest
// day; found by the solo flows, 2026-12-05) and the run's start each stop it.
// So Sunday's workout missed is still asked about on Monday, with Home's week
// moved on.
//
// RN-free and pure (scripts/verify-missed-workouts.ts). The storage and the
// prompts are utils/missedWorkoutsStore.ts.

import { programFinishDate, type CompletedWorkout, type SavedProgram } from "../constants/programs";
import { MONTH_NAMES, addDaysYMD, daysBetweenYMD, fromYMD, toYMD } from "./dates";
import { getWorkoutForDate } from "./workout";
import { cycleOn, heldOn, runStartYMD } from "./programHolds";
import { realignedFrom } from "./cycleDrift";
import { isDateSkipped, planCatchUpMoves, skipDate } from "./skippedDates";
import { resumedFrom } from "./programLifecycle";
import { startsLater } from "./programStart";

/** A workout missed: its date, and the day the program had on it. */
export type MissedDay = { date: string; name: string; dayId: string };

/** The workouts missed since training stopped, oldest first. */
export type MissedRun = {
  /** The first one missed: where Catch Up picks up. */
  from: string;
  days: MissedDay[];
};

/** How far back the card looks. A week with nothing logged holds the program
 *  (utils/programHolds.ts AUTO_PAUSE_AFTER_DAYS), so a run is rarely longer;
 *  a bound all the same. */
export const MISSED_LOOKBACK_DAYS = 14;

type Logged = readonly Pick<CompletedWorkout, "date">[];

/**
 * The workouts `program` had planned before `beforeYMD` with nothing logged,
 * back to the first day that stops the walk (see the header): a session that
 * day, a day marked off, a held day, a Set Workout Date, a day on a cycle it
 * no longer has, the run's start, or `lookback` days. Null when there are
 * none.
 *
 * Only days with nothing logged on them, so moving or holding them re-labels
 * no session (planCatchUp).
 */
export function missedRun(program: SavedProgram, history: Logged, beforeYMD: string, lookback = MISSED_LOOKBACK_DAYS): MissedRun | null {
  const start = runStartYMD(program);
  if (!start) return null;
  const realigned = realignedFrom(program);
  const logged = new Set(history.map(w => w.date));
  const days: MissedDay[] = [];
  let d = addDaysYMD(beforeYMD, -1);
  for (let i = 0; i < lookback; i++, d = addDaysYMD(d, -1)) {
    if (d < start || d < realigned || cycleOn(program, d) || logged.has(d) || heldOn(program, d) || isDateSkipped(program, d)) break;
    const planned = getWorkoutForDate(program, d);
    if (planned) days.unshift({ date: d, name: planned.name, dayId: planned.dayId ?? "" });
  }
  return days.length > 0 ? { from: days[0].date, days } : null;
}

/**
 * The workouts missed that the Workout tab asks about on `todayYMD`: the
 * active program's, running (not held, not set to start later), with nothing
 * logged today (a workout logged settles it) and today not marked off (a rest
 * day or a move today: Catch Up would put a workout on a day already said to
 * be rest).
 */
export function missedOn(program: SavedProgram | null, history: Logged, todayYMD: string): MissedRun | null {
  if (!program || program.status !== "active" || program.pausedAt || startsLater(program, todayYMD)) return null;
  if (history.some(w => w.date === todayYMD) || isDateSkipped(program, todayYMD)) return null;
  return missedRun(program, history, todayYMD);
}

/** What Catch Up does to the program. */
export type CatchUpPlan =
  /** One missed, moved: a rest day ahead takes it, and it ends on time.
   *  `lostRestDay` is the rest day planned that now has a workout, today
   *  when today was one (null when none shows). */
  | { kind: "moved"; program: SavedProgram; lostRestDay: string | null; lostRestBecomes: string | null }
  /** It ends `days` later: two or more missed, held (`held`), or one moved
   *  with no rest day left before its end to take it. */
  | { kind: "later"; program: SavedProgram; days: number; held: boolean };

/** Catch Up on `run` on `todayYMD`: today the first workout missed, the rest
 *  after it in order (see the header). */
export function planCatchUp(program: SavedProgram, run: MissedRun, todayYMD: string): CatchUpPlan {
  if (run.days.length === 1) {
    const plan = planCatchUpMoves(program, run.from, todayYMD);
    return plan.kind === "absorbed"
      ? { kind: "moved", program: plan.program, lostRestDay: plan.lostRestDay, lostRestBecomes: plan.lostRestBecomes }
      : { kind: "later", program: plan.program, days: daysLater(program, plan.program), held: false };
  }
  const held = resumedFrom(program, run.from, "whereILeftOff", todayYMD);
  return { kind: "later", program: held, days: daysLater(program, held), held: true };
}

/** Make Rest Days: each day in `run` made a rest day, nothing else moved. */
export function planRestDays(program: SavedProgram, run: MissedRun): SavedProgram {
  return run.days.reduce((p, d) => skipDate(p, d.date), program);
}

function daysLater(before: SavedProgram, after: SavedProgram): number {
  const was = programFinishDate(before);
  const now = programFinishDate(after);
  return was && now ? Math.max(0, daysBetweenYMD(toYMD(was), toYMD(now)) ?? 0) : 0;
}

// ─── Closed ──────────────────────────────────────────────────────────────────

/** The run whose card was closed (MISSED_DISMISSED_KEY): it stays missed, and
 *  the card doesn't come back for it. A run is its program and first day. */
export type MissedDismissal = { programId: string; from: string };

export function isDismissed(dismissal: MissedDismissal | null, programId: string, run: MissedRun): boolean {
  return !!dismissal && dismissal.programId === programId && dismissal.from === run.from;
}

// ─── What the card and the prompt say ────────────────────────────────────────

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const capital = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;

/** A day gone by as the card names it: "yesterday", "Monday", or "Monday 21
 *  Sep" a week or more back, when the weekday alone could be either week. */
export function missedDayName(ymd: string, todayYMD: string): string {
  const d = fromYMD(ymd);
  if (!d) return "that day";
  const back = daysBetweenYMD(ymd, todayYMD) ?? 0;
  if (back === 1) return "yesterday";
  const weekday = WEEKDAYS[d.getDay()];
  return back > 6 ? `${weekday} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}` : weekday;
}

/** A day to come: "tomorrow", "Sunday", or "Sunday 4 Oct" a week or more on. */
function aheadDayName(ymd: string, todayYMD: string): string {
  const d = fromYMD(ymd);
  if (!d) return "that day";
  const ahead = daysBetweenYMD(todayYMD, ymd) ?? 0;
  if (ahead === 1) return "tomorrow";
  const weekday = WEEKDAYS[d.getDay()];
  return ahead > 6 ? `${weekday} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}` : weekday;
}

/** "Upper", "Upper and Lower", "Upper, Lower and Push". */
function listOf(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The first workout missed as a question names it: "yesterday's 'Upper'",
 *  "Monday's 'Upper'", or "the 'Upper' you missed" a week or more back. */
function whoseFirst(run: MissedRun, todayYMD: string): string {
  const first = run.days[0];
  const back = daysBetweenYMD(first.date, todayYMD) ?? 0;
  return back > 6 ? `the '${first.name}' you missed` : `${missedDayName(first.date, todayYMD)}'s '${first.name}'`;
}

/** What Catch Up does, in a line: "Upper today, and Sunday's rest becomes
 *  Lower." */
export function catchUpLine(run: MissedRun, plan: CatchUpPlan, todayYMD: string): string {
  const first = run.days[0].name;
  if (plan.kind === "moved") {
    if (plan.lostRestDay === todayYMD) return `${first} today instead of resting.`;
    if (plan.lostRestDay && plan.lostRestBecomes) {
      return `${first} today, and ${aheadDayName(plan.lostRestDay, todayYMD)}'s rest becomes ${plan.lostRestBecomes}.`;
    }
    return `${first} today, and the rest of your week shifts a day.`;
  }
  const ends = plan.days <= 0 ? "on time" : plan.days === 1 ? "a day later" : `${plan.days} days later`;
  return run.days.length === 1
    ? `${first} today. Your program ends ${ends}.`
    : `${first} today, then the rest in order. Your program ends ${ends}.`;
}

/** What Make Rest Day(s) does, in a line. */
function restDaysLine(run: MissedRun, todayYMD: string): string {
  const names = run.days.map(d => missedDayName(d.date, todayYMD));
  if (names.length === 1) return `${capital(names[0])} becomes a rest day. Nothing else changes.`;
  if (names.length === 2) return `${capital(names[0])} and ${names[1]} become rest days. Nothing else changes.`;
  return `Those ${names.length} days become rest days. Nothing else changes.`;
}

/** The card's words. */
export type MissedCopy = {
  title: string;
  /** The workouts, when there are two or more. */
  body: string | null;
  catchUp: string;
  restLabel: string;
  restDays: string;
};

export function missedCopy(run: MissedRun, plan: CatchUpPlan, todayYMD: string): MissedCopy {
  const first = run.days[0];
  const one = run.days.length === 1;
  const when = missedDayName(first.date, todayYMD);
  return {
    title: one ? `You missed ${first.name} ${when === "yesterday" ? when : `on ${when}`}` : `You missed ${run.days.length} workouts`,
    body: one ? null : `${listOf(run.days.map(d => d.name))} since ${when}`,
    catchUp: catchUpLine(run, plan, todayYMD),
    restLabel: one ? "Make Rest Day" : "Make Rest Days",
    restDays: restDaysLine(run, todayYMD),
  };
}

/** The Workout tab's card on `todayYMD`, or null when there's nothing to ask
 *  (missedOn) or it was closed for this run. */
export function missedCard(
  program: SavedProgram | null,
  history: Logged,
  todayYMD: string,
  dismissal: MissedDismissal | null,
): { run: MissedRun; plan: CatchUpPlan; copy: MissedCopy } | null {
  const run = missedOn(program, history, todayYMD);
  if (!program || !run || isDismissed(dismissal, program.id, run)) return null;
  const plan = planCatchUp(program, run, todayYMD);
  return { run, plan, copy: missedCopy(run, plan, todayYMD) };
}

/** What the card's X asks before it closes (user request, 2026-12-23). */
export type KeepMissedQuestion = { title: string; message: string; confirm: string };

/**
 * Closing the card can't be taken back: the days stay missed, Make Rest Days
 * isn't offered for them again, and the card doesn't come back for this run
 * (isDismissed). So the X asks first, and says the one way left: picking the
 * first one missed on Change Workout Day still asks Catch Up
 * (missedPickQuestion, which asks it even once the card is closed).
 */
export function keepMissedQuestion(run: MissedRun): KeepMissedQuestion {
  const one = run.days.length === 1;
  const first = run.days[0].name;
  const who = one ? first : run.days.length === 2 ? listOf(run.days.map(d => d.name)) : `All ${run.days.length}`;
  return {
    title: one ? "Keep It Missed?" : "Keep Them Missed?",
    message: `${who} ${one ? "stays" : "stay"} missed and this card won't ask about ${one ? "it" : "them"} again. This can't be undone. To catch up later, pick ${first} on Change Workout Day.`,
    confirm: one ? "Keep It Missed" : "Keep Them Missed",
  };
}

// ─── Change Workout Day ──────────────────────────────────────────────────────

/** What a pick's question can be answered with. Catch Up and Make Rest Days
 *  are the card's; Just Today and Keep Them Missed put the pick on today and
 *  leave the days missed, closing the card for them. */
export type MissedPickAnswer = "catchUp" | "justToday" | "restDays" | "keepMissed";

export type MissedPickQuestion = {
  run: MissedRun;
  title: string;
  message: string;
  /** In order; Cancel follows them. */
  buttons: { label: string; answer: MissedPickAnswer }[];
};

/**
 * What picking `pick` on Change Workout Day asks, or null to just pick it.
 *
 * The first workout missed (its day of the active program): "Doing
 * yesterday's 'Upper'?", Catch Up or Just Today, asked even once the card was
 * closed, as doing it now is news. Any other workout, another program's
 * included: "Instead of yesterday's 'Upper'?", the missed days made rest days
 * or kept missed; not once the card was closed, which already said so. Nothing
 * for today's own workout picked back, and nothing when nothing's waiting
 * (missedOn: a workout logged today among others).
 */
export function missedPickQuestion(
  program: SavedProgram | null,
  history: Logged,
  todayYMD: string,
  pick: { programId: string; dayId: string },
  dismissal: MissedDismissal | null,
): MissedPickQuestion | null {
  const run = missedOn(program, history, todayYMD);
  if (!program || !run) return null;
  const ours = pick.programId === program.id;
  if (ours && getWorkoutForDate(program, todayYMD)?.dayId === pick.dayId) return null;
  const one = run.days.length === 1;
  if (ours && pick.dayId === run.days[0].dayId) {
    const plan = planCatchUp(program, run, todayYMD);
    return {
      run,
      title: `Doing ${whoseFirst(run, todayYMD)}?`,
      message: `Catch Up: ${catchUpLine(run, plan, todayYMD)}\nJust Today: ${one ? "it stays" : "they stay"} missed.`,
      buttons: [{ label: "Catch Up", answer: "catchUp" }, { label: "Just Today", answer: "justToday" }],
    };
  }
  if (isDismissed(dismissal, program.id, run)) return null;
  const when = missedDayName(run.from, todayYMD);
  return one
    ? {
        run,
        title: `Instead of ${whoseFirst(run, todayYMD)}?`,
        message: `Make It a Rest Day: ${capital(when)} becomes a rest day.\nKeep It Missed: it stays missed.`,
        buttons: [{ label: "Make It a Rest Day", answer: "restDays" }, { label: "Keep It Missed", answer: "keepMissed" }],
      }
    : {
        run,
        title: `Instead of the ${run.days.length} you missed?`,
        message: `${listOf(run.days.map(d => d.name))} since ${when}.`,
        buttons: [{ label: "Make Them Rest Days", answer: "restDays" }, { label: "Keep Them Missed", answer: "keepMissed" }],
      };
}
