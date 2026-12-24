// scripts/verify-program-compare.ts
//
// Comparing two programs on the Progress page (utils/programCompare.ts) and the
// runs it reads (utils/programRuns.ts, kept by activateProgram): which runs can
// be compared, the program days and weeks things line up by, At a glance, the
// exercises both did, where a missed session sits among the ones done, and
// green against blue at the same point.
//
// Run: npx tsx scripts/verify-program-compare.ts

import type { CompletedExercise, CompletedWorkout, PlannedExercise, SavedProgram } from "../constants/programs";
import { planForDay } from "../utils/exerciseChanges";
import { exerciseIdentity } from "../utils/exerciseNames";
import { activateProgram, deactivateProgram } from "../utils/programLifecycle";
import { marksAfterEdit } from "../utils/skippedDates";
import { addDaysYMD, formatStoredDate, fromYMD, toYMD } from "../utils/dates";
import { endingRun, programRunViews, sameRun, type RunRef } from "../utils/programRuns";
import { timeThrough } from "../utils/programCopies";
import {
  aheadAtSamePoint, compareCandidates, compareFirstPicks, compareLifts, compareReadiness, compareStartGreen, glanceStats, greenRunFor, liftChange, liftSlots, missedDates, type LiftSlot,
  lineChange, lineValue, liftsByMuscle, muscleStatsPerWeek, plannedThen, plannedWhenSkipped, programDayOf, runDates, runDays, runName,
  runStatus, runTimes, runSummary, sessionsWithin, sharedStrength, spanCaption, spanDays, weekOfDay, weeklyTotals, wholeGroupsShown, type CompareLift,
} from "../utils/programCompare";
import {
  compareOpenX, compareWindowAxis, missedBarValue, missedBars, missedRuns, progressLine, progressScale, strengthLine,
} from "../utils/compareChartLayout";
import { exerciseChartGeometry, slotX, visibleSlots } from "../utils/exerciseChartLayout";
import { exerciseDaySlots } from "../utils/exerciseDaySlots";
import { collectExerciseHistory } from "../utils/progressStats";
import { buildSessionTracks } from "../utils/sessionTrack";

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, what: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed++; return; }
  failed++;
  console.log(`✗ ${what}\n    expected: ${b}\n    actual:   ${a}`);
}
const near = (a: number | null, b: number, what: string) => eq(a !== null && Math.abs(a - b) < 1e-6, true, `${what} (${a} ≈ ${b})`);

// ─── fixtures ────────────────────────────────────────────────────────────────
// Green: Push Pull Legs, a 7-day cycle, started Mon 14 Sep 2026, today Wed 14
// Oct (week 5). Push on Mondays, Legs on Wednesdays (missed 30 Sep), Pull on
// Fridays. Blue: Upper Lower, finished, 1 Jun to 26 Jul: Upper on Mondays,
// Lower on Tuesdays (missed 7 and 14 Jul, two in a row).

const TODAY = "2026-10-14";

const ex = (name: string, sets: [number, number][], over: Partial<CompletedExercise> = {}): CompletedExercise => ({
  name,
  notes: "",
  sets: sets.map(([w, r]) => ({ type: "working" as const, weight: w ? String(w) : "", reps: String(r), done: true })),
  ...over,
});

let seq = 0;
function session(programId: string, date: string, dayId: string, exercises: CompletedExercise[], over: Partial<CompletedWorkout> = {}): CompletedWorkout {
  seq += 1;
  return {
    id: `${programId}-${date}-${seq}`,
    date,
    completedAt: `${date}T08:00:00.000Z`,
    workoutName: dayId,
    durationSeconds: 3600,
    exercises,
    programId,
    dayId,
    ...over,
  };
}

const PPL: SavedProgram = {
  id: "PPL", name: "Push Pull Legs", totalWeeks: 8, currentWeek: 5, status: "active",
  startDate: "14 Sep 2026", trainingDays: 3, cycleDays: 7,
  cyclePattern: ["Push", "Rest", "Legs", "Rest", "Pull", "Rest", "Rest"],
  dayIds: ["d0", "d1", "d2", "d3", "d4", "d5", "d6"],
  workouts: {
    "0:Push": [{ id: "e1", name: "Barbell Bench Press", sets: [] }],
    "2:Legs": [{ id: "e2", name: "Barbell Back Squat", sets: [] }],
    "4:Pull": [{ id: "e3", name: "Barbell Row", sets: [] }],
  },
} as unknown as SavedProgram;

const UL: SavedProgram = {
  id: "UL", name: "Upper Lower", totalWeeks: 8, currentWeek: 8, status: "completed",
  startDate: "01 Jun 2026", completedDate: "26 Jul 2026", trainingDays: 2, cycleDays: 7,
  cyclePattern: ["Upper", "Lower", "Rest", "Rest", "Rest", "Rest", "Rest"],
  dayIds: ["d0", "d1", "d2", "d3", "d4", "d5", "d6"],
  workouts: {
    "0:Upper": [{ id: "u1", name: "Barbell Bench Press", sets: [] }],
    "1:Lower": [{ id: "l1", name: "Barbell Back Squat", sets: [] }],
  },
} as unknown as SavedProgram;

const pplBench = [80, 82.5, 82.5, 85, 87.5];
const pplPushDates = ["2026-09-14", "2026-09-21", "2026-09-28", "2026-10-05", "2026-10-12"];
const pplSquat = [100, 102.5, 105, 107.5];
const pplLegsDates = ["2026-09-16", "2026-09-23", "2026-10-07", "2026-10-14"]; // 30 Sep missed
const pplRow = [70, 72.5, 72.5, 75];
const pplPullDates = ["2026-09-18", "2026-09-25", "2026-10-02", "2026-10-09"];

const ulBench = [77.5, 80, 80, 82.5, 82.5, 85, 85, 87.5];
const ulUpperDates = ["2026-06-01", "2026-06-08", "2026-06-15", "2026-06-22", "2026-06-29", "2026-07-06", "2026-07-13", "2026-07-20"];
const ulSquat = [97.5, 100, 102.5, 105, 105, 110];
const ulLowerDates = ["2026-06-02", "2026-06-09", "2026-06-16", "2026-06-23", "2026-06-30", "2026-07-21"]; // 7 and 14 Jul missed

const history: CompletedWorkout[] = [
  ...pplPushDates.map((d, i) => session("PPL", d, "d0", [ex("Barbell Bench Press", [[pplBench[i], 8], [pplBench[i], 8], [pplBench[i], 7]])])),
  ...pplLegsDates.map((d, i) => session("PPL", d, "d2", [ex("Barbell Back Squat", [[pplSquat[i], 5], [pplSquat[i], 5]])])),
  ...pplPullDates.map((d, i) => session("PPL", d, "d4", [ex("Barbell Row", [[pplRow[i], 8], [pplRow[i], 8]])])),
  ...ulUpperDates.map((d, i) => session("UL", d, "d0", [ex("Barbell Bench Press", [[ulBench[i], 8], [ulBench[i], 8], [ulBench[i], 8]])])),
  ...ulLowerDates.map((d, i) => session("UL", d, "d1", [ex("Barbell Back Squat", [[ulSquat[i], 5], [ulSquat[i], 5]])])),
];
const programs = [PPL, UL];
const times = runTimes(programs, history, null);

// ─── the two sides ───────────────────────────────────────────────────────────
const green = greenRunFor({ kind: "current" }, programs, history)!;
eq(green?.ref, { programId: "PPL", run: "latest" }, "green: the active program's latest run");
eq(greenRunFor({ kind: "all" }, programs, history)?.ref, { programId: "PPL", run: "latest" }, "All programs: the active program's");
{
  // Nothing on the go: the run that finished last is green, so two finished
  // programs can be compared.
  const shelvedPPL = { ...PPL, status: "paused" as const };
  eq(greenRunFor({ kind: "current" }, [shelvedPPL, UL], history)?.ref, { programId: "UL", run: "latest" },
    "nothing active: the run that finished last");
  const donePPL = { ...PPL, status: "completed" as const, completedDate: "14 Oct 2026" };
  const g = greenRunFor({ kind: "all" }, [donePPL, UL], history)!;
  eq(g.ref, { programId: "PPL", run: "latest" }, "two finished: the one that finished last is green");
  eq(compareCandidates([donePPL, UL], history, g.ref).map(c => c.ref.programId), ["UL"], "and the other is offered as blue");
}
{
  // The button is always there; what it needs before it compares
  // (compareReadiness), and green whenever both steps are done.
  const donePPL = { ...PPL, status: "completed" as const, completedDate: "14 Oct 2026" };
  const shelvedPPL = { ...PPL, status: "paused" as const };
  eq(compareReadiness([PPL], history), { finished: false, another: false }, "only a program on the go: nothing finished yet");
  eq(compareReadiness([], history), { finished: false, another: false }, "no programs: nothing finished");
  eq(compareReadiness([donePPL], history), { finished: true, another: false }, "one finished, nothing after it: start another");
  eq(compareReadiness([shelvedPPL, UL], history), { finished: true, another: false }, "a shelved program isn't another");
  eq(compareReadiness(programs, history), { finished: true, another: true }, "a finished one and one on the go: ready");
  eq(compareReadiness([donePPL, UL], history), { finished: true, another: true }, "two finished: ready");
  eq(compareReadiness([PPL, { ...UL, id: "empty" }], []), { finished: false, another: false },
    "a finished program with no sessions doesn't count");
  {
    // Run again: its earlier run is the finished one, the run on the go another.
    const run = endingRun({ ...PPL, status: "completed", completedDate: "11 Oct 2026" }, "12 Oct 2026")!;
    const again: SavedProgram = { ...PPL, startDate: "12 Oct 2026", runs: [run] };
    const r = compareReadiness([again], history);
    const g = compareStartGreen({ kind: "current" }, [again], history);
    eq(r.finished && r.another ? compareCandidates([again], history, g!.ref).length > 0 : "not ready", true,
      "the same program run again: ready, and its earlier run is offered");
    // No day is in two runs (found by the solo flows, 2026-11-17): finished
    // and started again the same day, that day is the new run's; and a run
    // set to start later, let go before it began, leaves the run before it
    // ending before the day the program does start again.
    eq(endingRun({ ...PPL, status: "completed", completedDate: "12 Oct 2026" }, "12 Oct 2026")!.endDate, "2026-10-11",
      "finished and started again the same day: the finished run ends the day before");
    const shelved = { ...PPL, status: "paused" as const, currentWeek: 2 };
    const later = activateProgram([shelved], "PPL", "12 Oct 2026", history, "19 Oct 2026").programs[0];
    eq(later.runs?.at(-1)?.endDate, "2026-10-18", "set to start later: the run before ends the day before it");
    const letGo = deactivateProgram([later], "PPL", history, "13 Oct 2026")[0];
    const sooner = activateProgram([letGo], "PPL", "13 Oct 2026", history, "14 Oct 2026").programs[0];
    eq([sooner.runs?.length, sooner.runs?.at(-1)?.endDate], [1, "2026-10-13"], "let go and started sooner: the run before ends the day before this start");
  }
  // The picked program is the one finished: the current one takes green, so it
  // can go in blue.
  eq(greenRunFor({ kind: "program", programId: "UL" }, programs, history)?.ref, { programId: "UL", run: "latest" }, "picked: green as picked");
  const sg = compareStartGreen({ kind: "program", programId: "UL" }, programs, history)!;
  eq(sg.ref, { programId: "PPL", run: "latest" }, "picked the one finished program: the current one takes green");
  eq(compareCandidates(programs, history, sg.ref).map(c => c.ref.programId), ["UL"], "and the picked one is offered in blue");
  eq(compareStartGreen({ kind: "current" }, programs, history)?.ref, green.ref, "otherwise green is greenRunFor's");
}
{
  // A comparison starts in two picks (user request, 2026-10-16): the first is
  // green, the one it's compared with blue. What the first pick offers: a run
  // only while there's a finished one left to set beside it.
  const donePPL = { ...PPL, status: "completed" as const, completedDate: "14 Oct 2026" };
  const shelvedPPL = { ...PPL, status: "paused" as const };
  // A second finished program, Upper Lower run in the spring.
  const oldUL = { ...UL, id: "oldUL", startDate: "02 Mar 2026", completedDate: "26 Apr 2026" } as SavedProgram;
  const withOld = [
    ...history,
    session("oldUL", "2026-03-02", "d0", [ex("Barbell Bench Press", [[70, 8]])]),
    session("oldUL", "2026-03-09", "d0", [ex("Barbell Bench Press", [[72.5, 8]])]),
  ];
  const refs = (vs: { ref: RunRef }[]) => vs.map(v => `${v.ref.programId}:${v.ref.run}`);

  eq(refs(compareFirstPicks({ kind: "current" }, programs, history)), ["PPL:latest"],
    "one on the go and one finished: only the one on the go can be green, so the first pick is skipped");
  eq(refs(compareFirstPicks({ kind: "all" }, [donePPL, UL], history)), ["PPL:latest", "UL:latest"],
    "two finished: either can be green, the one that finished last first");
  eq(refs(compareFirstPicks({ kind: "current" }, [PPL, UL, oldUL], withOld)), ["PPL:latest", "UL:latest", "oldUL:latest"],
    "one on the go and two finished: all three, the one on the go first");
  eq(compareFirstPicks({ kind: "all" }, [donePPL], history).length, 0, "one finished and nothing else: nothing to pick, locked");
  eq(compareFirstPicks({ kind: "current" }, [PPL], history).length, 0, "only one on the go: nothing to pick, locked");
  eq(refs(compareFirstPicks({ kind: "program", programId: "PPL" }, [shelvedPPL, UL], history)), ["PPL:latest"],
    "a shelved program picked at the top can still go green against a finished one");
  eq(refs(compareFirstPicks({ kind: "program", programId: "UL" }, programs, history)), ["PPL:latest"],
    "the one finished program picked at the top can't go green: nothing finished is left to compare it with");

  // The first pick's ticked run is compareStartGreen's, always one it offers.
  const cases: [Parameters<typeof compareFirstPicks>[0], SavedProgram[], CompletedWorkout[]][] = [
    [{ kind: "current" }, programs, history],
    [{ kind: "all" }, [donePPL, UL], history],
    [{ kind: "current" }, [PPL, UL, oldUL], withOld],
    [{ kind: "program", programId: "PPL" }, [shelvedPPL, UL], history],
    [{ kind: "program", programId: "UL" }, programs, history],
  ];
  for (const [scope, ps, h] of cases) {
    const sg = compareStartGreen(scope, ps, h)!;
    eq(compareFirstPicks(scope, ps, h).some(v => sameRun(v.ref, sg.ref)), true, `the ticked first pick is offered (${scope.kind}, ${ps.length} programs)`);
  }

  // Whichever is picked first is green; blue is then any other finished run.
  eq(refs(compareCandidates([donePPL, UL], history, { programId: "UL", run: "latest" })), ["PPL:latest"],
    "Upper Lower picked first: Push Pull Legs, the other finished one, is offered in blue");
  eq(refs(compareCandidates([PPL, UL, oldUL], withOld, { programId: "oldUL", run: "latest" })), ["UL:latest"],
    "an older finished program picked first: the other finished one in blue, never the one on the go");
}
const candidates = compareCandidates(programs, history, green.ref);
eq(candidates.map(c => c.ref), [{ programId: "UL", run: "latest" }], "blue: finished runs only, never green itself");
const blue = candidates[0];
eq([runName(green, times), runName(blue, times)], ["Push Pull Legs", "Upper Lower"], "names: a program done once by its name alone");
eq(runStatus(green, TODAY), "Week 5 of 8", "green's status: its week");
eq(runStatus(blue, TODAY), "Finished 26 Jul", "blue's status: when it finished");
eq(runSummary(blue, TODAY), "Finished 26 Jul · 8 weeks · 14 workouts", "the picker's line for a finished run");
eq([
  runDates(blue, TODAY),
  runDates({ ...blue, startYMD: "2025-03-03", endYMD: "2025-05-25" }, TODAY),
  runDates({ ...blue, startYMD: "2025-11-03", endYMD: "2026-01-26" }, TODAY),
  runDates({ ...blue, startYMD: "2026-07-26", endYMD: "2026-07-26" }, TODAY),
], ["1 Jun – 26 Jul", "3 Mar – 25 May 2025", "3 Nov 2025 – 26 Jan 2026", "26 Jul"],
"when a finished run ran: the year once when it isn't this one, on each date across two");
eq(blue.sessions.length, 14, "blue's sessions are its own");

// ─── program days and weeks ──────────────────────────────────────────────────
eq([programDayOf(PPL, "2026-09-14"), programDayOf(PPL, "2026-09-20"), programDayOf(PPL, "2026-09-21"), programDayOf(PPL, "2026-09-13")],
  [1, 7, 8, null], "program days count from 1 on the day the run began");
eq([weekOfDay(1), weekOfDay(7), weekOfDay(8), weekOfDay(31)], [1, 1, 2, 5], "seven days a week");
{
  const pushed = { ...PPL, startDate: "07 Sep 2026", skippedDates: ["2026-09-09"], pushedDates: ["2026-09-09"] };
  eq([programDayOf(pushed, "2026-09-09"), programDayOf(pushed, "2026-09-10")], [3, 3], "a pushed day holds the program still");
  const held = {
    ...PPL, startDate: "10 Sep 2026",
    holds: [{ from: "2026-09-10", to: "2026-09-13", shift: 3, offsetShift: 0 }],
  };
  eq([programDayOf(held, "2026-09-08"), programDayOf(held, "2026-09-13"), programDayOf(held, "2026-09-14")], [2, 4, 5],
    "days held don't count: a date before the hold reads as it stood then");
}
eq([runDays(green, TODAY), runDays(blue, TODAY)], [31, 56], "how far each has run");
eq(spanDays(green, blue, "same", TODAY), { green: 31, blue: 31 }, "same point: the first days of each, as many as the shorter has run");
eq(spanDays(green, blue, "whole", TODAY), { green: 31, blue: 56 }, "whole program: each as far as it went");
eq(sessionsWithin(blue, 31).length, 10, "blue's first 31 days hold ten sessions");

// ─── what At a glance says it reads ──────────────────────────────────────────
eq(spanCaption(green, blue, "same", TODAY, times),
  "First 5 weeks of the current Push Pull Legs program, against the first 5 weeks of Upper Lower",
  "same point: both programs named, the current one as current");
eq(spanCaption(green, blue, "whole", TODAY, times),
  "All 5 weeks of the current Push Pull Legs program so far, against all 8 weeks of Upper Lower",
  "whole program: each to its end, the current one so far");
{
  const named = greenRunFor({ kind: "current" }, [{ ...PPL, name: "Strength Program" }, UL], history)!;
  eq(spanCaption(named, blue, "same", TODAY, times).startsWith("First 5 weeks of the current Strength Program,"), true,
    "a name already ending in \"program\" isn't given a second");
  // Green finished too, and the shorter of the two: read to its end.
  const done = { ...PPL, status: "completed" as const, completedDate: "14 Oct 2026" };
  const pplDone = programRunViews(done, history).find(v => v.ref.run === "latest")!;
  const ulRun = programRunViews(UL, history).find(v => v.ref.run === "latest")!;
  const bothDone = runTimes([done, UL], history, null);
  eq(spanCaption(pplDone, ulRun, "same", TODAY, bothDone),
    "All 5 weeks of Push Pull Legs, against the first 5 weeks of Upper Lower", "a finished green read to its end says all");
  eq(spanCaption(ulRun, pplDone, "same", TODAY, bothDone),
    "First 5 weeks of Upper Lower, against all 5 weeks of Push Pull Legs", "a shorter blue read to its end says all");
}

// ─── At a glance, volume, the radar ──────────────────────────────────────────
{
  const g = glanceStats(green, 31, history, TODAY);
  eq([g.workoutsDone, g.workoutsPlanned], [13, 14], "green: 13 of 14, the missed Wednesday counted");
  const b = glanceStats(blue, 31, history, TODAY);
  eq([b.workoutsDone, b.workoutsPlanned], [10, 10], "blue's first 31 days: 10 of 10");
  const bw = glanceStats(blue, 56, history, TODAY);
  eq([bw.workoutsDone, bw.workoutsPlanned], [14, 16], "blue whole: 14 of 16, the two missed Tuesdays counted");
  eq(g.avgSessionSeconds, 3600, "average session length");
  eq(b.prs, 5, "blue's PRs in its first 31 days: each new heaviest (bench 80 and 82.5, squat 100, 102.5 and 105)");
  near(b.setsPerWeek, (10 * 3 - 5 * 1) / (31 / 7), "sets per week over the span");
}
{
  const weeks = weeklyTotals(green, 31, "volume");
  eq(weeks.length, 5, "a total for each of green's five weeks");
  near(weeks[0], 80 * 23 + 100 * 10 + 70 * 16, "week 1's volume: that week's three sessions");
  eq(weeklyTotals(blue, 56, "volume").length, 8, "blue whole: eight weeks");
  const radar = muscleStatsPerWeek(blue, 56, []);
  near(radar.Chest.sets, 24 / 8, "the radar per program week: blue's 24 chest sets over 8 weeks");
}

// ─── exercises ───────────────────────────────────────────────────────────────
const lifts = compareLifts(green, blue);
eq(lifts.both.map(l => l.name), ["Barbell Bench Press", "Barbell Back Squat"], "in both, in the order green first did them");
eq(lifts.onlyGreen.map(l => l.name), ["Bent-Over Row"], "only in green, by the name the library calls it now");
eq(lifts.onlyBlue.map(l => l.name), [], "only in blue: none");
const bench = lifts.both[0];
const squat = lifts.both[1];
eq([bench.green.length, bench.blue.length, squat.green.length, squat.blue.length], [5, 8, 4, 6], "sessions done of each");
{
  // A lift by a name the library has since renamed still matches.
  const renamedGreen = { ...green, sessions: [session("PPL", "2026-09-15", "d0", [ex("Dumbbell Lateral Raise", [[8, 12]])])] };
  const renamedBlue = { ...blue, sessions: [session("UL", "2026-06-03", "d0", [ex("Lateral Raise", [[7, 12]])])] };
  eq(compareLifts(renamedGreen, renamedBlue).both.length, 1, "a renamed exercise matches its new name");
}

// ─── a missed session keeps its place ────────────────────────────────────────
eq(missedDates(green, "Barbell Back Squat", squat.green, TODAY), ["2026-09-30"],
  "green missed one squat session, the Legs day of 30 Sep; today's is done");
eq(missedDates(blue, "Barbell Back Squat", squat.blue, TODAY), ["2026-07-07", "2026-07-14"], "blue missed two in a row");
eq(missedDates(green, "Barbell Bench Press", bench.green, TODAY), [], "nothing missed");
const sqG = liftSlots(squat.green, missedDates(green, "Barbell Back Squat", squat.green, TODAY));
const sqB = liftSlots(squat.blue, missedDates(blue, "Barbell Back Squat", squat.blue, TODAY));
eq(sqG.map(s => (s.point ? s.point.date : `missed ${s.missed}`)), ["2026-09-16", "2026-09-23", "missed 2026-09-30", "2026-10-07", "2026-10-14"],
  "green's row: every time it came round, the one missed in its own place, the 3rd");
eq(sqB.map(s => (s.point ? "done" : "missed")), ["done", "done", "done", "done", "done", "missed", "missed", "done"],
  "blue's row: two missed in a row are its 6th and 7th, and the session after is its 8th");
{
  // Today's Legs not done yet: not missed.
  const noToday = history.filter(w => !(w.programId === "PPL" && w.date === TODAY));
  const g2 = greenRunFor({ kind: "current" }, programs, noToday)!;
  const sq = compareLifts(g2, blue).both[1];
  eq(missedDates(g2, "Barbell Back Squat", sq.green, TODAY), ["2026-09-30"], "today's session not done yet isn't missed");
  // A Legs session done without the squat while it was planned: missed. Done
  // without it when the day's plan didn't have it: not missed.
  const without = (plan: boolean) => [
    ...noToday.filter(w => !(w.programId === "PPL" && w.date === "2026-10-07")),
    session("PPL", "2026-10-07", "d2", [ex("Leg Press", [[150, 10]])], plan
      ? { plan: [{ id: "e2", name: "Barbell Back Squat" }] }
      : { plan: [{ id: "e9", name: "Leg Press" }] }),
  ];
  const g3 = greenRunFor({ kind: "current" }, programs, without(true))!;
  const sq3 = compareLifts(g3, blue).both[1];
  eq(missedDates(g3, "Barbell Back Squat", sq3.green, TODAY), ["2026-09-30", "2026-10-07"], "trained without it while it was planned: missed");
  const g4 = greenRunFor({ kind: "current" }, programs, without(false))!;
  const sq4 = compareLifts(g4, blue).both[1];
  // And the Legs skipped before it, between a session with the squat and one
  // whose day no longer had it, isn't either: the program was changed
  // somewhere between (plannedWhenSkipped, 2026-12-03).
  eq(missedDates(g4, "Barbell Back Squat", sq4.green, TODAY), [],
    "trained without it when the day didn't plan it: not missed, nor the day skipped before, the change somewhere between");
  // Swapped out, before plans were saved: still missed.
  const swapped = [
    ...noToday.filter(w => !(w.programId === "PPL" && w.date === "2026-10-07")),
    session("PPL", "2026-10-07", "d2", [ex("Hack Squat", [[120, 8]], { swappedFrom: "Barbell Back Squat" })]),
  ];
  const g5 = greenRunFor({ kind: "current" }, programs, swapped)!;
  const sq5 = compareLifts(g5, blue).both[1];
  eq(missedDates(g5, "Barbell Back Squat", sq5.green, TODAY), ["2026-09-30", "2026-10-07"], "swapped for something else: missed");
  // Done that day anyway, in another session: not missed, the session stands
  // in its place instead.
  const instead = [...history, session("PPL", "2026-09-30", "d0", [ex("Barbell Back Squat", [[102.5, 5]])])];
  const g6 = greenRunFor({ kind: "current" }, programs, instead)!;
  const sq6 = compareLifts(g6, blue).both[1];
  eq(missedDates(g6, "Barbell Back Squat", sq6.green, TODAY), [], "done on its day in another session: not missed");
}

// ─── green against blue ──────────────────────────────────────────────────────
{
  const benchG = liftSlots(bench.green, missedDates(green, "Barbell Bench Press", bench.green, TODAY));
  const benchB = liftSlots(bench.blue, missedDates(blue, "Barbell Bench Press", bench.blue, TODAY));
  eq(aheadAtSamePoint(benchG, benchB), { session: 5, diff: 5, by: "weight" }, "5th session: 5 kg ahead");
  eq(aheadAtSamePoint(sqG, sqB), { session: 5, diff: 2.5, by: "weight" }, "5th session, the missed one counted: 107.5 against 105");
  eq(aheadAtSamePoint(sqG.slice(0, 3), sqB), { session: 2, diff: 2.5, by: "weight" }, "green missed its latest: the latest place both did");
  const bw = (reps: number) => ({ point: { ...bench.green[0], topWeight: 0, sets: [{ weight: 0, reps }] } });
  eq(aheadAtSamePoint([bw(10)], [bw(12)]), { session: 1, diff: -2, by: "reps" }, "at bodyweight: by reps, behind");
  // An assisted lift: less help is ahead (utils/assisted.ts).
  const helped = (kg: number) => ({ point: { ...bench.green[0], topWeight: kg, isAssisted: true as const } });
  eq(aheadAtSamePoint([helped(25)], [helped(30)]), { session: 1, diff: 5, by: "weight" }, "assisted: 5 kg less help is 5 kg ahead");
  eq(aheadAtSamePoint([helped(35)], [helped(30)]), { session: 1, diff: -5, by: "weight" }, "assisted: more help is behind");
  near(liftChange([helped(40).point, helped(30).point]) ?? NaN, 25, "assisted: 40 kg to 30 kg of help is a 25% gain");
}
near(liftChange(bench.green), (87.5 / 80 - 1) * 100, "green's bench, first to last");
{
  const same = sharedStrength(lifts.both, "same");
  near(same.green, ((87.5 / 80 - 1) * 100 + (107.5 / 100 - 1) * 100) / 2, "shared lifts, same point: green");
  near(same.blue, ((82.5 / 77.5 - 1) * 100 + (105 / 97.5 - 1) * 100) / 2, "shared lifts, same point: blue at as many sessions");
  const whole = sharedStrength(lifts.both, "whole");
  near(whole.blue, ((87.5 / 77.5 - 1) * 100 + (110 / 97.5 - 1) * 100) / 2, "shared lifts, whole program: blue over all of its own");
}

// ─── runs ────────────────────────────────────────────────────────────────────
{
  // Upper Lower run again: its finished run is kept, and the program starts over.
  const { programs: next } = activateProgram([{ ...PPL, status: "paused", currentWeek: 5 }, UL], "UL", "15 Oct 2026", history);
  const ul = next.find(p => p.id === "UL")!;
  eq(ul.runs?.length, 1, "making a finished program active again keeps its run");
  eq(ul.runs?.[0] && { start: ul.runs[0].startDate, status: ul.runs[0].status, end: ul.runs[0].endDate, week: ul.runs[0].currentWeek },
    { start: "01 Jun 2026", status: "completed", end: "2026-07-26", week: 8 }, "the run as it ended");
  eq([ul.status, ul.startDate, ul.completedDate, ul.currentWeek], ["active", "15 Oct 2026", undefined, 1], "the program starts over");
  const views = programRunViews(ul, history);
  eq(views.map(v => [v.ref.run, v.number, v.sessions.length, v.finished]), [[0, 1, 14, true], ["latest", 2, 0, false]],
    "two runs, numbered, each with its own sessions");
  // Named as My Programs names them (timeThrough): the first time by its
  // name, from the second which time through it is. "1st run" here read
  // beside "2nd time" there (bug testing, 2026-12-23).
  const ulTimes = runTimes(next, history, null);
  eq([runName(views[0], ulTimes), runName(views[1], ulTimes)], ["Upper Lower", "Upper Lower, 2nd time"],
    "run again: its first time by its name, the run on the go its 2nd time");
  eq(ulTimes.of(views[1]), timeThrough(ul, next, null), "the run on the go is the time through My Programs says it is");
  eq(compareCandidates(next, history, views[1].ref).map(c => runName(c, ulTimes)), ["Upper Lower"],
    "a program's own earlier run can be compared with");
  eq(sameRun(views[0].ref, { programId: "UL", run: 0 }), true, "runs are told apart by their place");
  eq(spanCaption(views[1], views[0], "same", TODAY, ulTimes),
    "First week of the current Upper Lower program, against the first week of its 1st time through",
    "a program against its own earlier run: \"its\", and one week said as one");

  // Run a third time: runs accumulate, oldest first.
  const { programs: third } = activateProgram(
    next.map(p => (p.id === "UL" ? { ...p, status: "completed" as const, completedDate: "10 Dec 2026", currentWeek: 8 } : p)),
    "UL",
    "11 Dec 2026",
    history,
  );
  eq(third.find(p => p.id === "UL")!.runs?.map(r => r.endDate), ["2026-07-26", "2026-12-10"], "every earlier run, oldest first");
  const thirdTimes = runTimes(third, history, null);
  const thirdViews = programRunViews(third.find(p => p.id === "UL")!, history);
  eq(thirdViews.map(v => runName(v, thirdTimes)), ["Upper Lower", "Upper Lower, 2nd time", "Upper Lower, 3rd time"],
    "run a third time: each run by which time through it is");
  eq(spanCaption(thirdViews[2], thirdViews[1], "same", TODAY, thirdTimes).endsWith("of its 2nd time through"), true,
    "against its 2nd time: \"its 2nd time through\"");

  // A shelved run is kept too, ending the day before it starts again; it
  // isn't offered to compare with (only finished ones are).
  const shelved = activateProgram([{ ...PPL, status: "paused", currentWeek: 3, holds: [{ from: "2026-09-25", to: "2026-09-27", shift: 2, offsetShift: 0 }] }], "PPL", "20 Oct 2026", history).programs[0];
  eq(shelved.runs?.[0] && [shelved.runs[0].status, shelved.runs[0].endDate, shelved.runs[0].holds?.length], ["paused", "2026-10-19", 1],
    "a shelved run ends the day before the new one, its holds with it");
  eq(compareCandidates([shelved], history, null).length, 0, "a shelved run isn't offered");

  // A run that came back from a hold: its startDate moved on by the days
  // held, but its sessions from before the hold are still that run's.
  const held: SavedProgram = { ...UL, startDate: "04 Jun 2026", holds: [{ from: "2026-06-10", to: "2026-06-13", shift: 3, offsetShift: 0 }] };
  const reheld = programRunViews(activateProgram([held], "UL", "15 Oct 2026", history).programs[0], history);
  eq(reheld.map(v => v.ref.run), [0, "latest"], "a held run's days before its hold aren't read as an earlier run");
  eq([reheld[0].startYMD, reheld[0].sessions.length], ["2026-06-01", 14], "the run began on its first day, with all its sessions");

  // Never started: nothing to keep.
  const fresh = activateProgram([{ ...UL, status: "created", completedDate: undefined }], "UL", "15 Oct 2026", []).programs[0];
  eq(fresh.runs, undefined, "a program never run keeps no run");
}
{
  // Shelved in its first week (user decision, 2026-11-06): paused like any
  // other week once something's logged in it, its run kept when it's run
  // again, and never offered to compare with, since it didn't finish. It went
  // back to "created", kept no run, and its sessions read as an earlier run,
  // which counts as finished. Dated from the real today, as getCurrentWeek is:
  // begun yesterday, so it's in week 1 even before 3am.
  const startYMD = addDaysYMD(toYMD(new Date()), -1);
  const stored = (ymd: string) => formatStoredDate(fromYMD(ymd)!);
  const wk1: SavedProgram = { ...UL, status: "active", startDate: stored(startYMD), completedDate: undefined, currentWeek: 1 };
  const did = [session("UL", startYMD, "d0", [ex("Barbell Bench Press", [[90, 8]])])];

  eq(deactivateProgram([wk1], "UL", did)[0].status, "paused", "shelved in week 1 with a session in it: paused, as any other week");
  eq(deactivateProgram([wk1], "UL", [])[0].status, "created", "shelved in week 1 before a session: as if it never started");
  eq(activateProgram([wk1, { ...PPL, status: "paused", currentWeek: 5 }], "PPL", stored(startYMD), did).programs[0].status, "paused",
    "in week 1, made inactive by another made active: paused too");

  const later = stored(addDaysYMD(startYMD, 4));
  const again = activateProgram(deactivateProgram([wk1], "UL", did), "UL", later, did).programs[0];
  eq(again.runs?.map(r => r.status), ["paused"], "run again: its week-1 run is kept, shelved");
  eq(programRunViews(again, did).map(v => [v.ref.run, v.finished, v.sessions.length]), [[0, false, 1], ["latest", false, 0]],
    "its session is that run's, not an earlier run's");
  eq(compareCandidates([again], did, null).length, 0, "and it isn't offered to compare with");

  // Shelved in week 1 before this (still "created", its session in it): run
  // again, it's kept as the shelved run it was.
  const before = activateProgram([{ ...wk1, status: "created" }], "UL", later, did).programs[0];
  eq(before.runs?.map(r => r.status), ["paused"], "a week-1 shelve from before: kept as a shelved run when run again");
}
{
  // Run again before runs were kept: its older sessions are one earlier run.
  const rerun: SavedProgram = { ...UL, status: "active", startDate: "05 Oct 2026", completedDate: "26 Jul 2026", currentWeek: 2 };
  const views = programRunViews(rerun, history);
  eq(views.map(v => v.ref.run), ["earlier", "latest"], "the sessions from before its run read as an earlier run");
  // My Programs can't see a run from before runs were kept (timeThrough reads
  // no history), so only here does the run on the go say its 2nd time.
  const rerunTimes = runTimes([rerun], history, null);
  eq([runName(views[0], rerunTimes), runName(views[1], rerunTimes), views[0].sessions.length, views[0].finished],
    ["Upper Lower", "Upper Lower, 2nd time", 14, true], "named by which time through each is, with its sessions");
  eq(missedDates(views[0], "Barbell Back Squat", compareLifts(views[0], views[0]).both[1].blue, TODAY), [],
    "an earlier run has no schedule to miss sessions on");
}

// ─── copies of one program ────────────────────────────────────────────────────
// Joined again on a group's Board, or accepted again: a new copy beside the
// finished one, of one name (utils/programCopies.ts). Compare named both
// "Upper Lower" (bug testing, 2026-12-23): which time through each is now, as
// My Programs says it.
{
  const origin = "tara|ul";
  const first: SavedProgram = { ...UL, shareOrigin: origin };
  const again: SavedProgram = { ...UL, id: "UL2", shareOrigin: origin, status: "active", startDate: "05 Oct 2026", completedDate: undefined, currentWeek: 1 };
  const copies = [first, again];
  const t = runTimes(copies, history, null);
  const firstRun = programRunViews(first, history).find(v => v.ref.run === "latest")!;
  const againRun = programRunViews(again, history).find(v => v.ref.run === "latest")!;
  eq([runName(firstRun, t), runName(againRun, t)], ["Upper Lower", "Upper Lower, 2nd time"], "two copies: the second says its time through");
  eq([t.of(firstRun), t.of(againRun)], [timeThrough(first, copies, null), timeThrough(again, copies, null)], "as My Programs counts them");
  eq(spanCaption(againRun, firstRun, "same", TODAY, t).endsWith("of its 1st time through"), true, "a copy against the one finished: \"its\"");
  // A program of my own and a copy of it, named by whose they are.
  const mine: SavedProgram = { ...UL, id: "mine" };
  const mineAgain: SavedProgram = { ...again, shareOrigin: "me|mine" };
  const mt = runTimes([mine, mineAgain], history, "me");
  eq(runName(programRunViews(mineAgain, history).find(v => v.ref.run === "latest")!, mt), "Upper Lower, 2nd time", "a copy of one of my own");
  eq(runName(programRunViews(mineAgain, history).find(v => v.ref.run === "latest")!, runTimes([mine, mineAgain], history, "someone")),
    "Upper Lower", "...only when it's mine");
  // Only sharing a name, or a duplicate: another program.
  const dup: SavedProgram = { ...again, shareOrigin: undefined };
  const dt = runTimes([UL, dup], history, null);
  eq(runName(programRunViews(dup, history).find(v => v.ref.run === "latest")!, dt), "Upper Lower", "a program of the same name is another program");
}

// ─── the exercise chart's places, one day at a time ──────────────────────────
// (utils/exerciseDaySlots.ts) The Progress page's chart of one exercise on one
// program day: every time the day came round, numbered as its workout cards
// number the session (user decision, 2026-10-22), a miss in its own place.
{
  const SQUAT = "Barbell Back Squat";
  const daySlots = (p: SavedProgram, dayId: string, h: CompletedWorkout[], today = TODAY, all: SavedProgram[] = programs) => exerciseDaySlots({
    exercise: SQUAT,
    points: collectExerciseHistory(h.filter(w => w.programId === p.id && w.dayId === dayId), SQUAT),
    programPoints: collectExerciseHistory(h.filter(w => w.programId === p.id), SQUAT),
    history: h,
    tracks: buildSessionTracks(h, all.map(q => (q.id === p.id ? p : q)), today),
    todayYMD: today,
    planNow: planForDay(p, dayId),
  });
  const read = (slots: ReturnType<typeof daySlots>) => slots.map(s => `${s.number}${s.point ? "" : " missed"}`);

  const legs = daySlots(PPL, "d2", history);
  eq(read(legs), ["1", "2", "3 missed", "4", "5"], "Legs' squat: the 30 Sep it missed keeps its place, the 3rd");
  const cards = buildSessionTracks(history, programs, TODAY);
  eq(legs.every(s => !s.point || cards.numberById[s.point.workoutId] === s.number), true,
    "every session on the chart is the number its card reads");
  eq(read(daySlots(UL, "d1", history)), ["1", "2", "3", "4", "5", "6 missed", "7 missed", "8"],
    "a finished program: two missed in a row are its 6th and 7th, the session after its 8th");

  // Change Workout Day: Legs done on the Monday of the week it missed, ahead of
  // its Wednesday. It's that week's, the 3rd, on the chart as on its card.
  const early = session("PPL", "2026-09-28", "d2", [ex(SQUAT, [[103, 5]])]);
  const withEarly = [...history, early];
  eq(read(daySlots(PPL, "d2", withEarly)), ["1", "2", "3", "4", "5"], "done early in the week it was missing from: the 3rd, nothing missed");
  eq(buildSessionTracks(withEarly, programs, TODAY).numberById[early.id], 3, "and its card says 3rd");

  // Run again: the new run counts from 1, as its cards do.
  const { programs: next } = activateProgram([{ ...PPL, status: "paused", currentWeek: 5 }, UL], "UL", "15 Oct 2026", history);
  const ul = next.find(p => p.id === "UL")!;
  const again = [...history, session("UL", "2026-10-16", "d1", [ex(SQUAT, [[100, 5]])])];
  const both = daySlots(ul, "d1", again, "2026-10-21", next);
  eq(both.map(s => `${s.run}:${s.number}`), ["1:1", "1:2", "1:3", "1:4", "1:5", "1:6", "1:7", "1:8", "2:1"],
    "two runs: the 1st's eight places, then the 2nd's own 1st");
  eq(buildSessionTracks(again, next, "2026-10-21").numberById[again[again.length - 1].id], 1, "which its card calls its 1st session too");

  // Counted, nothing missed, where the schedule can't place them, as their
  // cards are.
  const counted = exerciseDaySlots({
    exercise: SQUAT, points: legs.flatMap(s => (s.point ? [s.point] : [])),
    programPoints: [], history, tracks: buildSessionTracks([], [], TODAY), todayYMD: TODAY, planNow: undefined,
  });
  eq(read(counted), ["1", "2", "3", "4"], "sessions no track holds: counted");
  const rerun: SavedProgram = { ...UL, status: "active", startDate: "05 Oct 2026", completedDate: "26 Jul 2026", currentWeek: 2 };
  eq(read(daySlots(rerun, "d1", history)), ["1", "2", "3", "4", "5", "6"], "from before runs were kept: counted, no schedule to miss on");

  // A run shelved in its first week back when that kept no run (still
  // "created", a session in it): run again, it's kept as the shelved run it
  // was (utils/programLifecycle.ts shelvedStatus), and the chart says what its
  // cards say.
  const odd = [...history, session("UL", "2026-10-06", "d1", [ex(SQUAT, [[100, 5]])])];
  const shelvedEarly = activateProgram([{ ...PPL, status: "paused", currentWeek: 5 }, { ...UL, status: "created", startDate: "05 Oct 2026", completedDate: undefined, currentWeek: 1 }], "UL", "19 Oct 2026", odd).programs;
  const oddUL = shelvedEarly.find(p => p.id === "UL")!;
  const oddTracks = buildSessionTracks(odd, shelvedEarly, "2026-10-21");
  eq(daySlots(oddUL, "d1", odd, "2026-10-21", shelvedEarly).every(s => !s.point || s.number === oddTracks.numberById[s.point.workoutId]), true,
    "a session no kept run holds: the chart's number is its card's");
}

// ─── the chart's layout ──────────────────────────────────────────────────────
{
  const n = Math.max(sqG.length, sqB.length);
  const g = exerciseChartGeometry(n, 390);
  const axis = compareWindowAxis(sqG, sqB, "strength", 0, n - 1)!;
  const values = [...squat.green, ...squat.blue].map(p => p.topWeight);
  eq(values.every(v => v >= axis.min && v <= axis.max), true, "the axis holds both programs' sessions on screen");
  const line = strengthLine(sqG, g);
  eq([line.solid.length / 4, line.dotted.length / 4], [2, 1], "green's squat: solid between sessions, dotted through the one it missed");
  eq(line.dotted[0] === slotX(g, 1) && line.dotted[2] === slotX(g, 3), true,
    "the dotted stretch runs from its 2nd session, through its missed 3rd, to its 4th");
  eq([line.missedXs, line.missedVs], [[slotX(g, 2)], [103.75]],
    "the missed 3rd is an empty circle on the dotted line, where it passes between 102.5 and 105");
  {
    // Missed the 1st and the 4th: an empty circle at each, level with the
    // session beside it, the line dotted out to it, never to nothing.
    const p80 = { point: { ...squat.green[0], topWeight: 80 } };
    const edges = strengthLine([{ missed: "2026-09-02" }, p80, p80, { missed: "2026-09-23" }], exerciseChartGeometry(4, 390));
    const g4 = exerciseChartGeometry(4, 390);
    eq([edges.solid.length / 4, edges.dotted.length / 4], [1, 2], "solid between the two sessions, dotted out to each miss");
    eq([edges.missedXs, edges.missedVs], [[slotX(g4, 0), slotX(g4, 3)], [80, 80]], "an empty circle at the 1st and 4th, level with the sessions beside them");
    eq(edges.dotted.slice(0, 4), [slotX(g4, 0), 80, slotX(g4, 1), 80], "the 1st's dotted line runs from its circle to the 2nd session");
    const lone = strengthLine([{ missed: "2026-09-02" }, p80], exerciseChartGeometry(2, 390));
    eq([lone.solid.length, lone.dotted.length / 4, lone.missedXs.length], [0, 1, 1], "missed the 1st, did the 2nd: a circle, a dotted line, the dot");
  }
  const runs = missedRuns(sqG, sqB, g);
  eq(runs.map(r => [r.side, r.slots, r.label]), [["green", [2], "Missed"], ["blue", [5, 6], "2 missed"]],
    "one word over each run of misses, over its own numbered places");
  eq(runs[1].x, (slotX(g, 5) + slotX(g, 6)) / 2, "a run's word sits over the middle of its places");
  // Sets and Volume: an empty bar in each missed place, as tall as the session before.
  const bars = missedBars(sqB, "volume", 0, g);
  eq(bars.xs, [slotX(g, 5), slotX(g, 6)], "blue's empty bars stand in its 6th and 7th places");
  eq(bars.vs, [squat.blue[4].sessionVolume, squat.blue[4].sessionVolume], "each as tall as its session before");
  eq(missedBarValue(liftSlots(squat.green, ["2026-09-01"]), 0, "volume"), squat.green[0].sessionVolume,
    "one missed before the first stands as tall as the session after it");
  const onlyEmpty = compareWindowAxis(sqG, sqB, "volume", 5, 6);
  eq(onlyEmpty !== null && onlyEmpty.max >= squat.blue[4].sessionVolume, true, "a screen of only empty bars still has an axis to stand them on");
  {
    // The canvas's Hack Squat: green missed its 2nd and 3rd, blue its 3rd, so
    // the 3rd is missed by both and both halves of it are empty.
    const pt = (v: number) => ({ point: { ...squat.green[0], topWeight: v, sessionVolume: v * 24 } });
    const gh: LiftSlot[] = [pt(100), { missed: "2026-09-21" }, { missed: "2026-09-28" }, pt(105), pt(107.5)];
    const bh: LiftSlot[] = [pt(95), pt(100), { missed: "2026-06-15" }, pt(100), pt(102.5)];
    const g5 = exerciseChartGeometry(5, 390);
    eq(missedRuns(gh, bh, g5).map(r => [r.side, r.slots, r.label]), [["green", [1, 2], "2 missed"], ["blue", [2], "Missed"]],
      "both programs' runs, the 3rd in both");
    eq([missedBars(gh, "volume", 0, g5).xs, missedBars(bh, "volume", 0, g5).xs], [[slotX(g5, 1), slotX(g5, 2)], [slotX(g5, 2)]],
      "missed by both: an empty bar in each half of the 3rd");
    eq(missedBars(gh, "volume", 0, g5).vs, [2400, 2400], "green's two, each as tall as its 1st, the session before them");
    eq(aheadAtSamePoint(gh, bh), { session: 5, diff: 5, by: "weight" }, "5th session: 5 kg ahead, the latest place both did");
  }
  const long = exerciseChartGeometry(12, 390);
  const open = compareOpenX(long, 5, 12);
  const win = visibleSlots(long, 12, open);
  eq(win.first <= 4 && win.last >= 5, true, "it opens on green's latest session, with the next slot beside it");
}

// ─── The exercise list: its little charts and its muscles (D, 2026-11-29) ───
{
  // Each line is its change from its first session (2026-12-03), a miss
  // carrying the place before it on, so the line only goes flat through it.
  eq(progressLine([25, null, null, 30, null], false), [
    { slot: 0, pct: 0 }, { slot: 1, pct: 0 }, { slot: 2, pct: 0 }, { slot: 3, pct: 20 }, { slot: 4, pct: 20 },
  ], "logged twice in five: level through the 2nd and 3rd, then 20% up from the 4th out to the 5th");
  eq(progressLine([null, 60, 60, 66, null], false), [
    { slot: 0, pct: 0 }, { slot: 1, pct: 0 }, { slot: 2, pct: 0 }, { slot: 3, pct: 10 }, { slot: 4, pct: 10 },
  ], "missed the 1st: the line still starts at the 1st place, level up to its first session");
  eq(progressLine([40], false), [{ slot: 0, pct: 0 }, { slot: 1, pct: 0 }], "one session: a level line out to the next place, never a dot");
  eq(progressLine([null, null], false), [], "nothing done: no line");
  eq(progressLine([40, 30, 20], true).map(d => d.pct), [0, 25, 50], "assisted: the help coming down climbs, as its change says");
  eq(progressLine([0, 10], true).map(d => d.pct), [0, 0], "assisted from no help at all: nothing to take a % of, level");
  const started = [progressLine([60, 62.5, 65], false), progressLine([100, 105], false)];
  eq(started.map(l => l[0]), [{ slot: 0, pct: 0 }, { slot: 0, pct: 0 }], "40 kg apart at the start: both lines start at the same point");
  {
    const climbing = progressScale(started);
    eq(climbing.lo, 0, "one scale, both climbing: each starts at the foot of its band");
    near(climbing.hi, ((65 - 60) / 60) * 100, "one scale, both climbing: its top the bigger gain");
    const dipped = progressScale([progressLine([60, 54, 66], false), progressLine([100, 105], false)]);
    near(dipped.lo, -10, "a dip below the start: the scale takes it in, both still starting level");
    near(dipped.hi, 10, "a dip below the start: its top the bigger gain");
    eq(progressScale([progressLine([40], false)]), { lo: 0, hi: 1 }, "nothing but level: at the foot, where a climb starts");
  }

  // The change beside a line is what the line draws, where it ends.
  const p = squat.green[0];
  const bw = (reps: number) => ({ ...p, topWeight: 0, topReps: reps, sets: [{ weight: 0, reps }] });
  near(lineChange([bw(8), bw(9), bw(10)], false), 25, "at bodyweight, the best set's reps: 8 to 10 is up 25%");
  eq(lineChange([bw(8)], false), null, "one session at bodyweight: no change to show");
  eq(lineChange(squat.green, true), liftChange(squat.green), "by weight, the top set's change, as before");
  for (const [side, slots, points] of [["green", sqG, squat.green], ["blue", sqB, squat.blue]] as const) {
    const line = progressLine(slots.map(s => (s.point ? lineValue(s.point, true) : null)), false);
    eq(line[0], { slot: 0, pct: 0 }, `squat, ${side}: its line starts at the 1st place, at 0`);
    near(line[line.length - 1].pct, lineChange(points, true) ?? NaN, `squat, ${side}: its line ends at the change beside it`);
  }
  eq(squat.green[0].topWeight !== squat.blue[0].topWeight, true, "the squat's two programs started at different weights");

  const lift = (name: string): CompareLift => ({ key: name, name, green: [], blue: [] });
  const groups = liftsByMuscle([lift("Barbell Back Squat"), lift("Barbell Bench Press"), lift("Mystery Move"), lift("Lat Pulldown"), lift("Romanian Deadlift")], []);
  eq(groups.map(g => [g.label, g.lifts.map(l => l.name)]),
    [["Chest", ["Barbell Bench Press"]], ["Back", ["Lat Pulldown"]], ["Legs", ["Barbell Back Squat", "Romanian Deadlift"]], ["Other", ["Mystery Move"]]],
    "by muscle in the picker's order, Other last, each muscle's exercises in the order given");
  const sized = (...counts: number[]) => counts.map((k, i) => ({ label: `m${i}`, lifts: Array.from({ length: k }, (_, j) => lift(`m${i}-${j}`)) }));
  eq(wholeGroupsShown(sized(2, 2, 2, 4, 2, 1), 6), 3, "whole muscles until six are in (the canvas's Chest, Back, Shoulders), the rest behind Show all");
  eq(wholeGroupsShown(sized(10, 3), 6), 1, "a first muscle of ten shows whole, never split");
  eq(wholeGroupsShown(sized(3, 2), 6), 2, "five in all: every muscle shows, no Show all");
  eq(wholeGroupsShown([], 6), 0, "no exercises: nothing to show");
}

// ─── A program changed a few weeks in (user report, 2026-12-03) ─────────────
// Green: Push Pull Legs from Mon 5 Oct, today Wed 25 Nov. Before its week 4
// (26 Oct) the builder took Bench Press out of Push for Dumbbell Bench Press,
// Triceps Pushdown out and Lateral Raise in, and swapped Pull's Barbell Row
// for a Seated Cable Row. Push was skipped on 12 Oct (before) and 9 Nov
// (after), Pull on 6 Nov (after). Blue: Upper Lower, 1 Jun to 26 Jul, changed
// before 22 Jun (Bench out for Incline Dumbbell Press, Squat for Front Squat),
// Upper skipped 15 Jun and 6 Jul, Lower 30 Jun. A day skipped altogether
// missed what the day had then, never what was taken out before it or put in
// after: every skipped day was a miss of everything the day ever had.
{
  const NOW = "2026-11-25";
  const plan = (...names: string[]): PlannedExercise[] => names.map((name, i) => ({ id: `p${i}`, name }));
  const day = (id: string, ...names: string[]) => names.map((name, i) => ({ id: `${id}${i}`, name, sets: [] }));
  const ppl: SavedProgram = {
    ...PPL, id: "PPL2", startDate: "05 Oct 2026", totalWeeks: 10, currentWeek: 8,
    workouts: {
      "0:Push": day("a", "Dumbbell Bench Press", "Overhead Press", "Dumbbell Lateral Raise"),
      "2:Legs": day("b", "Barbell Back Squat"),
      "4:Pull": day("c", "Seated Cable Row", "Lat Pulldown"),
    },
  } as unknown as SavedProgram;
  const ul: SavedProgram = {
    ...UL, id: "UL2",
    workouts: { "0:Upper": day("d", "Incline Dumbbell Press", "Barbell Row"), "1:Lower": day("e", "Front Squat", "Lying Leg Curl") },
  } as unknown as SavedProgram;
  const lifted = (names: string[], kg: number) => names.map(n => ex(n, [[kg, 8], [kg, 8]]));
  const ran = (programId: string, dayId: string, dates: string[], change: string, before: string[], after: string[]) =>
    dates.map((d, i) => {
      const names = d < change ? before : after;
      return session(programId, d, dayId, lifted(names, 40 + i * 2.5), { plan: plan(...names) });
    });
  const h: CompletedWorkout[] = [
    ...ran("PPL2", "d0", ["2026-10-05", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-16", "2026-11-23"], "2026-10-26",
      ["Barbell Bench Press", "Overhead Press", "Triceps Pushdown"], ["Dumbbell Bench Press", "Overhead Press", "Dumbbell Lateral Raise"]),
    ...ran("PPL2", "d2", ["2026-10-07", "2026-10-14", "2026-10-21", "2026-10-28", "2026-11-04", "2026-11-11", "2026-11-18"], "2026-10-26",
      ["Barbell Back Squat"], ["Barbell Back Squat"]),
    ...ran("PPL2", "d4", ["2026-10-09", "2026-10-16", "2026-10-23", "2026-10-30", "2026-11-13", "2026-11-20"], "2026-10-26",
      ["Barbell Row", "Lat Pulldown"], ["Seated Cable Row", "Lat Pulldown"]),
    ...ran("UL2", "d0", ["2026-06-01", "2026-06-08", "2026-06-22", "2026-06-29", "2026-07-13", "2026-07-20"], "2026-06-22",
      ["Barbell Bench Press", "Barbell Row"], ["Incline Dumbbell Press", "Barbell Row"]),
    ...ran("UL2", "d1", ["2026-06-02", "2026-06-09", "2026-06-16", "2026-06-23", "2026-07-07", "2026-07-14", "2026-07-21"], "2026-06-22",
      ["Barbell Back Squat", "Lying Leg Curl"], ["Front Squat", "Lying Leg Curl"]),
  ];
  const g = programRunViews(ppl, h).find(v => v.ref.run === "latest")!;
  const b = programRunViews(ul, h).find(v => v.ref.run === "latest")!;
  const cmp = compareLifts(g, b);
  const every = [...cmp.both, ...cmp.onlyGreen, ...cmp.onlyBlue];

  // Every exercise logged is there with every session, taken out or not.
  for (const [view, side] of [[g, "green"], [b, "blue"]] as const) {
    const logged = new Map<string, number>();
    for (const w of view.sessions) for (const e of w.exercises) logged.set(exerciseIdentity(e), (logged.get(exerciseIdentity(e)) ?? 0) + 1);
    const shown = new Map(every.filter(l => l[side].length).map(l => [l.key, l[side].length]));
    eq([...shown].sort(), [...logged].sort(), `${side}: every exercise it logged, with every session, taken out since or not`);
  }

  // Each lift's row: S a session, m a miss.
  const row = (side: "green" | "blue", name: string) => {
    const l = every.find(x => x.key === exerciseIdentity({ name }))!;
    const view = side === "green" ? g : b;
    return liftSlots(l[side], missedDates(view, l, l[side], NOW)).map(s => (s.point ? `S${s.point.date.slice(5)}` : `m${s.missed!.slice(5)}`));
  };
  eq(row("green", "Barbell Bench Press"), ["S10-05", "m10-12", "S10-19"], "taken out: missed on the Push skipped while it was in, not the one after");
  eq(row("green", "Triceps Pushdown"), ["S10-05", "m10-12", "S10-19"], "taken out with nothing for it: the same");
  eq(row("green", "Overhead Press"), ["S10-05", "m10-12", "S10-19", "S10-26", "S11-02", "m11-09", "S11-16", "S11-23"],
    "kept through the change: both skipped Pushes missed");
  eq(row("green", "Dumbbell Bench Press"), ["S10-26", "S11-02", "m11-09", "S11-16", "S11-23"],
    "put in: missed on the Push skipped since, not the one before it was in");
  eq(row("green", "Dumbbell Lateral Raise"), ["S10-26", "S11-02", "m11-09", "S11-16", "S11-23"], "put in, new to the day: the same");
  eq(row("green", "Barbell Row"), ["S10-09", "S10-16", "S10-23"], "swapped out: the Pull skipped after isn't its");
  eq(row("green", "Seated Cable Row"), ["S10-30", "m11-06", "S11-13", "S11-20"], "swapped in: the Pull skipped after is");
  // Blue's Upper skipped on 15 Jun sits between its last session with Bench
  // (8 Jun) and its first without (22 Jun): where the change came can't be
  // told, so it's no miss of either.
  eq(row("blue", "Barbell Bench Press"), ["S06-01", "S06-08"], "blue, taken out: the Upper skipped as it changed isn't its, nor the one after");
  eq(row("blue", "Incline Dumbbell Press"), ["S06-22", "S06-29", "m07-06", "S07-13", "S07-20"],
    "blue, put in: only the Upper skipped since, not the one as it changed");
  eq(row("blue", "Barbell Back Squat"), ["S06-02", "S06-09", "S06-16"], "blue, swapped out: the Lower skipped after isn't its");
  eq(row("blue", "Front Squat"), ["S06-23", "m06-30", "S07-07", "S07-14", "S07-21"], "blue, swapped in: the Lower skipped after is");
  eq(row("blue", "Barbell Row"), ["S06-01", "S06-08", "m06-15", "S06-22", "S06-29", "m07-06", "S07-13", "S07-20"],
    "blue, kept: both skipped Uppers missed");

  // The exercise's own chart under its program reads them the same way.
  const tracks = buildSessionTracks(h, [ppl, ul], NOW);
  const chart = (name: string) => exerciseDaySlots({
    exercise: name,
    points: collectExerciseHistory(h.filter(w => w.programId === "PPL2" && w.dayId === "d0"), name),
    programPoints: collectExerciseHistory(h.filter(w => w.programId === "PPL2"), name),
    history: h, tracks, todayYMD: NOW, planNow: planForDay(ppl, "d0"),
  }).map(s => `${s.number}${s.point ? "" : " missed"}`);
  eq(chart("Barbell Bench Press"), ["1", "2 missed", "3"], "the chart, taken out: its 6th, skipped after, isn't missed");
  eq(chart("Dumbbell Bench Press"), ["4", "5", "6 missed", "7", "8"], "the chart, put in: its 2nd, skipped before, isn't missed");

  // The rule alone: a skipped day between two trained days that had it is a
  // miss; where the two differ, the change came between and it isn't; with
  // none trained before, the one after says; past the last, the day now.
  const held = (...pairs: [number, boolean][]) => new Map(pairs);
  eq(plannedWhenSkipped(held([0, true], [2, true]), 1, false), true, "both sides had it: missed");
  eq(plannedWhenSkipped(held([0, true], [2, false]), 1, false), false, "taken out somewhere between: not a miss");
  eq(plannedWhenSkipped(held([0, false], [2, true]), 1, true), false, "put in somewhere between: not a miss");
  eq(plannedWhenSkipped(held([1, true]), 0, false), true, "none trained before: the one after says");
  eq([plannedWhenSkipped(held([0, true]), 3, true), plannedWhenSkipped(held([0, true]), 3, false)], [true, false],
    "past the last: the day as the program has it now");
  eq(plannedWhenSkipped(held(), 0, true), true, "never trained: the day now");
  // A session saved before plans (0046) had what it did; one with a plan,
  // what it planned, an exercise added in the session not among them.
  const legacy = session("PPL2", "2026-10-05", "d0", [ex("Barbell Bench Press", [[80, 8]])]);
  const key = exerciseIdentity({ name: "Barbell Bench Press" });
  eq([plannedThen(legacy, key, true), plannedThen(legacy, key, false)], [true, false], "no plan: what it did");
  eq(plannedThen({ ...legacy, plan: plan("Overhead Press") }, key, true), false, "added in the session, not planned: not the day's");
}

// ─── Its days changed a few weeks in (user request, 2026-12-03) ─────────────
// Push Pull Legs from Mon 5 Oct; on Mon 26 Oct the builder makes Legs a rest
// day and puts Arms on Saturday's (a new day). The cycle it left is kept for
// the days gone by (utils/programCycles.ts): before it, the comparison read
// Arms' exercises as missed on the three Saturdays before Arms existed, and
// At a glance counted three workouts never planned.
{
  const NOW = "2026-11-25";
  const pe = (id: string, name: string) => ({ id, name, sets: [] });
  const before: SavedProgram = {
    id: "C", name: "Push Pull Legs", totalWeeks: 10, currentWeek: 4, status: "active",
    startDate: "05 Oct 2026", trainingDays: 3, cycleDays: 7,
    cyclePattern: ["Push", "Rest", "Pull", "Rest", "Legs", "Rest", "Rest"],
    dayIds: ["c0", "c1", "c2", "c3", "c4", "c5", "c6"],
    workouts: { "0:Push": [pe("a", "Barbell Bench Press")], "2:Pull": [pe("b", "Lat Pulldown")], "4:Legs": [pe("c", "Barbell Back Squat")] },
  } as unknown as SavedProgram;
  const lift = (programId: string, d: string, dayId: string, name: string, i: number) =>
    session(programId, d, dayId, [ex(name, [[40 + i * 2.5, 8]])]);
  const h: CompletedWorkout[] = [
    ...["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]
      .map((d, i) => lift("C", d, "c0", "Barbell Bench Press", i)),
    ...["2026-10-07", "2026-10-14", "2026-10-21", "2026-10-28", "2026-11-04", "2026-11-11", "2026-11-18"]
      .map((d, i) => lift("C", d, "c2", "Lat Pulldown", i)),
    ...["2026-10-09", "2026-10-16", "2026-10-23"].map((d, i) => lift("C", d, "c4", "Barbell Back Squat", i)),
    ...["2026-10-31", "2026-11-07", "2026-11-14", "2026-11-21"].map((d, i) => lift("C", d, "c7", "Hammer Curl", i)),
  ];
  const edited = marksAfterEdit(before, {
    ...before,
    cyclePattern: ["Push", "Rest", "Pull", "Rest", "Rest", "Arms", "Rest"],
    dayIds: ["c0", "c1", "c2", "c3", "c4", "c7", "c6"],
    workouts: { "0:Push": [pe("a", "Barbell Bench Press")], "2:Pull": [pe("b", "Lat Pulldown")], "5:Arms": [pe("d", "Hammer Curl")] },
  } as unknown as SavedProgram, "2026-10-26");
  const g = programRunViews(edited, h).find(v => v.ref.run === "latest")!;
  const b = programRunViews(UL, history).find(v => v.ref.run === "latest")!;
  const lifts = compareLifts(g, b);
  const all = [...lifts.both, ...lifts.onlyGreen];
  const missedOf = (name: string) => {
    const l = all.find(x => x.key === exerciseIdentity({ name }))!;
    return missedDates(g, l, l.green, NOW);
  };
  eq(missedOf("Hammer Curl"), [], "Arms' exercise: no misses on the Saturdays before Arms was there");
  eq(missedOf("Barbell Back Squat"), [], "Legs' exercise: none after Legs was taken out");
  const glance = glanceStats(g, spanDays(g, b, "whole", NOW).green, h, NOW);
  eq([glance.workoutsDone, glance.workoutsPlanned], [22, 22], "At a glance: every workout planned was done, none counted before Arms was there");
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
console.log("✓ program comparison invariants hold");
