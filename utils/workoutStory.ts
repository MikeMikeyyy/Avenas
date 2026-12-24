// utils/workoutStory.ts
//
// A finished workout as its story tells it (user pick B of the "Workout
// Complete Redesign" canvas, 2026-12-10): the pages swiped through after
// Finish (components/story/WorkoutStoryView.tsx), and the same pages a group
// opens from Group Activity when it's shared there (utils/groupWins.ts kind
// "session", 0079). Shared, it goes as it was told, so the group sees what
// its sharer saw.
//
//   1  the overview: time, volume (against the last time this day was done),
//      sets, PRs and exercises;
//   2  the records: PRs first (a weight PR's trophy, a rep PR's medal), then
//      the quieter bests (Best Set) and first times, never an Estimated 1RM
//      (user request, 2026-12-23: "I do not like how on the 2nd tab for PR's
//      it shows the estimated 1RM"; one that goes up with no heavier weight
//      is a Best Set too, so nothing's lost);
//   3  the exercises, each with its best set and its mark;
//   4  the muscles worked.
//
// Its PRs are the ones Home's achievement card is earned by
// (utils/achievements.ts detectWorkoutAchievements): a weight PR is a heaviest
// weight against a real previous best, a rep PR utils/repPrs.ts's. A first
// time ever logged is a first, never a PR.
//
// Pure (scripts/verify-workout-story.ts). Weights in canonical kg, shown in
// the viewer's unit. A story read back from the server is checked field by
// field (storyOf): anyone writes their own rows. Never notes or photos.
//
// Copy rule: no em dashes.

import { WORKOUT_MILESTONES } from "../constants/achievements";
import type { CustomExercise, SelectableMuscle } from "../constants/exercises";
import type { CompletedExercise, CompletedWorkout, SavedProgram } from "../constants/programs";
import { formatRepSet, formatWeight } from "./achievements";
import { isAssisted, liftBeats } from "./assisted";
import { exerciseIdentity } from "./exerciseNames";
import { RADAR_GROUPS } from "./muscleGroups";
import { displayWorkoutName } from "./programDays";
import { computeMuscleGroupStats, computeWorkoutTonnage } from "./progressStats";
import { loggedKg, toDisplayWeight, trimNumber } from "./units";
import { prevDayScopeFor, sessionIsOnDay } from "./workout";
import { computeSessionRecords, isRepRecord, ordinal } from "./workoutSummary";

/** A set as the story shows it: its weight (kg, null with none typed) and its
 *  reps, a hold's seconds. */
export type StorySet = { kg: number | null; reps: number | null; hold?: true; assisted?: true };

export type StoryExercise = {
  name: string;
  /** Working sets done. */
  sets: number;
  /** Its best working set: the heaviest (an assisted one's least help), the
   *  longest hold, at bodyweight the most reps. Null when none had numbers. */
  best: StorySet | null;
  /** A weight PR (the trophy) or, with none, a rep PR (the medal). */
  mark?: "pr" | "reps";
  /** Logged for the first time ever. */
  first?: true;
};

export type StoryPr =
  | { kind: "weight"; name: string; kg: number; prevKg: number; assisted?: true }
  | { kind: "reps"; name: string; kg: number; reps: number; prevReps: number; hold?: true; assisted?: true };

/** A best that isn't a PR: the Best Set (weight × reps). Its `kind` is kept as
 *  it was shared before (older builds read it), when an Estimated 1RM was one
 *  too, which is never shown now (above). */
export type StoryRecord = { kind: "bestSetVolume"; name: string; kg: number; prevKg: number; set?: { kg: number; reps: number } };

export type StoryFirst = { name: string; best: StorySet | null };

export type StoryMuscle = { group: SelectableMuscle; sets: number };

export type WorkoutStory = {
  /** The workout's name as shown. */
  name: string;
  /** Which of its person's workouts it was: their 47th. */
  number: number;
  durationSeconds: number;
  /** Weight moved, kg: weight × reps of every working set done (a hold's and
   *  an assisted lift's none). */
  volumeKg: number;
  /** Against the last time this day was done, percent, whole. Null with no
   *  last time, or no volume either time. */
  volumeChange: number | null;
  /** Working sets done. */
  sets: number;
  prs: StoryPr[];
  records: StoryRecord[];
  firsts: StoryFirst[];
  exercises: StoryExercise[];
  /** The groups trained, most sets first. */
  muscles: StoryMuscle[];
  /** The program this session finished: its name and length, and its
   *  achievement's id (utils/achievements.ts detectProgramAchievement), so a
   *  group showing the story shows that win in it, never again on its own. */
  program?: { name: string; weeks: number; winId: string };
};

/** What a story holds at most, so a shared one stays a few kilobytes (the
 *  server takes 8 KB: shared_wins_payload_size). */
export const STORY_MAX = { prs: 12, records: 8, firsts: 8, exercises: 24 } as const;
/** The most a shared story's JSON may run to, in UTF-8 bytes (as the server
 *  keeps it: a name in Chinese takes three a character, and counted in
 *  characters one was refused). Under the server's 8 KB with room for its own
 *  form, which adds a few bytes a value (scripts/verify-db.ts measures the
 *  biggest there can be against the real limit). */
export const STORY_MAX_BYTES = 4500;
const NAME_MAX = 80;

// ─── Built from the session ──────────────────────────────────────────────────

const workingDone = (ex: CompletedExercise) => ex.sets.filter(s => s.type === "working" && s.done);

const repsOf = (s: { reps: string }): number | null => {
  const n = parseFloat(s.reps);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** An exercise's best working set (StoryExercise.best). */
export function bestSetOf(ex: CompletedExercise): StorySet | null {
  const assisted = isAssisted(ex);
  const hold = !!ex.isIsometric;
  let best: StorySet | null = null;
  for (const s of workingDone(ex)) {
    const set: StorySet = {
      kg: loggedKg(s.weight), reps: repsOf(s),
      ...(hold ? { hold: true as const } : {}), ...(assisted ? { assisted: true as const } : {}),
    };
    if (set.kg === null && set.reps === null) continue;
    if (!best) { best = set; continue; }
    const better = hold
      // The longest hold, then the heavier.
      ? (set.reps ?? 0) > (best.reps ?? 0) || ((set.reps ?? 0) === (best.reps ?? 0) && (set.kg ?? 0) > (best.kg ?? 0))
      : set.kg !== null && best.kg === null ? true
      : set.kg !== null && best.kg !== null && set.kg !== best.kg ? liftBeats(set.kg, best.kg, assisted)
      : (set.kg === best.kg) && (set.reps ?? 0) > (best.reps ?? 0);
    if (better) best = set;
  }
  return best;
}

/** The last session of this one's day before it (utils/workout.ts
 *  sessionIsOnDay, the rule the Workout tab's "last time" reads by): its
 *  program's day, its saved workout, or a free workout of its name. */
export function lastTimeOnDay(
  workout: CompletedWorkout,
  prior: readonly CompletedWorkout[],
  program: SavedProgram | null,
): CompletedWorkout | null {
  const scope = prevDayScopeFor(
    { name: workout.workoutName, programId: workout.programId || undefined, dayId: workout.dayId, savedId: workout.savedId },
    program,
  );
  const before = prior
    .filter(w => w.id !== workout.id && (w.date < workout.date || (w.date === workout.date && w.completedAt < workout.completedAt)))
    .sort((a, b) => (b.date === a.date ? b.completedAt.localeCompare(a.completedAt) : b.date.localeCompare(a.date)));
  return before.find(w => sessionIsOnDay(w, scope)) ?? null;
}

/** `now` against `then`, percent, whole: null with nothing to compare. */
export function changeOf(now: number, then: number | null): number | null {
  if (then === null || then <= 0 || now <= 0) return null;
  return Math.round(((now - then) / then) * 100);
}

const cut = (name: string) => name.trim().slice(0, NAME_MAX);

/**
 * The story of `workout`, against every session before it (`prior`, which
 * must not hold it: computeSessionRecords' contract). `program`: the program
 * its day is in, for which earlier sessions were that day; `finished`: the
 * program it finished, when it did.
 */
export function buildStory(
  workout: CompletedWorkout,
  prior: readonly CompletedWorkout[],
  opts: { customs: CustomExercise[]; program: SavedProgram | null; finished?: SavedProgram | null },
): WorkoutStory {
  const before = prior.filter(w => w.id !== workout.id);
  const records = computeSessionRecords(workout, [...before]);

  // Each exercise once (two places of one lift on the day are one), in the
  // workout's order, only those with a working set done.
  const byIdentity = new Map<string, StoryExercise>();
  for (const ex of workout.exercises) {
    const done = workingDone(ex).length;
    if (done === 0 || !ex.name) continue;
    const id = exerciseIdentity(ex);
    const best = bestSetOf(ex);
    const had = byIdentity.get(id);
    if (!had) { byIdentity.set(id, { name: cut(ex.name), sets: done, best }); continue; }
    had.sets += done;
    if (best && (!had.best || (best.kg !== null && (had.best.kg === null || liftBeats(best.kg, had.best.kg, !!best.assisted))))) had.best = best;
  }
  const exercises = [...byIdentity.values()];
  const exerciseNamed = (name: string) => exercises.find(e => e.name === cut(name));

  const prs: StoryPr[] = [];
  const quiet: StoryRecord[] = [];
  const firsts: StoryFirst[] = [];
  for (const r of records) {
    const flag = r.assisted ? { assisted: true as const } : {};
    if (r.kind === "heaviest" && r.prevKg !== null) {
      prs.push({ kind: "weight", name: cut(r.exerciseName), kg: r.valueKg, prevKg: r.prevKg, ...flag });
    } else if (r.kind === "heaviest") {
      firsts.push({ name: cut(r.exerciseName), best: exerciseNamed(r.exerciseName)?.best ?? null });
    } else if (isRepRecord(r)) {
      prs.push({
        kind: "reps", name: cut(r.exerciseName), kg: r.valueKg, reps: r.reps, prevReps: r.prevReps,
        ...(r.hold ? { hold: true as const } : {}), ...flag,
      });
    } else if (r.prevKg !== null && r.kind === "bestSetVolume") {
      quiet.push({
        kind: r.kind, name: cut(r.exerciseName), kg: r.valueKg, prevKg: r.prevKg,
        ...(r.weightKg !== undefined && r.reps !== undefined ? { set: { kg: r.weightKg, reps: r.reps } } : {}),
      });
    }
  }
  for (const e of exercises) {
    if (prs.some(p => p.kind === "weight" && p.name === e.name)) e.mark = "pr";
    else if (prs.some(p => p.kind === "reps" && p.name === e.name)) e.mark = "reps";
    if (firsts.some(f => f.name === e.name)) e.first = true;
  }

  const stats = computeMuscleGroupStats([workout], opts.customs);
  const muscles = RADAR_GROUPS
    .map(group => ({ group, sets: stats[group].sets > 0 ? Math.max(1, Math.round(stats[group].sets)) : 0 }))
    .filter(m => m.sets > 0)
    .sort((a, b) => b.sets - a.sets);

  const volumeKg = computeWorkoutTonnage(workout);
  const last = lastTimeOnDay(workout, before, opts.program);
  const finished = opts.finished ?? null;

  return {
    name: cut(displayWorkoutName(workout.workoutName)) || "Workout",
    number: before.length + 1,
    durationSeconds: Math.max(0, Math.round(workout.durationSeconds)),
    volumeKg: Math.round(volumeKg * 10) / 10,
    volumeChange: changeOf(volumeKg, last ? computeWorkoutTonnage(last) : null),
    sets: exercises.reduce((n, e) => n + e.sets, 0),
    prs: prs.slice(0, STORY_MAX.prs),
    records: quiet.slice(0, STORY_MAX.records),
    firsts: firsts.slice(0, STORY_MAX.firsts),
    exercises: exercises.slice(0, STORY_MAX.exercises),
    muscles,
    ...(finished && finished.totalWeeks > 0
      ? { program: { name: cut(finished.name), weeks: finished.totalWeeks, winId: `program:${finished.id}:${finished.startDate}` } }
      : {}),
  };
}

/** Whether its number is a workout milestone (constants/achievements.ts). */
export const isMilestone = (story: Pick<WorkoutStory, "number">) => WORKOUT_MILESTONES.includes(story.number);

/** `text`'s length in UTF-8 bytes. */
export function utf8Bytes(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) { n += 4; i += 1; } // a pair: one character, four bytes
    else n += 3;
  }
  return n;
}

/** `story` as it's shared: within STORY_MAX_BYTES, the quieter parts going
 *  first (the records, the first times, then the last exercises, then the
 *  last PRs). */
export function storyPayload(story: WorkoutStory): WorkoutStory {
  const out: WorkoutStory = {
    ...story,
    prs: [...story.prs], records: [...story.records], firsts: [...story.firsts], exercises: [...story.exercises],
  };
  const over = () => utf8Bytes(JSON.stringify(out)) > STORY_MAX_BYTES;
  while (over() && out.records.length > 0) out.records.pop();
  while (over() && out.firsts.length > 0) out.firsts.pop();
  while (over() && out.exercises.length > 1) out.exercises.pop();
  while (over() && out.prs.length > 1) out.prs.pop();
  return out;
}

// ─── Read back ───────────────────────────────────────────────────────────────

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim().slice(0, NAME_MAX) : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e7 ? v : null);
const whole = (v: unknown): number | null => {
  const n = num(v);
  return n === null ? null : Math.round(n);
};
const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
const flag = <K extends string>(key: K, on: unknown) => (on === true ? ({ [key]: true } as { [P in K]: true }) : {});

function setOf(v: unknown): StorySet | null {
  const s = obj(v);
  if (!s) return null;
  const kg = s.kg === null ? null : num(s.kg);
  const reps = s.reps === null ? null : num(s.reps);
  if ((s.kg !== null && kg === null) || (s.reps !== null && reps === null) || (kg === null && reps === null)) return null;
  return { kg, reps, ...flag("hold", s.hold), ...flag("assisted", s.assisted) };
}

/** A story read back from a shared row, or null when it isn't one this app
 *  can tell: every field checked, every list cut to what one can hold. */
export function storyOf(payload: unknown): WorkoutStory | null {
  const p = obj(payload);
  if (!p) return null;
  const name = text(p.name);
  const number = whole(p.number);
  const durationSeconds = whole(p.durationSeconds);
  const volumeKg = num(p.volumeKg);
  const sets = whole(p.sets);
  if (!name || number === null || number < 1 || durationSeconds === null || volumeKg === null || sets === null) return null;
  const change = typeof p.volumeChange === "number" && Number.isFinite(p.volumeChange) && Math.abs(p.volumeChange) < 100000
    ? Math.round(p.volumeChange) : null;

  const prs = list(p.prs, STORY_MAX.prs).flatMap((v): StoryPr[] => {
    const r = obj(v);
    const n = text(r?.name);
    const kg = num(r?.kg);
    if (!r || !n || kg === null) return [];
    if (r.kind === "weight") {
      const prevKg = num(r.prevKg);
      return prevKg === null ? [] : [{ kind: "weight", name: n, kg, prevKg, ...flag("assisted", r.assisted) }];
    }
    if (r.kind === "reps") {
      const reps = num(r.reps);
      const prevReps = num(r.prevReps);
      return reps === null || prevReps === null ? []
        : [{ kind: "reps", name: n, kg, reps, prevReps, ...flag("hold", r.hold), ...flag("assisted", r.assisted) }];
    }
    return [];
  });
  const records = list(p.records, STORY_MAX.records).flatMap((v): StoryRecord[] => {
    const r = obj(v);
    const n = text(r?.name);
    const kg = num(r?.kg);
    const prevKg = num(r?.prevKg);
    // An Estimated 1RM an older build shared isn't shown (above).
    if (!r || !n || kg === null || prevKg === null || r.kind !== "bestSetVolume") return [];
    const s = obj(r.set);
    const setKg = num(s?.kg);
    const setReps = num(s?.reps);
    return [{ kind: r.kind, name: n, kg, prevKg, ...(setKg !== null && setReps !== null ? { set: { kg: setKg, reps: setReps } } : {}) }];
  });
  const firsts = list(p.firsts, STORY_MAX.firsts).flatMap((v): StoryFirst[] => {
    const f = obj(v);
    const n = text(f?.name);
    return n ? [{ name: n, best: setOf(f?.best) }] : [];
  });
  const exercises = list(p.exercises, STORY_MAX.exercises).flatMap((v): StoryExercise[] => {
    const e = obj(v);
    const n = text(e?.name);
    const count = whole(e?.sets);
    if (!e || !n || count === null || count < 1) return [];
    return [{
      name: n, sets: count, best: setOf(e.best),
      ...(e.mark === "pr" || e.mark === "reps" ? { mark: e.mark } : {}), ...flag("first", e.first),
    }];
  });
  const muscles = list(p.muscles, RADAR_GROUPS.length).flatMap((v): StoryMuscle[] => {
    const m = obj(v);
    const group = RADAR_GROUPS.find(g => g === m?.group);
    const count = whole(m?.sets);
    return group && count !== null && count > 0 ? [{ group, sets: count }] : [];
  });
  const prog = obj(p.program);
  const progName = text(prog?.name);
  const weeks = whole(prog?.weeks);
  const winId = typeof prog?.winId === "string" ? prog.winId.slice(0, 200) : null;

  return {
    name, number, durationSeconds, volumeKg, volumeChange: change, sets,
    prs, records, firsts, exercises, muscles,
    ...(progName && weeks !== null && weeks > 0 && winId ? { program: { name: progName, weeks, winId } } : {}),
  };
}

// ─── In words ────────────────────────────────────────────────────────────────

/** "YOUR" for the person who did it, "THEIR" for anyone else reading it. */
const whose = (isMe: boolean) => (isMe ? "your" : "their");

/** The overview's small line over its title: "PUSH DAY · YOUR 47TH WORKOUT";
 *  a milestone's "PUSH DAY · A MILESTONE"; a finished program's its name and
 *  length. Upper case is the page's to apply. */
export function storyEyebrow(story: WorkoutStory, isMe: boolean): string {
  if (story.program) {
    return `${story.program.name} · ${story.program.weeks === 1 ? "its whole week" : `all ${story.program.weeks} weeks`}`;
  }
  if (isMilestone(story)) return `${story.name} · a milestone`;
  return `${story.name} · ${whose(isMe)} ${ordinal(story.number)} workout`;
}

/** The overview's title, two lines: "Workout complete", "Program complete",
 *  "100 workouts". */
export function storyTitle(story: WorkoutStory): [string, string] {
  if (story.program) return ["Program", "complete"];
  if (isMilestone(story)) return [`${story.number}`, "workouts"];
  return ["Workout", "complete"];
}

/** Under the volume: "lifted, 6% more than your last Push Day". */
export function volumeLine(story: Pick<WorkoutStory, "name" | "volumeChange">, isMe: boolean): string {
  const c = story.volumeChange;
  if (c === null) return "lifted";
  const last = `${whose(isMe)} last ${story.name}`;
  if (c === 0) return `lifted, the same as ${last}`;
  return `lifted, ${Math.abs(c)}% ${c > 0 ? "more" : "less"} than ${last}`;
}

/** "6,780 kg" in the viewer's unit. */
export function volumeText(kg: number, isKg: boolean): string {
  return `${Math.round(toDisplayWeight(kg, isKg)).toLocaleString()} ${isKg ? "kg" : "lbs"}`;
}

/** A set as a tile shows it: "100 kg × 6", "12 reps", "20 kg, 60 s". */
export function setText(set: StorySet | null, isKg: boolean): string {
  if (!set) return "Done";
  if (set.kg === null) return set.hold ? `${trimNumber(set.reps ?? 0, 1)} s` : `${trimNumber(set.reps ?? 0, 1)} ${set.reps === 1 ? "rep" : "reps"}`;
  if (set.reps === null) return formatWeight(set.kg, isKg);
  return formatRepSet({ weightKg: set.kg, reps: set.reps, hold: set.hold }, isKg);
}

/** A PR as the records page shows it: the small line over it, the number,
 *  and what it beat by in gold. */
export function prWords(pr: StoryPr, isKg: boolean): { over: string; value: string; gain: string } {
  if (pr.kind === "weight") {
    const step = Math.abs(pr.kg - pr.prevKg);
    if (pr.assisted) {
      return {
        over: `${pr.name} · assistance`,
        value: pr.kg > 0 ? formatWeight(pr.kg, isKg) : "None",
        gain: `down ${formatWeight(step, isKg)}`,
      };
    }
    return { over: pr.name, value: formatWeight(pr.kg, isKg), gain: `up ${formatWeight(step, isKg)}` };
  }
  const at = pr.kg > 0 ? ` · ${formatWeight(pr.kg, isKg)}${pr.assisted ? " help" : ""}` : "";
  const value = pr.hold ? `${trimNumber(pr.reps, 1)} s` : `${trimNumber(pr.reps, 1)} ${pr.reps === 1 ? "rep" : "reps"}`;
  return { over: `${pr.name}${at}`, value, gain: `up from ${trimNumber(pr.prevReps, 1)}${pr.hold ? " s" : ""}` };
}

/** One of the quieter bests: "Best set · Bench Press", "100 kg × 5", "up
 *  12.5 kg". */
export function recordWords(r: StoryRecord, isKg: boolean): { over: string; value: string; gain: string } {
  const over = `Best set · ${r.name}`;
  const value = r.set
    ? formatRepSet({ weightKg: r.set.kg, reps: r.set.reps }, isKg)
    : `${Math.round(toDisplayWeight(r.kg, isKg))} ${isKg ? "kg" : "lbs"}`;
  return { over, value, gain: `up ${formatWeight(Math.abs(r.kg - r.prevKg), isKg)}` };
}

/** The records page's title: "3 new PRs", else "New bests" or "First times". */
export function recordsTitle(story: WorkoutStory): string {
  const n = story.prs.length;
  if (n > 0) return n === 1 ? "1 new PR" : `${n} new PRs`;
  return story.records.length > 0 ? "New bests" : "First times";
}

/** Whether the records page is shown at all. */
export const hasRecords = (story: WorkoutStory) => story.prs.length + story.records.length + story.firsts.length > 0;

/** The muscles page's title: "Chest led the way", "Chest and Arms led the
 *  way", or for three or more level, "An all-round session". */
export function musclesTitle(muscles: readonly StoryMuscle[]): string {
  if (muscles.length === 0) return "";
  const top = muscles.filter(m => m.sets === muscles[0].sets);
  if (top.length === 1) return `${top[0].group} led the way`;
  if (top.length === 2) return `${top[0].group} and ${top[1].group} led the way`;
  return "An all-round session";
}

/** The kind of moment it was, for the celebration (utils/celebration.ts). */
export function storyMoment(story: WorkoutStory): { programDone: boolean; milestone: boolean; weightPr: boolean; repPr: boolean } {
  return {
    programDone: !!story.program,
    milestone: isMilestone(story),
    weightPr: story.prs.some(p => p.kind === "weight"),
    repPr: story.prs.some(p => p.kind === "reps"),
  };
}
