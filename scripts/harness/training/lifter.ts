// One simulated person logging months of training on one phone: the programs
// in ./programs.ts in rotation, real sets and weights that go up (and
// sometimes back down), and the mess real logging has in it. Missed days,
// Make Rest Day and Move to Tomorrow, a session finished after midnight, one
// logged days later from the Journal, a machine taken (swap), an exercise
// added, a warm-up or a set fewer, a custom workout, two sessions in a day, a
// session deleted, a holiday with or without pausing first, kg switched to
// lbs, programs finished, shelved and run again. And two in five log a stretch
// of their program in Hevy (user's ask, 2026-11-30: a friend who follows an
// Avenas program but logs there): the app left shut, each day's workout done
// in Hevy, and every few days the app opened and Hevy's whole export imported,
// its workouts added to the program on the go on their suggested days (Your
// Program's Add All to Program).
//
// Every write goes through the app's own functions, or repeats the screen's
// few lines of storage writes with where they come from, as the solo flows do
// (scripts/harness/solo/flows.ts). Beside the phone's storage the lifter keeps
// a LEDGER: what was really done, typed in which unit, and when it really
// finished. The checks (./checks.ts) hold every screen to the ledger.

import { advanceDays, answerPrompts, setClock, takePrompts, type Chooser } from "../solo/env";
import { on, type Phone } from "../app";
import { getJSON, removeKey, setJSON } from "../../../utils/storage";
import {
  PROGRAMS_KEY, WORKOUT_DATES_KEY, WORKOUT_DAY_OVERRIDE_KEY, WORKOUT_HISTORY_KEY,
  getCurrentWeek, normaliseSets,
  type CompletedExercise, type CompletedWorkout, type Exercise, type PlannedExercise, type ProgramSet, type SavedProgram,
} from "../../../constants/programs";
import { planOf } from "../../../utils/exerciseChanges";
import { LB_PER_KG, UNIT_KEY, parseWeightToKg, trimNumber } from "../../../utils/units";
import { MONTH_NAMES, addDaysYMD, formatStoredDate, parseStoredDate, toYMD } from "../../../utils/dates";
import { getEffectiveToday, getWorkoutForDate, resolveWorkoutForDate, sessionShownOn, swapOrigin, type DayOverride } from "../../../utils/workout";
import { joinSuperset, supersetIdsOf } from "../../../utils/supersets";
import { logExercisesFor } from "../../../utils/logWorkout";
import { earliestStart, startOptions, startsLater, storedStart } from "../../../utils/programStart";
import { applyRestDay } from "../../../utils/restDay";
import { pauseProgram, resumeWithPrompt, settleActiveProgram } from "../../../utils/programPause";
import { activateProgram, completeProgram, deactivateProgram, programsAfterPastLog } from "../../../utils/programLifecycle";
import { completeIfFinished, reopenIfUnfinished } from "../../../utils/programFinish";
import { customPick } from "../../../utils/customWorkout";
import { awardProgramAchievement, awardWorkoutAchievements } from "../../../utils/achievementStore";
import { stampSession, timeValFromDate } from "../../../utils/sessionTime";
import { canonicalizeWorkouts, normalizeDayIds, programDays, reorderCycleSlots, workoutKey } from "../../../utils/programDays";
import { marksAfterEdit } from "../../../utils/skippedDates";
import { takesSessionOn } from "../../../utils/programRuns";
import { toCsv } from "../../../utils/csv";
import { planImport, programOffers, readWorkoutCsv, type ExerciseChoice } from "../../../utils/workoutImport";
import { matchExerciseName } from "../../../utils/exerciseMatch";
import { saveImport } from "../../../utils/importStore";
import { autoPauseWasStale } from "../../../utils/programHolds";
import { exerciseKey, sameExercise } from "../../../utils/exerciseNames";
import { EXERCISES } from "../../../constants/exerciseData";
import { readAutoPause } from "../../../utils/syncLocal";
import { CUSTOM_WORKOUT, EXTRA_LIFTS, FULL_BODY, LIFTS, PPL, UPPER_LOWER, startingPrograms, type LiftKind } from "./programs";

/** A workout logged in Hevy: what its export has of it, and the program day it
 *  was (the one Avenas had that day). */
type HevySession = {
  date: string;
  start: Date;
  end: Date;
  /** Its name in Hevy: mostly the day's, sometimes not. */
  title: string;
  dayName: string;
  programId: string;
  dayId: string;
  plan: PlannedExercise[];
  /** As done, each with its place in the program and its superset there;
   *  only the sets Hevy exports (done, with something in them). */
  exercises: LedgerExercise[];
  note: string;
  unit: "kg" | "lb";
};

/** "22 Dec 2025, 08:00": a time as Hevy's export writes it. */
function hevyTime(d: Date): string {
  return `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}, ${hm(d)}`;
}

// ─── The ledger ──────────────────────────────────────────────────────────────

export type LedgerSet = {
  type: "warmup" | "working";
  /** What was typed, in the session's unit. "" = left blank. */
  weight: string;
  reps: string;
  done: boolean;
};

export type LedgerExercise = {
  name: string;
  /** Its place in the program (programExerciseId), absent for one added. */
  place?: string;
  swappedFrom?: string;
  kind: LiftKind;
  sets: LedgerSet[];
  note: string;
  /** The superset it was done in (utils/supersets.ts): the program's, or one
   *  made in the session, kept only where two or more were side by side. */
  superset?: string;
};

export type LedgerSession = {
  id: string;
  /** The training day it was logged on. */
  date: string;
  /** When it really ended, epoch ms. */
  finishedAt: number;
  /** Saved with its times (a Journal log can leave them out, and is then
   *  stamped at midday). */
  timed: boolean;
  durationSeconds: number;
  /** "" = a free workout. */
  programId: string;
  dayId?: string;
  workoutName: string;
  unit: "kg" | "lb";
  exercises: LedgerExercise[];
  sessionNote: string;
  /** Where it was logged: the Workout tab, the Journal, or Hevy and imported
   *  (Import & Export, into the program on the go where it takes it). */
  via: "workout" | "journal" | "import";
  /** The order sessions were saved in. */
  savedSeq: number;
  /** The program day as the session was set up from it, in order: what the
   *  lifter was given before doing anything to it. Absent for a free or custom
   *  workout. */
  plan?: PlannedExercise[];
};

/** One run of a program: from activation to completion or shelving, and
 *  which (`finished`), once it's over. */
export type ProgramRun = { programId: string; startYMD: string; endYMD?: string; finished?: boolean };

/** The day the Workout tab is showing, as resolveWorkoutForDate returns it. */
type Day = { name: string; exercises: Exercise[]; programId?: string; dayId?: string };

/** A session exercise as the Workout tab holds it (withProgramIds, swaps). */
export type SessionCard = {
  name: string;
  programExerciseId?: string;
  swappedFrom?: string;
  kind: LiftKind;
  /** Its set rows by kind, warm-ups first, as it's finished with: what last
   *  time's numbers are lined up with (utils/workout.ts prevHintsForRows). */
  rows: ("warmup" | "working")[];
};

/** What the Workout tab has in front of it just before Complete Workout. */
export type BeforeLog = {
  lifter: Lifter;
  history: CompletedWorkout[];
  programs: SavedProgram[];
  workout: { name: string; programId?: string; dayId?: string };
  cards: SessionCard[];
  isKg: boolean;
  /** Today's plan for the day, as the Workout tab set the session up. */
  plan?: PlannedExercise[];
};

export type AfterSave = {
  lifter: Lifter;
  saved: CompletedWorkout;
  ledger: LedgerSession;
  /** History as it was before this session was saved. */
  prior: CompletedWorkout[];
  /** The programs as the save left them: the day the session was logged
   *  against is read in its own program (prevDayScopeFor). */
  programs: SavedProgram[];
};

const pressStartingWith = (prefix: string): Chooser => (_t, buttons) => buttons.find(b => b.startsWith(prefix)) ?? null;

/** A free workout logged from the Journal: no program, no places. */
function customDay(): Day {
  return {
    name: CUSTOM_WORKOUT.name,
    programId: "",
    exercises: CUSTOM_WORKOUT.exercises.map(name => ({ id: "", name, sets: [1, 2, 3].map(() => ({ type: "working" as const, reps: "12" })) })),
  };
}

type SetKind = "warmup" | "working";

/** What a card with no program exercise is done as: three sets of ten. */
const UNPLANNED: ProgramSet[] = [1, 2, 3].map((): ProgramSet => ({ type: "working", reps: "10" }));

/** `sets` with one of `kind` left out: the first warm-up (the lightest, so the
 *  heavier is the one done) or the last working set (the one − takes). */
function oneShort<T extends { type: SetKind }>(sets: T[], kind: SetKind | null): T[] {
  if (!kind) return sets;
  const at = kind === "warmup" ? sets.findIndex(s => s.type === "warmup") : sets.map(s => s.type).lastIndexOf("working");
  return at < 0 ? sets : sets.filter((_, i) => i !== at);
}

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** A small seeded PRNG, so a failing run can be played again. */
export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Hooks = {
  beforeLog?: (b: BeforeLog) => void;
  afterSave?: (a: AfterSave) => void;
};

export class Lifter {
  readonly phone: Phone;
  readonly seed: number;
  private readonly rand: () => number;
  /** The chances of a set short (shortOf), apart from `rand` so leaving a set
   *  out never changes what else the lifter does. */
  private readonly shortRand: () => number;
  unit: "kg" | "lb" = "kg";
  readonly sessions: LedgerSession[] = [];
  readonly runs: ProgramRun[] = [];
  readonly story: string[] = [];
  /** Holds as they happened: paused from `from`, resumed on `to` (open while
   *  still held). */
  readonly holds: { programId: string; from: string; to?: string }[] = [];
  /** Each day as it stood when the day was over: the program running, and
   *  whether it had a workout planned (a day marked off or held had none). A
   *  past day must read the same on the program page however much later it's
   *  looked at. */
  readonly plans = new Map<string, { programId: string; planned: boolean }>();
  private readonly strength = new Map<string, number>();
  private seq = 0;
  private savedSeq = 0;
  private pendingLogs: { due: string; date: string; day: Day }[] = [];
  private holiday: { from: string; to: string; pauseFirst: boolean } | null = null;
  private readonly unitSwitchDay: number;
  private readonly rotation = [UPPER_LOWER, PPL, FULL_BODY];
  private next = 0;
  private dayIndex = 0;
  /** A stretch of days (by dayIndex, `to` its last) logged in Hevy, and its own
   *  chances, apart from `rand` so whether a lifter has one never changes
   *  what anyone else does. */
  private readonly hevyRand: () => number;
  /** The chances of a card nobody got to, apart like them. */
  private readonly undoneRand: () => number;
  private readonly hevy: { from: number; to: number } | null;
  /** The day (dayIndex) the Hevy file is next imported. */
  private hevyDue = 0;
  /** Everything ever logged in Hevy: its export is all of it, every time. */
  private readonly hevyLog: HevySession[] = [];
  /** What the lifter found wrong as it went (an import that put a workout on
   *  the wrong day): reported with the checks' problems. */
  readonly flags: { code: string; what: string }[] = [];

  constructor(seed: number, readonly hooks: Hooks = {}) {
    this.seed = seed;
    this.rand = rng(seed);
    this.shortRand = rng(seed ^ 0x5e75);
    this.hevyRand = rng(seed ^ 0x4e7f1);
    this.undoneRand = rng(seed ^ 0x0d0e5);
    if (this.hevyRand() < 0.4) {
      const from = 15 + Math.floor(this.hevyRand() * 60);
      this.hevy = { from, to: from + 10 + Math.floor(this.hevyRand() * 25) };
      this.hevyDue = from + 3 + Math.floor(this.hevyRand() * 8);
    } else {
      this.hevy = null;
    }
    this.phone = { uid: `lifter${seed}`, name: `Lifter ${seed}`, store: new Map(), offline: false };
    // A third of lifters switch to lbs for a stretch, somewhere in the run.
    this.unitSwitchDay = this.rand() < 0.35 ? 20 + Math.floor(this.rand() * 80) : -1;
    // Where the rotation starts.
    this.next = Math.floor(this.rand() * this.rotation.length);
  }

  private chance(p: number) { return this.rand() < p; }
  private pick<T>(xs: readonly T[]): T { return xs[Math.floor(this.rand() * xs.length)]; }
  private between(a: number, b: number) { return a + Math.floor(this.rand() * (b - a + 1)); }

  private note(date: string, what: string) {
    const [y, m, d] = date.split("-").map(Number);
    this.story.push(`${SHORT_DAYS[new Date(y, m - 1, d).getDay()]} ${date}: ${what}`);
  }

  /** On this phone. */
  run<T>(fn: () => Promise<T>): Promise<T> { return on(this.phone, fn); }

  // ─── Reading what's stored ─────────────────────────────────────────────────

  readPrograms() { return this.run(() => getJSON<SavedProgram[]>(PROGRAMS_KEY, [])); }
  readHistory() { return this.run(() => getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, [])); }
  readOverride() { return this.run(() => getJSON<DayOverride | null>(WORKOUT_DAY_OVERRIDE_KEY, null)); }

  /** The Workout tab for the day it's on: a session already logged there, or
   *  what it resolves to (loadData). */
  async workoutTab(): Promise<{ today: string; active: SavedProgram | null; programs: SavedProgram[]; completed: CompletedWorkout | null; shows: Day | null }> {
    const programs = await this.readPrograms();
    const history = await this.readHistory();
    const active = programs.find(p => p.status === "active") ?? null;
    const today = getEffectiveToday(active, history);
    const override = await this.readOverride();
    const resolved = active ? resolveWorkoutForDate(active, override, today, programs) : null;
    return {
      today, active, programs,
      completed: sessionShownOn(history, today),
      shows: resolved ? { name: resolved.name, exercises: resolved.exercises, programId: resolved.programId, dayId: resolved.dayId } : null,
    };
  }

  // ─── The start ─────────────────────────────────────────────────────────────

  async start(startYMD: string) {
    const [y, m, d] = startYMD.split("-").map(Number);
    setClock(y, m, d, 9, 0);
    this.phone.store = new Map([
      [UNIT_KEY, "kg"],
      [PROGRAMS_KEY, JSON.stringify(startingPrograms())],
      [WORKOUT_HISTORY_KEY, "[]"],
      [WORKOUT_DATES_KEY, "[]"],
    ]);
    takePrompts();
    answerPrompts(() => null);
    await this.activateNext(startYMD, undefined, true);
  }

  /** Make the next program in the rotation active. `ended` says how the run
   *  going until now ended, when the lifter decided: marked complete, or
   *  shelved; otherwise it's finished if the activation finished it. */
  private async activateNext(today: string, ended?: "completed" | "shelved", first = false) {
    const id = this.rotation[this.next % this.rotation.length];
    this.next += 1;
    const programs = await this.readPrograms();
    const history = await this.readHistory();
    // When it starts (utils/programStart.ts; user request, 2026-11-16): as soon
    // as it can (today, or tomorrow once today's trained), or now and then the
    // coming Monday or the one after, the days until then rest.
    const mondays = startOptions(today, history).filter(o => o.key === "monday" || o.key === "mondayAfter");
    const start = !first && this.chance(0.35) ? this.pick(mondays)?.ymd ?? earliestStart(today, history) : earliestStart(today, history);
    const { programs: updated, finished } = activateProgram(programs, id, formatStoredDate(new Date()), history, storedStart(start));
    await this.run(async () => {
      await setJSON(PROGRAMS_KEY, updated);
      await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      // My Programs awards a program the activation finished (handleActivate).
      if (finished) await awardProgramAchievement(finished.program, finished.week);
    });
    for (const r of this.runs) {
      if (r.endYMD || r.programId === id) continue;
      r.endYMD = today;
      r.finished = ended ? ended === "completed" : finished?.program.id === r.programId;
    }
    this.runs.push({ programId: id, startYMD: start });
    this.note(today, `made ${updated.find(p => p.id === id)!.name} active${start !== today ? `, starting ${start}` : ""}${finished ? ` (${finished.program.name} finished)` : ""}`);
  }

  // ─── A day ─────────────────────────────────────────────────────────────────

  /** Live `date` (the calendar day), from waking to bed, then note how the day
   *  stood when it was over. */
  async day(date: string) {
    await this.live(date);
    const programs = await this.readPrograms();
    const active = programs.find(p => p.status === "active");
    if (active) this.plans.set(date, { programId: active.id, planned: !!getWorkoutForDate(active, date) });
  }

  private async live(date: string) {
    const [y, m, d] = date.split("-").map(Number);
    this.dayIndex += 1;
    if (this.dayIndex === this.unitSwitchDay) await this.switchUnit(date);
    if (this.unitSwitchDay > 0 && this.dayIndex === this.unitSwitchDay + 45) await this.switchUnit(date);

    // A holiday: nothing opened, nothing logged.
    if (!this.holiday && this.dayIndex > 30 && this.chance(0.012)) {
      const length = this.between(7, 12);
      this.holiday = { from: date, to: addDaysYMD(date, length), pauseFirst: this.chance(0.5) };
      this.note(date, `goes on holiday for ${length} days${this.holiday.pauseFirst ? ", pausing the program first" : ""}`);
      if (this.holiday.pauseFirst) {
        setClock(y, m, d, 7, 30);
        // Opened to pause it, the app settles the program first, as every
        // opening does: after days shut (a stretch logged in Hevy) its last
        // day may have gone by, and it's finished, nothing to pause.
        await this.openApp(date);
        const { active, today } = await this.workoutTab();
        // As My Programs offers Pause Program: never on one set to start later
        // (utils/programStart.ts), which has nothing to hold. Held anyway, its
        // resume moved the start on by the whole holiday, and Compare read
        // the run as a day long (found by verify-training-months --deep,
        // 2026-12-23).
        if (active && !active.pausedAt && !startsLater(active, date)) {
          const programs = await this.readPrograms();
          // From the day after, once today's workout is logged (holdStartsOn).
          const paused = pauseProgram(programs, active.id, today, await this.readHistory());
          await this.run(async () => {
            await setJSON(PROGRAMS_KEY, paused);
            await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
          });
          this.holds.push({ programId: active.id, from: paused.find(p => p.id === active.id)?.pausedAt ?? today });
        }
      }
    }
    if (this.holiday && date < this.holiday.to) return;
    const back = this.holiday && date === this.holiday.to;
    if (back) this.holiday = null;

    // Logging in Hevy: the app left shut, the day's workout done there. On an
    // import day it's opened as any morning, the workout still done in Hevy,
    // and Hevy's file imported that evening.
    const inHevy = !!this.hevy && this.dayIndex >= this.hevy.from && this.dayIndex <= this.hevy.to;
    const importing = inHevy && (this.dayIndex >= this.hevyDue || this.dayIndex === this.hevy!.to);
    if (inHevy && !importing) {
      await this.hevyDay(date);
      return;
    }

    // Morning: the app opens.
    setClock(y, m, d, 7, 0);
    await this.openApp(date);
    if (back) await this.resume(date);

    await this.managePrograms(date);

    // The day's training. Held, the Workout tab offers Resume: a few pick it
    // up early, and train that day if it has a workout.
    let tab = await this.workoutTab();
    if (tab.active?.pausedAt && this.chance(0.15)) {
      await this.resume(date);
      tab = await this.workoutTab();
    }
    if (importing) {
      await this.hevyDay(date);
    } else if (tab.active?.pausedAt) {
      // Still held: nothing to train.
    } else if (tab.shows && !tab.completed) {
      await this.programDay(date, tab.shows);
    } else if (!tab.completed && this.chance(0.05)) {
      setClock(y, m, d, this.between(9, 18), this.between(0, 59));
      await this.customWorkout(date, this.chance(0.4));
    }

    // Now and then, a second session the same day: the Workout tab is done for
    // the day once anything's logged, so it goes in from the Journal.
    if (this.sessions.some(s => s.date === date) && this.chance(0.015)) {
      setClock(y, m, d, 20, this.between(0, 50));
      await this.logFromJournal(date, customDay());
    }

    // Logging a missed session from the Journal, days later (one due while
    // away goes in on the way back, after the hold it fell before).
    for (const log of this.pendingLogs.filter(l => l.due <= date)) {
      setClock(y, m, d, 21, this.between(0, 40));
      await this.logFromJournal(log.date, log.day);
    }
    this.pendingLogs = this.pendingLogs.filter(l => l.due > date);

    // Deleting a session from the Journal (workout detail's Delete).
    if (this.sessions.length > 3 && this.chance(0.03)) {
      setClock(y, m, d, 22, 0);
      const recent = [...this.sessions].sort((a, b) => b.finishedAt - a.finishedAt).slice(0, 8);
      await this.deleteSession(date, this.pick(recent).id);
    }

    if (importing) await this.hevyImport(date);
  }

  // ─── Logging in Hevy ───────────────────────────────────────────────────────

  /** A day logged in Hevy: the program's workout for it (the day Avenas has),
   *  done there, or now and then missed. Nothing goes in the app. */
  private async hevyDay(date: string) {
    const programs = await this.readPrograms();
    const active = programs.find(p => p.status === "active");
    if (!active || startsLater(active, date)) return;
    const day = resolveWorkoutForDate(active, null, date);
    if (!day?.dayId) return;
    if (this.hevyRand() < 0.1) {
      this.note(date, `misses ${day.name} (logging in Hevy)`);
      return;
    }
    const [y, m, d] = date.split("-").map(Number);
    const end = new Date(y, m - 1, d, this.between(6, 20), this.between(0, 59));
    const start = new Date(end.getTime() - this.between(45, 95) * 60_000);
    // What Hevy's export has of each card: its sets done with something in
    // them, and the card only when it has one.
    const kept = day.exercises
      .map(e => ({ e, sets: this.setsFor(e.name, e).filter(s => s.done && (Number(s.weight) > 0 || Number(s.reps) > 0)), note: this.exerciseNote(e.name) }))
      .filter(x => x.sets.length > 0);
    const supersets = supersetIdsOf(kept.map(x => x.e));
    const exercises: LedgerExercise[] = kept.map((x, i) => ({
      name: x.e.name, place: x.e.id, kind: LIFTS[x.e.name]?.kind ?? "weighted", sets: x.sets, note: x.note,
      ...(supersets[i] ? { superset: supersets[i] } : {}),
    }));
    if (exercises.length === 0) return;
    this.hevyLog.push({
      date, start, end,
      title: this.hevyRand() < 0.75 ? day.name : "Morning workout",
      dayName: day.name, programId: active.id, dayId: day.dayId, plan: planOf(day.exercises),
      exercises, note: this.hevyRand() < 0.2 ? "good session" : "", unit: this.unit,
    });
    for (const e of day.exercises) this.progress(e.name);
    this.note(date, `logs ${day.name} (${day.dayId}) in Hevy, done ${hm(end)}`);
  }

  /** Hevy's export of everything logged there: a row per set, weights in kg
   *  (as it writes them set to kg), a hold's time under duration_seconds. */
  private hevyCsv(): string {
    const rows: string[][] = [[
      "title", "start_time", "end_time", "description", "exercise_title", "superset_id", "exercise_notes",
      "set_index", "set_type", "weight_kg", "reps", "distance_km", "duration_seconds", "rpe",
    ]];
    for (const h of this.hevyLog) {
      for (const e of h.exercises) {
        const hold = e.kind === "hold";
        e.sets.forEach((s, i) => rows.push([
          h.title, hevyTime(h.start), hevyTime(h.end), h.note, e.name, e.superset ?? "", e.note,
          String(i), s.type === "warmup" ? "warmup" : "normal",
          Number(s.weight) > 0 ? parseWeightToKg(s.weight, h.unit === "kg") : "",
          hold ? "" : s.reps, "", hold ? s.reps : "0", "",
        ]));
      }
    }
    return toCsv(rows);
  }

  /** Import & Export with Hevy's whole export (app/import-export.tsx, then
   *  app/import-review.tsx): its exercises as matched, every day already
   *  logged skipped, and Your Program's Add All to Program. The ledger takes
   *  each workout it added: in the program it was done in, on its day, while
   *  that's the program on the go and the day is in its run; free otherwise. */
  private async hevyImport(date: string) {
    const [y, m, d] = date.split("-").map(Number);
    setClock(y, m, d, 21, 30);
    this.hevyDue = this.dayIndex + 3 + Math.floor(this.hevyRand() * 8);
    if (this.hevyLog.length === 0) return;
    const read = readWorkoutCsv(this.hevyCsv());
    if (!read.ok) {
      this.flags.push({ code: "import/file", what: `${date}: Hevy's export didn't read: ${read.error}` });
      return;
    }
    const history = await this.readHistory();
    const stored = (await this.readPrograms()).find(p => p.status === "active") ?? null;
    // As the review reads it: a hold the app put on as it opened, which the
    // file's workouts show was a mistake, already off (autoPauseWasStale).
    const marker = await this.run(() => readAutoPause());
    const stale = !!stored && autoPauseWasStale(stored, marker, [...history.map(w => w.date), ...read.data.workouts.map(w => w.date)]);
    const active = stored && stale ? { ...stored, pausedAt: undefined } : stored;
    // Each exercise as the review matches it. Hevy's file here names them as
    // the program does: a former name comes in as the exercise's current one
    // (the same exercise, sameExercise), and one the matcher only guesses at
    // (a hidden exercise, offered in no picker) the lifter keeps under its own
    // name, the review's Keep Its Own Name, which is the program's.
    const choices: Record<string, ExerciseChoice> = {};
    for (const w of read.data.workouts) {
      for (const e of w.exercises) {
        const match = matchExerciseName(e.name);
        const same = match.kind !== "none" && sameExercise({ name: e.name }, { name: match.name });
        choices[e.name] = same ? { name: match.name } : null;
        const listed = EXERCISES.find(x => exerciseKey(x.name) === exerciseKey(e.name));
        if (!same && listed && !listed.hidden) {
          this.flags.push({ code: "import/name", what: `${e.name}, in the exercise picker, came in from Hevy as ${match.kind === "none" ? "its own name" : match.name}` });
        }
      }
    }
    // Where each of Hevy's workouts belongs, as it stands before the import
    // (which can end the program, its last session brought in): in the program
    // it was done in, while that's the program on the go and the day is in its
    // run.
    const belongs = (h: HevySession) => {
      const run = [...this.runs].reverse().find(r => r.programId === h.programId);
      return active?.id === h.programId && !!run && !run.endYMD && h.date >= run.startYMD;
    };
    const inProgramBefore = new Map(this.hevyLog.map(h => [h, belongs(h)]));
    const days = Object.fromEntries(programOffers(read.data, history, active).flatMap(o => (o.suggested ? [[o.key, o.suggested]] : [])));
    const plan = planImport(read.data, { weightUnit: "kg", choices, history, ...(active ? { intoProgram: { program: active, days } } : {}) });
    await this.thenEnds(date, () => saveImport(plan, "hevy"));
    // The hold lifted: as if it was never on.
    const now = (await this.readPrograms()).find(p => p.id === stored?.id);
    if (stored?.pausedAt && now && !now.pausedAt) {
      const open = this.holds.findIndex(h => h.programId === stored.id && h.from === stored.pausedAt && !h.to);
      if (open >= 0) this.holds.splice(open, 1);
      if (!stale) this.flags.push({ code: "import/hold", what: `${date}: the import took ${stored.name} off a hold the review didn't say it would` });
      this.note(date, `the import takes ${stored.name} off the hold it put itself on`);
    } else if (stale) {
      this.flags.push({ code: "import/hold", what: `${date}: ${stored!.name} stayed on the hold the import showed was a mistake` });
    }
    const had = new Set(history.map(w => w.id));
    const added = (await this.readHistory()).filter(w => !had.has(w.id)).sort((a, b) => a.completedAt.localeCompare(b.completedAt));
    let intoProgram = 0;
    for (const w of added) {
      const h = this.hevyLog.find(x => x.date === w.date && x.end.getTime() === Date.parse(w.completedAt));
      if (!h) {
        this.flags.push({ code: "import/stray", what: `${date}: the import added ${w.workoutName} on ${w.date}, which isn't in Hevy` });
        continue;
      }
      const inProgram = inProgramBefore.get(h) ?? false;
      if (inProgram) intoProgram += 1;
      if (inProgram && (w.programId !== h.programId || w.dayId !== h.dayId)) {
        this.flags.push({ code: "import/day", what: `${date}: ${h.dayName} of ${h.date} (${h.dayId}) went in ${w.programId || "no program"} on ${w.dayId ?? "no day"}` });
      }
      this.sessions.push({
        id: w.id,
        date: h.date,
        finishedAt: h.end.getTime(),
        timed: true,
        durationSeconds: Math.round((h.end.getTime() - h.start.getTime()) / 1000),
        programId: inProgram ? h.programId : "",
        dayId: inProgram ? h.dayId : undefined,
        workoutName: inProgram ? h.dayName : h.title,
        unit: h.unit,
        exercises: h.exercises.map(e => ({
          ...e,
          place: inProgram ? e.place : undefined,
          superset: e.superset ? `import_${e.superset}` : undefined,
        })),
        sessionNote: h.note,
        via: "import",
        savedSeq: this.savedSeq++,
        ...(inProgram ? { plan: h.plan } : {}),
      });
    }
    this.note(date, `imports Hevy: ${added.length} new, ${intoProgram} into ${active?.name ?? "no program"}`);
  }

  /** The app opening (app/_layout.tsx settleActiveProgram): it completes a
   *  program whose run has finished (its last session done, or its last day
   *  gone by) and holds it by itself after a week with nothing logged. */
  private async openApp(date: string) {
    const opening = await this.readPrograms();
    const before = opening.find(p => p.status === "active");
    await this.run(() => settleActiveProgram());
    await this.noteEnds(date, opening);
    const after = (await this.readPrograms()).find(p => p.status === "active");
    if (after?.pausedAt && !before?.pausedAt) {
      this.holds.push({ programId: after.id, from: after.pausedAt });
      this.note(date, `${after.name} put itself on hold (a week with nothing logged)`);
    }
  }

  private async switchUnit(date: string) {
    this.unit = this.unit === "kg" ? "lb" : "kg";
    await this.run(() => setJSON(UNIT_KEY, this.unit));
    this.note(date, `switches to ${this.unit === "kg" ? "kg" : "lbs"}`);
  }

  private async resume(date: string) {
    const { active } = await this.workoutTab();
    if (!active?.pausedAt) return;
    const choice = this.chance(0.5) ? "Today" : "Carry on";
    const programs = await this.run(async () => {
      answerPrompts(pressStartingWith(choice));
      try { return await resumeWithPrompt(active.id); } finally { answerPrompts(() => null); }
    });
    takePrompts();
    if (programs) {
      // resumeProgram resumes on the calendar day.
      const open = [...this.holds].reverse().find(h => h.programId === active.id && !h.to);
      if (open) open.to = toYMD(new Date());
      this.note(date, `resumes ${active.name} (${choice})`);
    }
  }

  /** The app ending the active program by itself, or picking one back up
   *  when the session that ended it is deleted (utils/programFinish.ts): the
   *  run it was on ends there, or goes on, as the ledger keeps it. `before` is
   *  the programs as they were. */
  private async noteEnds(date: string, before: SavedProgram[]) {
    const after = await this.readPrograms();
    for (const p of after) {
      const was = before.find(b => b.id === p.id);
      if (!was || was.status === p.status) continue;
      const run = [...this.runs].reverse().find(r => r.programId === p.id);
      if (!run) continue;
      if (was.status === "active" && p.status === "completed") {
        const done = parseStoredDate(p.completedDate);
        run.endYMD = done ? toYMD(done) : date;
        run.finished = true;
        this.note(date, `${p.name} finished by itself on ${run.endYMD}`);
      } else if (was.status === "completed" && p.status === "active") {
        run.endYMD = undefined;
        run.finished = undefined;
        this.note(date, `${p.name} picked back up (the session that ended it deleted)`);
      }
    }
  }

  /** Finishing, switching and re-running programs (My Programs). A program
   *  ends by itself (noteEnds); with none active, the next one starts. */
  private async managePrograms(date: string) {
    const programs = await this.readPrograms();
    const active = programs.find(p => p.status === "active") ?? null;
    if (!active) { await this.activateNext(date); return; }
    if (active.pausedAt) return;
    // Waiting for the day it's set to start: nothing to finish or shelve yet.
    if (startsLater(active, date)) return;
    // In its last week, now and then it's ended early to move on: Mark
    // Complete (which is what it's for now), or the next one made active.
    if (getCurrentWeek(active) >= active.totalWeeks && this.chance(0.1)) {
      if (this.chance(0.5)) {
        // Mark Complete, then the next one.
        const { programs: done, weekReached } = completeProgram(programs, active.id, formatStoredDate(new Date()));
        await this.run(async () => {
          await setJSON(PROGRAMS_KEY, done);
          await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
          await awardProgramAchievement(done.find(p => p.id === active.id)!, weekReached);
        });
        this.note(date, `marks ${active.name} complete`);
        await this.activateNext(date, "completed");
        return;
      }
      await this.activateNext(date);
      return;
    }
    // Now and then a program is shelved mid-run for another.
    if (this.chance(0.004)) {
      const history = await this.readHistory();
      await this.run(async () => {
        await setJSON(PROGRAMS_KEY, deactivateProgram(programs, active.id, history));
        await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
      });
      this.note(date, `shelves ${active.name}`);
      await this.activateNext(date, "shelved");
      return;
    }
    // Now and then its days are changed partway (user request, 2026-12-03),
    // which never changes how a day gone by reads (utils/programCycles.ts).
    const week = getCurrentWeek(active);
    if (week >= 2 && week < active.totalWeeks && this.chance(0.008)) await this.changeDays(date, programs, active);
  }

  /** The builder's Update of the program being run (new-program.tsx
   *  doUpdate), changing its days: a rest day made a workout (one of its days'
   *  exercises, under a name of its own), a workout made a rest day, or two
   *  days swapped (the builder's drag, reorderCycleSlots). */
  private async changeDays(date: string, programs: SavedProgram[], active: SavedProgram) {
    const history = await this.readHistory();
    const names = active.cyclePattern;
    const training = names.flatMap((n, i) => (n !== "Rest" ? [i] : []));
    const rests = names.flatMap((n, i) => (n === "Rest" ? [i] : []));
    const dayIds = normalizeDayIds(active.dayIds, names.length);
    const r = this.rand();
    let cycle: { cyclePattern: string[]; dayIds: string[]; workouts: SavedProgram["workouts"] };
    let what: string;
    if (r < 0.4 && rests.length > 0) {
      const at = this.pick(rests)!;
      const from = this.pick(training)!;
      const name = `${names[from]} 2`;
      cycle = {
        cyclePattern: names.map((n, i) => (i === at ? name : n)),
        dayIds: dayIds.map((id, i) => (i === at ? `day_${active.id}_${date}` : id)),
        workouts: { ...active.workouts, [workoutKey(at, name)]: active.workouts[workoutKey(from, names[from])] ?? [] },
      };
      what = `day ${at + 1} a workout, ${name}`;
    } else if (r < 0.7 && training.length > 1) {
      const at = this.pick(training)!;
      cycle = {
        cyclePattern: names.map((n, i) => (i === at ? "Rest" : n)),
        dayIds,
        workouts: Object.fromEntries(Object.entries(active.workouts).filter(([key]) => !key.startsWith(`${at}:`))),
      };
      what = `${names[at]} (day ${at + 1}) a rest day`;
    } else {
      const at = this.between(0, names.length - 2);
      const moved = reorderCycleSlots(at, at + 1, {
        cyclePattern: names, isTrainingDay: names.map(n => n !== "Rest"), dayIds, workouts: active.workouts,
      });
      cycle = { cyclePattern: moved.cyclePattern, dayIds: moved.dayIds, workouts: moved.workouts };
      what = `days ${at + 1} and ${at + 2} swapped`;
    }
    const isTraining = cycle.cyclePattern.map(n => n !== "Rest");
    const edited: SavedProgram = {
      ...active, ...cycle,
      workouts: canonicalizeWorkouts(cycle.workouts, cycle.cyclePattern, isTraining),
      trainingDays: isTraining.filter(Boolean).length,
    };
    const today = getEffectiveToday(active, history);
    await this.run(async () => {
      await setJSON(PROGRAMS_KEY, programs.map(p => (p.id === active.id ? marksAfterEdit(p, edited, today) : p)));
    });
    this.note(date, `changes ${active.name}'s days: ${what}`);
  }

  /** A day the program has a workout on. */
  private async programDay(date: string, day: Day) {
    const [y, m, d] = date.split("-").map(Number);
    const r = this.rand();
    if (r < 0.78) {
      setClock(y, m, d, this.between(6, 20), this.between(0, 59));
      await this.trainToday(date, day);
      // Delete & Redo now and then: the session deleted from the Workout tab
      // and done again from the program.
      if (this.chance(0.02)) {
        const last = this.sessions[this.sessions.length - 1];
        await this.deleteSession(date, last.id);
        const again = await this.workoutTab();
        if (again.shows && !again.completed) await this.trainToday(date, again.shows);
      }
    } else if (r < 0.81) {
      // A late one: finished after midnight, so the app is still on today.
      setClock(y, m, d + 1, 0, this.between(20, 95));
      await this.trainToday(date, day);
    } else if (r < 0.85) {
      this.note(date, `misses ${day.name}`);
    } else if (r < 0.88) {
      setClock(y, m, d, 8, 0);
      await this.markOff(date, "Make Rest Day");
    } else if (r < 0.92) {
      setClock(y, m, d, 8, 0);
      await this.markOff(date, "Move to");
    } else if (r < 0.95) {
      // Trained, but logs it from the Journal a day or two later.
      this.pendingLogs.push({ due: addDaysYMD(date, this.between(1, 3)), date, day });
      this.note(date, `trains ${day.name} without the app`);
    } else if (r < 0.97) {
      setClock(y, m, d, this.between(9, 18), this.between(0, 59));
      await this.customWorkout(date, this.chance(0.5));
    } else {
      // Change Workout Day: another of the program's days today.
      setClock(y, m, d, 9, 0);
      const tab = await this.workoutTab();
      const program = tab.programs.find(p => p.id === (day.programId ?? tab.active?.id));
      const others = program ? programDays(program).filter(x => x.dayId !== day.dayId && x.index >= 0) : [];
      if (!program || others.length === 0) return;
      const pick = this.pick(others);
      await this.run(() => setJSON(WORKOUT_DAY_OVERRIDE_KEY, { date: tab.today, workoutName: pick.label, programId: program.id, dayId: pick.dayId }));
      const changed = await this.workoutTab();
      if (!changed.shows) return;
      this.note(date, `changes today to ${changed.shows.name} (${changed.shows.dayId})`);
      setClock(y, m, d, this.between(10, 19), this.between(0, 59));
      await this.trainToday(date, changed.shows);
    }
  }

  private async markOff(date: string, button: string) {
    const { active, today } = await this.workoutTab();
    if (!active) return;
    const outcome = await this.run(async () => {
      answerPrompts(pressStartingWith(button));
      try { return await applyRestDay(active.id, today, "ask"); } finally { answerPrompts(() => null); }
    });
    takePrompts();
    this.note(date, `${button === "Move to" ? "moves" : "rests"} ${today}${outcome ? ` (${outcome})` : " (nothing)"}`);
  }

  // ─── Sets ──────────────────────────────────────────────────────────────────

  /** A weight as the lifter types it: the nearest plate step in their unit. */
  private typed(kg: number, name: string): string {
    const lift = LIFTS[name];
    if (this.unit === "kg") {
      const step = lift.roundKg ?? 2.5;
      return trimNumber(Math.max(step, Math.round(kg / step) * step), 2);
    }
    const step = lift.roundLb ?? 5;
    return trimNumber(Math.max(step, Math.round((kg * LB_PER_KG) / step) * step), 1);
  }

  private workingKg(name: string): number {
    const lift = LIFTS[name];
    const kg = this.strength.get(name) ?? lift.startKg ?? 0;
    this.strength.set(name, kg);
    return kg;
  }

  /** After a session: weights mostly creep up, and now and then come down. */
  private progress(name: string) {
    const lift = LIFTS[name];
    if (lift.kind !== "weighted") return;
    const kg = this.workingKg(name);
    if (this.chance(0.04)) this.strength.set(name, kg * 0.9);
    else if (this.chance(0.4)) this.strength.set(name, kg + (lift.stepKg ?? 2.5));
  }

  /** Now and then a card is done a set short: a warm-up fewer (− takes the
   *  last set, then a warm-up is turned into a working set) or a working set
   *  fewer (−), which last time's numbers have to line up with
   *  (prevHintsForRows). Decided from chances of its own, so each lifter's
   *  story is the one it was before sets were left out. */
  private shortOf(template: Exercise | null): SetKind | null {
    const kinds = (template ? normaliseSets(template) : UNPLANNED).map(s => s.type);
    const warmups = kinds.filter(k => k === "warmup").length;
    if (warmups > 0 && this.shortRand() < 0.06) return "warmup";
    if (kinds.length - warmups > 1 && this.shortRand() < 0.05) return "working";
    return null;
  }

  /** The sets the lifter logs for one card. */
  private setsFor(name: string, template: Exercise | null): LedgerSet[] {
    const lift = LIFTS[name];
    const shape = template ? normaliseSets(template) : UNPLANNED;
    const work = this.workingKg(name);
    let warmupN = 0;
    const warmups = shape.filter(s => s.type === "warmup").length;
    return shape.map((s): LedgerSet => {
      const target = Number(s.reps ?? "10") || 10;
      if (s.type === "warmup") {
        warmupN += 1;
        const share = 0.4 + (0.4 * warmupN) / Math.max(1, warmups);
        return {
          type: "warmup",
          weight: lift.kind === "weighted" ? this.typed(work * share, name) : "",
          reps: String(Math.max(3, target)),
          done: true,
        };
      }
      // Working sets: mostly as planned, sometimes a rep or two short, now and
      // then one left unticked (a skipped set) or ticked with no reps typed.
      let weight = "";
      if (lift.kind === "weighted") weight = this.typed(work, name);
      else if (lift.kind === "bodyweight" && this.dayIndex > 40 && this.chance(0.25)) weight = this.typed(10, "Barbell Curl");
      const reps = lift.kind === "hold"
        ? String(this.between(40, 90))
        : String(Math.max(1, target - (this.chance(0.15) ? this.between(1, 2) : 0)));
      if (this.chance(0.03)) return { type: "working", weight: this.chance(0.5) ? weight : "", reps: this.chance(0.5) ? reps : "", done: false };
      if (this.chance(0.01) && weight) return { type: "working", weight, reps: "", done: true };
      return { type: "working", weight, reps, done: true };
    });
  }

  /** Now and then a note on the exercise, naming it: one that turns up on
   *  another exercise gives itself away (user report, 2026-12-21). */
  private exerciseNote(name: string): string {
    return this.chance(0.12) ? `${name}: ${this.pick(["felt strong", "grip went", "shoulder a bit tight", "slow on the last set", "machine taken, did it after"])}` : "";
  }

  // ─── Logging ───────────────────────────────────────────────────────────────

  /** The Workout tab: today's workout, done and completed now (the clock). */
  private async trainToday(date: string, day: Day) {
    // withProgramIds, then swaps (the Change chip) and an add or two.
    const cards: (Omit<SessionCard, "rows"> & { template: Exercise | null; supersetId?: string })[] = day.exercises.map(e => ({
      name: e.name, programExerciseId: e.id, kind: LIFTS[e.name]?.kind ?? "weighted", template: e,
      ...(e.supersetId ? { supersetId: e.supersetId } : {}),
    }));
    for (const c of cards) {
      const swapFor = LIFTS[c.name]?.swapFor;
      if (swapFor && this.chance(0.05)) {
        c.swappedFrom = swapOrigin({ name: c.name }, { name: swapFor }).swappedFrom;
        c.name = swapFor;
        c.kind = LIFTS[swapFor].kind;
      }
    }
    if (this.chance(0.04)) {
      const extra = this.pick(EXTRA_LIFTS.filter(n => !cards.some(c => c.name === n)));
      if (extra) cards.push({ name: extra, kind: LIFTS[extra].kind, template: null });
    }
    // A card removed and added back from the picker (Remove, then Add
    // Exercise): the same lift, done at the end without its place in the
    // program, with an added card's rows. It's still the lift's last time
    // (user report, 2026-11-12: next week's Previous read the week before's
    // numbers from its place).
    // What the day's note says it did to the session, besides swaps.
    const reordered: string[] = [];
    const plain = cards.filter(c => c.programExerciseId && !c.swappedFrom);
    if (plain.length > 1 && this.chance(0.04)) {
      const back = this.pick(plain);
      if (back) {
        cards.splice(cards.indexOf(back), 1);
        cards.push({ name: back.name, kind: back.kind, template: null });
        reordered.push(`removed ${back.name} and added it back`);
      }
    }
    // A machine taken: one exercise done first (Move exercise). Or one left
    // out (Remove). What the Journal's "Planned 2nd" and "Skipped" are about.
    if (cards.length > 2 && this.chance(0.05)) {
      const [moved] = cards.splice(this.between(1, cards.length - 1), 1);
      cards.unshift(moved);
      reordered.push(`did ${moved.name} first`);
    }
    if (cards.length > 2 && this.chance(0.03)) {
      const [left] = cards.splice(this.between(1, cards.length - 1), 1);
      reordered.push(`skipped ${left.name}`);
    }
    // Superset With on the Workout tab (utils/supersets.ts; user request,
    // 2026-11-15): now and then two done in rounds that the plan has apart,
    // for the session alone. One a place further down comes up beside the
    // first ("Planned 4th" on the Journal); one in a superset already
    // makes it a giant set. The moves and the skip above go as the reorder
    // sheet's would (a superset member moved away leaves it), which the save
    // keeps only where two or more are still side by side.
    if (cards.length > 2 && this.chance(0.06)) {
      const at = this.between(0, cards.length - 2);
      const pick = Math.min(cards.length - 1, at + this.between(1, 2));
      const names = [cards[at].name, cards[pick].name];
      cards.splice(0, cards.length, ...joinSuperset(cards, at, pick, () => `ss_live_${this.seq}`));
      reordered.push(`supersetted ${names[0]} with ${names[1]}`);
    }
    const supersets = supersetIdsOf(cards);
    // A set short on a card now and then (shortOf).
    const shorts = cards.map(c => this.shortOf(c.template));
    // A card nobody got to, now and then ("Finish Anyway"): saved as it stood,
    // every set empty, so it's no last time for next week's card (found with
    // the notes, 2026-12-21). It keeps its note, when it has one.
    const left = cards.length > 1 && this.undoneRand() < 0.12 ? Math.floor(this.undoneRand() * cards.length) : -1;
    const asFound = (sets: LedgerSet[]) => sets.map((s): LedgerSet => ({ type: s.type, weight: "", reps: "", done: false }));
    // The plan as the Workout tab set the session up: the day's exercises, in
    // the program's order (workout.tsx `planOf`, saved as CompletedWorkout.plan).
    const plan = day.dayId ? planOf(day.exercises) : undefined;
    const tab = await this.workoutTab();
    const history = await this.readHistory();
    this.hooks.beforeLog?.({
      lifter: this,
      history,
      programs: tab.programs,
      workout: { name: day.name, programId: day.programId, dayId: day.dayId },
      cards: cards.map(({ template, ...c }, i) => {
        // The card's rows as it's finished with, warm-ups first as the tab lays them out.
        const kinds = oneShort(template ? normaliseSets(template) : UNPLANNED, shorts[i]).map(s => s.type);
        return { ...c, rows: [...kinds.filter(k => k === "warmup"), ...kinds.filter(k => k !== "warmup")] };
      }),
      isKg: this.unit === "kg",
      plan,
    });

    const exercises: LedgerExercise[] = cards.map((c, i) => {
      const sets = oneShort(this.setsFor(c.name, c.template), shorts[i]);
      return {
        name: c.name,
        place: c.programExerciseId,
        swappedFrom: c.swappedFrom,
        kind: c.kind,
        sets: i === left ? asFound(sets) : sets,
        note: this.exerciseNote(c.name),
        ...(supersets[i] ? { superset: supersets[i] } : {}),
      };
    });
    const finish = new Date();
    const minutes = this.between(45, 95);
    await this.save({
      via: "workout",
      // The day the tab is on, as Complete Workout stamps it (buildCompletedWorkout).
      date: tab.today,
      finish,
      start: new Date(finish.getTime() - minutes * 60_000),
      workoutName: day.name,
      programId: day.programId ?? "",
      dayId: day.dayId,
      exercises,
      sessionNote: this.chance(0.2) ? this.pick(["good session", "tired today", "gym was packed"]) : "",
      plan,
    });
    // finalizeComplete: the program's last session ends it.
    await this.thenEnds(date, () => completeIfFinished());
    for (const c of cards) if (!c.swappedFrom) this.progress(c.name);
    const fewer = cards.flatMap((c, i) => (shorts[i] ? [`${c.name} a ${shorts[i] === "warmup" ? "warm-up" : "working set"} short`] : []));
    this.note(date, `logs ${day.name}${day.dayId ? ` (${day.dayId})` : ""} on ${tab.today}, done ${hm(finish)}${cards.some(c => c.swappedFrom) ? `, swapped ${cards.filter(c => c.swappedFrom).map(c => `${c.swappedFrom}→${c.name}`).join(", ")}` : ""}${reordered.length ? `, ${reordered.join(", ")}` : ""}${fewer.length ? `, ${fewer.join(", ")}` : ""}${left >= 0 ? `, left ${cards[left].name} undone` : ""}`);
  }

  /** The Workout tab's custom workout: named, exercises picked, maybe added
   *  to the program (confirmCustomWorkout → Finish). */
  private async customWorkout(date: string, addToProgram: boolean) {
    const tab = await this.workoutTab();
    if (tab.completed) return;
    const active = tab.active && !tab.active.pausedAt ? tab.active : null;
    // Add to the program is offered only once it's started (takesSessionOn).
    const add = addToProgram && !!active && takesSessionOn(active, tab.today);
    const name = CUSTOM_WORKOUT.name;
    await this.run(() => setJSON(WORKOUT_DAY_OVERRIDE_KEY, customPick(tab.today, name)));
    const exercises: LedgerExercise[] = CUSTOM_WORKOUT.exercises.map(n => ({
      name: n, kind: LIFTS[n].kind, sets: this.setsFor(n, null), note: this.exerciseNote(n),
    }));
    const finish = new Date();
    await this.save({
      via: "workout",
      date: tab.today,
      finish,
      start: new Date(finish.getTime() - this.between(30, 60) * 60_000),
      workoutName: name,
      programId: add ? active!.id : "",
      exercises,
      sessionNote: "",
    });
    await this.run(async () => {
      if (add) {
        const programs = await getJSON<SavedProgram[]>(PROGRAMS_KEY, []);
        await setJSON(PROGRAMS_KEY, programs.map(p => (p.id === active!.id && !(p.extraWorkouts ?? []).includes(name)
          ? { ...p, extraWorkouts: [...(p.extraWorkouts ?? []), name] } : p)));
      }
      await removeKey(WORKOUT_DAY_OVERRIDE_KEY);
    });
    // finalizeComplete: after it's made the program's own, whether it ended it.
    await this.thenEnds(date, () => completeIfFinished());
    for (const n of CUSTOM_WORKOUT.exercises) this.progress(n);
    this.note(date, `logs a custom "${name}" on ${tab.today}${add ? ", added to the program" : ""}`);
  }

  /** log-workout.tsx's save of a session on a past date (doSave). */
  private async logFromJournal(date: string, day: Day) {
    const withTime = this.chance(0.7);
    // Some late: finished in the small hours after the day, the session
    // counted as that day's (logging an earlier day: one logged the same
    // evening hasn't finished yet).
    const late = date < toYMD(new Date()) && this.chance(0.15);
    const [y, m, d] = date.split("-").map(Number);
    const end = late
      ? new Date(y, m - 1, d + 1, this.between(0, 2), this.between(0, 59))
      : new Date(y, m - 1, d, this.between(7, 19), this.between(0, 59));
    // The day as the page opens it, its supersets with it (utils/logWorkout.ts),
    // and now and then Superset With on a card, for the log alone (user
    // request, 2026-11-15): one a place or two further down brought up beside
    // it, as on the Workout tab.
    let k = 0;
    let cards = logExercisesFor(day.exercises, () => `lex_${k++}`);
    const fromDay = new Map(cards.map((c, i) => [c.id, day.exercises[i]]));
    let supersetted = "";
    if (cards.length > 2 && this.chance(0.06)) {
      const at = this.between(0, cards.length - 2);
      const pick = Math.min(cards.length - 1, at + this.between(1, 2));
      supersetted = `, ${cards[at].name} supersetted with ${cards[pick].name}`;
      cards = joinSuperset(cards, at, pick, () => `ss_log_${this.seq}`);
    }
    const supersets = supersetIdsOf(cards);
    const exercises: LedgerExercise[] = cards.map((c, i) => {
      const e = fromDay.get(c.id)!;
      return {
        name: e.name, place: e.id || undefined, kind: LIFTS[e.name]?.kind ?? "weighted",
        sets: this.setsFor(e.name, e), note: this.exerciseNote(e.name),
        ...(supersets[i] ? { superset: supersets[i] } : {}),
      };
    });
    await this.save({
      via: "journal",
      date,
      finish: withTime ? end : new Date(`${date}T12:00:00`),
      start: withTime ? new Date(end.getTime() - this.between(45, 90) * 60_000) : null,
      workoutName: day.name,
      programId: day.programId ?? "",
      dayId: day.dayId,
      exercises,
      sessionNote: "",
      // log-workout reads the plan off the program as it saves (planForDay).
      plan: day.dayId ? planOf(day.exercises) : undefined,
    });
    // doSave: a program's last session, logged after the fact, ends it.
    if (day.programId) await this.thenEnds(toYMD(new Date()), () => completeIfFinished());
    for (const e of day.exercises) this.progress(e.name);
    this.note(toYMD(new Date()), `logs ${day.name} for ${date} from the Journal${withTime ? `, done ${hm(end)}${late ? " that night" : ""}` : " (no time)"}${supersetted}`);
  }

  /** Writes a finished session the way its screen does, and the ledger. */
  private async save(s: {
    via: "workout" | "journal";
    date: string;
    finish: Date;
    /** Null: a Journal log with no time set. */
    start: Date | null;
    workoutName: string;
    programId: string;
    dayId?: string;
    exercises: LedgerExercise[];
    sessionNote: string;
    plan?: PlannedExercise[];
  }) {
    const isKg = this.unit === "kg";
    const exercises: CompletedExercise[] = s.exercises.map(e => ({
      name: e.name,
      sets: e.sets.map(x => ({ type: x.type, weight: parseWeightToKg(x.weight, isKg), reps: x.reps, done: x.done })),
      notes: e.note,
      ...(e.swappedFrom ? { swappedFrom: e.swappedFrom } : {}),
      ...(e.place ? { programExerciseId: e.place } : {}),
      // The Hold switch, on for a hold the program marks (both screens start
      // it from the program exercise's isIsometric).
      ...(e.kind === "hold" ? { isIsometric: true as const } : {}),
      // As completedExercises saves it: only a real superset.
      ...(e.superset ? { supersetId: e.superset } : {}),
    }));
    let completedAt: string;
    let durationSeconds: number;
    if (s.via === "workout") {
      // Complete Workout's sheet: the times as minute wheels, read against
      // the start as it was stamped (workout.tsx onConfirm).
      ({ completedAt, durationSeconds } = stampSession(s.date, timeValFromDate(s.start!), timeValFromDate(s.finish), s.start));
    } else if (s.start) {
      // The Journal's log: the times picked, no stamp to go by (log-workout.tsx).
      ({ completedAt, durationSeconds } = stampSession(s.date, timeValFromDate(s.start), timeValFromDate(s.finish)));
    } else {
      completedAt = new Date(`${s.date}T12:00:00`).toISOString();
      durationSeconds = 0;
    }
    const completed: CompletedWorkout = {
      id: `workout_${Date.now()}_${this.seq++}`,
      date: s.date,
      completedAt,
      workoutName: s.workoutName,
      programId: s.programId,
      dayId: s.dayId,
      ...(s.plan ? { plan: s.plan } : {}),
      durationSeconds,
      sessionNotes: s.sessionNote.trim() ? s.sessionNote : undefined,
      exercises,
    };
    const prior = await this.readHistory();
    await this.run(async () => {
      // Both screens' save (saveSessionToHistory, persistCompletedWorkout's
      // and doSave's alike): dates, then history, then the awards.
      const dates = await getJSON<string[]>(WORKOUT_DATES_KEY, []);
      if (!dates.includes(completed.date)) await setJSON(WORKOUT_DATES_KEY, [...dates, completed.date]);
      await setJSON(WORKOUT_HISTORY_KEY, [completed, ...prior]);
      await awardWorkoutAchievements(completed, prior, isKg);
      if (s.via === "journal") {
        if (s.programId) {
          const programs = await getJSON<SavedProgram[]>(PROGRAMS_KEY, []);
          const after = programsAfterPastLog(programs, {
            owningProgramId: s.programId, programId: s.dayId ? s.programId : undefined, date: s.date, workoutName: s.workoutName,
          });
          if (after.changed) await setJSON(PROGRAMS_KEY, after.programs);
        }
      }
    });
    const ledger: LedgerSession = {
      id: completed.id,
      date: s.date,
      finishedAt: s.finish.getTime(),
      timed: s.start !== null,
      durationSeconds,
      programId: s.programId,
      dayId: s.dayId,
      workoutName: s.workoutName,
      unit: this.unit,
      exercises: s.exercises,
      sessionNote: s.sessionNote,
      via: s.via,
      savedSeq: this.savedSeq++,
      ...(s.plan ? { plan: s.plan } : {}),
    };
    this.sessions.push(ledger);
    const programs = await this.readPrograms();
    this.hooks.afterSave?.({ lifter: this, saved: completed, ledger, prior, programs });
  }

  /** workout-detail's Delete (or the Workout tab's Delete & Redo); and the
   *  program the session ended, picked back up while its last day hasn't gone
   *  by (reopenIfUnfinished). */
  private async deleteSession(date: string, id: string) {
    const target = this.sessions.find(s => s.id === id);
    if (!target) return;
    await this.thenEnds(date, async () => {
      const history = await getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []);
      const deleted = history.find(w => w.id === id);
      const updated = history.filter(w => w.id !== id);
      await setJSON(WORKOUT_HISTORY_KEY, updated);
      if (!updated.some(w => w.date === target.date)) {
        const dates = await getJSON<string[]>(WORKOUT_DATES_KEY, []);
        await setJSON(WORKOUT_DATES_KEY, dates.filter(d => d !== target.date));
      }
      if (deleted) await reopenIfUnfinished(deleted);
    });
    this.sessions.splice(this.sessions.indexOf(target), 1);
    this.note(date, `deletes ${target.workoutName} of ${target.date}`);
  }

  /** An app write that can end the program, or pick it back up: run on this
   *  phone, then the runs as the ledger keeps them (noteEnds). */
  private async thenEnds(date: string, write: () => Promise<unknown>) {
    const before = await this.readPrograms();
    await this.run(write);
    await this.noteEnds(date, before);
  }

  /** The clock to `date` at `hour`, for a check to read the screens then. */
  at(date: string, hour: number, minute = 0) {
    const [y, m, d] = date.split("-").map(Number);
    setClock(y, m, d, hour, minute);
  }

  /** One day on. */
  static nextDay(date: string) { return addDaysYMD(date, 1); }
}

export { advanceDays };
