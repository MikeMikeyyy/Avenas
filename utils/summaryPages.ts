// utils/summaryPages.ts
//
// The words and numbers of the pages after Finish (components/summary/
// WorkoutSummaryPages.tsx; user pick, the "Workout Complete Redesign"
// canvas's first row and its A pages, 2026-12-10) that the story's own
// (utils/workoutStory.ts) don't already give: what heads the first page with
// each celebration, the session's top set, the volume it beat, this week's
// days and each row of its records. Read off the same WorkoutStory a group
// is shown when the workout's shared, so the two never disagree. Pure,
// RN-free.

import type { CompletedWorkout } from "../constants/programs";
import { formatWeight } from "./achievements";
import { addDaysYMD } from "./dates";
import { RADAR_GROUPS } from "./muscleGroups";
import { namesList } from "./supersets";
import { clearlyMore, trimNumber } from "./units";
import { weekStartFor } from "./weekSchedule";
import {
  recordWords, setText, storyEyebrow, storyMoment,
  type StoryFirst, type StoryPr, type StoryRecord, type StorySet, type WorkoutStory,
} from "./workoutStory";
import { ordinal } from "./workoutSummary";

// ─── What heads the first page ───────────────────────────────────────────────

/** Its mark: the tick; Gold Rush's trophy, or the medal for a rep PR alone;
 *  a milestone's number ("100" and its "th"); a finished program's mark. */
export type SummaryHero =
  | { kind: "tick" }
  | { kind: "trophy" }
  | { kind: "medal" }
  | { kind: "number"; digits: string; suffix: string }
  | { kind: "program" };

export type SummaryHead = { hero: SummaryHero; title: string; subtitle: string };

/** What heads the first page, by the kind of moment it was, the same rule as
 *  the celebration that plays over it (utils/celebration.ts celebrationFor):
 *  a finished program or a milestone, then a weight PR, then a rep PR, else
 *  "Nice work!". A PR's own words go under its title, as the canvas has
 *  them: "Bench Press · 100 kg, up from 97.5 kg". */
export function summaryHead(story: WorkoutStory, isKg: boolean): SummaryHead {
  const moment = storyMoment(story);
  const line = storyEyebrow(story, true);
  if (moment.programDone) return { hero: { kind: "program" }, title: "Program complete!", subtitle: line };
  if (moment.milestone) {
    const digits = `${story.number}`;
    return {
      hero: { kind: "number", digits, suffix: ordinal(story.number).slice(digits.length) },
      title: `${story.number} workouts!`,
      subtitle: line,
    };
  }
  const n = story.prs.length;
  if (moment.weightPr) {
    const pr = story.prs.find(p => p.kind === "weight");
    return { hero: { kind: "trophy" }, title: n === 1 ? "New PR!" : `${n} new PRs!`, subtitle: pr ? prLine(pr, isKg) : line };
  }
  if (moment.repPr) {
    const pr = story.prs.find(p => p.kind === "reps");
    return { hero: { kind: "medal" }, title: n === 1 ? "New rep PR!" : `${n} new rep PRs!`, subtitle: pr ? prLine(pr, isKg) : line };
  }
  return { hero: { kind: "tick" }, title: "Nice work!", subtitle: line };
}

/** A PR in a line: "Bench Press · 100 kg, up from 97.5 kg", "Lateral Raise ·
 *  15 reps at 12 kg, up from 12", "Plank · 90 s, up from 60 s". */
export function prLine(pr: StoryPr, isKg: boolean): string {
  if (pr.kind === "weight") {
    if (pr.assisted) {
      const now = pr.kg > 0 ? `${formatWeight(pr.kg, isKg)} help` : "no help";
      return `${pr.name} · ${now}, down from ${formatWeight(pr.prevKg, isKg)}`;
    }
    return `${pr.name} · ${formatWeight(pr.kg, isKg)}, up from ${formatWeight(pr.prevKg, isKg)}`;
  }
  const unit = pr.hold ? " s" : "";
  const done = pr.hold ? `${trimNumber(pr.reps, 1)} s` : `${trimNumber(pr.reps, 1)} ${pr.reps === 1 ? "rep" : "reps"}`;
  const at = pr.kg > 0 ? ` at ${formatWeight(pr.kg, isKg)}${pr.assisted ? " help" : ""}` : "";
  return `${pr.name} · ${done}${at}, up from ${trimNumber(pr.prevReps, 1)}${unit}`;
}

/** The chip under the title, only when the session beat the last time this
 *  day was done: "6% more volume than your last Push Day". */
export function volumeBeat(story: Pick<WorkoutStory, "name" | "volumeChange">): string | null {
  const c = story.volumeChange;
  return c !== null && c > 0 ? `${c}% more volume than your last ${story.name}` : null;
}

// ─── The top set ─────────────────────────────────────────────────────────────

export type TopSet = { name: string; set: StorySet & { kg: number }; pr: boolean };

/** The heaviest set of the session, more reps between two the same: its
 *  lift, the set and whether it was a weight PR (the trophy beside it). A
 *  hold, an assisted lift (where less is better) and a set with no weight
 *  are never it; none when that leaves nothing. */
export function topSetOf(story: Pick<WorkoutStory, "exercises">): TopSet | null {
  let top: TopSet | null = null;
  for (const e of story.exercises) {
    const s = e.best;
    if (!s || s.kg === null || s.kg <= 0 || s.hold || s.assisted) continue;
    const heavier = !top || clearlyMore(s.kg, top.set.kg);
    const same = !!top && !clearlyMore(s.kg, top.set.kg) && !clearlyMore(top.set.kg, s.kg);
    if (heavier || (same && (s.reps ?? 0) > (top?.set.reps ?? 0))) {
      top = { name: e.name, set: { ...s, kg: s.kg }, pr: e.mark === "pr" };
    }
  }
  return top;
}

// ─── This week ───────────────────────────────────────────────────────────────

export type WeekDay = {
  ymd: string;
  /** "M", "T", "W" ... */
  letter: string;
  trained: boolean;
  /** The session's own day, ringed. */
  today: boolean;
  /** Still to come this week: a dashed circle. */
  toCome: boolean;
};

const LETTERS = ["M", "T", "W", "T", "F", "S", "S"] as const;

/** The week the session's day is in, Monday first, each day trained or not,
 *  and how many workouts it's had so far. `history` holds the session just
 *  finished. */
export function weekOf(history: readonly Pick<CompletedWorkout, "date">[], todayYMD: string): { days: WeekDay[]; workouts: number } {
  const start = weekStartFor(todayYMD);
  const end = addDaysYMD(start, 6);
  const trained = new Set<string>();
  let workouts = 0;
  for (const w of history) {
    if (w.date < start || w.date > end) continue;
    trained.add(w.date);
    workouts++;
  }
  const days = LETTERS.map((letter, i) => {
    const ymd = addDaysYMD(start, i);
    return { ymd, letter, trained: trained.has(ymd), today: ymd === todayYMD, toCome: ymd > todayYMD };
  });
  return { days, workouts };
}

// ─── The records page ────────────────────────────────────────────────────────

/** One of its rows: a PR (the trophy, or the medal for reps), another best,
 *  or a first. `gain` is what it beat by, or a first's "Your starting point". */
export type SummaryRow = { name: string; detail: string; value: string; gain: string; mark: "trophy" | "medal" | "best" | "first" };

export function prRow(pr: StoryPr, isKg: boolean): SummaryRow {
  if (pr.kind === "weight") {
    const step = formatWeight(Math.abs(pr.kg - pr.prevKg), isKg);
    if (pr.assisted) {
      return {
        name: pr.name, detail: "Least help", mark: "trophy",
        value: pr.kg > 0 ? formatWeight(pr.kg, isKg) : "None",
        gain: `${step} less`,
      };
    }
    return { name: pr.name, detail: "Heaviest weight", value: formatWeight(pr.kg, isKg), gain: `▲ ${step}`, mark: "trophy" };
  }
  const at = pr.kg > 0 ? ` at ${formatWeight(pr.kg, isKg)}${pr.assisted ? " help" : ""}` : "";
  return {
    name: pr.name,
    detail: `${pr.hold ? "Longest hold" : "Rep PR"}${at}`,
    value: pr.hold ? `${trimNumber(pr.reps, 1)} s` : `${trimNumber(pr.reps, 1)} ${pr.reps === 1 ? "rep" : "reps"}`,
    gain: `up from ${trimNumber(pr.prevReps, 1)}${pr.hold ? " s" : ""}`,
    mark: "medal",
  };
}

export function recordRow(r: StoryRecord, isKg: boolean): SummaryRow {
  return {
    name: r.name,
    detail: r.kind === "oneRepMax" ? "Estimated 1RM" : "Best set",
    value: recordWords(r, isKg).value,
    gain: `▲ ${formatWeight(Math.abs(r.kg - r.prevKg), isKg)}`,
    mark: "best",
  };
}

export function firstRow(f: StoryFirst, isKg: boolean): SummaryRow {
  return { name: f.name, detail: "First time logged", value: setText(f.best, isKg), gain: "Your starting point", mark: "first" };
}

/** The line under the records page's title (utils/workoutStory.ts
 *  recordsTitle). */
export function recordsLine(story: Pick<WorkoutStory, "prs" | "records">): string {
  if (story.prs.length > 0) return "Your best ever on these";
  return story.records.length > 0 ? "Your best yet on these" : "Your starting points";
}

// ─── The exercises and muscles pages ─────────────────────────────────────────

/** Under the exercises page's title: "18 working sets · 6,780 kg". */
export function exercisesLine(story: Pick<WorkoutStory, "sets" | "volumeKg">, volume: string): string {
  const sets = `${story.sets} working ${story.sets === 1 ? "set" : "sets"}`;
  return story.volumeKg > 0 ? `${sets} · ${volume}` : sets;
}

/** An exercise's line: "3 sets · best 100 kg × 6". */
export function exerciseLine(e: { sets: number; best: StorySet | null }, isKg: boolean): string {
  const sets = `${e.sets} ${e.sets === 1 ? "set" : "sets"}`;
  return e.best ? `${sets} · best ${setText(e.best, isKg)}` : sets;
}

/** Under the muscles page's bars: "Rested today: Back, Legs and Core"; none
 *  when every group was trained. */
export function restedLine(story: Pick<WorkoutStory, "muscles">): string | null {
  const rested = RADAR_GROUPS.filter(g => !story.muscles.some(m => m.group === g));
  return rested.length > 0 && rested.length < RADAR_GROUPS.length ? `Rested today: ${namesList(rested)}` : null;
}
