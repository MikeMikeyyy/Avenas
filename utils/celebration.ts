// utils/celebration.ts
//
// Which celebration plays as a workout's story opens (user picks, 2026-12-10,
// "Workout Complete Redesign" canvas): a finished program or a
// workout milestone (10, 25, 50, 100, 250, 500) sets off Fireworks; a weight
// PR, Gold Rush with the trophy, and a rep PR alone, Gold Rush with the medal
// in the trophy's place; anything else one of the four everyday ones,
// confetti falling, streamers, ripple or sparkles, never the same twice in a
// row (the last one kept, LAST_CELEBRATION_KEY). The canvas's confetti cannons
// had the falling confetti's turn until 2026-12-13 (user request: they didn't
// like them after a workout); they play only as the app tour ends
// (components/tour/AppTour.tsx). Reduce Motion plays none
// (components/celebrations/Celebration.tsx).
//
// Pure (scripts/verify-workout-story.ts).

export type CelebrationKind = "confetti" | "cannons" | "streamers" | "ripple" | "sparkles" | "gold" | "fireworks";

/** The everyday four, taken in turn at random. */
export const EVERYDAY: readonly CelebrationKind[] = ["confetti", "streamers", "ripple", "sparkles"];

export type Celebration = { kind: CelebrationKind; /** Gold Rush's mark. */ mark?: "trophy" | "medal" };

export type Moment = { programDone: boolean; milestone: boolean; weightPr: boolean; repPr: boolean };

/**
 * The celebration for `moment`. `last`: the everyday one played last time
 * (never again straight after); `random`: 0 to 1, Math.random's.
 */
export function celebrationFor(moment: Moment, last: CelebrationKind | null, random: number): Celebration {
  if (moment.programDone || moment.milestone) return { kind: "fireworks" };
  if (moment.weightPr) return { kind: "gold", mark: "trophy" };
  if (moment.repPr) return { kind: "gold", mark: "medal" };
  const choices = EVERYDAY.filter(k => k !== last);
  const at = Math.min(choices.length - 1, Math.max(0, Math.floor(random * choices.length)));
  return { kind: choices[at] };
}

/** Whether `kind` takes its turn among the everyday ones (and so is kept as
 *  the last). */
export const isEveryday = (kind: CelebrationKind) => EVERYDAY.includes(kind);
