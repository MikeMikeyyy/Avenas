// utils/units.ts
//
// Weight unit conversion. Storage is ALWAYS canonical kilograms (the program
// field is literally `weightKg`; tonnage is `totalVolumeKg`). The kg/lb toggle
// (`isKg` in UnitContext) is a *display lens*: values are converted kg→display
// when shown and display→kg when a typed value is committed. Stored numbers
// never change meaning when the user flips the toggle.
//
// Non-numeric weights ("BW", "", "—") are passed through untouched — they're not
// loads, so there's nothing to convert.
//
// Pure + RN-free so it can be unit-tested (see scripts/verify-data-layer.ts).

/** A unit as the data carries it: a person's preference (profiles.unit) and
 *  the unit a program weight was typed in (ProgramSet.weightUnit). The app's
 *  own toggle stores "lbs" in AsyncStorage; everything that travels says "lb". */
export type WeightUnit = "kg" | "lb";

/** This device's kg/lb preference: "kg" | "lbs". Absent until the person picks
 *  one (the app then defaults to kg). */
export const UNIT_KEY = "@avenas/unit";

export const unitOf = (isKg: boolean): WeightUnit => (isKg ? "kg" : "lb");
/** The word shown beside a number. */
export const unitLabel = (unit: WeightUnit): string => (unit === "kg" ? "kg" : "lbs");

/** The regions that weigh in pounds: the US, Liberia and Myanmar. */
const POUND_REGIONS = new Set(["US", "LR", "MM"]);

/** Whether a phone set to `locale` ("en-US", "my-MM", "es-419") weighs in
 *  pounds, by its region. No region, or one that weighs in kilos: false. */
export function localeUsesPounds(locale: string): boolean {
  // The region is the subtag of two capitals (or three digits) after the
  // language and any script: "en-US", "zh-Hant-TW", "es-419".
  const region = locale.split(/[-_]/).slice(1).find(part => /^([A-Z]{2}|\d{3})$/.test(part));
  return region !== undefined && POUND_REGIONS.has(region);
}

/** A new account's unit before they pick one (the profile step,
 *  app/complete-profile.tsx): pounds where the phone's region weighs in them
 *  (user pick, 2026-11-27, the Onboarding Redesign canvas), kilos anywhere else
 *  and when the phone won't say. */
export function defaultIsKg(): boolean {
  try {
    return !localeUsesPounds(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return true;
  }
}

/** 1 lb in kg (exact, international avoirdupois pound). */
export const KG_PER_LB = 0.45359237;
/** 1 kg in lb. */
export const LB_PER_KG = 1 / KG_PER_LB;

/** Two weights this close are the same weight: one typed in pounds is stored
 *  in kilos a hair off whole, and across a switch of unit 220.5 lbs is 0.017 kg
 *  off 100 kg. Anything closer would read "▲ 0 lbs" (pounds show to a tenth).
 *  Exercise History's change line, the AI's best sets, rep PRs
 *  (utils/repPrs.ts) and every new record (clearlyMore) go by it. */
export const SAME_KG = 0.025;

/**
 * Whether `now` is more than `before` by a real amount: by SAME_KG or more,
 * or for a number worked out from a weight (`perKg` times it: a set's kilos,
 * an estimated 1RM) by SAME_KG's worth of that. What a record has to do to be
 * one (utils/assisted.ts clearlyBeats): 100 kg typed in kilos and 220.5 lbs
 * typed in pounds are 0.017 kg apart, and the second got the PR trophy and
 * "Heaviest Weight" for the same weight (found in review, 2026-11-25).
 */
export function clearlyMore(now: number, before: number, perKg = 1): boolean {
  return now - before >= SAME_KG * perKg;
}

/**
 * A number as typed into a weight or reps box, its decimal mark a point. The
 * iPhone's number pad types the decimal mark of the phone's region: a comma
 * across most of Europe ("62,5"), which parseFloat reads as 62, so the set was
 * saved as 62 kg and a half rep as none (found in review, 2026-11-25); in an
 * Arabic region its own decimal mark and digits. Every weight and reps box
 * runs what's typed through this, so what's kept is always "62.5".
 */
export function typedNumber(text: string): string {
  return text
    .replace(/[,٫]/g, ".")
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0));
}

/** Round to at most `maxDecimals` and drop trailing zeros / point. 100 → "100",
 *  100.5 → "100.5", 99.99999 → "100". */
export function trimNumber(n: number, maxDecimals = 1): string {
  if (!Number.isFinite(n)) return "";
  const factor = 10 ** maxDecimals;
  const rounded = Math.round(n * factor) / factor;
  // toFixed then strip trailing zeros and a dangling decimal point. Only after
  // a decimal point: with none (maxDecimals 0) the zeros are the number's own,
  // and 60 came out as "6".
  const fixed = rounded.toFixed(maxDecimals);
  return (fixed.includes(".") ? fixed.replace(/\.?0+$/, "") : fixed) || "0";
}

/** True when a stored weight is a real numeric load (not "", "BW", etc.). A
 *  comma decimal mark reads as a point (typedNumber), for a session typed
 *  before the boxes turned commas into points. */
function numericOrNull(weight: string): number | null {
  const s = typedNumber(weight).trim();
  if (s === "") return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * A set's weight as logged, in kg: null when none was typed ("") or it isn't
 * a number ("BW"). 0 is a weight: on a bodyweight exercise it's bodyweight,
 * and on an assisted one it's no help at all, the best there is
 * (utils/assisted.ts; user request, 2026-11-25: "if we log 0kg for a pull up
 * (assisted rep as well), I want to ensure that actually logs correctly").
 * Below 0 is no weight.
 */
export function loggedKg(weight: string): number | null {
  const n = numericOrNull(weight);
  return n === null || n < 0 ? null : n;
}

/**
 * A canonical-kg stored value → the string to SHOW in the user's unit.
 *   - kg mode: shown as-is (no rounding surprises for kg loggers).
 *   - lb mode: kg × LB_PER_KG, rounded to 1 dp.
 * Non-numeric / empty inputs are returned unchanged.
 */
export function formatWeightForDisplay(storedKg: string, isKg: boolean): string {
  const n = numericOrNull(storedKg);
  if (n === null) return storedKg;
  if (isKg) return trimNumber(n, 2);
  return trimNumber(n * LB_PER_KG, 1);
}

/**
 * A value the user TYPED in their unit → the canonical-kg string to store.
 * Never feed the result back into the display of the field being edited —
 * round-tripping mid-edit would eat a trailing "." and break decimal entry.
 * Committing per keystroke is fine as long as the edited field keeps its own
 * text buffer (see WeightSetInput in new-program.tsx).
 *   - kg mode: stored as typed.
 *   - lb mode: lb × KG_PER_LB, kept to 3 dp so it round-trips back to the typed
 *     lb value for display.
 * Non-numeric / empty inputs are returned unchanged ("BW" stays "BW").
 */
export function parseWeightToKg(typed: string, isKg: boolean): string {
  const n = numericOrNull(typed);
  if (n === null) return typed;
  if (isKg) return trimNumber(n, 3);
  return trimNumber(n * KG_PER_LB, 3);
}

/** Numeric kg → the number to show in the active unit. For derived values
 *  (tonnage, PRs, 1RM, chart points) where the caller does its own formatting. */
export function toDisplayWeight(kg: number, isKg: boolean): number {
  return isKg ? kg : kg * LB_PER_KG;
}

/**
 * Reinterpret a DISPLAY-unit weight string from one unit into another, keeping
 * the underlying load constant (via canonical kg). Used when the unit toggle
 * changes while an in-progress log/edit buffer holds display-unit strings:
 * without this, finishing would parse those strings in the NEW unit and
 * silently rewrite the stored kg. No-op when the unit is unchanged; non-numeric
 * inputs ("BW"/"") pass through. See [[unit-toggle-should-convert]].
 */
export function reinterpretWeightUnit(displayWeight: string, fromIsKg: boolean, toIsKg: boolean): string {
  if (fromIsKg === toIsKg) return displayWeight;
  const kg = (!fromIsKg && kgShownAs(displayWeight)) || parseWeightToKg(displayWeight, fromIsKg);
  return formatWeightForDisplay(kg, toIsKg);
}

/** The steps a weight in kilos is likeliest to be on, roundest first: what
 *  plates and dumbbells come in, then tenths and hundredths. */
const KG_STEPS = [1, 0.5, 0.25, 0.1, 0.01];

/**
 * A weight shown in pounds as the roundest kilos that show as it: 220.5 lbs
 * is 100 kg (100.017 exactly). Pounds show to a tenth, so the kilos behind
 * one are only that sure, and of the kilos inside it the one on the roundest
 * step is the one that was there (two weights a step of 0.25 or more apart
 * are never one tenth of a pound). Without it a session's weights switched to
 * pounds and back came back off whole: 100 kg read 100.02 kg (user request,
 * 2026-11-25: numbers that convert back as they were). Null when the text is
 * more exact than pounds show (47.25) or isn't a number: those convert as
 * they are.
 */
function kgShownAs(lbText: string): string | null {
  const lb = numericOrNull(lbText);
  if (lb === null || lb < 0) return null;
  const shown = trimNumber(lb, 1);
  if (Number(shown) !== lb) return null;
  const exact = lb * KG_PER_LB;
  for (const step of KG_STEPS) {
    const kg = trimNumber(Math.round(exact / step) * step, 2);
    if (formatWeightForDisplay(kg, false) === shown) return kg;
  }
  return null;
}

/**
 * Weights shown for editing (a logged session's, in the unit shown) back to
 * the kilos to save, every weight left as it was shown kept exactly as it was
 * saved: only one whose text was changed is worked out again. Worked out again
 * every time, each save rounded every set through what the screen showed:
 * 102.5 kg, read in pounds as 226, came back 102.512, and in kilos a weight
 * typed in pounds, 102.058, came back 102.06 (found in review, 2026-11-25).
 * `saved`: the kilos the edit was loaded from.
 */
export function keepSavedKg(saved: Iterable<string>, isKg: boolean): (shown: string) => string {
  const byText = new Map<string, string>();
  for (const kg of saved) {
    const text = formatWeightForDisplay(kg, isKg);
    if (!byText.has(text)) byText.set(text, kg);
  }
  return shown => byText.get(shown) ?? parseWeightToKg(shown, isKg);
}

// ── prescribed (program) weights ──────────────────────────────────────────────
//
// A weight in a program reads in the unit it was TYPED in, for everyone who
// sees it. A kg trainer's "100" is "100 kg" on an lb client's phone, and an lb
// client's "225" is "225 lbs" to a kg trainer reviewing it: the number the
// author wrote, never a converted 220.46 or 102.06. Logged history is
// different, a record of what was lifted, and follows the viewer's lens (or,
// on the trainer's client page, the client's).

/**
 * A prescribed weight as it was entered. Untagged weights (from before the
 * unit was recorded, and not saved since) follow the viewer's unit, as they
 * always did. Non-numeric values ("BW") pass through.
 */
export function prescribedWeight(
  weightKg: string,
  enteredIn: WeightUnit | undefined,
  viewerIsKg: boolean,
): { text: string; unit: WeightUnit } {
  const unit = enteredIn ?? unitOf(viewerIsKg);
  return { text: formatWeightForDisplay(weightKg, unit === "kg"), unit };
}

/**
 * The placeholder a logging field shows for a set's prescribed weight. The
 * field itself is in the logger's unit, so a prescription written in the other
 * one carries its unit ("100 kg" in an lbs field) rather than posing as a
 * number to type.
 */
export function prescribedPlaceholder(
  weightKg: string,
  enteredIn: WeightUnit | undefined,
  viewerIsKg: boolean,
): string {
  const { text, unit } = prescribedWeight(weightKg, enteredIn, viewerIsKg);
  if (unit === unitOf(viewerIsKg) || numericOrNull(weightKg) === null) return text;
  return `${text} ${unit === "kg" ? "kg" : "lb"}`;
}

/**
 * Record `unit` on every weighted set that doesn't say what it was typed in.
 * Run where a program changes hands or is saved, with the unit its untagged
 * weights were being READ in by the person who holds it (the sender, the
 * author, the client whose review it is), so they keep reading the same way
 * on the other end. Tagged sets and sets with no weight are left alone.
 * Returns the same object when nothing changed.
 */
export function stampWeightUnits<M extends Record<string, { sets?: { weightKg?: string; weightUnit?: WeightUnit }[] }[]>>(
  workouts: M,
  unit: WeightUnit,
): M {
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [key, exercises] of Object.entries(workouts)) {
    out[key] = exercises.map(ex => {
      if (!ex.sets?.some(s => !s.weightUnit && numericOrNull(s.weightKg ?? "") !== null)) return ex;
      changed = true;
      return {
        ...ex,
        sets: ex.sets.map(s => (!s.weightUnit && numericOrNull(s.weightKg ?? "") !== null ? { ...s, weightUnit: unit } : s)),
      };
    });
  }
  return changed ? (out as M) : workouts;
}

/**
 * Convert the weight part of a "weight×reps" previous-set hint for display.
 * Only the "w×r" form is converted (the weight is unambiguously before the ×);
 * a bare token ("10" — could be a weight or bodyweight reps) is left as-is to
 * avoid mis-converting reps. Non-numeric weights ("BW") pass through.
 */
export function formatPrevHint(token: string, isKg: boolean): string {
  const i = token.indexOf("×");
  if (i < 0) return token;
  return `${formatWeightForDisplay(token.slice(0, i), isKg)}×${token.slice(i + 1)}`;
}

// ── one-time lb → kg data migration ───────────────────────────────────────────
//
// Pre-conversion builds stored every weight as the bare number the user typed
// in whatever unit they had selected, with no unit tag. For users who were in
// lb mode, those stored numbers are lb values mislabeled as kg. This converts a
// single stored weight string from lb to kg; "BW"/"" pass through. The runner
// (wired separately, gated by a one-shot flag) applies it across history,
// programs, and the in-progress draft — once — only when the saved unit pref is
// lbs. See [[unit-toggle-should-convert]].

/** Convert one stored weight string from lb to canonical kg. */
export function migrateWeightLbToKg(storedLb: string): string {
  const n = numericOrNull(storedLb);
  if (n === null) return storedLb;
  return trimNumber(n * KG_PER_LB, 3);
}
