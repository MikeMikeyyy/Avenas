// utils/setMarks.ts
//
// A logged set's marks (user request and decisions, 2026-11-26, the "Drop
// Sets, Failure and Effort" canvas): a drop set, a set taken to failure, and
// how hard it was (RPE). Hevy and Strong record all three, and an import used
// to leave them behind. Phase 1 keeps them: an import brings them
// (utils/workoutImport.ts), the export writes them (utils/workoutExport.ts),
// and the screens that show a logged session show them. Phase 2 logs them on
// the Workout tab: Add Drop Set in an exercise's ··· sheet, any but a timed
// hold (dropSetFits), and the effort chips in the row of the set just ticked,
// each behind its Settings switch (utils/setLoggingStore.ts). An exercise can
// have any number of drop sets, anywhere after a straight set (user request,
// 2026-11-27): the builder adds them one a tap, and a tap on a set's number
// goes 1 → W → D → 1 (kindAfterTap), the builder's 1 → W → F → D → 1, F a set
// the program says to take to failure (badgeAfterTap; 2026-12-09, below). In
// the exercise sheet every page's numbers tap that way again (user request,
// 2026-12-23: "I want to add that back", after adding a warm-up, removing the
// set that had been one and typing its numbers in again): tapKindAt, and on
// the Workout tab, whose warm-ups come first, tabKindTap.
//
// A drop set is a working set with a mark, never a kind of its own
// (CompletedSet.drop): about 30 files ask whether a set is a working set, and
// a drop set answers yes, so the trophy, volume, charts and Compare count it.
// Two rules keep it apart: it never earns or sets a rep PR (utils/repPrs.ts;
// user decision: more reps at a lighter weight straight after a heavy set
// would earn one most sessions), and a working set's "last time" never reads
// it (utils/workout.ts formatPrevSets). Failure is a mark on a set, not a kind
// (user decision). Effort is kept as RPE, 1 to 10 in halves; RIR is 10 less
// it (which one shows is phase 2's Settings).
//
// Pure + RN-free (scripts/verify-set-marks.ts).

import type { CompletedSet, CompletedWorkout, ProgramSet } from "../constants/programs";
import type { RowKind } from "./setRows";
import { trimNumber } from "./units";

type Marked = Pick<CompletedSet, "type" | "drop" | "failure" | "rpe">;

/** An RPE as kept: 1 to 10, to the nearest half. Anything else (none, 0, a
 *  number a file got wrong) is none. */
export function normalRpe(n: number | null | undefined): number | undefined {
  if (n === null || n === undefined || !Number.isFinite(n)) return undefined;
  const r = Math.round(n * 2) / 2;
  return r >= 1 && r <= 10 ? r : undefined;
}

/** A set's marks as stored: a drop only on a working set, an RPE only a good
 *  one, nothing for none. Spread into a set. */
export function marksFor(m: { drop?: boolean; failure?: boolean; rpe?: number | null }, type: CompletedSet["type"]):
  Pick<CompletedSet, "drop" | "failure" | "rpe"> {
  const rpe = normalRpe(m.rpe);
  return {
    ...(m.drop && type === "working" ? { drop: true as const } : {}),
    ...(m.failure ? { failure: true as const } : {}),
    ...(rpe !== undefined ? { rpe } : {}),
  };
}

/** Whether a set is a drop set (only a working set can be). */
export function isDropSet(s: Pick<CompletedSet, "type" | "drop">): boolean {
  return s.type === "working" && s.drop === true;
}

/**
 * Each set's label, as every screen shows a session's sets: "W" for a
 * warm-up, "D" for a drop set, and the working sets numbered among
 * themselves, a drop set taking no number (1, 2, D, 3).
 */
export function setLabels(sets: readonly Pick<CompletedSet, "type" | "drop">[]): string[] {
  let n = 0;
  return sets.map(s => (s.type === "warmup" ? "W" : isDropSet(s) ? "D" : String(++n)));
}

/** Which way effort reads (Settings' Effort As): RPE as kept, or RIR, reps
 *  left in the tank, 10 less it. Kept as RPE either way. */
export type EffortScale = "rpe" | "rir";

/** The RPEs the effort chips offer, easiest first (6: plenty left, 10: none). */
export const EFFORT_RPES: readonly number[] = [6, 7, 7.5, 8, 8.5, 9, 9.5, 10];

/** An RPE as its scale reads it: 8 is "8" as RPE, "2" as RIR. */
export function effortValueText(rpe: number, scale: EffortScale): string {
  return trimNumber(scale === "rir" ? 10 - rpe : rpe, 1);
}

/** A set's effort as its small mark beside the reps: "F" taken to failure,
 *  "@8" its RPE (or "RIR 2"), null for neither. Failure wins: it's RPE 10
 *  anyway. */
export function effortMark(s: Pick<CompletedSet, "failure" | "rpe">, scale: EffortScale = "rpe"): { text: string; failure: boolean } | null {
  if (s.failure) return { text: "F", failure: true };
  const rpe = normalRpe(s.rpe);
  if (rpe === undefined) return null;
  return { text: scale === "rir" ? `RIR ${effortValueText(rpe, scale)}` : `@${effortValueText(rpe, scale)}`, failure: false };
}

/** A set's marks in words, for a line of text or a screen reader: "drop set,
 *  to failure", "RPE 8" (or "RIR 2"). Empty for none. */
export function marksInWords(s: Marked, scale: EffortScale = "rpe"): string {
  const rpe = normalRpe(s.rpe);
  return [
    isDropSet(s) ? "drop set" : "",
    s.failure ? "to failure" : "",
    !s.failure && rpe !== undefined ? `${scale === "rir" ? "RIR" : "RPE"} ${effortValueText(rpe, scale)}` : "",
  ].filter(Boolean).join(", ");
}

/** A rating as the chips give it: an RPE, failure, or null for none (Clear). */
export type EffortPick = { rpe: number } | { failure: true } | null;

/** `s` rated `pick`: its RPE or failure as picked, the other gone; null
 *  takes both away. Its drop set mark, numbers and tick stay. */
export function withEffort<S extends Pick<CompletedSet, "rpe" | "failure">>(s: S, pick: EffortPick): S {
  const { rpe: _rpe, failure: _failure, ...rest } = s;
  if (!pick) return rest as S;
  if ("failure" in pick) return { ...rest, failure: true } as S;
  const rpe = normalRpe(pick.rpe);
  return (rpe === undefined ? rest : { ...rest, rpe }) as S;
}

/** The chips' pick a set already has, to show it chosen. */
export function effortPickOf(s: Pick<CompletedSet, "rpe" | "failure">): EffortPick {
  if (s.failure) return { failure: true };
  const rpe = normalRpe(s.rpe);
  return rpe === undefined ? null : { rpe };
}

/**
 * A Workout tab set whose effort chips are open (`toRate`, in the draft only;
 * Finish copies none of it): a working set as it's ticked, on the page, the
 * timer screen or the lock screen, while its exercise logs effort. They go at
 * a pick, Skip or an untick, and at nothing else: another tick leaves them, so
 * every set still to rate keeps its own, and a set ticked on the lock screen,
 * where there are no chips, is there to rate when the app is opened (user
 * request, 2026-11-27). That was a setting, Rate Every Set, with the next tick
 * shutting them when it was off; it's gone and this is how it always is (user
 * decision, 2026-12-08).
 */
export type Rated = { done: boolean; toRate?: true };

/** Whether `s`'s chips are open: ticked, a working set, still to rate. */
export function ratingAsked(s: Rated, type: CompletedSet["type"]): boolean {
  return s.done && type === "working" && s.toRate === true;
}

/** `s` with its chips open (ask) or put away. */
export function withRatingAsked<S extends Rated>(s: S, ask: boolean): S {
  if (ask) return s.toRate ? s : { ...s, toRate: true };
  if (!s.toRate) return s;
  const { toRate: _toRate, ...rest } = s;
  return rest as S;
}

/**
 * Whether a drop set fits an exercise: any but a timed hold, whose reps are
 * seconds. It used to need a weight to drop from on a working set, typed
 * today, there last time or in the program (user request, 2026-11-26: "it
 * might not be for every exercise"), so a new lift had no + Drop Set till a
 * weight was typed and it couldn't be found (user report, 2026-11-27: "i cant
 * see the + drop set now though"; the user's pick: show it always, push-ups
 * and the treadmill too). Equipment can't tell a lift from cardio (a
 * treadmill is a "Machine", as a leg press is), so nothing else is asked.
 */
export function dropSetFits(ex: { hold: boolean }): boolean {
  return !ex.hold;
}

/** `s` no longer a drop set: a set moved among the warm-ups (the Workout
 *  tab's sets have their kind by the list they're in). */
export function withoutDrop<S extends { drop?: true }>(s: S): S {
  const { drop: _drop, ...rest } = s;
  return rest as S;
}

/** A set made a warm-up: never a drop set and never rated, so both marks go.
 *  Nobody rates a warm-up, so nowhere offers to change one's effort, and an
 *  RPE the switch kept sat on it for good (user report, 2026-11-27: "if we
 *  switch to warmup remove the rpe"). A drop set keeps its effort: it's rated
 *  as any working set is. */
export function asWarmUp<S extends { drop?: true; rpe?: number; failure?: true }>(s: S): S {
  const { drop: _drop, rpe: _rpe, failure: _failure, ...rest } = s;
  return rest as S;
}

/** A set switched to `type`: a warm-up loses its drop set mark and its
 *  effort (asWarmUp); a working set keeps both. */
export function withSetType<S extends Pick<CompletedSet, "type" | "drop" | "rpe" | "failure">>(s: S, type: CompletedSet["type"]): S {
  if (type === "working") return { ...s, type };
  return { ...asWarmUp(s), type } as S;
}

/** A set's kind: a warm-up, a straight working set, or a drop set. */
export function kindOf(s: Pick<CompletedSet, "type" | "drop">): RowKind {
  return s.type === "warmup" ? "warmup" : isDropSet(s) ? "drop" : "working";
}

/**
 * What a tap on set `idx`'s number makes it (user request, 2026-11-27: "click
 * the set number similar to it going to warm up where if we click again it
 * will go to the drop set"): a numbered set a warm-up, a warm-up a drop set,
 * a drop set a numbered set again, 1 → W → D → 1. The same in every exercise
 * sheet and on a logged workout's card (tapKindAt, which keeps an exercise's
 * last straight set); the builder's has a set to failure before the
 * drop set, 1 → W → F → D → 1 (badgeAfterTap). A drop set only where one fits
 * (dropFitsAt), so the top set goes W → 1. Otherwise a warm-up goes back to a
 * numbered set, as it always did.
 */
export function kindAfterTap(
  sets: readonly Pick<CompletedSet, "type" | "drop">[],
  idx: number,
  opts: { drops: boolean; hold: boolean },
): RowKind {
  const s = sets[idx];
  if (!s || isDropSet(s)) return "working";
  if (s.type === "working") return "warmup";
  return dropFitsAt(sets, idx, opts) ? "drop" : "working";
}

/** Whether a tap can make set `idx` a drop set: Settings' Drop Sets on, never
 *  a timed hold, and only after a straight set, the one it drops from. */
function dropFitsAt(sets: readonly Pick<CompletedSet, "type" | "drop">[], idx: number, opts: { drops: boolean; hold: boolean }): boolean {
  return opts.drops && !opts.hold && sets.slice(0, idx).some(x => kindOf(x) === "working");
}

/** What a tap on a set's number in the exercise sheet does (components/
 *  ExerciseSheet.tsx): the kind it makes it, and whether its row stays where
 *  it is. It does everywhere but on the Workout tab, where a set made a
 *  warm-up goes up among the warm-ups and one made a working set again goes
 *  back down among the working sets (tabKindTap). */
export type KindTap = { to: RowKind; stays: boolean };

type Kinded = Pick<CompletedSet, "type" | "drop">;
type TapOpts = { drops: boolean; hold: boolean };

/**
 * What a tap on set `idx`'s number makes it where it stands (kindAfterTap),
 * or null where it can't change it: an exercise keeps one straight set, as
 * its − does in the sheet, and every drop set a straight set before it to drop
 * from (user request, 2026-12-23). So the last straight set never becomes a
 * warm-up, nor the first while a drop set after it has no other straight set
 * before it. A drop set and a warm-up can always change.
 */
export function tapKindAt(sets: readonly Kinded[], idx: number, opts: TapOpts): RowKind | null {
  if (!sets[idx]) return null;
  const kind = kindAfterTap(sets, idx, opts);
  return kind !== "warmup" || canStopBeingStraight(sets, idx) ? kind : null;
}

/** Whether straight set `idx` can stop being one: another is left, and no drop
 *  set after it is left with none before it. A drop set already with none
 *  before it (an import's) is no reason to keep it. */
function canStopBeingStraight(sets: readonly Kinded[], idx: number): boolean {
  if (!sets.some((s, i) => i !== idx && kindOf(s) === "working")) return false;
  let straightBefore = sets.slice(0, idx).some(s => kindOf(s) === "working");
  for (const s of sets.slice(idx + 1)) {
    const kind = kindOf(s);
    if (kind === "working") straightBefore = true;
    else if (kind === "drop" && !straightBefore) return false;
  }
  return true;
}

/** What a tap on each of `sets`' numbers does where it stands (tapKindAt):
 *  Log Workout's and a logged workout's, in their order. */
export function kindTapsOf(sets: readonly Kinded[], opts: TapOpts): (KindTap | null)[] {
  return sets.map((_, i) => {
    const to = tapKindAt(sets, i, opts);
    return to === null ? null : { to, stays: true };
  });
}

/** `sets` with set `idx`'s number tapped, where it stands (tapKindAt,
 *  withKind): a warm-up loses its effort, a set made a drop set or a straight
 *  set keeps it. The same sets where the tap can't change it. */
export function withKindTapped<S extends Pick<CompletedSet, "type" | "drop" | "rpe" | "failure">>(sets: readonly S[], idx: number, opts: TapOpts): S[] {
  const kind = tapKindAt(sets, idx, opts);
  return kind === null ? [...sets] : sets.map((s, i) => (i === idx ? withKind(s, kind) : s));
}

/** A Workout tab set as a tap on its number reads and moves it: its marks,
 *  its tick and chips, and, on a warm-up made from a working set, where it
 *  was among them (`fromWorking`). */
export type TabSet = Rated & { drop?: true; rpe?: number; failure?: true; fromWorking?: number };
type TabSets<S> = { warmup: readonly S[]; working: readonly S[] };

/**
 * What a tap on a Workout tab set's number does, in its ··· sheet (user
 * request, 2026-12-23): 1 → W → D → 1, as everywhere (tapKindAt). Its sets
 * have their kind by the list they're in, the warm-ups first, so a straight
 * set made a warm-up goes up to the end of the warm-ups, keeping where it was
 * among the working sets (`fromWorking`), and its next tap takes it back there:
 * a drop set where a straight set before that place gives it one to drop from
 * (Drop Sets on, never on a timed hold), otherwise a straight set again. A
 * warm-up that was always one becomes the first working set, and a drop set a
 * straight set where it is. `stays`: its row doesn't move. Null where the tap
 * can't change it.
 */
export function tabKindTap(sets: TabSets<TabSet>, type: "warmup" | "working", idx: number, opts: TapOpts): KindTap | null {
  const tap = tabTapped(sets, type, idx, opts);
  return tap && { to: tap.to, stays: tap.stays };
}

/** What a tap on each of a Workout tab exercise's numbers does (tabKindTap),
 *  in its card's order: the warm-ups, then the working sets. */
export function tabKindTapsOf(sets: TabSets<TabSet>, opts: TapOpts): (KindTap | null)[] {
  return [
    ...sets.warmup.map((_, i) => tabKindTap(sets, "warmup", i, opts)),
    ...sets.working.map((_, i) => tabKindTap(sets, "working", i, opts)),
  ];
}

/** A Workout tab exercise's sets with one's number tapped (tabKindTap): a set
 *  made a warm-up loses its effort and its chips (asWarmUp), one made a
 *  working set again comes back as it went. Null where the tap can't change
 *  it. */
export function withTabSetTapped<S extends TabSet>(
  sets: { warmup: readonly S[]; working: readonly S[] },
  type: "warmup" | "working",
  idx: number,
  opts: TapOpts,
): { warmup: S[]; working: S[] } | null {
  return tabTapped(sets, type, idx, opts)?.next ?? null;
}

function tabTapped<S extends TabSet>(
  sets: TabSets<S>,
  type: "warmup" | "working",
  idx: number,
  opts: TapOpts,
): (KindTap & { next: { warmup: S[]; working: S[] } }) | null {
  if (type === "working") {
    const set = sets.working[idx];
    if (!set) return null;
    // Where it stands, the warm-ups first, as its card has them.
    const rows: Kinded[] = [
      ...sets.warmup.map(() => ({ type: "warmup" as const })),
      ...sets.working.map(s => ({ type: "working" as const, drop: s.drop })),
    ];
    const to = tapKindAt(rows, sets.warmup.length + idx, opts);
    if (to === null) return null;
    if (to !== "warmup") {
      return { to, stays: true, next: { warmup: [...sets.warmup], working: sets.working.map((s, i) => (i === idx ? withoutDrop(s) : s)) } };
    }
    const made = { ...withRatingAsked(asWarmUp(set), false), fromWorking: idx } as S;
    return {
      to, stays: idx === 0,
      next: { warmup: [...sets.warmup, made], working: sets.working.filter((_, i) => i !== idx) },
    };
  }
  const set = sets.warmup[idx];
  if (!set) return null;
  const from = set.fromWorking;
  const at = typeof from === "number" && Number.isFinite(from) ? Math.min(Math.max(0, Math.round(from)), sets.working.length) : 0;
  const drop = opts.drops && !opts.hold && sets.working.slice(0, at).some(s => !s.drop);
  const { fromWorking: _from, ...rest } = set;
  const back = (drop ? { ...rest, drop: true as const } : rest) as S;
  return {
    to: drop ? "drop" : "working",
    stays: idx === sets.warmup.length - 1 && at === 0,
    next: {
      warmup: sets.warmup.filter((_, i) => i !== idx),
      working: [...sets.working.slice(0, at), back, ...sets.working.slice(at)],
    },
  };
}

/** A kind as a set's tap says it'll make it: "make it a drop set". */
export function kindInWords(kind: RowKind): string {
  return kind === "warmup" ? "a warm-up" : kind === "drop" ? "a drop set" : "a working set";
}

/** `s` made `kind`, its numbers kept: a warm-up without the drop set mark or
 *  its effort (asWarmUp), a straight set without the mark and a drop set with
 *  it, both keeping their effort. */
export function withKind<S extends Pick<CompletedSet, "type" | "drop" | "rpe" | "failure">>(s: S, kind: RowKind): S {
  if (kind === "drop") return { ...s, type: "working", drop: true } as S;
  if (kind === "warmup") return withSetType(s, "warmup");
  const { drop: _drop, ...rest } = s;
  return { ...rest, type: "working" } as S;
}

/** How many sets of these sessions carry each mark: what an import says it
 *  brings (app/import-review.tsx). */
export function countMarks(workouts: readonly CompletedWorkout[]): { drop: number; failure: number; rpe: number } {
  const out = { drop: 0, failure: 0, rpe: 0 };
  for (const w of workouts) {
    for (const ex of w.exercises) {
      for (const s of ex.sets) {
        if (isDropSet(s)) out.drop += 1;
        if (s.failure) out.failure += 1;
        if (normalRpe(s.rpe) !== undefined) out.rpe += 1;
      }
    }
  }
  return out;
}

/** What an import brings with its sets, as the review says it: "With 214 drop
 *  sets, 96 sets to failure and an RPE on 1,402 sets." Null for none. */
export function marksLine(m: { drop: number; failure: number; rpe: number }): string | null {
  const n = (k: number) => k.toLocaleString("en-US");
  const parts = [
    m.drop > 0 ? `${n(m.drop)} ${m.drop === 1 ? "drop set" : "drop sets"}` : "",
    m.failure > 0 ? `${n(m.failure)} ${m.failure === 1 ? "set" : "sets"} to failure` : "",
    m.rpe > 0 ? `an RPE on ${n(m.rpe)} ${m.rpe === 1 ? "set" : "sets"}` : "",
  ].filter(Boolean);
  if (parts.length === 0) return null;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `With ${list}.`;
}

// ─── Programs prescribing them (phase 3) ─────────────────────────────────────
// A program's sets carry them as targets (ProgramSet.drop, ProgramSet.rpe): the
// builder's Target Effort in an exercise's ··· sheet and the tap on a set's
// number (its Add Drop Set went on 2026-12-23, user request: every drop set
// a tap on a number, which puts one anywhere), the AI builder's from prompt
// version 3. A session
// started from one begins with its drop sets, shows its targets, and opens
// the effort chips by itself.
//
// A set to failure (ProgramSet.failure; user request and picks, 2026-12-09,
// the Failure Sets canvas: B and T1): a straight working set the program says
// to take to failure, as a coach used to write in a note ("set 4 to
// failure"). It keeps its number, with a red F off it (components/
// FailureTag), and failure is its target, in place of the exercise's RPE: it
// takes none (an older build's Target Effort may have put one on it, and
// failure wins), and it's no part of the exercise's target. The builder's tap
// on a set's number goes 1 → W → F → D → 1 (badgeAfterTap). On the Workout
// tab a tick asks for its effort whatever Settings' Log Effort says, Failure
// ringed as the target (toFailureAt).

type Prescribed = Pick<ProgramSet, "type" | "drop" | "rpe" | "failure">;

/** Whether a program's set is to be taken to failure (ProgramSet.failure):
 *  only a straight working set is, never a warm-up or a drop set. */
export function isFailureSet(s: Pick<ProgramSet, "type" | "drop" | "failure"> | null | undefined): boolean {
  return !!s && s.type === "working" && !s.drop && s.failure === true;
}

/** The straight sets an exercise's effort target covers: not a set to
 *  failure, whose target is failure. */
function targetedSet(s: Prescribed): boolean {
  return s.type === "working" && !s.drop && !isFailureSet(s);
}

/** An exercise's effort target, as Target Effort reads it: the RPE its
 *  straight working sets are to be done at, null for none, "varies" when they
 *  differ (an AI program written set by set). A set to failure is no part of
 *  it, so set 4 to failure never makes it read EFFORT VARIES. */
export function effortTargetOf(sets: readonly Prescribed[]): number | null | "varies" {
  const rpes = sets.filter(targetedSet).map(s => normalRpe(s.rpe) ?? null);
  if (rpes.every(r => r === null)) return null;
  return rpes.every(r => r === rpes[0]) ? rpes[0] : "varies";
}

/** `sets` with each straight working set to be done at `rpe` (null: none).
 *  Warm-ups, drop sets and sets to failure take no target. */
export function withEffortTarget<S extends Prescribed>(sets: readonly S[], rpe: number | null): S[] {
  const target = rpe === null ? undefined : normalRpe(rpe);
  return sets.map(s => {
    const { rpe: _rpe, ...rest } = s;
    return (targetedSet(s) && target !== undefined ? { ...rest, rpe: target } : rest) as S;
  });
}

/** Whether a program's exercise prescribes an effort target on a working set
 *  (a set to failure's own aside: it asks for that set alone, toFailureAt). */
export function prescribesEffort(sets: readonly Prescribed[]): boolean {
  return sets.some(s => s.type === "working" && !isFailureSet(s) && normalRpe(s.rpe) !== undefined);
}

/** Whether a program's exercise has a set to failure. */
export function prescribesFailure(sets: readonly Prescribed[]): boolean {
  return sets.some(s => isFailureSet(s));
}

/** Whether a program's exercise prescribes a drop set. */
export function prescribesDrop(sets: readonly Prescribed[]): boolean {
  return sets.some(s => isDropSet(s));
}

/** How many drop sets a program's exercise prescribes. */
export function dropSetCount(sets: readonly Prescribed[]): number {
  return sets.filter(s => isDropSet(s)).length;
}

/** `sets` with no drop sets: an exercise made a timed hold (a hold drops no
 *  weight). */
export function withoutDropSets<S extends ProgramSet>(sets: readonly S[]): S[] {
  return sets.filter(s => !isDropSet(s));
}

/** `sets` with a straight set added, the builder's Add Set: a copy of the last
 *  straight set's targets (its effort target with them, never a warm-up's
 *  numbers), put before the drop sets the exercise ends with, so they stay
 *  after the set they drop from. Added after them, the session ran 1, 2, 3, D, 4.
 *  Never a set to failure: one more set after set 4 to failure is a set of its
 *  own, the exercise's target on it (it's the coach's to make it F). */
export function withStraightSetAdded<S extends ProgramSet>(sets: readonly S[]): S[] {
  const last = [...sets].reverse().find(s => s.type === "working" && !s.drop);
  const added = (last && isFailureSet(last) ? straightFrom(last, effortTargetOf(sets)) : { ...(last ?? {}), type: "working" }) as S;
  let at = sets.length;
  while (at > 0 && isDropSet(sets[at - 1])) at--;
  return [...sets.slice(0, at), added, ...sets.slice(at)];
}

/** A program set's effort target taken off (a warm-up never has one). */
function withoutTarget<S extends ProgramSet>(s: S): S {
  const { rpe: _rpe, ...rest } = s;
  return rest as S;
}

/** `s` a plain straight set, its numbers kept: not to failure, nor a drop
 *  set, the exercise's effort target on it when it has one. */
function straightFrom<S extends ProgramSet>(s: S, target: number | null | "varies"): S {
  const { failure: _failure, drop: _drop, rpe: _rpe, ...rest } = s;
  return (typeof target === "number" ? { ...rest, type: "working", rpe: target } : { ...rest, type: "working" }) as S;
}

/** What a set in the builder can be: a session's kinds, or a set to failure. */
export type BadgeKind = RowKind | "failure";

/**
 * What a tap on a program set's number in the builder makes it: 1 → W → F →
 * D → 1 (user pick, 2026-12-09, the Failure Sets canvas, T1: the same tap as
 * W and D; F before D the same day, the user's call: "i think people will use
 * failure sets more than drop sets"). Every warm-up goes on to F, a hold's too
 * (held to failure). F goes on to D only where a drop set fits (dropFitsAt:
 * Settings' Drop Sets on, never a hold, after a straight set), else back to a
 * straight set, so with none it's 1 → W → F → 1. Only a program's sets go to
 * F: on a logged set (Log Workout, the Journal, the Workout tab) failure is
 * the effort it was rated, the chips', so those stay 1 → W → D → 1.
 */
export function badgeAfterTap(
  sets: readonly Pick<ProgramSet, "type" | "drop" | "failure">[],
  idx: number,
  opts: { drops: boolean; hold: boolean },
): BadgeKind {
  const s = sets[idx];
  if (!s || isDropSet(s)) return "working";
  if (s.type === "warmup") return "failure";
  if (isFailureSet(s)) return dropFitsAt(sets, idx, opts) ? "drop" : "working";
  return "warmup";
}

/** A builder kind as its tap says it'll make it: "make it a set to failure". */
export function badgeInWords(kind: BadgeKind): string {
  return kind === "failure" ? "a set to failure" : kindInWords(kind);
}

/**
 * Set `idx` moved on by a tap on its badge in the builder (badgeAfterTap: 1 →
 * W → F → D → 1, the D with Settings' Drop Sets on). The exercise's one
 * target (Target Effort) follows: a set made straight takes it, and a
 * warm-up, a drop set or a set to failure keeps none. A warm-up kept its RPE
 * and showed it as its target, and a set made straight had none, so the card
 * read EFFORT VARIES.
 */
export function withBadgeTapped<S extends ProgramSet>(sets: readonly S[], idx: number, opts: { drops: boolean; hold: boolean }): S[] {
  const target = effortTargetOf(sets);
  const kind = badgeAfterTap(sets, idx, opts);
  return sets.map((s, i) => {
    if (i !== idx) return s;
    if (kind === "failure") return { ...straightFrom(s, null), failure: true } as S;
    const { failure: _failure, ...plain } = s;
    const made = withKind(plain as S, kind);
    return kind === "working" && typeof target === "number" ? { ...made, rpe: target } : withoutTarget(made);
  });
}

/**
 * A session's rows lined up with its program's sets by kind: each warm-up
 * with the program's warm-up of its number, each straight working set with
 * the straight set of its number, each drop set with the drop set of its
 * number. So a drop set added in the session never takes the next straight
 * set's target, nor a straight set a drop set's.
 */
export function programSetsForRows<P extends Prescribed>(
  program: readonly P[],
  rows: readonly { type: "warmup" | "working"; drop?: boolean }[],
): (P | undefined)[] {
  const of = {
    warmup: program.filter(s => s.type === "warmup"),
    working: program.filter(s => s.type === "working" && !s.drop),
    drop: program.filter(s => isDropSet(s)),
  };
  const next = { warmup: 0, working: 0, drop: 0 };
  return rows.map(r => {
    const kind = r.type === "warmup" ? "warmup" : r.drop ? "drop" : "working";
    return of[kind][next[kind]++];
  });
}

/** Whether a session's working row `idx` (of `working`, its working rows in
 *  order) meets a set its program says to take to failure: the program's
 *  straight set of its number (programSetsForRows), so a drop set added in
 *  the session never moves it. What makes a tick ask for that set's effort
 *  whatever Settings' Log Effort says. */
export function toFailureAt(program: readonly Prescribed[], working: readonly { drop?: boolean }[], idx: number): boolean {
  return isFailureSet(programSetsForRows(program, working.map(r => ({ type: "working" as const, drop: r.drop })))[idx]);
}

/** A target in words, for a program's set ("RPE 8", "RIR 2"), "" for none. */
export function effortTargetText(rpe: number | undefined, scale: EffortScale): string {
  const r = normalRpe(rpe);
  return r === undefined ? "" : `${scale === "rir" ? "RIR" : "RPE"} ${effortValueText(r, scale)}`;
}

/** A program set's target effort in words: "to failure" for a set to
 *  failure (whatever RPE an older build left on it), else its RPE as
 *  effortTargetText reads it, "" for none. */
export function setTargetText(s: Pick<ProgramSet, "type" | "drop" | "failure" | "rpe">, scale: EffortScale): string {
  return isFailureSet(s) ? "to failure" : effortTargetText(s.rpe, scale);
}
