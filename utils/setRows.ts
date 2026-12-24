// utils/setRows.ts
//
// The Workout screen's set rows, by identity. Each set in a session has its own
// id (SetLog.id in app/(tabs)/workout.tsx), and a row is that set's: it opens
// when the set is added, closes when it's removed, and removing it takes
// exactly that set out of the log.
//
// They went by position: "working-3" was whichever set sat fourth, and "−"
// removed the last set once its row had closed. Add a set while that row was
// still closing (a second tap landing on Add Set as the row shrank under it)
// and the new set was the last one, so it was removed instead, while the closed
// row stayed in the log as a set you couldn't see or tick.
//
// Also what a tick fills into an empty set (prevFillFor), the same however the
// set is ticked, and which sets a typed number fills down to (fillDownRows),
// the same on the Workout tab, Log Workout and the builder.
//
// Pure, so scripts/verify-rest-timer.ts can play the race out (and
// scripts/verify-data-layer.ts the fill-down).

export type SetType = "warmup" | "working";

/** A row's kind as rows are matched (fill-down, last time): a set's type,
 *  and a drop set apart from the straight working sets (utils/setMarks.ts).
 *  A drop set's type is still "working". */
export type RowKind = SetType | "drop";

/** All a row needs of a set: its id. */
type Keyed = { id?: string };

/** A set row's key: its id, or where it sits for a set without one (the
 *  read-only rows of a completed workout). */
export function setRowKey(set: Keyed, type: SetType, localIdx: number): string {
  return set.id ?? `${type}-${localIdx}`;
}

/** Where the set whose row is `rowKey` is in an exercise's two lists: what a
 *  tap on its number in the exercise sheet changes (utils/setMarks.ts
 *  withTabSetTapped). Null for no such set. */
export function rowOf<T extends Keyed>(sets: { warmup: readonly T[]; working: readonly T[] }, rowKey: string): { type: SetType; idx: number } | null {
  const w = sets.warmup.findIndex((s, i) => setRowKey(s, "warmup", i) === rowKey);
  if (w >= 0) return { type: "warmup", idx: w };
  const k = sets.working.findIndex((s, i) => setRowKey(s, "working", i) === rowKey);
  return k >= 0 ? { type: "working", idx: k } : null;
}

/** An exercise's sets without the one whose row was removed. Null when there's
 *  nothing to take: no such set, or it's the exercise's only one. */
export function withoutSet<T extends Keyed>(warmup: T[], working: T[], rowKey: string): { warmup: T[]; working: T[] } | null {
  if (warmup.length + working.length <= 1) return null;
  const keep = (sets: T[], type: SetType) => sets.filter((s, i) => setRowKey(s, type, i) !== rowKey);
  const next = { warmup: keep(warmup, "warmup"), working: keep(working, "working") };
  return next.warmup.length === warmup.length && next.working.length === working.length ? null : next;
}

/** The rows a card last drew, and which of them just opened. */
export type DrawnRows = { sig: string; count: number; added: Set<string> | null };

const sigOf = (keys: string[]) => keys.join("|");

/** A card's first rows: none of them opens. */
export function firstRows(keys: string[]): DrawnRows {
  return { sig: sigOf(keys), count: keys.length, added: null };
}

/** The rows after a change to them. A row opens only when its set was added:
 *  every row drawn before is still there, with more after them. A swapped or
 *  reset exercise has all new sets, and opening every row of it would read as
 *  sets appearing out of nowhere. */
export function nextRows(prev: DrawnRows, keys: string[]): DrawnRows {
  const before = new Set(prev.sig ? prev.sig.split("|") : []);
  const fresh = keys.filter(k => !before.has(k));
  const allKept = keys.length - fresh.length === prev.count;
  return { sig: sigOf(keys), count: keys.length, added: allKept && fresh.length > 0 ? new Set(fresh) : null };
}

/** Whether the card's rows have changed since `drawn`. */
export const rowsChanged = (drawn: DrawnRows, keys: string[]) => drawn.sig !== sigOf(keys);

/** A set's row on its exercise's card, warmups first: what its previous-set
 *  hint is indexed by. */
export function flatIndexOf(warmupCount: number, type: SetType, idx: number): number {
  return type === "warmup" ? idx : warmupCount + idx;
}

/** An exercise's rows by kind, in that same order: what last time's sets are
 *  lined up with (utils/workout.ts prevHintsForRows), a drop set reading last
 *  time's drop sets. */
export function rowTypesOf(sets: { warmup: readonly unknown[]; working: readonly { drop?: boolean }[] }): RowKind[] {
  return [...sets.warmup.map(() => "warmup" as const), ...sets.working.map(s => (s.drop ? "drop" as const : "working" as const))];
}

/** What a set holds once it's ticked: each box left empty takes last time's
 *  number at its row ("80×8" is 80 and 8, "×8" a bodyweight set's 8 reps,
 *  "80×" a weight with no reps: utils/workout.ts formatPrevSets always writes
 *  both sides), and a box typed in keeps what was typed, never overwritten.
 *  So a weight typed up from last time, its reps left empty, is ticked with
 *  last time's reps; reps typed with the weight empty, with last time's weight
 *  (user request, 2026-11-14: it used to fill only a set with nothing typed).
 *  Null when there's nothing to fill: both boxes typed, or no number last time
 *  for an empty one. One rule for every way a set gets ticked: the card's
 *  checkbox, the timer's tick and the lock screen's button (and the card's
 *  preview of what that button will tick). A lock-screen tick used to leave the
 *  set empty for the user to fill in after unlocking, until they asked for it
 *  to fill in like the app's (2026-10-05). */
export function prevFillFor(set: { weight: string; reps: string }, prevHint: string | undefined): { weight: string; reps: string } | null {
  if (!prevHint || prevHint === "—") return null;
  const [prevWeight = "", prevReps = ""] = prevHint.split("×");
  const typedWeight = set.weight.trim() !== "";
  const typedReps = set.reps.trim() !== "";
  const weight = typedWeight ? set.weight : prevWeight;
  const reps = typedReps ? set.reps : prevReps;
  // Nothing an empty box can take: leave the set as it is.
  if (weight === set.weight && reps === set.reps) return null;
  return { weight, reps };
}

/**
 * Fill-down (user decision, 2026-11-25): which rows take a number typed into
 * row `at`. That row, and each row below it of the same kind (a warm-up fills
 * warm-ups, a working set working sets, a drop set drop sets: RowKind) still empty or still holding what row
 * `at` held before this keystroke, so "100" typed a digit at a time carries
 * down whole, and changing it again carries the change to the rows that took
 * it. A row below with a number of its own is left alone, as is any `keep`
 * says to (a ticked set on the Workout tab). It used to fill every row below
 * whatever was in it: a warm-up's 40 typed after the working sets' 100 made
 * them all 40, and the builder and Log Workout wrote over sets typed by hand.
 * One rule for the builder, Log Workout and the Workout tab's Auto-fill.
 */
export function fillDownRows<T>(
  rows: readonly T[],
  at: number,
  kindOf: (row: T) => RowKind,
  valueOf: (row: T) => string,
  keep: (row: T) => boolean = () => false,
): boolean[] {
  const edited = rows[at];
  if (edited === undefined) return rows.map(() => false);
  const kind = kindOf(edited);
  const was = valueOf(edited);
  return rows.map((row, i) => {
    if (i === at) return true;
    if (i < at || kindOf(row) !== kind || keep(row)) return false;
    const v = valueOf(row);
    return v.trim() === "" || v === was;
  });
}
