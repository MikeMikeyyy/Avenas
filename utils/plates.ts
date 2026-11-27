// utils/plates.ts
//
// The plate calculator (user request and canvas pick, 2026-11-26): what to put
// on each side of the bar for a weight. Opened from the keyboard tools while a
// plate-loaded lift's weight box is typed in, and from the line under the set
// up next once a set is ticked (components/PlateCalculatorSheet.tsx,
// components/PlateLine.tsx).
//
// Which lifts: the catalogue's by their equipment (Barbell, EZ bar, Smith
// machine), with the library's own `plates` where that's wrong (Trap Bar
// Deadlift's trap bar; the plate-loaded machines, plates with no bar; "none"
// for a landmine lift, loaded at one end only, and an inverted row, a body
// under a bar). A custom exercise by its Loaded with Plates switch
// (CustomExercise.plates). Anything else has none.
//
// Weights here are in the unit the session shows (kg or lb), as typed: plates
// are counted in the plates of that unit (PlateSetup), never converted.
//
// Pure + RN-free (scripts/verify-plates.ts).

import type { CustomExercise, Exercise, PlateKind } from "../constants/exercises";
import { exerciseByName } from "./exerciseLookup";
import { customFor } from "./customExercises";
import type { ExerciseRef } from "./exerciseNames";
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

/** The plates a gym has and what each bar weighs, in one unit. */
export type UnitPlates = { plates: number[]; bars: Record<PlateKind, number> };
/** Your Plates (PLATE_SETUP_KEY): kept per unit, as a gym's plates are. */
export type PlateSetup = Record<PlateUnit, UnitPlates>;

export const DEFAULT_PLATE_SETUP: PlateSetup = {
  kg: { plates: [25, 20, 15, 10, 5, 2.5, 1.25], bars: { barbell: 20, ez: 10, smith: 15, trap: 25, machine: 0 } },
  lb: { plates: [45, 35, 25, 10, 5, 2.5], bars: { barbell: 45, ez: 25, smith: 35, trap: 55, machine: 0 } },
};

/** A stored setup, every part it lacks or got wrong from the default: plates
 *  only the calculator knows, bars of a weight 0 or more. */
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
        if (typeof v === "number" && Number.isFinite(v) && v >= 0) bars[k] = v;
      }
    }
    out[unit] = { plates, bars };
  }
  return out;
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

/**
 * What an exercise in a workout is loaded on, or null for none: a custom one
 * by its own switch (yours in `customs`, else the one a program carried), a
 * catalogue one by catalogueKind.
 */
export function plateKindFor(
  ex: ExerciseRef & { customDetails?: CustomExercise },
  customs: CustomExercise[],
): PlateKind | null {
  const custom = customFor(ex, customs) ?? ex.customDetails;
  if (custom) return isPlateKind(custom.plates) ? custom.plates : null;
  if (ex.customId) return null;
  const lib = exerciseByName(ex.name);
  return lib ? catalogueKind(lib) : null;
}

// Counted in hundredths, so 2.5 + 1.25 is never 3.7499999.
const cents = (n: number) => Math.round(n * 100);

/** A weight loaded: each side's plates, innermost first; what that makes with
 *  the bar; and whether it's the weight asked for. */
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
 */
export function loadFor(total: number, bar: number, plates: readonly number[], from?: readonly number[]): Load {
  const target = cents(total) - cents(bar);
  if (target < 0) return { side: [], achieved: bar, exact: false };
  // Each side carries half; an odd hundredth can't be split.
  const half = Math.floor(target / 2);
  const fresh = greedy(half, plates);
  let side = fresh.side;
  let left = fresh.leftCents;
  if (from && from.length > 0 && left === 0) {
    const keep = [...from];
    while (keep.length > 0 && sum(keep) > half) keep.pop();
    const top = greedy(half - sum(keep), plates);
    const candidate = [...keep, ...top.side];
    if (top.leftCents === 0 && inOrder(candidate) && changes(from, candidate) < changes(from, side)) side = candidate;
  }
  left = half - sum(side);
  const achieved = (cents(bar) + 2 * sum(side)) / 100;
  return { side, achieved, exact: left === 0 && target % 2 === 0 };
}

/** A side as words: "25 · 25 · 10". */
export function sideLabel(side: readonly number[]): string {
  return side.map(p => trimNumber(p, 2)).join(" · ");
}

/** A side grouped: [25, 25, 10] → [{ plate: 25, count: 2 }, { plate: 10, count: 1 }]. */
export function sideCounts(side: readonly number[]): { plate: number; count: number }[] {
  const out: { plate: number; count: number }[] = [];
  for (const p of side) {
    const last = out[out.length - 1];
    if (last && last.plate === p) last.count += 1; else out.push({ plate: p, count: 1 });
  }
  return out;
}

/** What changes on each side between two sets, in words: "+2.5 a side",
 *  "Take off 10 a side", "15 off, 20 on", or null when nothing does. */
export function changeLabel(from: readonly number[], to: readonly number[]): string | null {
  const { off, on } = plateChange(from, to);
  const words = (ps: number[]) => ps.map(p => trimNumber(p, 2)).join(" + ");
  if (off.length === 0 && on.length === 0) return null;
  if (off.length === 0) return `+${words(on)} a side`;
  if (on.length === 0) return `Take off ${words(off)} a side`;
  return `${words(off)} off, ${words(on)} on`;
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

/** The step the sheet's − and + move by: one pair of the lightest plate. */
export function plateStep(plates: readonly number[]): number {
  const lightest = plates.length > 0 ? Math.min(...plates) : 1.25;
  return (cents(lightest) * 2) / 100;
}

/** What the plates line under the set up next shows (components/PlateLine.tsx):
 *  which row (warm-ups first, as the card draws them), its weight, its side
 *  of plates, the side on the bar before it, and the change between. */
export type PlateLineInfo = { flatIdx: number; weight: number; side: number[]; fromSide: number[]; change: string | null; machine: boolean };

/**
 * The plates line for a card (user request, 2026-11-26): the set up next, the
 * first not ticked after the last one ticked, or the first set before any is
 * (user request, 2026-11-27: "make it show on the first set not sure why we
 * wouldnt"; it waited for a tick), warm-ups and drop sets as much as working
 * sets, with its weight as it will be ticked (`weight`: typed, else what its
 * tick fills in). Each ticked set's plates are worked out from the one before
 * (loadFor's `from`), so the line's change is what a lifter would do: 140 kg
 * then 145, "+2.5 a side". The first set has none: it would only say its
 * plates again. Null: nothing after the last ticked to do, or no weight for it.
 */
export function plateLineFor(
  rows: readonly { done: boolean; weight: string }[],
  kind: PlateKind,
  mine: UnitPlates,
): PlateLineInfo | null {
  const bar = mine.bars[kind];
  let lastDone = -1;
  rows.forEach((r, i) => { if (r.done) lastDone = i; });
  const next = rows.findIndex((r, i) => i > lastDone && !r.done);
  if (next < 0) return null;
  const weight = typedWeight(rows[next].weight);
  if (weight === null) return null;
  const onBar = sideOnBar(rows, next, kind, mine);
  const side = loadFor(weight, bar, mine.plates, onBar).side;
  return { flatIdx: next, weight, side, fromSide: onBar, change: lastDone < 0 ? null : changeLabel(onBar, side), machine: kind === "machine" };
}

/** What's on each side of the bar before row `upTo`: the ticked sets before
 *  it, each loaded from the one before (plateLineFor's rule). None ticked:
 *  nothing. The Plate Calculator opens from it, so its plates are the fewest
 *  changes from the bar as it stands. */
export function sideOnBar(
  rows: readonly { done: boolean; weight: string }[],
  upTo: number,
  kind: PlateKind,
  mine: UnitPlates,
): number[] {
  let onBar: number[] = [];
  for (let i = 0; i < Math.min(upTo, rows.length); i++) {
    const w = rows[i].done ? typedWeight(rows[i].weight) : null;
    if (w !== null) onBar = loadFor(w, mine.bars[kind], mine.plates, onBar).side;
  }
  return onBar;
}
