// utils/workoutImport.ts
//
// Another app's workout history, read from its CSV export, as Avenas sessions
// (Settings > Import & Export, user request 2026-10-23). Hevy and Strong export
// one row per set; so does Avenas (utils/workoutExport.ts), whose file reads
// back the same way. Which file it is comes from its header row.
//
//   Hevy    title, start_time, end_time, description, exercise_title,
//           superset_id, exercise_notes, set_index, set_type, weight_kg or
//           weight_lbs, reps, distance_km or distance_miles, duration_seconds,
//           rpe. Times "22 Dec 2025, 08:00", month names in the app's language:
//           English is read, and a file in another language says to switch.
//   Strong  Date, Workout Name, Duration, Exercise Name, Set Order, Weight,
//           Reps, Distance, Seconds, Notes, Workout Notes, RPE: dates
//           "2020-12-30 18:51:52", durations "1h 5m", weights in whatever unit
//           the app was set to (the file doesn't say, so the review asks). Its
//           newer export: semicolons, "Workout #", "Duration (sec)", "Weight
//           (kg)", "Distance (meters)". A Set Order of W is a warm-up, a number
//           or D or F (drop, failure) a working set, anything else (a rest
//           timer) no set at all.
//   Avenas  the columns workoutExport writes.
//
// What comes over, as a session logged in the Journal has it: the workout's
// name, day, start, finish and notes; each exercise in order with its notes;
// each set as a warm-up or working set with its weight (stored in kg) and reps.
// An exercise done for time with no reps (a plank) comes in as a hold, its
// seconds as its reps. A distance goes into the exercise's notes, since a set
// has no place for one. A Hevy superset comes over as one (its superset_id;
// user request, 2026-11-15: utils/supersets.ts), its exercises side by side as
// Hevy has them, and so does one in an Avenas file (its `superset` column, the
// same day). So do a set's marks (utils/setMarks.ts; user request, 2026-11-26):
// a drop set (Hevy's set_type dropset, Strong's Set Order D, ours "drop"), a
// set to failure (Hevy's failure, Strong's F, our failure column) and its RPE
// (each file's rpe column; 1 to 10 in halves, anything else none). An imported
// session is a free workout (no program), except one that replaces a session
// of yours that had a place (below).
//
// A day that already has a workout in Avenas is the person's to choose, day by
// day (user decision, 2026-11-25; until then it was left out whole): Skip
// (the default: yours stays, the file's is left out), Replace (yours goes, the
// file's comes in) or Keep Both. A Replace keeps the day where it was: the
// file's session takes the place of yours in its program (its program, cycle
// day, plan and the day's name) or saved workout, so a program run has no
// gap, and each of its exercises is matched to the plan by which exercise it
// is (programExerciseId), so the Journal reads it as it reads a session done
// on the Workout tab: "Added", "Skipped", "Planned 2nd". A session of the file
// that's already in Avenas (finished at the same moment on the same day: an
// earlier import of this file) is never offered, so importing a file twice
// adds nothing, and is never yours to replace: a Replace takes out only your
// sessions that aren't the file's own, and a day with only the file's own on
// it takes its new workouts as an empty day does.
//
// A workout of the file on a day with nothing of yours, in the active
// program's run (from the day it began), can go in that program instead of
// coming in free (user request and decisions, 2026-11-30: someone following
// an Avenas program who logs in Hevy). Free unless chosen, workout by
// workout; when added, on the program day named as it is (just one of that
// name; of several, the one the program had that day, else the first), else
// the day the program had on its date, or any of its days picked. It's then a
// session of that day as Log Workout saves one (its program, day, the day's
// plan and name), its exercises on the plan's places, as a Replace puts one.
// Never a program set to start later, a date before the run, or another
// program.
//
// Pure, so scripts/verify-import.ts covers it.

import { parseCsv } from "./csv";
import { MONTH_FULL, MONTH_NAMES, toYMD } from "./dates";
import { parseWeightToKg, trimNumber, type WeightUnit } from "./units";
import type { CompletedExercise, CompletedSet, CompletedWorkout, PlannedExercise, ProgramDayRef, SavedProgram } from "../constants/programs";
import { cleanSupersets } from "./supersets";
import { sameExercise } from "./exerciseNames";
import { countMarks, marksFor } from "./setMarks";
import { indexOfDayId, normalizeDayName, programDays } from "./programDays";
import { planForDay } from "./exerciseChanges";
import { runStartYMD } from "./programHolds";
import { cycleDayOn, resolveWorkoutForDate } from "./workout";

export type ImportSource = "hevy" | "strong" | "avenas";

export const SOURCE_NAMES: Record<ImportSource, string> = { hevy: "Hevy", strong: "Strong", avenas: "Avenas" };

/** One set as the file has it, numbers in the file's own units. */
export type ImportedSet = {
  warmup: boolean;
  /** A drop set (only a working set is one), taken to failure, its RPE as the
   *  file has it (utils/setMarks.ts marksFor keeps only a good one). */
  drop: boolean;
  failure: boolean;
  rpe: number | null;
  weight: number | null;
  reps: number | null;
  seconds: number | null;
  distance: number | null;
  done: boolean;
};

export type ImportedExercise = {
  name: string;
  notes: string;
  sets: ImportedSet[];
  /** The file's superset it was in (Hevy's superset_id, an Avenas file's
   *  superset), when it was. */
  superset?: string;
};

export type ImportedWorkout = {
  title: string;
  /** "YYYY-MM-DD": the day it was done on, as the Journal shows it. */
  date: string;
  start: Date;
  end: Date;
  notes: string;
  exercises: ImportedExercise[];
};

export type ParsedImport = {
  source: ImportSource;
  /** The unit the file's weights are in, or null when it doesn't say (Strong's
   *  older export): the review asks. */
  weightUnit: WeightUnit | null;
  /** How the file's distances are labelled in a note ("km", "mi", "m"), or ""
   *  when it doesn't say. */
  distanceUnit: string;
  /** In the file's order, each with at least one set. */
  workouts: ImportedWorkout[];
  /** Rows that weren't sets: no date that could be read, no exercise, a rest
   *  timer, or nothing in them. */
  skippedRows: number;
  /** Workouts dated after today, left out. */
  futureWorkouts: number;
};

export type ReadResult = { ok: true; data: ParsedImport } | { ok: false; error: string };

export const NOT_AN_EXPORT =
  "This doesn't look like a workout export from Hevy or Strong. In Hevy, go to Settings, Export & Import Data, Export Data. In Strong, go to Settings, Export Data. Then choose the CSV file it makes.";
export const DATES_UNREADABLE =
  "Avenas couldn't read the dates in this file. If Hevy or Strong is set to a language other than English, switch it to English, export again and choose the new file.";
export const NOTHING_TO_IMPORT = "There are no workouts with sets in this file.";

// ─── Reading a time ──────────────────────────────────────────────────────────

const MONTH_INDEX = new Map<string, number>();
MONTH_NAMES.forEach((m, i) => MONTH_INDEX.set(m.toLowerCase(), i));
MONTH_FULL.forEach((m, i) => MONTH_INDEX.set(m.toLowerCase(), i));
MONTH_INDEX.set("sept", 8);

/** A local time from its parts, or null when they aren't a real one. */
function localTime(y: number, mo: number, d: number, h: number, mi: number, s: number, ampm?: string): Date | null {
  let hour = h;
  if (ampm) {
    const pm = /^p/i.test(ampm);
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (pm ? 12 : 0);
  }
  if (mo < 0 || mo > 11 || d < 1 || d > 31 || hour > 23 || mi > 59 || s > 59 || y < 1900) return null;
  const at = new Date(y, mo, d, hour, mi, s);
  return at.getDate() === d && at.getMonth() === mo ? at : null;
}

/**
 * A time as the exports write one, as the phone's local time:
 * "2020-12-30 18:51:52" (Strong, Avenas), "22 Dec 2025, 08:00" (Hevy), "Dec 22,
 * 2025, 8:00 PM", or a date alone. Null when it's none of those.
 */
export function parseExportTime(text: string): Date | null {
  const s = text.trim();
  if (!s) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*([ap]\.?m\.?)?)?\s*(z|[+-]\d{2}:?\d{2})?$/i.exec(s);
  if (m) {
    // With a zone it names one instant; the clock reading there is this phone's.
    if (m[8]) {
      const at = new Date(s.replace(" ", "T"));
      return Number.isNaN(at.getTime()) ? null : at;
    }
    return localTime(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0), m[7]);
  }
  m = /^(\d{1,2})\s+([a-z]+)\.?,?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?)?$/i.exec(s);
  if (m) {
    const mo = MONTH_INDEX.get(m[2].toLowerCase());
    return mo === undefined ? null : localTime(+m[3], mo, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0), m[7]);
  }
  m = /^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?m\.?)?)?$/i.exec(s);
  if (m) {
    const mo = MONTH_INDEX.get(m[1].toLowerCase());
    return mo === undefined ? null : localTime(+m[3], mo, +m[2], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0), m[7]);
  }
  return null;
}

/** Strong's "1h 5m", "45m", "3h", "30s", or "1:05:00", in seconds; 0 when none. */
export function parseDurationText(text: string): number {
  const s = text.trim().toLowerCase();
  const clock = /^(\d+):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (clock) return clock[3] !== undefined ? +clock[1] * 3600 + +clock[2] * 60 + +clock[3] : +clock[1] * 60 + +clock[2];
  const part = (unit: string) => {
    const m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${unit}`).exec(s);
    return m ? parseFloat(m[1]) : 0;
  };
  const total = part("h") * 3600 + part("m(?!s)") * 60 + part("s");
  if (total > 0) return Math.round(total);
  const plain = parseFloat(s);
  return Number.isFinite(plain) && plain > 0 ? Math.round(plain) : 0;
}

/** A number in a cell: "82.5", "82,5" (a comma for a decimal point), or null
 *  when it's blank or not a number. */
/** A set_type as written, in lower case with its spaces and dashes gone:
 *  Hevy's "dropset", ours "drop", "warmup". */
function setTypeOf(text: string | undefined): string {
  return (text ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
}

function num(text: string | undefined): number | null {
  if (text === undefined) return null;
  const s = text.trim().replace(/^(-?\d+),(\d+)$/, "$1.$2");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// ─── Reading the file ────────────────────────────────────────────────────────

type Columns = (...names: string[]) => (row: string[]) => string | undefined;

/** A column by any of its header names (case and spacing aside), as a reader
 *  of that cell in a row; a reader that always gives undefined when the file
 *  has none of them. */
function columnsOf(header: string[]): Columns {
  const at = new Map<string, number>();
  header.forEach((h, i) => {
    const k = h.trim().toLowerCase().replace(/\s+/g, " ");
    if (!at.has(k)) at.set(k, i);
  });
  return (...names) => {
    const i = names.map(n => at.get(n)).find(x => x !== undefined);
    return i === undefined ? () => undefined : row => row[i];
  };
}

type Row = {
  workoutKey: string;
  title: string;
  /** The day as the file gives it, when it does (an Avenas file); else the
   *  start's own day. */
  date?: string;
  start: Date | null;
  end: Date | null;
  /** Seconds from the start, when the file gives a length rather than an end. */
  duration: number | null;
  workoutNotes: string;
  exercise: string;
  /** Rows with the same group belong to one exercise however they're spread
   *  out (a Hevy superset). Empty: the exercise is the run of rows in a row. */
  group: string;
  /** The superset its exercise was in, when the file says: Hevy's is its
   *  group; an Avenas file's `superset` column joins no rows (its exercises
   *  are runs of rows, so one done twice in a superset stays two). */
  superset: string;
  /** The set's number within the exercise, when the file numbers them. */
  order: number | null;
  exerciseNotes: string;
  set: ImportedSet | null;
};

function hevyRows(header: string[], body: string[][]): { rows: Row[]; weightUnit: WeightUnit; distanceUnit: string } {
  const col = columnsOf(header);
  const title = col("title"), start = col("start_time"), end = col("end_time"), description = col("description");
  const exercise = col("exercise_title"), superset = col("superset_id"), notes = col("exercise_notes");
  const index = col("set_index"), type = col("set_type"), reps = col("reps"), seconds = col("duration_seconds");
  const rpe = col("rpe");
  const kg = header.some(h => h.trim().toLowerCase() === "weight_kg");
  const weight = col("weight_kg", "weight_lbs", "weight_lb");
  const km = header.some(h => h.trim().toLowerCase() === "distance_km");
  const distance = col("distance_km", "distance_miles", "distance_mi");
  const rows = body.map((r): Row => ({
    workoutKey: `${title(r) ?? ""}\u0000${start(r) ?? ""}\u0000${end(r) ?? ""}`,
    title: title(r) ?? "",
    start: parseExportTime(start(r) ?? ""),
    end: parseExportTime(end(r) ?? ""),
    duration: null,
    workoutNotes: description(r) ?? "",
    exercise: (exercise(r) ?? "").trim(),
    group: (superset(r) ?? "").trim(),
    superset: (superset(r) ?? "").trim(),
    order: num(index(r)),
    exerciseNotes: notes(r) ?? "",
    set: {
      // Hevy's kinds: normal, warmup, dropset, failure.
      warmup: setTypeOf(type(r)) === "warmup",
      drop: setTypeOf(type(r)) === "dropset",
      failure: setTypeOf(type(r)) === "failure",
      rpe: num(rpe(r)),
      weight: num(weight(r)),
      reps: num(reps(r)),
      seconds: num(seconds(r)),
      distance: num(distance(r)),
      done: true,
    },
  }));
  return { rows, weightUnit: kg ? "kg" : "lb", distanceUnit: km ? "km" : "mi" };
}

function strongRows(header: string[], body: string[][]): { rows: Row[]; weightUnit: WeightUnit | null; distanceUnit: string } {
  const col = columnsOf(header);
  const lower = header.map(h => h.trim().toLowerCase().replace(/\s+/g, " "));
  const number = col("workout #"), date = col("date"), name = col("workout name");
  const durationSec = col("duration (sec)", "duration (seconds)"), durationText = col("duration", "workout duration");
  const exercise = col("exercise name"), order = col("set order"), reps = col("reps"), seconds = col("seconds");
  const notes = col("notes"), workoutNotes = col("workout notes");
  const rpe = col("rpe");
  const weight = col("weight (kg)", "weight (lbs)", "weight (lb)", "weight");
  const rowUnit = col("weight unit");
  const distance = col("distance (meters)", "distance (m)", "distance (km)", "distance (miles)", "distance");
  const headerUnit: WeightUnit | null =
    lower.includes("weight (kg)") ? "kg" : lower.includes("weight (lbs)") || lower.includes("weight (lb)") ? "lb" : null;
  // A unit on every row (some versions): each weight goes to kg here.
  const perRow = lower.includes("weight unit");
  const distanceUnit =
    lower.some(h => h === "distance (meters)" || h === "distance (m)") ? "m"
    : lower.includes("distance (km)") ? "km"
    : lower.includes("distance (miles)") ? "mi"
    : "";
  const rows = body.map((r): Row => {
    const setOrder = (order(r) ?? "").trim();
    const isSet = /^\d+$/.test(setOrder) || /^[wdf]$/i.test(setOrder);
    let w = num(weight(r));
    if (perRow && w !== null && /^lb/i.test((rowUnit(r) ?? "").trim())) w = Number(parseWeightToKg(String(w), false));
    const start = parseExportTime(date(r) ?? "");
    const secs = num(durationSec(r));
    return {
      workoutKey: (number(r) ?? "").trim() ? `#${number(r)!.trim()}` : `${date(r) ?? ""}\u0000${name(r) ?? ""}`,
      title: name(r) ?? "",
      start,
      end: null,
      duration: secs !== null ? secs : parseDurationText(durationText(r) ?? ""),
      workoutNotes: workoutNotes(r) ?? "",
      exercise: (exercise(r) ?? "").trim(),
      group: "",
      superset: "",
      order: /^\d+$/.test(setOrder) ? Number(setOrder) : null,
      exerciseNotes: notes(r) ?? "",
      set: isSet
        ? {
            warmup: /^w$/i.test(setOrder),
            drop: /^d$/i.test(setOrder),
            failure: /^f$/i.test(setOrder),
            rpe: num(rpe(r)),
            weight: w,
            reps: num(reps(r)),
            seconds: num(seconds(r)),
            distance: num(distance(r)),
            done: true,
          }
        : null,
    };
  });
  return { rows, weightUnit: perRow ? "kg" : headerUnit, distanceUnit };
}

function avenasRows(header: string[], body: string[][]): { rows: Row[]; weightUnit: WeightUnit; distanceUnit: string } {
  const col = columnsOf(header);
  const date = col("date"), workout = col("workout"), start = col("start_time"), end = col("end_time");
  const exercise = col("exercise"), set = col("set"), type = col("set_type"), reps = col("reps"), seconds = col("seconds");
  const done = col("done"), notes = col("exercise_notes"), workoutNotes = col("workout_notes");
  // A file from before them has none: no marks.
  const rpe = col("rpe"), failure = col("failure");
  // A file from before it had one has none: no supersets.
  const superset = col("superset");
  const kg = header.some(h => h.trim().toLowerCase() === "weight_kg");
  const weight = col("weight_kg", "weight_lbs");
  const rows = body.map((r): Row => ({
    workoutKey: `${date(r) ?? ""}\u0000${start(r) ?? ""}\u0000${end(r) ?? ""}\u0000${workout(r) ?? ""}`,
    title: workout(r) ?? "",
    date: /^\d{4}-\d{2}-\d{2}$/.test((date(r) ?? "").trim()) ? date(r)!.trim() : undefined,
    start: parseExportTime(start(r) ?? "") ?? parseExportTime(date(r) ?? ""),
    end: parseExportTime(end(r) ?? ""),
    duration: null,
    workoutNotes: workoutNotes(r) ?? "",
    exercise: (exercise(r) ?? "").trim(),
    group: "",
    superset: (superset(r) ?? "").trim(),
    order: num(set(r)),
    exerciseNotes: notes(r) ?? "",
    set: {
      warmup: setTypeOf(type(r)) === "warmup",
      drop: setTypeOf(type(r)) === "drop",
      failure: (failure(r) ?? "").trim().toLowerCase() === "yes",
      rpe: num(rpe(r)),
      weight: num(weight(r)),
      reps: num(reps(r)),
      seconds: num(seconds(r)),
      distance: null,
      done: (done(r) ?? "").trim().toLowerCase() !== "no",
    },
  }));
  return { rows, weightUnit: kg ? "kg" : "lb", distanceUnit: "" };
}

/** Which app made a file, from its header row. */
function sourceOf(header: string[]): ImportSource | null {
  const has = (name: string) => header.some(h => h.trim().toLowerCase().replace(/\s+/g, " ") === name);
  if (has("exercise_title") && has("start_time")) return "hevy";
  if (has("exercise name") && has("set order") && has("date")) return "strong";
  if (has("exercise") && has("set_type") && has("workout") && has("date")) return "avenas";
  return null;
}

const positive = (n: number | null): n is number => n !== null && n > 0;
const hasAnything = (s: ImportedSet) =>
  positive(s.weight) || positive(s.reps) || positive(s.seconds) || positive(s.distance);

/** A workout as its rows come in: each exercise's group, its superset and the
 *  notes its rows have had (all parallel to `exercises`), and the last row's
 *  exercise. */
type Building = ImportedWorkout & {
  groups: string[];
  supersets: string[];
  notes_: string[][];
  last?: { name: string; group: string; superset: string; order: number | null };
};

/**
 * The workouts in an export's text, or why there are none. `now` is when "after
 * today" is reckoned from.
 */
export function readWorkoutCsv(text: string, now: Date = new Date()): ReadResult {
  const table = parseCsv(text);
  const header = table[0];
  const source = header ? sourceOf(header) : null;
  if (!header || !source) return { ok: false, error: NOT_AN_EXPORT };
  const body = table.slice(1);
  const read = source === "hevy" ? hevyRows(header, body) : source === "strong" ? strongRows(header, body) : avenasRows(header, body);

  const today = toYMD(now);
  const workouts = new Map<string, Building>();
  let skippedRows = 0;
  let dated = 0;
  for (const row of read.rows) {
    if (!row.start) { skippedRows++; continue; }
    dated++;
    if (!row.exercise || !row.set || !hasAnything(row.set)) { skippedRows++; continue; }
    let w = workouts.get(row.workoutKey);
    if (!w) {
      const end = row.end ?? new Date(row.start.getTime() + (row.duration ?? 0) * 1000);
      w = {
        title: row.title.trim(),
        date: row.date ?? toYMD(row.start),
        start: row.start,
        end: end.getTime() >= row.start.getTime() ? end : row.start,
        notes: row.workoutNotes.trim(),
        exercises: [],
        groups: [],
        supersets: [],
        notes_: [],
      };
      workouts.set(row.workoutKey, w);
    }
    if (!w.notes && row.workoutNotes.trim()) w.notes = row.workoutNotes.trim();
    // A Hevy superset's exercise is one exercise wherever its rows are;
    // otherwise an exercise is the run of rows naming it, in the same superset
    // (an Avenas file's), and a set numbered no higher than the one before
    // starts it again (the same exercise done twice).
    const { last, groups } = w;
    let at = -1;
    if (row.group) {
      at = w.exercises.findIndex((e, i) => groups[i] === row.group && e.name === row.exercise);
    } else if (last && last.name === row.exercise && !last.group && last.superset === row.superset
      && !(row.order !== null && last.order !== null && row.order <= last.order)) {
      at = w.exercises.length - 1;
    }
    if (at < 0) {
      at = w.exercises.push({ name: row.exercise, notes: "", sets: [] }) - 1;
      groups.push(row.group);
      w.supersets.push(row.superset);
      w.notes_.push([]);
    }
    // Hevy repeats an exercise's note on each of its rows; Strong's are each
    // set's own. Each different one once.
    const note = row.exerciseNotes.trim();
    if (note && !w.notes_[at].includes(note)) w.notes_[at].push(note);
    w.exercises[at].sets.push(row.set);
    w.last = { name: row.exercise, group: row.group, superset: row.superset, order: row.order };
  }

  if (read.rows.length > 0 && dated === 0) return { ok: false, error: DATES_UNREADABLE };
  let futureWorkouts = 0;
  const kept: ImportedWorkout[] = [];
  for (const w of workouts.values()) {
    if (w.date > today) { futureWorkouts++; continue; }
    const exercises = w.exercises.map((e, i) => ({
      ...e,
      notes: w.notes_[i].join("\n"),
      ...(w.supersets[i] ? { superset: w.supersets[i] } : {}),
    }));
    kept.push({ title: w.title, date: w.date, start: w.start, end: w.end, notes: w.notes, exercises });
  }
  if (kept.length === 0) return { ok: false, error: NOTHING_TO_IMPORT };
  return {
    ok: true,
    data: { source, weightUnit: read.weightUnit, distanceUnit: read.distanceUnit, workouts: kept, skippedRows, futureWorkouts },
  };
}

// ─── What the review shows ───────────────────────────────────────────────────

/** Each exercise the file names, with how many sets it has, most sets first. */
export function exercisesIn(parsed: ParsedImport): { name: string; sets: number }[] {
  const counts = new Map<string, number>();
  for (const w of parsed.workouts) for (const e of w.exercises) counts.set(e.name, (counts.get(e.name) ?? 0) + e.sets.length);
  return [...counts].map(([name, sets]) => ({ name, sets })).sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name));
}

// ─── Into Avenas sessions ────────────────────────────────────────────────────

/** What an exercise from the file becomes: an Avenas exercise, or null to keep
 *  its own name. */
export type ExerciseChoice = { name: string; customId?: string } | null;

/** What a day the file and Avenas both have a workout on gets: yours kept and
 *  the file's left out, the file's in place of yours, or both. */
export type DayChoice = "skip" | "replace" | "both";

/** A day the file and Avenas both have a workout on. */
export type DayClash = {
  date: string;
  /** Your sessions that day, earliest first: the file's own (an earlier import
   *  of it) left out. */
  yours: CompletedWorkout[];
  /** The file's workouts that day not already in Avenas, earliest first. */
  theirs: ImportedWorkout[];
};

export type ImportPlan = {
  /** The sessions to add, newest first. */
  workouts: CompletedWorkout[];
  /** Your sessions to take out: those on the days chosen Replace. */
  replaced: CompletedWorkout[];
  /** Each day this goes in on beside or in place of yours (Replace, Keep
   *  Both): the ids of your sessions on it as planned, so a save can tell a day
   *  logged on since (utils/importStore.ts saveImport). */
  seen: Record<string, string[]>;
  /** The file's workouts left out on days chosen Skip. */
  skippedDays: number;
  /** How many of `workouts` go in the active program on a day of it, chosen
   *  on the review (`intoProgram`): not counting a Replace's. */
  intoProgram: number;
  /** The file's workouts already in Avenas. */
  alreadyThere: number;
  sets: number;
  /** How many of the sets coming in are drop sets, taken to failure, or have
   *  an RPE (utils/setMarks.ts): what the review says comes over with them. */
  marks: { drop: number; failure: number; rpe: number };
};

/** A workout of the file the active program could take instead of its coming
 *  in free (see the top): on a day with nothing of yours, in the program's
 *  run. */
export type ProgramOffer = {
  /** The file's workout, by its day and finish (importKey). */
  key: string;
  date: string;
  /** Its name in the file. */
  title: string;
  /** The program day it goes on once added (dayIds), unless another is
   *  picked; null when there's none to suggest (a rest day, and no day of its
   *  name), so one has to be picked. */
  suggested: string | null;
};

/** A workout of the file, by its day and when it finished: what an earlier
 *  import of it is known by too (alreadyIn), and stays the same however the
 *  review is changed. */
export function importKey(w: Pick<ImportedWorkout, "date" | "end">): string {
  return `${w.date}|${w.end.getTime()}`;
}

/** A distance for a note: "5 km", "2.4 mi", "400 m". */
function distanceText(n: number, unit: string): string {
  return unit ? `${trimNumber(n, 2)} ${unit}` : trimNumber(n, 2);
}

/** Your sessions by day, earliest first on each. */
function byDay(history: readonly CompletedWorkout[]): Map<string, CompletedWorkout[]> {
  const days = new Map<string, CompletedWorkout[]>();
  for (const w of history) days.set(w.date, [...(days.get(w.date) ?? []), w]);
  for (const list of days.values()) list.sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  return days;
}

/** In Avenas already: a session that day finished at the same moment (what an
 *  earlier import of this file saved). */
function alreadyIn(w: ImportedWorkout, onDay: readonly CompletedWorkout[]): boolean {
  const end = w.end.getTime();
  return onDay.some(x => Date.parse(x.completedAt) === end);
}

/** When the file's workouts finished, by day. */
function fileEnds(parsed: ParsedImport): Map<string, Set<number>> {
  const ends = new Map<string, Set<number>>();
  for (const w of parsed.workouts) ends.set(w.date, (ends.get(w.date) ?? new Set<number>()).add(w.end.getTime()));
  return ends;
}

/** Your sessions on `date` that aren't one of the file's own (one finished
 *  when a workout of the file's that day did: an earlier import of it). Only
 *  these are in question: a Replace never takes out one of the file's own (it
 *  took out the earlier import's session and, that being in already, never
 *  brought it back), and a day with only the file's own on it takes the file's
 *  new workouts as an empty day does. */
function yoursOn(days: Map<string, CompletedWorkout[]>, ends: Map<string, Set<number>>, date: string): CompletedWorkout[] {
  const own = ends.get(date);
  return (days.get(date) ?? []).filter(x => !own?.has(Date.parse(x.completedAt)));
}

/** Each day of the file that Avenas has a workout of yours on too, earliest
 *  first; a day whose workouts are all in Avenas already isn't one. */
export function clashingDays(parsed: ParsedImport, history: readonly CompletedWorkout[]): DayClash[] {
  const days = byDay(history);
  const ends = fileEnds(parsed);
  const clashes = new Map<string, DayClash>();
  for (const w of parsed.workouts) {
    const yours = yoursOn(days, ends, w.date);
    if (yours.length === 0 || alreadyIn(w, days.get(w.date) ?? [])) continue;
    const c = clashes.get(w.date) ?? { date: w.date, yours, theirs: [] };
    c.theirs.push(w);
    clashes.set(w.date, c);
  }
  for (const c of clashes.values()) c.theirs.sort((a, b) => a.end.getTime() - b.end.getTime());
  return [...clashes.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** A session of yours with a place: in a program (or a legacy one, read as
 *  its program's by name), or a saved workout's. A Replace puts the file's in
 *  that place. */
function hasPlace(w: CompletedWorkout): boolean {
  return w.programId !== "" || !!w.savedId;
}

/** A session's program places, by exercise: its plan, or for one saved before
 *  plans, the places its exercises were done in. */
function placesOf(w: CompletedWorkout): PlannedExercise[] {
  if (w.plan) return w.plan;
  return w.exercises.flatMap(e => (e.programExerciseId ? [{ id: e.programExerciseId, name: e.name, ...(e.customId ? { customId: e.customId } : {}) }] : []));
}

/** `s` from the file in the place `into` had: its program, cycle day, plan and
 *  day's name (or its saved workout), each exercise on the plan's place for it
 *  where the plan has that exercise. Its own exercises, sets, times and notes. */
export function inPlaceOf(s: CompletedWorkout, into: CompletedWorkout): CompletedWorkout {
  let exercises = s.exercises;
  // A program's session, a legacy one (no programId) included.
  if (into.programId !== "") {
    const places = placesOf(into);
    const used = new Set<string>();
    exercises = s.exercises.map(e => {
      const p = places.find(x => !used.has(x.id) && sameExercise(x, e));
      if (!p) return e;
      used.add(p.id);
      return { ...e, programExerciseId: p.id };
    });
  }
  return {
    id: s.id,
    date: s.date,
    completedAt: s.completedAt,
    workoutName: into.workoutName,
    durationSeconds: s.durationSeconds,
    exercises,
    ...(s.sessionNotes ? { sessionNotes: s.sessionNotes } : {}),
    ...(into.programId !== undefined ? { programId: into.programId } : {}),
    ...(into.dayId ? { dayId: into.dayId } : {}),
    ...(into.plan ? { plan: into.plan } : {}),
    ...(into.programName ? { programName: into.programName } : {}),
    ...(into.savedId ? { savedId: into.savedId } : {}),
  };
}

/** The day of its run a program takes sessions from: the day its latest run
 *  began, while it's the active program (null for any other, and for one set
 *  to start later, whose start is still to come). */
function runOpenFrom(program: SavedProgram | null | undefined): string | null {
  return program?.status === "active" ? runStartYMD(program) : null;
}

/** The program day a workout of the file is suggested on (user decision,
 *  2026-11-30): the one of its name, just one; of several, the one the
 *  program had on its date, else the first; with none of its name, the day
 *  the program had on its date; or none (a rest day). */
function suggestedDay(program: SavedProgram, training: readonly ProgramDayRef[], w: ImportedWorkout): string | null {
  const scheduled = resolveWorkoutForDate(program, null, w.date)?.dayId ?? null;
  const title = normalizeDayName(w.title);
  const named = title ? training.filter(d => normalizeDayName(d.label) === title) : [];
  if (named.length === 1) return named[0].dayId;
  if (named.length > 1) return named.find(d => d.dayId === scheduled)?.dayId ?? named[0].dayId;
  return scheduled;
}

/**
 * The file's workouts `program` could take (see the top), earliest first: each
 * on a day with nothing of yours (a day you logged is the Days Already Logged
 * choice, where Replace keeps a program day), not already in Avenas, in the
 * active program's run up to today (the file's future workouts are left out
 * when it's read). None for a program that isn't the active one, or is set to
 * start later.
 */
export function programOffers(parsed: ParsedImport, history: readonly CompletedWorkout[], program: SavedProgram | null): ProgramOffer[] {
  const from = runOpenFrom(program);
  if (!program || !from) return [];
  const days = byDay(history);
  const ends = fileEnds(parsed);
  const training = programDays(program);
  return parsed.workouts
    .filter(w => w.date >= from && !alreadyIn(w, days.get(w.date) ?? []) && yoursOn(days, ends, w.date).length === 0)
    .sort((a, b) => a.end.getTime() - b.end.getTime())
    .map(w => ({ key: importKey(w), date: w.date, title: w.title || "Workout", suggested: suggestedDay(program, training, w) }));
}

/** The name a session of `program`'s day `dayId` dated `ymd` goes by: the
 *  day's as the program had it that day when it's the day it had then (a
 *  change of its days since keeps the cycle before, utils/workout.ts
 *  cycleDayOn; user request, 2026-12-03), else the day's name now.
 *  Undefined when it's a training day neither way. */
export function programDayNameOn(program: SavedProgram, dayId: string, ymd: string): string | undefined {
  const then = cycleDayOn(program, ymd);
  if (then && then.dayId === dayId && then.name && normalizeDayName(then.name) !== "rest") return then.name;
  const slot = indexOfDayId(program, dayId);
  const now = slot >= 0 ? program.cyclePattern[slot] : undefined;
  return now && normalizeDayName(now) !== "rest" ? now : undefined;
}

/** `s` from the file as a session of `program`'s day `dayId`, as Log Workout
 *  saves one on a program day: its program, the day, the day's plan as it is
 *  now and its name (programDayNameOn); each exercise on the plan's place for
 *  it, as a Replace puts one (inPlaceOf). Null when the program can't take it
 *  there: not the active program, a date before its run, or no such training
 *  day, then or now. */
export function onProgramDay(s: CompletedWorkout, program: SavedProgram, dayId: string): CompletedWorkout | null {
  const from = runOpenFrom(program);
  const label = programDayNameOn(program, dayId, s.date);
  if (!from || s.date < from || !label) return null;
  const plan = planForDay(program, dayId);
  return inPlaceOf(s, {
    id: s.id, date: s.date, completedAt: s.completedAt, durationSeconds: s.durationSeconds, exercises: [],
    workoutName: label, programId: program.id, dayId, ...(plan ? { plan } : {}),
  });
}

/**
 * The file's workouts as sessions to save. `weightUnit` is the file's (or what
 * the person said it is); `choices` what each exercise name becomes;
 * `history` what's already logged; `days` what each day both have gets (Skip
 * when it isn't there); `intoProgram` the active program and the day of it
 * each of the file's workouts it takes goes on (by importKey; one not there,
 * or one programOffers wouldn't offer, comes in free); `now` makes the ids.
 */
export function planImport(
  parsed: ParsedImport,
  opts: {
    weightUnit: WeightUnit;
    choices: Record<string, ExerciseChoice>;
    history: readonly CompletedWorkout[];
    days?: Record<string, DayChoice>;
    intoProgram?: { program: SavedProgram; days: Record<string, string> };
    now?: number;
  },
): ImportPlan {
  const days = byDay(opts.history);
  const ends = fileEnds(parsed);
  const isKg = opts.weightUnit === "kg";
  const stamp = opts.now ?? Date.now();
  let skippedDays = 0;
  let alreadyThere = 0;
  let sets = 0;
  let intoProgram = 0;
  /** The file's workout on the program day chosen for it, or as it is. */
  const placed = (w: ImportedWorkout, s: CompletedWorkout): CompletedWorkout => {
    const into = opts.intoProgram;
    const dayId = into?.days[importKey(w)];
    const onDay = into && dayId ? onProgramDay(s, into.program, dayId) : null;
    if (!onDay) return s;
    intoProgram++;
    return onDay;
  };

  /** The file's workout as a session, or null when nothing in it was done. */
  const toSession = (w: ImportedWorkout, i: number): CompletedWorkout | null => {
    const exercises: CompletedExercise[] = [];
    for (const e of w.exercises) {
      const kept = e.sets.filter(hasAnything);
      if (kept.length === 0) continue;
      // Done for time, with no reps: a hold, its seconds counted as reps.
      const timed = !kept.some(s => positive(s.reps)) && kept.some(s => positive(s.seconds));
      const out: CompletedSet[] = kept.map(s => {
        const type = s.warmup ? "warmup" as const : "working" as const;
        return {
          type,
          weight: positive(s.weight) ? parseWeightToKg(String(s.weight), isKg) : "",
          reps: timed
            ? (positive(s.seconds) ? trimNumber(s.seconds, 0) : "")
            : (positive(s.reps) ? trimNumber(s.reps, 1) : ""),
          done: s.done,
          // Its drop, failure and RPE, as kept (utils/setMarks.ts).
          ...marksFor(s, type),
        };
      });
      const distances = kept.flatMap(s => (positive(s.distance) ? [distanceText(s.distance, parsed.distanceUnit)] : []));
      const notes = [e.notes, distances.length ? `Distance: ${distances.join(", ")}` : ""].filter(Boolean).join("\n");
      const choice = opts.choices[e.name] ?? null;
      exercises.push({
        name: choice?.name ?? e.name,
        ...(choice?.customId ? { customId: choice.customId } : {}),
        sets: out,
        notes,
        ...(timed ? { isIsometric: true as const } : {}),
        // Its superset in the file, the same id for its partners there.
        ...(e.superset ? { supersetId: `import_${e.superset}` } : {}),
      });
    }
    if (exercises.length === 0) return null;
    return {
      id: `workout_${stamp}_${i}`,
      date: w.date,
      completedAt: w.end.toISOString(),
      workoutName: w.title || "Workout",
      programId: "",
      durationSeconds: Math.max(0, Math.round((w.end.getTime() - w.start.getTime()) / 1000)),
      // A superset only where its exercises are still side by side, two or
      // more (one with no sets left out leaves its partner alone).
      exercises: cleanSupersets(exercises),
      ...(w.notes ? { sessionNotes: w.notes } : {}),
    };
  };

  const workouts: CompletedWorkout[] = [];
  const replaced: CompletedWorkout[] = [];
  const seen: Record<string, string[]> = {};
  // The file's sessions on each day yours are replaced on, to put in their
  // places once the day's all read.
  const replacing = new Map<string, CompletedWorkout[]>();

  parsed.workouts.forEach((w, i) => {
    const onDay = days.get(w.date) ?? [];
    if (alreadyIn(w, onDay)) { alreadyThere++; return; }
    const choice = yoursOn(days, ends, w.date).length > 0 ? (opts.days?.[w.date] ?? "skip") : null;
    if (choice === "skip") { skippedDays++; return; }
    const s = toSession(w, i);
    if (!s) return;
    for (const e of s.exercises) sets += e.sets.length;
    if (choice === "replace") replacing.set(w.date, [...(replacing.get(w.date) ?? []), s]);
    // A day of yours (Keep Both) keeps the file's free: only a day with
    // nothing of yours is the program's to take.
    else if (choice === "both") workouts.push(s);
    else workouts.push(placed(w, s));
    // A day with anything on it goes in only as it is now (saveImport).
    if (onDay.length > 0) seen[w.date] = onDay.map(x => x.id);
  });

  for (const [date, theirs] of replacing) {
    const yours = yoursOn(days, ends, date);
    // Yours with a place take the file's in time order, so a program day
    // stays a program day; any more of the file's come in free.
    const places = yours.filter(hasPlace);
    theirs.sort((a, b) => a.completedAt.localeCompare(b.completedAt));
    theirs.forEach((s, k) => workouts.push(places[k] ? inPlaceOf(s, places[k]) : s));
    replaced.push(...yours);
  }

  workouts.sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  return { workouts, replaced, seen, skippedDays, alreadyThere, intoProgram, sets, marks: countMarks(workouts) };
}
