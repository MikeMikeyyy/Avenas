// utils/plates.ts
//
// The plate calculator (user request and canvas pick, 2026-11-26): what to put
// on each side of the bar for a weight. Opened from the keyboard tools while a
// plate-loaded lift's weight box is typed in, and from the line under the set
// the lift is up to (components/PlateCalculatorSheet.tsx,
// components/PlateLine.tsx).
//
// Which lifts (plateLiftFor): the catalogue's by their equipment (Barbell, EZ
// bar, Smith machine), with the library's own `plates` where that's wrong
// (Trap Bar Deadlift's trap bar; the plate-loaded machines, plates with no
// bar; "none" for a landmine lift and an inverted row, a body under a bar). A
// custom exercise by its Loaded with Plates switch (CustomExercise.plates).
// And any exercise at all by its own switch, ··· on its Workout tab card (user
// request, 2026-12-11: "make it so people can select what machines they want
// the plate calculator on"), which turns it off one that has it as well.
//
// Which sides: a bar's plates go on both. A machine's are its own to pick, One
// Side or Both Sides (the same day: "my gym and i think a lot of gyms have it
// where you stack weights on one side"), under that switch and in the
// calculator: both to begin with, but one on the Hip Thrust Machine (the
// library's `oneSide`). On one side the whole weight is there, not half.
//
// Weights here are in the unit the session shows (kg or lb), as typed: plates
// are counted in the plates of that unit (PlateSetup), never converted.
//
// A lift's bar (barFor): none on a plate-loaded machine; else its own, picked
// under the calculator's BAR WEIGHT (0 for a fixed barbell), or Your Plates'
// weight for its kind of bar.
//
// Pure + RN-free (scripts/verify-plates.ts).

import type { CustomExercise, Exercise, PlateKind } from "../constants/exercises";
import { exerciseByName } from "./exerciseLookup";
import { customFor } from "./customExercises";
import { nextSetOf, type TickableSet } from "./nextSet";
import { exerciseIdentity, type ExerciseRef } from "./exerciseNames";
import { trimNumber } from "./units";

export type { PlateKind };
export const PLATE_KINDS: readonly PlateKind[] = ["barbell", "ez", "smith", "trap", "machine"];
export const PLATE_KIND_LABEL: Record<PlateKind, string> = {
  barbell: "Barbell",
  ez: "EZ Bar",
  smith: "Smith Machine",
  trap: "Trap Bar",
  machine: "Plates Only",
};

/** Whether a stored value is a PlateKind (a backup, an older phone). */
export function isPlateKind(v: unknown): v is PlateKind {
  return typeof v === "string" && (PLATE_KINDS as readonly string[]).includes(v);
}

export type PlateUnit = "kg" | "lb";

/** Every plate the calculator knows, heaviest first. */
export const ALL_PLATES: Record<PlateUnit, readonly number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5],
  lb: [55, 45, 35, 25, 10, 5, 2.5, 1.25],
};

/**
 * The plates a gym has and what each bar weighs, in one unit. `bars`: Your
 * Plates' BAR WEIGHTS, what each kind of bar weighs for every lift on it.
 * `lifts`: a lift's own bar, picked under the calculator's BAR WEIGHT, by its
 * exerciseIdentity (user request, 2026-12-02: a shoulder press on a fixed
 * barbell counts no bar, 0 kg, while the squat's stays 20 kg).
 */
export type UnitPlates = { plates: number[]; bars: Record<PlateKind, number>; lifts: Record<string, number> };

/** How many sides a lift's plates go on. */
export type PlateSides = 1 | 2;

/** What's been picked for one lift, each absent until it is: the calculator
 *  switched on or off for it, and the sides its plates go on. */
export type LiftPick = { on?: boolean; sides?: PlateSides };

/** Your Plates (PLATE_SETUP_KEY): the plates and bars kept per unit, as a
 *  gym's plates are, and what's been picked for a lift in either, by its
 *  exerciseIdentity. */
export type PlateSetup = Record<PlateUnit, UnitPlates> & { picks: Record<string, LiftPick> };

export const DEFAULT_PLATE_SETUP: PlateSetup = {
  kg: { plates: [25, 20, 15, 10, 5, 2.5, 1.25], bars: { barbell: 20, ez: 10, smith: 15, trap: 25, machine: 0 }, lifts: {} },
  lb: { plates: [45, 35, 25, 10, 5, 2.5], bars: { barbell: 45, ez: 25, smith: 35, trap: 55, machine: 0 }, lifts: {} },
  picks: {},
};

const isBarWeight = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** A stored setup, every part it lacks or got wrong from the default: plates
 *  only the calculator knows, bars of a weight 0 or more. A machine has no
 *  bar, whatever was stored. */
export function plateSetupOf(stored: unknown): PlateSetup {
  const out = {} as PlateSetup;
  for (const unit of ["kg", "lb"] as const) {
    const s = (stored && typeof stored === "object" ? (stored as Record<string, unknown>)[unit] : null) as Partial<UnitPlates> | null;
    const def = DEFAULT_PLATE_SETUP[unit];
    const plates = Array.isArray(s?.plates)
      ? ALL_PLATES[unit].filter(p => (s!.plates as unknown[]).includes(p))
      : [...def.plates];
    const bars = { ...def.bars };
    if (s?.bars && typeof s.bars === "object") {
      for (const k of PLATE_KINDS) {
        const v = (s.bars as Record<string, unknown>)[k];
        if (k !== "machine" && isBarWeight(v)) bars[k] = v;
      }
    }
    const lifts: Record<string, number> = {};
    if (s?.lifts && typeof s.lifts === "object" && !Array.isArray(s.lifts)) {
      for (const [lift, v] of Object.entries(s.lifts as Record<string, unknown>)) {
        if (lift && isBarWeight(v)) lifts[lift] = v;
      }
    }
    out[unit] = { plates, bars, lifts };
  }
  out.picks = {};
  const picks = stored && typeof stored === "object" ? (stored as Record<string, unknown>).picks : null;
  if (picks && typeof picks === "object" && !Array.isArray(picks)) {
    for (const [lift, v] of Object.entries(picks as Record<string, unknown>)) {
      if (!lift || !v || typeof v !== "object") continue;
      const { on, sides } = v as Record<string, unknown>;
      const pick: LiftPick = {
        ...(typeof on === "boolean" ? { on } : {}),
        ...(sides === 1 || sides === 2 ? { sides } : {}),
      };
      if (Object.keys(pick).length > 0) out.picks[lift] = pick;
    }
  }
  return out;
}

/**
 * What the bar weighs for one lift (`lift`: its exerciseIdentity): none on a
 * plate-loaded machine (Hack Squat, Pendulum Squat: plates alone); else the
 * lift's own pick, or Your Plates' weight for its kind of bar.
 */
export function barFor(mine: UnitPlates, kind: PlateKind, lift: string): number {
  if (kind === "machine") return 0;
  return mine.lifts[lift] ?? mine.bars[kind];
}

/** A lift's bar picked under BAR WEIGHT: kept for that lift alone. Picking
 *  what Your Plates says for its bar drops its own, so it follows Your Plates
 *  again. A machine has no bar to pick. */
export function withLiftBar(mine: UnitPlates, kind: PlateKind, lift: string, weight: number): UnitPlates {
  if (kind === "machine" || !lift) return mine;
  const lifts = { ...mine.lifts };
  if (cents(weight) === cents(mine.bars[kind])) delete lifts[lift]; else lifts[lift] = weight;
  return { ...mine, lifts };
}

const BY_EQUIPMENT: Record<string, PlateKind> = {
  "Barbell": "barbell",
  "EZ bar": "ez",
  "Smith machine": "smith",
};

/** What a catalogue exercise is loaded on, or null for none. */
export function catalogueKind(ex: Pick<Exercise, "equipment" | "plates">): PlateKind | null {
  if (ex.plates === "none") return null;
  if (ex.plates) return ex.plates;
  return BY_EQUIPMENT[ex.equipment] ?? null;
}

/** An exercise in a workout, as anything here asks about one. */
type WorkoutExercise = ExerciseRef & { customDetails?: CustomExercise };

/** The catalogue's entry for an exercise, or undefined for a custom one. */
function libraryOf(ex: WorkoutExercise, customs: CustomExercise[]): Exercise | undefined {
  if (ex.customId || ex.customDetails || customFor(ex, customs)) return undefined;
  return exerciseByName(ex.name);
}

/**
 * What an exercise in a workout is loaded on, or null for none: a custom one
 * by its own switch (yours in `customs`, else the one a program carried), a
 * catalogue one by catalogueKind.
 */
export function plateKindFor(ex: WorkoutExercise, customs: CustomExercise[]): PlateKind | null {
  const custom = customFor(ex, customs) ?? ex.customDetails;
  if (custom) return isPlateKind(custom.plates) ? custom.plates : null;
  const lib = libraryOf(ex, customs);
  return lib ? catalogueKind(lib) : null;
}

/** Loaded with one lot of plates, whatever holds it: a belt, a plate held, a
 *  bag, a wrist roller's cord. */
const ONE_LOT: ReadonlySet<string> = new Set(["Body weight", "Plate", "Backpack", "Wrist roller"]);

/** What the plate calculator is for one lift (plateLiftFor). */
export type PlateLift = {
  /** Whether it has the calculator. The rest is what it would be, off. */
  on: boolean;
  /** Who it is (exerciseIdentity): its own bar and its picks are kept by it. */
  lift: string;
  kind: PlateKind;
  sides: PlateSides;
  /** Whether its sides are its own to pick: a machine's, never a bar's. */
  pickSides: boolean;
};

/**
 * The plate calculator for an exercise in a workout, by what's been picked for
 * it (PlateSetup.picks) and, till something is, by the exercise: on for one
 * loaded with plates (plateKindFor), and both sides but for one the library
 * says is loaded on one (the Hip Thrust Machine) or with one lot of plates (a
 * weighted dip's belt).
 *
 * One with no plates of its own, switched on by hand, counts its plates alone,
 * as a machine does; a landmine lift the bar it's on, loaded at its one end.
 */
export function plateLiftFor(
  ex: WorkoutExercise,
  customs: CustomExercise[],
  picks: Record<string, LiftPick>,
): PlateLift {
  const lift = exerciseIdentity(ex);
  const pick = picks[lift];
  const lib = libraryOf(ex, customs);
  const own = plateKindFor(ex, customs);
  const kind = own ?? (lib?.oneSide ? BY_EQUIPMENT[lib.equipment] : undefined) ?? "machine";
  const pickSides = kind === "machine";
  const oneLot = !!lib && (!!lib.oneSide || ONE_LOT.has(lib.equipment) || lib.plates === "none");
  return {
    on: pick?.on ?? own !== null,
    lift,
    kind,
    sides: (pickSides ? pick?.sides : undefined) ?? (oneLot ? 1 : 2),
    pickSides,
  };
}

/** A lift's pick kept, beside what's been picked for it before. */
export function withPick(setup: PlateSetup, lift: string, pick: LiftPick): PlateSetup {
  return { ...setup, picks: { ...setup.picks, [lift]: { ...setup.picks[lift], ...pick } } };
}

/** A lift's on or off forgotten, so it goes by the exercise again: a custom
 *  one's Loaded with Plates, changed since it was picked. Its sides stay. */
export function withoutSwitch(setup: PlateSetup, lift: string): PlateSetup {
  const pick = setup.picks[lift];
  if (pick?.on === undefined) return setup;
  const picks = { ...setup.picks };
  if (pick.sides === undefined) delete picks[lift]; else picks[lift] = { sides: pick.sides };
  return { ...setup, picks };
}

// Counted in hundredths, so 2.5 + 1.25 is never 3.7499999.
const cents = (n: number) => Math.round(n * 100);

/** A weight loaded: each side's plates (or the one side's), innermost first;
 *  what that makes with the bar; and whether it's the weight asked for. */
export type Load = { side: number[]; achieved: number; exact: boolean };

/** `targetCents` a side from `plates` (heaviest first), as many of each as it
 *  takes: what's left over is what they can't make. */
function greedy(targetCents: number, plates: readonly number[]): { side: number[]; leftCents: number } {
  const side: number[] = [];
  let left = targetCents;
  for (const p of [...plates].sort((a, b) => b - a)) {
    const c = cents(p);
    if (c <= 0) continue;
    while (left >= c && side.length < 40) { side.push(p); left -= c; }
  }
  return { side, leftCents: left };
}

const sum = (side: readonly number[]) => side.reduce((a, p) => a + cents(p), 0);

/** Plates on and off a side to go from `from` to `to`, each counted once. */
export function plateChange(from: readonly number[], to: readonly number[]): { off: number[]; on: number[] } {
  const left = [...to];
  const off: number[] = [];
  for (const p of from) {
    const i = left.indexOf(p);
    if (i >= 0) left.splice(i, 1); else off.push(p);
  }
  return { off, on: left };
}

const changes = (from: readonly number[], to: readonly number[]) => {
  const c = plateChange(from, to);
  return c.off.length + c.on.length;
};

/** Heaviest innermost, as plates go on a bar. */
const inOrder = (side: readonly number[]) => side.every((p, i) => i === 0 || p <= side[i - 1]);

/**
 * `total` on a bar of `bar` with `plates` (heaviest first or not): each side's
 * plates, heaviest innermost. Under the bar: none, and not exact. Plates that
 * can't make it exactly load the most they can under it.
 *
 * `from`: a side already on the bar (the set before's). When the weight can be
 * made by keeping its inner plates and changing fewer, it's made that way
 * (100 to 110 kg: a 5 on each side, not the 15 swapped for a 20), as a lifter
 * would load it.
 *
 * `sides`: 1 loads all of it on the one side (plateLiftFor).
 */
export function loadFor(
  total: number,
  bar: number,
  plates: readonly number[],
  from?: readonly number[],
  sides: PlateSides = 2,
): Load {
  const target = cents(total) - cents(bar);
  if (target < 0) return { side: [], achieved: bar, exact: false };
  // What each side carries; on two, an odd hundredth can't be split.
  const each = Math.floor(target / sides);
  const fresh = greedy(each, plates);
  let side = fresh.side;
  let left = fresh.leftCents;
  if (from && from.length > 0 && left === 0) {
    const keep = [...from];
    while (keep.length > 0 && sum(keep) > each) keep.pop();
    const top = greedy(each - sum(keep), plates);
    const candidate = [...keep, ...top.side];
    if (top.leftCents === 0 && inOrder(candidate) && changes(from, candidate) < changes(from, side)) side = candidate;
  }
  left = each - sum(side);
  const achieved = (cents(bar) + sides * sum(side)) / 100;
  return { side, achieved, exact: left === 0 && target % sides === 0 };
}

/** A side as words, plates the same counted together as the calculator counts
 *  them: "25×2 · 10". */
export function sideLabel(side: readonly number[]): string {
  return sideCounts(side).map(plateWords).join(" · ");
}

const plateWords = ({ plate, count }: { plate: number; count: number }) =>
  count > 1 ? `${trimNumber(plate, 2)}×${count}` : trimNumber(plate, 2);

/** A side grouped: [25, 25, 10] → [{ plate: 25, count: 2 }, { plate: 10, count: 1 }]. */
export function sideCounts(side: readonly number[]): { plate: number; count: number }[] {
  const out: { plate: number; count: number }[] = [];
  for (const p of side) {
    const last = out[out.length - 1];
    if (last && last.plate === p) last.count += 1; else out.push({ plate: p, count: 1 });
  }
  return out;
}

/** What comes off each side and what goes on between two sets, in as few words
 *  as say it: "−15" and "+20", "" for a half with none. */
export type PlateChange = { off: string; on: string };

/** The change between two sets, or null when there's none: `off` "−25×2 −10",
 *  `on` "+20". A minus sign, never a hyphen. */
export function changeLabel(from: readonly number[], to: readonly number[]): PlateChange | null {
  const { off, on } = plateChange(from, to);
  if (off.length === 0 && on.length === 0) return null;
  const words = (sign: string, ps: number[]) => sideCounts(ps).map(c => sign + plateWords(c)).join(" ");
  return { off: words("−", off), on: words("+", on) };
}

/** The weight a weight box holds, as a number, or null for none. */
export function typedWeight(text: string | undefined | null): number | null {
  if (!text) return null;
  const n = parseFloat(text.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * The weight the calculator opens on for row `at` (user request, 2026-11-27:
 * "if last week we did 100kg for a set the bar auto fills to 100kg etc so we
 * dont need to add up to 100kg"): what the row has, typed or, its box empty,
 * last time's at its row (the rows as the plates line reads them); else the
 * program's weight for the set (`planned`, in the calculator's unit); else
 * the nearest set above it of its kind with a weight (a set more than last
 * time had). Null for none of those: it opens on the bar.
 */
export function plateStartWeight(
  rows: readonly { weight: string; kind: string }[],
  at: number,
  planned: number | null,
): number | null {
  const own = typedWeight(rows[at]?.weight);
  if (own !== null) return own;
  if (planned !== null) return planned;
  for (let i = Math.min(at, rows.length) - 1; i >= 0; i--) {
    if (rows[i].kind !== rows[at]?.kind) continue;
    const w = typedWeight(rows[i].weight);
    if (w !== null) return w;
  }
  return null;
}

/** The step the sheet's − and + move by: one of the lightest plate on each
 *  side it's loaded on. */
export function plateStep(plates: readonly number[], sides: PlateSides = 2): number {
  const lightest = plates.length > 0 ? Math.min(...plates) : 1.25;
  return (cents(lightest) * sides) / 100;
}

/**
 * A lift's set as its plates are counted (the Workout tab's plateRowsOf), in
 * the card's order, warm-ups first: ticked and when (utils/nextSet.ts, for
 * where the lift is up to and what's on the bar), its weight as it will be
 * ticked (typed, else what its tick fills in, last time's), its kind (RowKind:
 * "warmup", "working", "drop") and the program's weight for it in the
 * calculator's unit (`planned`; null or absent: none).
 */
export type PlateRow = TickableSet & { weight: string; kind: string; planned?: number | null };

/** What the plates line under the set a lift is up to shows (components/PlateLine.tsx):
 *  which row (warm-ups first, as the card draws them), its weight (null: none
 *  to go on, so it offers the calculator), its side of plates, the side on the
 *  bar now, and the change between. `noBar`: a machine's plates alone or a
 *  lift's 0 bar, so no plates reads "No plates", never "Just the bar".
 *  `sides`: how many sides have those plates. */
export type PlateLineInfo = { flatIdx: number; weight: number | null; side: number[]; fromSide: number[]; change: PlateChange | null; noBar: boolean; sides: PlateSides };

/** The line's words: a lead and what follows it, each "" when it has none, and
 *  whether they're a side's ("a side" after them). */
export type PlateLineWords = { off: string; on: string; plates: string; aSide: boolean };

/**
 * What the line says, one thing alone (user report, 2026-12-16: a heavy side
 * and its change together were too much for a line, and both were cut short
 * with "…"): what to change when there's a change, else the side's plates (the
 * lift's first set, and a set at the weight the bar is at). The side whole is
 * still there either way, drawn beside it, and a tap has it in full. With no
 * plates on at all that's what it says, whatever came off; with no weight to
 * go on, it offers the calculator.
 */
export function plateLineWords(info: Pick<PlateLineInfo, "weight" | "side" | "change" | "noBar" | "sides">): PlateLineWords {
  const plain = (plates: string): PlateLineWords => ({ off: "", on: "", plates, aSide: false });
  if (info.weight === null) return plain("Plate Calculator");
  if (info.side.length === 0) return plain(info.noBar ? "No plates" : "Just the bar");
  const aSide = info.sides === 2;
  return info.change ? { ...info.change, plates: "", aSide } : { off: "", on: "", plates: sideLabel(info.side), aSide };
}

/**
 * The row a lift is up to, by the session's own rule (utils/nextSet.ts) on the
 * lift alone: after the set ticked in it last, a set unticked since then (user
 * request, 2026-12-02: "if i go back and untick a set then i want the plate
 * calculator to come back up for that set"), and the sets skipped above once
 * none is left below; its first with none ticked. Null: every set ticked.
 */
export function plateRowUpNext(rows: readonly PlateRow[]): number | null {
  const warmup = rows.filter(r => r.kind === "warmup");
  const working = rows.filter(r => r.kind !== "warmup").map(r => ({ ...r, drop: r.kind === "drop" }));
  return nextSetOf(["lift"], { lift: { warmup, working } })?.flatIdx ?? null;
}

/**
 * The plates line for a card (user request, 2026-11-26): under the set the
 * lift is up to (plateRowUpNext), every set of a plate-loaded lift, warm-ups
 * and drop sets as much as working sets, the first before any is ticked (user
 * request, 2026-11-27) and a set unticked again (2026-12-02). Its weight is the
 * one the calculator opens on (plateStartWeight: as it will be ticked, else
 * the program's, else the set above's), so the two agree; with none, the line
 * still shows and offers the calculator (user request, 2026-12-02: "all sets
 * for an exercise that can have a plate calculator to show it for every set
 * when we are up to it"; a set with no weight had no line, so a warm-up new
 * since last time went without while the one above had it). The change is
 * from the plates on the bar now (sideOnBar), so it's what a lifter would do:
 * 140 kg then 145, a 2.5 on each side; none before a set is ticked, which would
 * only say its plates again. Null: every set ticked.
 */
export function plateLineFor(
  rows: readonly PlateRow[],
  kind: PlateKind,
  mine: UnitPlates,
  lift: string,
  sides: PlateSides = 2,
): PlateLineInfo | null {
  const next = plateRowUpNext(rows);
  if (next === null) return null;
  const bar = barFor(mine, kind, lift);
  const weight = plateStartWeight(rows, next, rows[next].planned ?? null);
  const onBar = sideOnBar(rows, kind, mine, lift, sides);
  const side = weight === null ? [] : loadFor(weight, bar, mine.plates, onBar, sides).side;
  const ticked = rows.some(r => r.done);
  return { flatIdx: next, weight, side, fromSide: onBar, change: ticked && weight !== null ? changeLabel(onBar, side) : null, noBar: bar === 0, sides };
}

/** What's on each side of the bar (or its one side) now: the ticked sets in the order they were
 *  ticked (one ticked by an older build, with no time, first; then by place),
 *  each loaded from the one before (loadFor's `from`), so a set unticked and
 *  gone back to starts from the bar as the last set left it. None ticked:
 *  nothing. The Plate Calculator opens from it, so its plates are the fewest
 *  changes from the bar as it stands. */
export function sideOnBar(
  rows: readonly PlateRow[],
  kind: PlateKind,
  mine: UnitPlates,
  lift: string,
  sides: PlateSides = 2,
): number[] {
  const bar = barFor(mine, kind, lift);
  const ticked = rows
    .map((r, i) => ({ w: r.done ? typedWeight(r.weight) : null, at: r.doneAt ?? 0, i }))
    .filter((r): r is { w: number; at: number; i: number } => r.w !== null)
    .sort((a, b) => a.at - b.at || a.i - b.i);
  let onBar: number[] = [];
  for (const r of ticked) onBar = loadFor(r.w, bar, mine.plates, onBar, sides).side;
  return onBar;
}
