// Copy for the first-launch onboarding deck (app/onboarding.tsx).
// Slide visuals live in components/onboarding/mockups/*; this file only holds
// the words so headlines can be tweaked without touching layout code.
//
// Five pages since 2026-11-27 (user picks, the Onboarding Redesign canvas):
// the welcome page, then four drawn as the app draws them, the last a gym
// user's Trainer tab that says you can be the trainer instead. The streak, a
// page of its own before, is on Progress's.

export type FeatureSlideId = "workout" | "program" | "progress" | "trainer";

export interface FeatureSlideCopy {
  id: FeatureSlideId;
  title: string;
  subtitle: string;
}

export const WELCOME = {
  title: "Welcome to Avenas",
  subtitle: "Your workouts, programs and progress, all in one beautifully simple place.",
} as const;

// Terms of Service acceptance, recorded on the accept-terms step for the
// account signing up, on the phone and on the server (utils/agreements.ts,
// migration 0059). Bump TERMS_VERSION after a material change: sign-ups from
// then on accept and record the new one. Nothing asks an account that already
// exists again: that needs a check at launch, which isn't built.
/** `Record<accountId, AgreementRecord>`. It was one number for the whole phone
 *  (`@avenas/terms_accepted`), which nothing read; that's no longer written. */
export const TERMS_BY_ACCOUNT_KEY = "@avenas/terms_by_account";
// 2 (2026-11-26): the Privacy Policy's section 6, a group's members see
// your wins (Recent Wins, migration 0070). Sign-ups from then on record 2;
// accounts from before keep the 1 they agreed to.
// 3 (2026-12-10, user decision): section 6 names Group Activity and says a
// group's members see a workout shared to it (migration 0079), whatever
// Share My Wins says. Sign-ups from then on record 3; accounts from before
// keep what they agreed to.
// 4 (2026-12-11): section 6 says every workout logged counts toward a group's
// totals for the week (migration 0080), unless Share My Wins is off. As
// before: sign-ups from then on record 4.
// 5 (2026-12-13): section 6 says what a group's Board shows of you (migration
// 0081): that you're doing a program you joined there, and the answer you
// picked in a poll. It also says your groups see the program you're running,
// which they have since 0051. As before: sign-ups from then on record 5.
// 6 (2026-12-24): section 6 says who sees a program you decline on a group's
// Board (migration 0085): whoever posted it and the group's owner and
// trainers, never the rest of the group. As before: sign-ups from then on
// record 6.
export const TERMS_VERSION = 6;

export const FEATURE_SLIDES: FeatureSlideCopy[] = [
  {
    id: "workout",
    title: "Every set, with last time beside it",
    subtitle: "Tick sets off as you lift. Last time sits next to each one, and a trophy marks a new best.",
  },
  {
    id: "program",
    title: "A program that lines up today",
    subtitle: "Build your own, or tell the Program Builder your goal and your week and it writes one. Each day, the right workout is waiting.",
  },
  {
    id: "progress",
    title: "Proof you're getting stronger",
    subtitle: "Every lift gets its own chart and every record its trophy. Keep showing up and your streak grows.",
  },
  {
    id: "trainer",
    title: "Train with a trainer, or be one",
    subtitle: "Your trainer sends your programs, reviews the ones you build and messages you. Coaching? Pick Trainer when you sign up.",
  },
];
