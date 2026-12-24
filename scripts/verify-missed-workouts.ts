// Workouts missed since the last session, and what to do about them
// (utils/missedWorkouts.ts; user request, 2026-12-05): which days count, Catch
// Up (one missed moved, two or more held), Make Rest Days, Change Workout Day's
// question, and the week before a hold asked about once it's resumed.
// Every answer is held to what the calendars, the program's page and a card's
// dots then show: a workout caught up on is never also a workout missed.
//
// Run:  npx tsx scripts/verify-missed-workouts.ts
// Exits non-zero (throws) if any assertion fails.

import {
  catchUpLine, isDismissed, keepMissedQuestion, missedCard, missedCopy, missedDayName, missedOn, missedPickQuestion, missedRun,
  planCatchUp, planRestDays, type MissedRun,
} from "../utils/missedWorkouts";
import { getWorkoutForDate, normalizeDriftDates } from "../utils/workout";
import { heldOn } from "../utils/programHolds";
import { isDatePushed, isDateSkipped, skipDate } from "../utils/skippedDates";
import { resumedFrom, setWorkoutDay } from "../utils/programLifecycle";
import { cycleKeptThrough, withCycleKept } from "../utils/programCycles";
import { calendarWeeks, pastPlanFrom, type CalendarDayState } from "../utils/journalCalendar";
import { buildProgramHistory, type WeekDayState } from "../utils/programHistory";
import { buildSessionTracks, occurrencesOfDay } from "../utils/sessionTrack";
import { toYMD } from "../utils/dates";
import { programFinishDate, type CompletedWorkout, type SavedProgram } from "../constants/programs";

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

// ─── fixture ─────────────────────────────────────────────────────────────────
// A week a cycle, from Monday 7 September 2026: Upper, Lower, rest, Full Body,
// rest, Push, Arms (a workout on Sunday, so a new week begins after one).
const base: SavedProgram = {
  id: "P", name: "Week", totalWeeks: 8, currentWeek: 1, status: "active",
  startDate: "07 Sep 2026", trainingDays: 5, cycleDays: 7,
  cyclePattern: ["Upper", "Lower", "Rest", "Full Body", "Rest", "Push", "Arms"],
  dayIds: ["d0", "d1", "d2", "d3", "d4", "d5", "d6"],
  workouts: {},
};
const other: SavedProgram = {
  ...base, id: "Q", name: "Other", status: "created", cyclePattern: ["Legs"], cycleDays: 1, trainingDays: 1, dayIds: ["q0"],
};

const MON = "2026-09-07", TUE = "2026-09-08", WED = "2026-09-09", THU = "2026-09-10";
const FRI = "2026-09-11", SAT = "2026-09-12", SUN = "2026-09-13";
const MON2 = "2026-09-14", TUE2 = "2026-09-15", WED2 = "2026-09-16", THU2 = "2026-09-17";

const NAME: Record<string, string> = { d0: "Upper", d1: "Lower", d3: "Full Body", d5: "Push", d6: "Arms" };
let nextId = 0;
const logged = (date: string, dayId: string, programId = "P"): CompletedWorkout => ({
  id: `w${nextId++}`, date, completedAt: `${date}T08:00:00.000Z`, workoutName: NAME[dayId] ?? "Custom",
  programId, dayId: programId ? dayId : undefined, durationSeconds: 1800, exercises: [],
});
const custom = (date: string): CompletedWorkout => ({ ...logged(date, ""), programId: "", workoutName: "Arms Pump", dayId: undefined });

const dayIdOn = (p: SavedProgram, ymd: string) => getWorkoutForDate(p, ymd)?.dayId ?? null;
const finishOf = (p: SavedProgram) => { const d = programFinishDate(p); return d ? toYMD(d) : null; };
const plus = (ymd: string, n: number): string => {
  const [y, m, d] = ymd.split("-").map(Number);
  return toYMD(new Date(y, m - 1, d + n));
};

/** The Journal's month, as it draws `ymd` with `today` as today. */
function journalOn(p: SavedProgram, history: CompletedWorkout[], today: string, ymd: string): CalendarDayState | null {
  const [y, m] = ymd.split("-").map(Number);
  const weeks = calendarWeeks(y, m - 1, today, new Set(history.map(w => w.date)), p, pastPlanFrom([p], history));
  for (const w of weeks) for (const d of w.days) if (d && d.date === ymd) return d.state;
  return null;
}
/** The program's page, as it draws `ymd`. */
function pageOn(p: SavedProgram, history: CompletedWorkout[], today: string, ymd: string): WeekDayState | null {
  for (const w of buildProgramHistory(p, history, today).weeks) for (const d of w.days) if (d.ymd === ymd) return d.state;
  return null;
}

/** Caught up on, or made rest days: never read as missed anywhere by date. */
function notMissedByDate(p: SavedProgram, history: CompletedWorkout[], today: string, days: string[], label: string) {
  for (const d of days) {
    eq(journalOn(p, history, today, d) === "missed", false, `${label}: the Journal doesn't show ${d} as missed`);
    eq(pageOn(p, history, today, d) === "missed", false, `${label}: the program's page doesn't show ${d} as missed`);
  }
}

/** What every plan written must be: stored normalised, a move always marked
 *  off, and the days before the run as they were. */
function soundPlan(before: SavedProgram, after: SavedProgram, run: MissedRun, label: string) {
  eq(normalizeDriftDates(after), after, `${label}: written normalised (every save runs normalizeDriftDates)`);
  eq((after.pushedDates ?? []).every(d => isDateSkipped(after, d)), true, `${label}: every move is marked off`);
  for (let d = plus(run.from, -7); d < run.from; d = plus(d, 1)) {
    eq(dayIdOn(after, d), dayIdOn(before, d), `${label}: ${d}, before the first day missed, reads as it did`);
  }
}

// ─── Which days count ────────────────────────────────────────────────────────

{
  // Thursday's Full Body missed (Monday and Tuesday trained), on Friday.
  const h = [logged(MON, "d0"), logged(TUE, "d1")];
  eq(missedRun(base, h, FRI), { from: THU, days: [{ date: THU, name: "Full Body", dayId: "d3" }] }, "run: yesterday's workout missed");
  // On Saturday, Friday's rest is passed over: still Thursday's.
  eq(missedRun(base, h, SAT)?.days.map(d => d.date), [THU], "run: a rest day between is no workout missed, and doesn't stop it");
  // Thursday itself, the day after Wednesday's rest: nothing missed.
  eq(missedRun(base, h, THU), null, "run: a rest day yesterday is nothing missed");
  // Tuesday missed too: both, oldest first, back to Monday's session.
  eq(missedRun(base, [logged(MON, "d0")], FRI)?.days.map(d => d.dayId), ["d1", "d3"], "run: two missed, oldest first");
  // Across the end of a week: Sunday's Arms missed, asked on Monday.
  const week = [logged(MON, "d0"), logged(TUE, "d1"), logged(THU, "d3"), logged(SAT, "d5")];
  eq(missedRun(base, week, MON2), { from: SUN, days: [{ date: SUN, name: "Arms", dayId: "d6" }] }, "run: last Sunday's workout, asked on Monday");
  // Anything logged stops it: a custom workout on Thursday is training.
  eq(missedRun(base, [logged(MON, "d0"), custom(THU)], FRI), null, "run: a custom workout logged stops it");
  eq(missedRun(base, [logged(MON, "d0"), custom(WED)], FRI)?.days.map(d => d.date), [THU], "run: ...at its day, the ones after it still missed");
  // A day marked off stops it: the user has said what that day was.
  eq(missedRun(skipDate(base, THU), [logged(MON, "d0")], FRI), null, "run: a day made a rest day stops it");
  // Never before the run began.
  const late = { ...base, startDate: "10 Sep 2026" };
  eq(missedRun(late, [], SAT)?.days.map(d => d.date), [THU, FRI], "run: back to the run's first day, no further");
  eq(missedRun({ ...base, startDate: "11 Sep 2026" }, [], FRI), null, "run: begun today, nothing missed");
  // A hold stops it: held days were never planned.
  const held = resumedFrom({ ...base, pausedAt: TUE }, TUE, "whereILeftOff", THU);
  eq(dayIdOn(held, THU), "d1", "fixture: held Tuesday, picked up Thursday on Lower");
  eq(missedRun(held, [logged(MON, "d0")], SAT)?.days.map(d => d.date), [THU], "run: stops at a held day");
  // So does a Set Workout Date: from it the user said where they were.
  const set = setWorkoutDay(base, 3, THU)!;
  eq(missedRun(set, [logged(MON, "d0")], FRI)?.days.map(d => d.date), [THU], "run: stops at a Set Workout Date, the day set included");
  eq(missedRun(setWorkoutDay(base, 3, FRI)!, [logged(MON, "d0")], FRI), null, "run: nothing before a Set Workout Date today");
  // And a change of the program's days: the days before read the cycle it
  // had, which Catch Up can't bring back. Full Body made a rest day on Friday,
  // after Thursday's was missed: Catch Up would have put Push on today.
  const noFullBody = { ...base, cyclePattern: base.cyclePattern.map((n, i) => (i === 3 ? "Rest" : n)), trainingDays: 4 };
  const changed = withCycleKept(base, noFullBody, cycleKeptThrough(FRI));
  eq(dayIdOn(changed, THU), "d3", "fixture: the days changed on Friday, Thursday still Full Body");
  eq(missedRun(changed, h, FRI), null, "run: stops at a day on a cycle the program no longer has");
  eq(missedRun(changed, h, SUN)?.days.map(d => d.date), [SAT], "run: ...the ones missed since it are asked about");
}

{
  // What the Workout tab asks about.
  const h = [logged(MON, "d0"), logged(TUE, "d1")];
  eq(missedOn(base, h, FRI)?.from, THU, "asked: a running program's");
  eq(missedOn(base, [...h, logged(FRI, "d3")], FRI), null, "asked: never once today's logged");
  eq(missedOn({ ...base, pausedAt: FRI }, h, FRI), null, "asked: never on hold");
  eq(missedOn(skipDate(base, FRI), h, FRI), null, "asked: never with today made a rest day");
  eq(missedOn({ ...base, status: "paused" }, h, FRI), null, "asked: never a program not active");
  eq(missedOn(null, h, FRI), null, "asked: never with no program");
  eq(missedOn({ ...base, startDate: "14 Sep 2026" }, [], FRI), null, "asked: never before it starts");
  // Closed for its run, it stays closed; a run after it is asked about.
  const run = missedOn(base, h, FRI)!;
  eq(isDismissed({ programId: "P", from: THU }, "P", run), true, "closed: that run");
  eq(isDismissed({ programId: "P", from: TUE }, "P", run), false, "closed: not another run");
  eq(isDismissed({ programId: "Q", from: THU }, "P", run), false, "closed: not another program's");
  eq(missedCard(base, h, FRI, { programId: "P", from: THU }), null, "closed: no card");
  eq(missedCard(base, h, FRI, null)?.run.from, THU, "card: shown");
}

// ─── Catch Up, one missed: moved ─────────────────────────────────────────────

{
  // Thursday's Full Body missed, on Friday's rest day: Full Body today, and
  // Saturday back on Push. Today's rest is the one lost; ends on time.
  const h = [logged(MON, "d0"), logged(TUE, "d1")];
  const run = missedOn(base, h, FRI)!;
  const plan = planCatchUp(base, run, FRI);
  eq(plan.kind, "moved", "one missed: moved");
  const after = plan.program;
  soundPlan(base, after, run, "one missed");
  eq([FRI, SAT, SUN, MON2].map(d => dayIdOn(after, d)), ["d3", "d5", "d6", "d0"], "one missed: Full Body today, then back on the usual days");
  eq(isDatePushed(after, THU), true, "one missed: Thursday moved, not missed");
  eq(dayIdOn(after, THU), null, "one missed: Thursday schedules nothing");
  eq(finishOf(after), finishOf(base), "one missed: ends on time");
  eq(plan.kind === "moved" ? plan.lostRestDay : "?", FRI, "one missed: the rest day lost is today's");
  eq(catchUpLine(run, plan, FRI), "Full Body today instead of resting.", "one missed: Catch Up says so");
  // Missed before, not after: the Journal, the program's page and the dots.
  eq(journalOn(base, h, FRI, THU), "missed", "fixture: Thursday read as missed before");
  notMissedByDate(after, h, FRI, [THU], "one missed");
  eq(occurrencesOfDay(after, "d3", FRI).includes(FRI) && !occurrencesOfDay(after, "d3", FRI).includes(THU), true, "one missed: Full Body comes round today, not Thursday");
  const today = logged(FRI, "d3");
  const tracks = buildSessionTracks([today, ...h], [after], FRI);
  eq([tracks.numberById[today.id], tracks.missedById[today.id]], [1, []], "one missed: done today, it's the 1st Full Body and none is missed");
  eq(missedOn(after, h, FRI), null, "one missed: nothing left to ask about");
  // A Change Workout Day pick on it before Catch Up would have shown a double up: no pick needed.
  eq(getWorkoutForDate(after, FRI)?.name, "Full Body", "one missed: today's workout is the one caught up on");
}

{
  // On Saturday, Friday's rest between: Full Body today, and every day after
  // follows on until a rest day takes it (Wednesday's). Ends on time.
  const h = [logged(MON, "d0"), logged(TUE, "d1")];
  const run = missedOn(base, h, SAT)!;
  const plan = planCatchUp(base, run, SAT);
  eq(plan.kind, "moved", "rest day between: moved");
  soundPlan(base, plan.program, run, "rest day between");
  eq([SAT, SUN, MON2, TUE2, WED2, THU2].map(d => dayIdOn(plan.program, d)), ["d3", "d5", "d6", "d0", "d1", "d3"], "rest day between: Full Body today, the rest after it in order");
  eq(finishOf(plan.program), finishOf(base), "rest day between: ends on time");
  eq(catchUpLine(run, plan, SAT), "Full Body today, and Wednesday's rest becomes Lower.", "rest day between: Catch Up names the rest day lost");
  notMissedByDate(plan.program, h, SAT, [THU, FRI], "rest day between");
  eq(missedCopy(run, plan, SAT).title, "You missed Full Body on Thursday", "rest day between: the card's title");
}

{
  // Last Sunday's Arms, on Monday: the week's moved on, and it's still asked.
  const h = [logged(MON, "d0"), logged(TUE, "d1"), logged(THU, "d3"), logged(SAT, "d5")];
  const run = missedOn(base, h, MON2)!;
  const plan = planCatchUp(base, run, MON2);
  eq([MON2, TUE2].map(d => dayIdOn(plan.program, d)), ["d6", "d0"], "across a week: Arms today, Upper tomorrow");
  eq(missedCopy(run, plan, MON2).title, "You missed Arms yesterday", "across a week: the card's title");
  notMissedByDate(plan.program, h, MON2, [SUN], "across a week");
}

{
  // In its last week, with no rest day left before its end to take it: it
  // ends a day later, and says so.
  const short = { ...base, totalWeeks: 1 };
  const h = [logged(MON, "d0"), logged(TUE, "d1")];
  const run = missedOn(short, h, SAT)!;
  const plan = planCatchUp(short, run, SAT);
  eq([plan.kind, plan.kind === "later" ? plan.days : 0], ["later", 1], "at the end: ends a day later");
  eq(finishOf(plan.program), plus(finishOf(short)!, 1), "at the end: its last day a day on");
  eq(dayIdOn(plan.program, SAT), "d3", "at the end: Full Body today all the same");
  eq(catchUpLine(run, plan, SAT), "Full Body today. Your program ends a day later.", "at the end: Catch Up says so");
}

// ─── Catch Up, two or more missed: held ──────────────────────────────────────

{
  // Tuesday's Lower and Thursday's Full Body missed, on Friday: held from
  // Tuesday, Lower today, every rest day kept, three days later to end.
  const h = [logged(MON, "d0")];
  const run = missedOn(base, h, FRI)!;
  eq(run.days.map(d => d.date), [TUE, THU], "two missed: Tuesday and Thursday");
  const plan = planCatchUp(base, run, FRI);
  eq([plan.kind, plan.kind === "later" && plan.held, plan.kind === "later" ? plan.days : 0], ["later", true, 3], "two missed: held, three days later");
  const after = plan.program;
  soundPlan(base, after, run, "two missed");
  eq([FRI, SAT, SUN, MON2, TUE2].map(d => dayIdOn(after, d)), ["d1", null, "d3", null, "d5"], "two missed: Lower today, then rest, Full Body, rest, Push");
  eq([TUE, WED, THU].map(d => heldOn(after, d)), [true, true, true], "two missed: Tuesday to Thursday held");
  eq(finishOf(after), plus(finishOf(base)!, 3), "two missed: ends three days later");
  notMissedByDate(after, h, FRI, [TUE, THU], "two missed");
  eq(pageOn(after, h, FRI, TUE), "held", "two missed: the program's page shows them held");
  const today = logged(FRI, "d1");
  const tracks = buildSessionTracks([today, ...h], [after], FRI);
  eq([tracks.numberById[today.id], tracks.missedById[today.id]], [1, []], "two missed: done today, it's the 1st Lower and none is missed");
  const copy = missedCopy(run, plan, FRI);
  eq(copy, {
    title: "You missed 2 workouts",
    body: "Lower and Full Body since Tuesday",
    catchUp: "Lower today, then the rest in order. Your program ends 3 days later.",
    restLabel: "Make Rest Days",
    restDays: "Tuesday and yesterday become rest days. Nothing else changes.",
  }, "two missed: the card's words");
}

{
  // Saturday's Push and Sunday's Arms, on Monday: across a week, held.
  const h = [logged(MON, "d0"), logged(TUE, "d1"), logged(THU, "d3")];
  const run = missedOn(base, h, MON2)!;
  const plan = planCatchUp(base, run, MON2);
  eq([MON2, TUE2, WED2].map(d => dayIdOn(plan.program, d)), ["d5", "d6", "d0"], "two across a week: Push today, Arms, then Upper");
  eq(finishOf(plan.program), plus(finishOf(base)!, 2), "two across a week: ends two days later");
  notMissedByDate(plan.program, h, MON2, [SAT, SUN], "two across a week");
}

// ─── Make Rest Days ──────────────────────────────────────────────────────────

{
  const h = [logged(MON, "d0")];
  const run = missedOn(base, h, FRI)!;
  const after = planRestDays(base, run);
  eq([isDateSkipped(after, TUE), isDateSkipped(after, THU)], [true, true], "rest days: both made rest days");
  eq(after.pushedDates, undefined, "rest days: nothing moved");
  eq([FRI, SAT, SUN].map(d => dayIdOn(after, d)), [null, "d5", "d6"], "rest days: today and after as planned");
  eq(finishOf(after), finishOf(base), "rest days: ends on time");
  notMissedByDate(after, h, FRI, [TUE, THU], "rest days");
  eq(missedOn(after, h, FRI), null, "rest days: nothing left to ask about");
  eq(missedCopy(missedOn(base, [logged(MON, "d0"), logged(TUE, "d1")], FRI)!, planCatchUp(base, missedOn(base, [logged(MON, "d0"), logged(TUE, "d1")], FRI)!, FRI), FRI).restDays,
    "Yesterday becomes a rest day. Nothing else changes.", "rest day: its line");
  // Three or more are counted, not named: Monday to Saturday, four.
  const four = missedOn(base, [], SUN)!;
  eq(missedCopy(four, planCatchUp(base, four, SUN), SUN).restDays, "Those 4 days become rest days. Nothing else changes.", "rest days: four counted");
}

// ─── Change Workout Day ──────────────────────────────────────────────────────

{
  const h = [logged(MON, "d0"), logged(TUE, "d1")];
  const ask = (pick: { programId: string; dayId: string }, today = FRI, dismissal: { programId: string; from: string } | null = null, history = h) =>
    missedPickQuestion(base, history, today, pick, dismissal);
  const first = ask({ programId: "P", dayId: "d3" });
  eq(first && { title: first.title, message: first.message, buttons: first.buttons.map(b => b.label) }, {
    title: "Doing yesterday's 'Full Body'?",
    message: "Catch Up: Full Body today instead of resting.\nJust Today: it stays missed.",
    buttons: ["Catch Up", "Just Today"],
  }, "pick: the workout missed asks Catch Up or Just Today");
  const instead = ask({ programId: "P", dayId: "d0" });
  eq(instead && { title: instead.title, message: instead.message, buttons: instead.buttons.map(b => b.label) }, {
    title: "Instead of yesterday's 'Full Body'?",
    message: "Make It a Rest Day: Yesterday becomes a rest day.\nKeep It Missed: it stays missed.",
    buttons: ["Make It a Rest Day", "Keep It Missed"],
  }, "pick: another workout asks about the one missed");
  eq(ask({ programId: "Q", dayId: "q0" })?.title, "Instead of yesterday's 'Full Body'?", "pick: another program's day asks the same");
  // Closed: another workout is just picked; the one missed is still asked.
  eq(ask({ programId: "P", dayId: "d0" }, FRI, { programId: "P", from: THU }), null, "pick: closed, another workout asks nothing");
  eq(ask({ programId: "P", dayId: "d3" }, FRI, { programId: "P", from: THU })?.title, "Doing yesterday's 'Full Body'?", "pick: closed, the one missed is still asked");
  // Today's own workout picked back, or today logged: nothing.
  eq(ask({ programId: "P", dayId: "d5" }, SAT), null, "pick: today's own workout asks nothing");
  eq(ask({ programId: "P", dayId: "d3" }, FRI, null, [...h, logged(FRI, "d0")]), null, "pick: nothing once today's logged");
  // Two missed.
  const two = (pick: string) => missedPickQuestion(base, [logged(MON, "d0")], FRI, { programId: "P", dayId: pick }, null);
  eq(two("d1") && { title: two("d1")!.title, message: two("d1")!.message }, {
    title: "Doing Tuesday's 'Lower'?",
    message: "Catch Up: Lower today, then the rest in order. Your program ends 3 days later.\nJust Today: they stay missed.",
  }, "pick: the first of two missed");
  eq(two("d0") && { title: two("d0")!.title, message: two("d0")!.message, buttons: two("d0")!.buttons.map(b => b.label) }, {
    title: "Instead of the 2 you missed?",
    message: "Lower and Full Body since Tuesday.",
    buttons: ["Make Them Rest Days", "Keep Them Missed"],
  }, "pick: another workout, two missed");
  // The second of two missed is another workout: Catch Up starts at the first.
  eq(two("d3")?.title, "Instead of the 2 you missed?", "pick: the second of two missed is another workout");
}

// ─── The card's X ────────────────────────────────────────────────────────────

{
  // Closing the card can't be undone, so the X asks first, saying the way
  // left to catch up: the first one missed, picked on Change Workout Day.
  const one = keepMissedQuestion(missedOn(base, [logged(MON, "d0"), logged(TUE, "d1")], FRI)!);
  eq(one, {
    title: "Keep It Missed?",
    message: "Full Body stays missed and this card won't ask about it again. This can't be undone. To catch up later, pick Full Body on Change Workout Day.",
    confirm: "Keep It Missed",
  }, "X: one missed");
  const two = keepMissedQuestion(missedOn(base, [logged(MON, "d0")], FRI)!);
  eq(two, {
    title: "Keep Them Missed?",
    message: "Lower and Full Body stay missed and this card won't ask about them again. This can't be undone. To catch up later, pick Lower on Change Workout Day.",
    confirm: "Keep Them Missed",
  }, "X: two missed, named");
  const four = keepMissedQuestion(missedOn(base, [], SUN)!);
  eq(four.message.startsWith("All 4 stay missed"), true, "X: four missed, counted");
  eq(four.confirm, "Keep Them Missed", "X: four missed, its button");
  // Its words keep the copy's rule: no em dash.
  eq([one, two, four].some(q => Object.values(q).some(w => w.includes("\u2014"))), false, "X: no em dash");
}

// ─── A hold, and the week before it ──────────────────────────────────────────

{
  // Monday trained, then nothing; the app held it on Friday as it opened.
  const paused = { ...base, pausedAt: FRI };
  const h = [logged(MON, "d0")];
  eq(missedOn(paused, h, FRI), null, "hold: nothing asked while held");
  // Resumed that day, a hold of no days either way (utils/programPause.ts
  // resumeProgram): the card asks about the workouts missed before it.
  const sameDay = resumedFrom(paused, FRI, "whereILeftOff", FRI);
  const run = missedOn(sameDay, h, FRI);
  eq(run?.days.map(d => d.date), [TUE, THU], "hold: resumed the day it began, the workouts missed before it are asked about");
  // The resume alone leaves them missed: it never holds them itself, as an
  // import of the days it would hold would land on held days.
  eq(journalOn(sameDay, h, FRI, THU), "missed", "hold: the resume alone leaves them missed");
  // Caught up from the card: held from Tuesday, Lower today, three days later.
  if (run) {
    const plan = planCatchUp(sameDay, run, FRI);
    eq([plan.kind, dayIdOn(plan.program, FRI)], ["later", "d1"], "hold: caught up after it, Lower today");
    notMissedByDate(plan.program, h, FRI, [TUE, THU], "hold: caught up after it");
    eq(finishOf(plan.program), plus(finishOf(base)!, 3), "hold: caught up after it, ends three days later");
  }
  // Resumed days later: the days held stop the walk, as any held day does.
  const later = resumedFrom(paused, FRI, "whereILeftOff", MON2);
  eq(missedOn(later, h, MON2), null, "hold: resumed days later, the days held stop the walk");
  eq(missedOn(later, h, WED2)?.days.map(d => d.date), [TUE2], "hold: ...the ones missed since it are asked about");
}

// ─── Words ───────────────────────────────────────────────────────────────────

{
  eq(missedDayName(THU, FRI), "yesterday", "words: yesterday");
  eq(missedDayName(TUE, FRI), "Tuesday", "words: a weekday this week");
  eq(missedDayName(MON, MON2), "Monday 7 Sep", "words: a week back, dated");
  // A week or more back, the question names the workout, not "Monday 7 Sep's".
  const old = missedPickQuestion({ ...base, startDate: "31 Aug 2026" }, [logged("2026-08-31", "d0")], WED, { programId: "P", dayId: "d0" }, null);
  eq(old?.title.startsWith("Instead of the "), true, "words: far back, 'the ... you missed'");
  // No em dashes in anything said (CLAUDE.md).
  const said: string[] = [];
  for (const [h, today] of [[[logged(MON, "d0"), logged(TUE, "d1")], FRI], [[logged(MON, "d0")], FRI], [[], SUN]] as const) {
    const run = missedOn(base, h, today)!;
    const plan = planCatchUp(base, run, today);
    const c = missedCopy(run, plan, today);
    said.push(c.title, c.body ?? "", c.catchUp, c.restLabel, c.restDays);
    for (const pick of ["d0", "d1", "d3", "d5", "d6"]) {
      const q = missedPickQuestion(base, h, today, { programId: "P", dayId: pick }, null);
      if (q) said.push(q.title, q.message, ...q.buttons.map(b => b.label));
    }
  }
  eq(said.filter(s => s.includes("—")), [], "words: no em dashes");
}

void other;

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  throw new Error("missed-workout invariants violated");
}
console.log(`\n${passed} passed, 0 failed`);
console.log("✓ missed-workout invariants hold");
