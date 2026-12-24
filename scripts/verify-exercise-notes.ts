// A note stays with the exercise it was written on (user report, 2026-12-21:
// "today for my 5th exercise it had the note on it for an exercise I swapped
// out last week. I dont think it should do that. Also I believe other things I
// am noting on certain exercises are not always saving or matching up
// correctly"). The pages' own swaps (utils/exerciseSwap.ts), saves and
// last-time lookups (utils/workout.ts), week after week on a program day: on
// the Workout tab, in Log Workout, and with the program changed in the builder
// in between.
//
// Run:  npx tsx scripts/verify-exercise-notes.ts
// Exits non-zero if any assertion fails.

import type { CompletedExercise, CompletedWorkout, Exercise, ProgramSet, SavedProgram } from "../constants/programs";
import { exerciseIdentity, type ExerciseRef } from "../utils/exerciseNames";
import { programNoteOf, rowsForSwap, swapClears, swapInLog, swapInProgram, swapInSession } from "../utils/exerciseSwap";
import { forHistory, inUnit, openExercises, savedEdit } from "../utils/loggedEdit";
import { logExercisesFor, loggedExercises, type LogExercise } from "../utils/logWorkout";
import { cleanSupersets, joinSuperset, moveKeepingSupersets } from "../utils/supersets";
import { completedExercises, type DraftExercise, type DraftExerciseLog, type DraftSet } from "../utils/unfinishedSession";
import { buildPrevNoteLookup, buildPrevSetsLookup, prevDayScopeFor } from "../utils/workout";

/* eslint-disable @typescript-eslint/no-require-imports -- Node built-ins, no @types/node (see ./harness/db.ts) */
const { readFileSync } = require("node:fs") as { readFileSync(file: string, enc: "utf8"): string };
const nodePath = require("node:path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */
declare const __dirname: string;

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

// ─── A program day, and the two pages it's logged on ────────────────────────

const working = (more: Partial<ProgramSet> = {}): ProgramSet => ({ type: "working", ...more });
const FIFTH = "Cable Fly";
const programNote = (name: string) => `The program's note on ${name}`;
/** Push, five exercises, each with the program's own note on it. The 5th ends
 *  with a drop set the program prescribes. */
const PUSH: Exercise[] = ["Barbell Bench Press", "Incline Dumbbell Press", "Lateral Raise", "Triceps Pushdown", FIFTH].map((name, i) => ({
  id: `place${i + 1}`,
  name,
  programNotes: programNote(name),
  restSeconds: 90,
  sets: [{ type: "warmup", reps: "12" }, working({ weightKg: "20", weightUnit: "kg", reps: "10" }), working(i === 4 ? { drop: true, reps: "15" } : { reps: "8" })],
}));
const programOf = (push: Exercise[], pull: Exercise[] = []): SavedProgram => ({
  id: "prog", name: "Push Pull", totalWeeks: 52, currentWeek: 1, status: "active", startDate: "01 Jan 2026",
  trainingDays: 2, cycleDays: 7, cyclePattern: ["Push", "Pull", "Rest", "Rest", "Rest", "Rest", "Rest"],
  dayIds: ["d-push", "d-pull", "r1", "r2", "r3", "r4", "r5"],
  workouts: { "0:Push": push, "1:Pull": pull },
});

let ids = 0;
const nextId = (what: string) => `${what}${++ids}`;
const makeSet = (): DraftSet => ({ weight: "", reps: "", done: false });
const ymd = (day: number) => {
  const d = new Date(Date.UTC(2026, 0, 1 + day));
  return d.toISOString().slice(0, 10);
};

/** A page a session is logged on: its cards, what's done to them, and what it
 *  saves. The two pages keep a session differently, and each is the page's own
 *  functions here. */
type Card = ExerciseRef & { key: string; programExerciseId?: string; swappedFrom?: string; swappedFromId?: string; programNotes?: string };
interface Page {
  cards(): Card[];
  swap(key: string, next: ExerciseRef): void;
  note(key: string, text: string): void;
  lift(key: string, weight: string, reps: string): void;
  add(ex: ExerciseRef): string;
  remove(key: string): void;
  move(from: number, to: number): void;
  superset(at: number, pick: number): void;
  /** What a swap of it would say goes. */
  clears(key: string): string;
  save(): CompletedExercise[];
}

/** The Workout tab (app/(tabs)/workout.tsx: withProgramIds, initLog,
 *  changeExercise, updateExNotes, completedExercises). */
function workoutTab(day: readonly Exercise[]): Page {
  let exercises: DraftExercise[] = day.map(e => ({ ...e, programExerciseId: e.id }));
  const log: Record<string, DraftExerciseLog> = Object.fromEntries(day.map(e => [e.id, {
    warmup: e.sets.filter(s => s.type === "warmup").map(makeSet),
    working: e.sets.filter(s => s.type !== "warmup").map((s): DraftSet => (s.drop ? { ...makeSet(), drop: true } : makeSet())),
    notes: "",
  }]));
  return {
    cards: () => exercises.map(e => ({ ...e, key: e.id })),
    swap: (key, next) => {
      exercises = exercises.map(e => (e.id === key ? swapInSession(e, next) : e));
      log[key] = rowsForSwap(log[key], makeSet);
    },
    note: (key, text) => { log[key] = { ...log[key], notes: text }; },
    lift: (key, weight, reps) => {
      const done = (s: DraftSet): DraftSet => ({ ...s, weight, reps, done: true });
      log[key] = { ...log[key], warmup: log[key].warmup.map(done), working: log[key].working.map(done) };
    },
    add: ex => {
      const id = nextId("session_");
      exercises = [...exercises, { id, name: ex.name, ...(ex.customId ? { customId: ex.customId } : {}), sets: [working(), working()] }];
      log[id] = { warmup: [], working: [makeSet(), makeSet()], notes: "" };
      return id;
    },
    remove: key => { exercises = cleanSupersets(exercises.filter(e => e.id !== key)); delete log[key]; },
    move: (from, to) => { exercises = moveKeepingSupersets(exercises, from, to); },
    superset: (at, pick) => { exercises = joinSuperset(exercises, at, pick); },
    clears: key => swapClears(exercises.find(e => e.id === key)!.name, [...log[key].warmup, ...log[key].working], log[key].notes),
    save: () => completedExercises(exercises, log, true, new Set()),
  };
}

/** Log Workout (app/log-workout.tsx: logExercisesFor, changeExercise,
 *  updateExNotes, loggedExercises). */
function logWorkout(day: readonly Exercise[]): Page {
  let exercises: LogExercise[] = logExercisesFor(day, () => nextId("lex_"));
  const change = (key: string, make: (ex: LogExercise) => LogExercise) => { exercises = exercises.map(e => (e.id === key ? make(e) : e)); };
  return {
    cards: () => exercises.map(e => ({ ...e, key: e.id })),
    swap: (key, next) => change(key, e => swapInLog(e, next)),
    note: (key, text) => change(key, e => ({ ...e, notes: text })),
    lift: (key, weight, reps) => change(key, e => ({ ...e, sets: e.sets.map(s => ({ ...s, weight, reps, done: true })) })),
    add: ex => {
      const id = nextId("lex_");
      exercises = [...exercises, { id, name: ex.name, ...(ex.customId ? { customId: ex.customId } : {}), sets: [{ type: "working", weight: "", reps: "", done: false }], notes: "" }];
      return id;
    },
    remove: key => { exercises = cleanSupersets(exercises.filter(e => e.id !== key)); },
    move: (from, to) => { exercises = moveKeepingSupersets(exercises, from, to); },
    superset: (at, pick) => { exercises = joinSuperset(exercises, at, pick); },
    clears: key => { const e = exercises.find(x => x.id === key)!; return swapClears(e.name, e.sets, e.notes); },
    save: () => loggedExercises(exercises, true),
  };
}

const sessionOn = (day: number, exercises: CompletedExercise[], dayId = "d-push"): CompletedWorkout => ({
  id: nextId("w"), date: ymd(day), completedAt: `${ymd(day)}T18:00:00.000Z`, durationSeconds: 3600,
  workoutName: dayId === "d-push" ? "Push" : "Pull", programId: "prog", dayId, exercises,
});
/** What a page's cards read of last time: the note, and the first straight
 *  set's numbers. */
const lastTime = (page: Page, history: CompletedWorkout[], program: SavedProgram, dayId = "d-push") => {
  const scope = prevDayScopeFor({ name: dayId === "d-push" ? "Push" : "Pull", programId: "prog", dayId }, program);
  const noteOf = buildPrevNoteLookup(history, undefined, scope);
  const setsOf = buildPrevSetsLookup(history, undefined, scope);
  return page.cards().map(c => ({ name: c.name, note: noteOf(c)?.text ?? null, set: setsOf(c)?.working[0] ?? null }));
};
const at = (page: Page, i: number) => page.cards()[i].key;
const PAGES: [string, (day: readonly Exercise[]) => Page][] = [["the Workout tab", workoutTab], ["Log Workout", logWorkout]];

// ─── As reported: the 5th exercise, swapped out last week ───────────────────

for (const [where, open] of PAGES) {
  const program = programOf(PUSH);
  // Week 1: all five done, each noted.
  const week1 = open(PUSH);
  for (const c of week1.cards()) { week1.lift(c.key, "50", "8"); week1.note(c.key, `Week 1: ${c.name}`); }
  const history = [sessionOn(0, week1.save())];
  eq(history[0].exercises.map(e => [e.name, e.notes]), PUSH.map(e => [e.name, `Week 1: ${e.name}`]), `${where}: each note is saved on the exercise it was typed on`);

  // Week 2: the 5th swapped for a Pec Deck, which gets a note of its own.
  const week2 = open(PUSH);
  for (const c of week2.cards()) { week2.lift(c.key, "52.5", "8"); week2.note(c.key, `Week 2: ${c.name}`); }
  week2.swap(at(week2, 4), { name: "Pec Deck" });
  eq(week2.save()[4].notes, "", `${where}: a swap clears the note typed for the old exercise`);
  week2.lift(at(week2, 4), "30", "12");
  week2.note(at(week2, 4), "Seat on 4, handles back one");
  history.unshift(sessionOn(7, week2.save()));

  // Week 3: the program has Cable Fly there again.
  const week3 = open(PUSH);
  eq(lastTime(week3, history, program).map(c => c.note), [...PUSH.slice(0, 4).map(e => `Week 2: ${e.name}`), `Week 1: ${FIFTH}`],
    `${where}: the 5th exercise reads its own last note, never the one written on what was swapped in for it (as reported)`);
  eq(lastTime(week3, history, program)[4].set, "50×8", `${where}: ...from the session its numbers are from`);

  // Swapped again, the Pec Deck has its own, and back, Cable Fly's.
  week3.swap(at(week3, 4), { name: "Pec Deck" });
  eq(lastTime(week3, history, program)[4], { name: "Pec Deck", note: "Seat on 4, handles back one", set: "30×12" }, `${where}: swapped in again, it reads its own note and numbers`);
  week3.swap(at(week3, 4), { name: FIFTH });
  eq(lastTime(week3, history, program)[4], { name: FIFTH, note: `Week 1: ${FIFTH}`, set: "50×8" }, `${where}: swapped back, the original's`);

  // A swap-in left with no note hides nothing.
  const quiet = open(PUSH);
  for (const c of quiet.cards()) quiet.lift(c.key, "52.5", "8");
  quiet.swap(at(quiet, 4), { name: "Pec Deck" });
  quiet.lift(at(quiet, 4), "30", "12");
  eq(lastTime(open(PUSH), [sessionOn(7, quiet.save()), history[1]], program)[4].note, `Week 1: ${FIFTH}`,
    `${where}: a swap-in with no note doesn't hide the original's`);

  // Swapped out for good since: the place is another exercise's now.
  const changed = PUSH.map((e, i) => (i === 4 ? swapInProgram(e, { name: "Dumbbell Fly" }) : e));
  eq(lastTime(open(changed), history, programOf(changed))[4], { name: "Dumbbell Fly", note: null, set: null },
    `${where}: a place given another exercise in the builder passes on no note and no numbers`);

  // An exercise nobody got to ("Finish Anyway"): the week before is its last.
  const short = open(PUSH);
  for (const c of short.cards().slice(0, 4)) short.lift(c.key, "55", "8");
  eq(lastTime(open(PUSH), [sessionOn(7, short.save()), history[1]], program)[4], { name: FIFTH, note: `Week 1: ${FIFTH}`, set: "50×8" },
    `${where}: one left undone last week still reads the week before, note and numbers`);
  short.note(at(short, 4), "Ran out of time");
  eq(lastTime(open(PUSH), [sessionOn(7, short.save()), history[1]], program)[4], { name: FIFTH, note: "Ran out of time", set: "50×8" },
    `${where}: ...and a note written on it says so next time`);
}

// ─── The program's own note ─────────────────────────────────────────────────

for (const [where, open] of PAGES) {
  const page = open(PUSH);
  const shown = () => programNoteOf(page.cards()[4]) ?? null;
  eq(page.cards().map(c => programNoteOf(c) ?? null), PUSH.map(e => programNote(e.name)), `${where}: each card has the program's note on its exercise`);
  page.swap(at(page, 4), { name: "Pec Deck" });
  eq(shown(), null, `${where}: what's swapped in doesn't wear the program's note on what it replaced`);
  page.swap(at(page, 4), { name: "Dumbbell Fly" });
  eq(shown(), null, `${where}: nor does the next one`);
  page.swap(at(page, 4), { name: FIFTH });
  eq(shown(), programNote(FIFTH), `${where}: swapped back, it's there again`);
  page.add({ name: "Barbell Curl" });
  eq(programNoteOf(page.cards()[5]) ?? null, null, `${where}: one added has none`);
}

// ─── What a swap keeps, and what it says goes ───────────────────────────────

for (const [where, open] of PAGES) {
  const page = open(PUSH);
  const key = at(page, 4);
  const rows = () => page.save()[4].sets.map(s => `${s.type === "warmup" ? "W" : s.drop ? "D" : "1"} ${s.weight}x${s.reps}${s.done ? "" : " -"}`);
  eq(page.clears(key), "", `${where}: nothing entered, nothing to say`);
  page.note(key, "  ");
  eq(page.clears(key), "", `${where}: a blank note is nothing`);
  page.note(key, "Left shoulder");
  eq(page.clears(key), `The note on ${FIFTH} will be cleared.`, `${where}: a note alone is said`);
  page.lift(key, "0", "12");
  eq(page.clears(key), `The sets and note you've entered for ${FIFTH} will be cleared.`, `${where}: sets and note`);
  page.note(key, "");
  eq(page.clears(key), `The sets you've entered for ${FIFTH} will be cleared.`, `${where}: sets alone, 0 a weight like any`);
  page.swap(key, { name: "Pec Deck" });
  eq(rows(), ["W x -", "1 x -", "D x -"], `${where}: the swap keeps as many of each kind, the drop set still one, all empty`);
  eq([page.save()[4].swappedFrom, page.save()[4].programExerciseId], [FIFTH, "place5"], `${where}: ...in the same place, saying what it replaced`);
  eq(page.clears(key), "", `${where}: ...and there's nothing left to clear`);
}
// Log Workout's sets keep the program's targets, their placeholders.
{
  const [ex] = logExercisesFor([PUSH[4]], () => "lex");
  eq(swapInLog(ex, { name: "Pec Deck" }).sets.map(s => s.programSet), PUSH[4].sets, "Log Workout: a swap keeps the program's targets");
}

// ─── The builder's swap ─────────────────────────────────────────────────────

{
  const full: Exercise = {
    id: "place5", name: FIFTH, programNotes: programNote(FIFTH), isIsometric: true, restSeconds: 75, supersetId: "ss1",
    sets: [{ type: "warmup", weightKg: "10", reps: "12" }, working({ weightKg: "20", weightUnit: "kg", reps: "8", rpe: 8 }), working({ reps: "8", failure: true }), working({ drop: true })],
  };
  const swapped = swapInProgram(full, { name: "Pec Deck" });
  const { programNotes: _note, ...rest } = full;
  eq(swapped, { ...rest, name: "Pec Deck" }, "the builder: the note goes with its exercise, and everything else stays: place, sets, rest, hold, superset");
  eq("programNotes" in swapped, false, "the builder: ...with nothing of it left in the program");
  eq(full.programNotes, programNote(FIFTH), "the builder: the exercise it was given isn't changed under it");
  eq(swapInProgram(full, { name: "cable fly" }) === full, true, "the builder: picking the same exercise changes nothing");
  eq(swapClears(full.name, [], full.programNotes), `The note on ${FIFTH} will be cleared.`, "the builder: its question says the note goes, and nothing of its sets, which stay");
  eq(swapClears(swapped.name, [], swapped.programNotes), "", "the builder: with no note there's nothing to say");

  // A custom exercise's carried details are its own too.
  const details = { id: "cx1", name: "Landmine Fly", muscles: ["Chest" as const], by: "trainer" };
  const custom: Exercise = { ...full, name: "Landmine Fly", customId: "cx1", customDetails: details };
  eq(swapInProgram(custom, { name: "Pec Deck" }), { ...rest, name: "Pec Deck" }, "the builder: another's id and details go with it");
  eq(swapInSession({ ...custom, programExerciseId: "place5" }, { name: "Pec Deck" }).customDetails, undefined, "the Workout tab: so they do for the day");
  eq(swapInProgram({ ...full, customDetails: details }, { name: "Landmine Fly", customId: "cx1" }).customDetails, details, "the builder: details that are the new exercise's stay");
}

// ─── Weeks of it, at random ─────────────────────────────────────────────────
//
// Every note names the exercise it was written on, so one shown anywhere else
// gives itself away. Two days share lifts, one lift is on a day twice, and two
// custom exercises share a name; exercises are swapped, swapped back, moved,
// removed, added, supersetted, left undone or noted without being done, on
// either page; the program changes under them; and a logged workout's notes are
// corrected in the Journal.

const POOL: ExerciseRef[] = [
  ...["Barbell Bench Press", "Incline Dumbbell Press", "Lateral Raise", "Triceps Pushdown", FIFTH, "Pec Deck", "Dumbbell Fly", "Barbell Curl"].map(name => ({ name })),
  { name: "Landmine Fly", customId: "cx1" },
  { name: "Landmine Fly", customId: "cx2" },
];
const touched = (e: CompletedExercise) => e.sets.some(s => s.done || !!s.weight || !!s.reps) || !!e.notes.trim();
let shownNotes = 0;
let cardsRead = 0;
let atStep = 0;

function months(seed: number) {
  let state = seed;
  // mulberry32
  const rand = () => {
    state = (state + 0x6d2b79f5) | 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const chance = (p: number) => rand() < p;
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
  const problem = (what: string) => { if (failures.length < 12) failures.push(`✗ months, seed ${seed}: ${what}`); else failures.length = Math.max(failures.length, 12); };

  const newPlace = (ex: ExerciseRef): Exercise => ({
    id: nextId("pl"), name: ex.name, ...(ex.customId ? { customId: ex.customId } : {}),
    ...(chance(0.5) ? { programNotes: `program:${exerciseIdentity(ex)}` } : {}),
    sets: [working(), working(chance(0.2) ? { drop: true } : {})],
  });
  const days: Record<string, Exercise[]> = {
    // The first lift twice on Push: a heavy and a back-off.
    "d-push": [POOL[0], POOL[1], POOL[4], POOL[0], pick(POOL)].map(newPlace),
    "d-pull": [POOL[7], POOL[0], POOL[8]].map(newPlace),
  };
  let history: CompletedWorkout[] = [];

  for (let week = 0; week < 24; week++) {
    for (const [offset, dayId] of ["d-push", "d-pull"].entries()) {
      // The builder, now and then.
      if (chance(0.15)) {
        const i = Math.floor(rand() * days[dayId].length);
        days[dayId] = days[dayId].map((e, k) => (k === i ? swapInProgram(e, pick(POOL)) : e));
      }
      if (chance(0.1)) {
        const i = Math.floor(rand() * days[dayId].length);
        days[dayId] = days[dayId].map((e, k) => (k === i ? { ...e, programNotes: `program:${exerciseIdentity(e)}` } : e));
      }
      const day = days[dayId];
      const program = programOf(days["d-push"], days["d-pull"]);
      const page = chance(0.3) ? logWorkout(day) : workoutTab(day);

      // Swaps, moves and the rest, notes and numbers going in among them.
      const typed = new Map<string, string>();
      for (let step = Math.floor(rand() * 9); step > 0; step--) {
        const cards = page.cards();
        if (cards.length === 0) break;
        const card = pick(cards);
        const what = rand();
        if (what < 0.3) {
          const text = `${exerciseIdentity(card)} #${++atStep}`;
          page.note(card.key, text);
          typed.set(card.key, text);
        } else if (what < 0.5) {
          // To anything but itself, and half the time back to what it was.
          const back = card.swappedFrom && chance(0.5) ? { name: card.swappedFrom, customId: card.swappedFromId } : null;
          const next = back ?? pick(POOL);
          if (exerciseIdentity(next) === exerciseIdentity(card)) continue;
          page.swap(card.key, next);
          typed.delete(card.key);
        } else if (what < 0.65) {
          page.move(Math.floor(rand() * cards.length), Math.floor(rand() * cards.length));
        } else if (what < 0.75) {
          page.remove(card.key);
          typed.delete(card.key);
          // Added back at the end, sometimes: the same lift, with no place.
          if (chance(0.6)) page.add(card);
        } else if (what < 0.85) {
          page.add(pick(POOL));
        } else if (cards.length > 1) {
          const i = Math.floor(rand() * (cards.length - 1));
          page.superset(i, i + 1);
        }
      }
      for (const c of page.cards()) if (chance(0.8)) page.lift(c.key, String(20 + week), "8");

      // Every card: the program's note is on its own exercise, and last time's
      // is the one written on that exercise the last time it was done.
      const scope = prevDayScopeFor({ name: dayId === "d-push" ? "Push" : "Pull", programId: "prog", dayId }, program);
      const noteOf = buildPrevNoteLookup(history, undefined, scope);
      for (const card of page.cards()) {
        cardsRead += 1;
        const own = exerciseIdentity(card);
        const of = `week ${week + 1}, ${dayId}, ${card.name}${card.customId ? ` (${card.customId})` : ""}${card.swappedFrom ? ` in for ${card.swappedFrom}` : ""}`;
        const fromProgram = programNoteOf(card);
        if (fromProgram && fromProgram !== `program:${own}`) problem(`${of}: shows the program's note "${fromProgram}"`);
        const shown = noteOf(card)?.text;
        if (shown) shownNotes += 1;
        if (shown && !shown.startsWith(`${own} #`)) problem(`${of}: shows "${shown}", another exercise's note`);
        // Its last time: on this day, its own place first and never the other
        // place holding the same lift; with none on the day, anywhere else.
        const inPlace = !!card.programExerciseId && !card.swappedFrom;
        const others = new Set(day.filter(e => e.id !== card.programExerciseId && exerciseIdentity(e) === own).map(e => e.id));
        const did = (w: CompletedWorkout) => w.exercises.filter(e => exerciseIdentity(e) === own && touched(e));
        let last: CompletedExercise | undefined;
        for (const w of history.filter(x => x.dayId === dayId)) {
          const done = did(w);
          last = inPlace
            ? done.find(e => e.programExerciseId === card.programExerciseId) ?? done.find(e => !others.has(e.programExerciseId ?? ""))
            : done[0];
          if (last) break;
        }
        last ??= history.filter(x => x.dayId !== dayId).map(w => did(w)[0]).find(Boolean);
        if ((shown ?? "") !== (last?.notes ?? "")) problem(`${of}: reads "${shown ?? ""}" where it was last noted "${last?.notes ?? ""}"`);
      }

      // Saved: each note on the exercise it was typed on, none of them lost.
      const cards = page.cards();
      const saved = page.save();
      saved.forEach((e, i) => {
        if (e.notes !== (typed.get(cards[i].key) ?? "")) problem(`week ${week + 1}, ${dayId}, ${e.name}: saved "${e.notes}", typed "${typed.get(cards[i].key) ?? ""}"`);
      });
      if (saved.length > 0) history = [sessionOn(week * 7 + offset, saved, dayId), ...history];

      // The Journal: a note put right on a workout logged before.
      if (history.length > 0 && chance(0.2)) {
        const w = pick(history);
        const opened = openExercises(w.exercises);
        const target = pick(opened);
        const text = chance(0.3) ? "" : `${exerciseIdentity(target)} #${++atStep}`;
        const edited = inUnit(opened, true).map(e => (e.key === target.key ? { ...e, notes: text } : e));
        const after = forHistory(savedEdit(edited, opened, true));
        const wrong = after.findIndex((e, i) => e.notes !== (i === opened.indexOf(target) ? text : w.exercises[i].notes));
        if (wrong >= 0) problem(`week ${week + 1}: a note edited in the Journal landed on, or changed, ${after[wrong].name}`);
        history = history.map(x => (x.id === w.id ? { ...x, exercises: after } : x));
      }
    }
  }
}

const before = failures.length;
const SEEDS = 60;
for (let seed = 1; seed <= SEEDS; seed++) months(seed);
if (failures.length === before) passed += 1;
// The run has to have had something to get wrong.
eq([cardsRead > 10_000, shownNotes > 1_500], [true, true], `months: enough cards read (${cardsRead}) and notes shown (${shownNotes}) to mean something`);

// ─── The pages go through it ────────────────────────────────────────────────

const source = (file: string) => readFileSync(nodePath.join(__dirname, "..", file), "utf8");
for (const file of ["app/(tabs)/workout.tsx", "app/log-workout.tsx"]) {
  const text = source(file);
  eq([/programNoteOf\(/.test(text), /\.programNotes\b/.test(text)], [true, false], `${file}: a card's program note is programNoteOf's, never read off the exercise`);
}
for (const file of ["app/(tabs)/workout.tsx", "app/log-workout.tsx", "app/new-program.tsx"]) {
  const text = source(file);
  eq((text.match(/\bchanging=\{/g) ?? []).length === (text.match(/\bclears=\{/g) ?? []).length, true, `${file}: a swap's question says what goes with the old exercise`);
}

// A note's last word, put right by the keyboard only as it leaves the box: a
// save of what's typed takes the keyboard down first (2026-12-23). Finish's
// times sheet is confirmed after, and reads the session again then
// (asConfirmed); Log Workout's Save and a logged workout's tick wait for it to
// go (hooks/useKeyboardFirst.ts), and Unsaved Changes puts it down as it asks,
// each saving the page as it is by then, through a latest-value ref.
{
  const has = (text: string, ...bits: string[]) => bits.every(b => text.includes(b));
  const before = (text: string, first: string, then: string) => text.indexOf(first) >= 0 && text.indexOf(first) < text.indexOf(then);

  const tab = source("app/(tabs)/workout.tsx");
  const finish = tab.slice(tab.indexOf("const handleFinish = () => {"));
  eq(before(finish, "Keyboard.dismiss();", "checkWeightsThen("), true, "Workout tab: Complete Workout takes the keyboard down before anything is read");
  eq(has(tab, "finalizeComplete({ ...asConfirmed(pendingComplete, buildCompletedWorkout())"), true, "Workout tab: Finish saves the session as it is when its times are confirmed");
  // A custom workout is drawn as it's restored: last time's notes with it.
  const restore = tab.slice(tab.indexOf("setWorkoutInfo(draft.workoutInfo);"), tab.indexOf("setLog(withSetIds(draftLog));"));
  eq(has(restore, "setPrevHistory(history);", "setAllPrograms(programs);"), true, "Workout tab: a restored workout's cards get last time's notes as it's restored");

  const log = source("app/log-workout.tsx");
  eq([log.split("onPress={saveWorkout}").length - 1, log.split("onPress={onSaveTap}").length - 1], [0, 2], "Log Workout: both Saves wait for the keyboard");
  eq(has(log, "const onSaveTap = () => keyboardFirst(() => saveWorkoutRef.current());", "useLayoutEffect(() => { saveWorkoutRef.current = saveWorkout; });"), true, "Log Workout: Save saves the page as it is once the keyboard's gone");

  const detail = source("app/workout-detail.tsx");
  eq(has(detail, "onPress={handleSave}") || has(detail, "handleSave().then"), false, "a logged workout: no save reads the page as the tap found it");
  eq(has(detail, "onPress={() => keyboardFirst(() => { void handleSaveRef.current(); })}", "useLayoutEffect(() => { handleSaveRef.current = handleSave; });"), true, "a logged workout: the tick waits for the keyboard, and saves the page as it is then");
  const leave = detail.slice(detail.indexOf("usePreventRemove(!leaving && editsUnsaved"), detail.indexOf("const exercises = isEditing"));
  eq(before(leave, "Keyboard.dismiss();", "Alert.alert(") && has(leave, "handleSaveRef.current().then"), true, "a logged workout: Unsaved Changes takes the keyboard down as it asks, and saves the page as it is");

  // The builder: an exercise's own note, typed and saved with Update.
  const builder = source("app/new-program.tsx");
  eq([builder.split("onPress={handleFinish}").length - 1, builder.split("onPress={onFinishTap}").length - 1], [0, 2], "the builder: Update and Create Program wait for the keyboard");
  eq(has(builder, "const onFinishTap = () => keyboardFirst(() => handleFinishRef.current());", "useLayoutEffect(() => { handleFinishRef.current = handleFinish; });"), true, "the builder: it saves the program as it is once the keyboard's gone");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`${passed} passed, 0 failed (${cardsRead} cards read over ${SEEDS} random runs of 24 weeks, ${shownNotes} with last time's note)`);
console.log("✓ a note stays with the exercise it was written on");
