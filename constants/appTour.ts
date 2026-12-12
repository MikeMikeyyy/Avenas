// constants/appTour.ts
//
// The app tour's steps and words (user request, 2026-12-11: "a full app
// tutorial when you first enter the home page", different for a trainer, and
// there to take again from Settings; the draft canvas was approved the same
// day). It's offered once to everybody, the first time they land on Home, and
// runs over the real pages: each step dims them, lights one thing and says
// what it's for (components/tour). It goes straight into its first step: there
// was a quick one to pick instead, and a pop-up asking which (user request,
// 2026-12-12: "i like the length of the long version. lets actually delete the
// quick tour. just go straight into it").
//
// The words stay short: a title, a line or two, and now and then a tip with
// something people tend to miss. What's worth a tip, or a place in the hidden
// extras, is how you train and program here (kinds of set, workout days),
// never what any app does: holding a message and starring a client were
// "useless info" (user request, 2026-12-11). No em dashes, and a program's, a
// button's or a page's name is spelt as the app spells it, so it can be found.
//
// Plain data with no React Native in it: utils/appTour.ts works out what's
// said and where, and scripts/verify-app-tour.ts checks both.

import type { BadgeKind } from "../utils/setMarks";

/** Which accounts have seen the tour, and which one: a map of account id to
 *  APP_TOUR_VERSION. On the phone alone, and kept through a change of account
 *  (lib/cloud.ts clearLocalUserData leaves it), so each account is offered it
 *  once on each phone. */
export const APP_TOUR_SEEN_KEY = "@avenas/app_tour_seen";

/** Goes up only to offer the tour to everybody once more. */
export const APP_TOUR_VERSION = 1;

/** The account types, as contexts/AccountTypeContext.tsx's. */
export type TourAccount = "gym_user" | "pt";

export type TourStepId =
  | "home" | "days" | "exercises" | "kinds" | "superset" | "ai" | "journal" | "log" | "plus"
  | "progress" | "compare" | "trainer" | "clients" | "send" | "review" | "chat" | "groups" | "extras";

/** The tabs, as constants/tabIcons.ts's TAB_NAMES. */
export type TourTab = "home" | "workout" | "progress" | "trainer-hub";

/** Something on a page a step can light: a <TourMark> inside it, or at the top
 *  of a page that can be scrolled to it. */
export type TourMarkId =
  | "home.top" | "home.today" | "home.newProgram" | "home.myPrograms" | "home.journal"
  | "workout.plus"
  | "progress.top" | "progress.compare"
  | "trainer.top" | "trainer.programs" | "trainer.groups" | "trainer.clients" | "trainer.client" | "trainer.messages";

// ─── The steps ───────────────────────────────────────────────────────────────
// Home first, where the tour begins, so that's where it says hello. Then your
// own training, the Trainer tab, and the hidden extras last: a trainer's are
// in that order too (user request, 2026-12-11, "dont do trainer first"). Both
// build a program, a step each for its days, its exercises, its kinds of set
// and a superset (user request, the same day: "cover more about picking
// exercises, being able to do drop sets, failure sets and supersets as well.
// creating workout days"), and comparing programs has a step of its own (user
// request, the same day: "thats a big feature").

export const TOUR_STEPS: Record<TourAccount, readonly TourStepId[]> = {
  gym_user: ["home", "days", "exercises", "kinds", "superset", "ai", "journal", "log", "plus", "progress", "compare", "trainer", "extras"],
  pt: ["home", "days", "exercises", "kinds", "superset", "log", "progress", "compare", "clients", "send", "review", "chat", "groups", "extras"],
};

/** Where a step is: the tab it opens, whose own button in the tab bar is lit
 *  and ringed for as long as it's there, so it's plain which page it's on
 *  about and where to find it again (user request, 2026-12-12). `marks`: what
 *  it lights on the page as well, tried in order; the button does alone when
 *  none is there (a Workout tab with no + on it). `anywhere`: it's about no
 *  one page, so nothing's lit and its pop-up stands in the middle. */
export type TourPlace = {
  tab: TourTab;
  marks?: readonly TourMarkId[];
  anywhere?: boolean;
};

export const TOUR_PLACES: Record<TourStepId, TourPlace> = {
  home:      { tab: "home", marks: ["home.today"] },
  // The program being built, all four of its steps behind the one button.
  days:      { tab: "home", marks: ["home.newProgram"] },
  exercises: { tab: "home", marks: ["home.newProgram"] },
  kinds:     { tab: "home", marks: ["home.newProgram"] },
  superset:  { tab: "home", marks: ["home.newProgram"] },
  ai:        { tab: "home", marks: ["home.myPrograms"] },
  journal:   { tab: "home", marks: ["home.journal"] },
  log:       { tab: "workout" },
  plus:      { tab: "workout", marks: ["workout.plus"] },
  progress:  { tab: "progress" },
  // Its button, at the top of the page. It isn't there while two are being
  // compared already.
  compare:   { tab: "progress", marks: ["progress.compare"] },
  trainer:   { tab: "trainer-hub" },
  // The first of them; with none yet, all of the section: where they'll be,
  // and the button that adds one.
  clients:   { tab: "trainer-hub", marks: ["trainer.client", "trainer.clients"] },
  send:      { tab: "trainer-hub", marks: ["trainer.programs"] },
  review:    { tab: "trainer-hub", marks: ["trainer.programs"] },
  chat:      { tab: "trainer-hub", marks: ["trainer.messages"] },
  groups:    { tab: "trainer-hub", marks: ["trainer.groups"] },
  // All over the app, and off it.
  extras:    { tab: "home", anywhere: true },
};

/** How a lit thing is ringed: how far out from it, and how round. */
export const TOUR_MARK_SHAPES: Record<TourMarkId, { pad: number; radius: number }> = {
  "home.top": { pad: 0, radius: 0 },
  "home.today": { pad: 6, radius: 30 },
  "home.newProgram": { pad: 6, radius: 26 },
  "home.myPrograms": { pad: 6, radius: 26 },
  "home.journal": { pad: 6, radius: 26 },
  "workout.plus": { pad: 8, radius: 30 },
  "progress.top": { pad: 0, radius: 0 },
  // Round its touch area (44), so the ring stands off its circle (40).
  "progress.compare": { pad: 4, radius: 26 },
  "trainer.top": { pad: 0, radius: 0 },
  "trainer.programs": { pad: 6, radius: 26 },
  "trainer.groups": { pad: 8, radius: 24 },
  "trainer.clients": { pad: 8, radius: 24 },
  "trainer.client": { pad: 4, radius: 20 },
  "trainer.messages": { pad: 8, radius: 28 },
};

// ─── The words ───────────────────────────────────────────────────────────────

/** How far into a step's practice you are. Most steps have only a start. */
export type TourStage = "start" | "nearly" | "done";

export type TourCopy = {
  title: string;
  body: string;
  /** Something people tend to miss. */
  tip?: string;
};

type StepCopy = { start: TourCopy; nearly?: TourCopy; done?: TourCopy };

/** What a step says to a gym user, and to a trainer where that differs. */
export const TOUR_COPY: Record<TourStepId, StepCopy & { pt?: Partial<StepCopy> }> = {
  // The first pop-up there is, so it says what's happening as well. Somebody
  // new has no workout in the card it lights yet.
  home: {
    start: {
      title: "Let's show you around",
      body: "This is Home. Each day's workout shows up here. Tap Start Workout and go.",
      tip: "Open Avenas each day to grow your streak. Rest days never break it.",
    },
  },
  days: {
    start: {
      title: "Create workout days",
      body: "Start with New Program, then make each day Training or Rest. Give it a try.",
      tip: "Your days repeat as a cycle. Drag them into a new order in Summary.",
    },
  },
  exercises: {
    start: {
      title: "Pick your exercises",
      body: "Choose from over 400, or make your own. Tap a few and add them all at once.",
    },
    done: {
      title: "Added to your workout",
      body: "An exercise's ··· lets you move or change it.",
      tip: "Rest timers, rep ranges, timed holds and effort targets are in there too.",
    },
  },
  kinds: {
    start: {
      title: "Every kind of set",
      body: "Warm-ups, failure sets and drop sets. Tap a set's number to change it.",
    },
  },
  superset: {
    start: {
      title: "Pair up a superset",
      body: "Do two exercises back to back. Tap ··· on the first, then Superset With.",
    },
    nearly: {
      title: "That's a superset!",
      body: "A set of each, then rest. Now create your program.",
    },
    done: {
      title: "That's a program!",
      body: "It repeats for as many weeks as you like. Start yours from New Program.",
    },
  },
  ai: {
    start: {
      title: "Let AI help",
      body: "Have it write your whole program, or ask it anything about your training.",
    },
  },
  journal: {
    start: {
      title: "Every workout, kept",
      body: "Your Journal remembers them all. Forgot to log one? Tap the day and add it.",
      tip: "Coming from Hevy or Strong? Bring your history over in Settings.",
    },
  },
  log: {
    start: {
      title: "Try a workout",
      body: "Tap a circle to log a set. Last time's numbers fill themselves in.",
    },
    nearly: {
      title: "That's a new PR!",
      body: "You beat your best, so you get a trophy. Now finish it off.",
    },
    done: {
      title: "Nice work!",
      body: "Real workouts save to your Journal and your charts. This one was just practice.",
    },
    pt: {
      start: {
        title: "Train here",
        body: "Your own workouts live here. Tap a circle to log a set. Last time's numbers fill themselves in.",
      },
    },
  },
  plus: {
    start: {
      title: "More under the +",
      body: "Change the day, add an exercise or a note, or use Focus Mode to see one exercise at a time.",
      tip: "Tap a set's number for a warm-up or drop set, or ··· for a superset.",
    },
  },
  progress: {
    start: {
      title: "See yourself improve",
      body: "Every set you log turns into charts of your strength, volume and muscles.",
    },
    pt: {
      start: {
        title: "See yourself improve",
        body: "Every set you log turns into charts of your strength, volume and muscles.",
        tip: "Your Journal, on Home, keeps every workout you log.",
      },
    },
  },
  compare: {
    start: {
      title: "Compare programs",
      body: "Tap the two circles, pick two programs and see which one worked better, lift by lift.",
      tip: "It unlocks once you finish a program and start your next one.",
    },
    pt: {
      start: {
        title: "Compare programs",
        body: "Tap the two circles, pick two programs and see which one worked better, lift by lift.",
        tip: "Open a client to compare their programs the same way.",
      },
    },
  },
  trainer: {
    start: {
      title: "Better together",
      body: "Connect with a trainer or join a group to share programs, wins and messages.",
    },
  },
  clients: {
    start: {
      title: "Your clients live here",
      body: "Add someone by their code or QR, then tap them to see all of their training.",
    },
  },
  send: {
    start: {
      title: "Send a program",
      body: "Pick who it's for, then send it. Give it a try.",
    },
    done: {
      title: "Sent!",
      body: "They accept it, and it lands in their app ready to start.",
    },
  },
  review: {
    start: {
      title: "Check their program",
      body: "Clients can send you theirs. Change it, add a comment and send it back.",
    },
  },
  chat: {
    start: {
      title: "Keep in touch",
      body: "Send messages, programs, photos, videos and voice messages.",
    },
  },
  groups: {
    start: {
      title: "Coach a whole group",
      body: "Send one program to everyone, chat together and see who's training.",
    },
  },
  extras: {
    start: {
      title: "Hidden extras",
      body: "Little things that make a big difference.",
    },
  },
};

/** The exercises there are to pick, as the app's own list has them
 *  (constants/exerciseData.ts). */
export const TOUR_EXERCISES = [
  { id: "barbell-bench-press", name: "Barbell Bench Press", equipment: "Barbell", muscle: "Chest" },
  { id: "lateral-raise", name: "Lateral Raise", equipment: "Dumbbell", muscle: "Shoulders" },
  { id: "tricep-pushdown", name: "Tricep Pushdown", equipment: "Cable", muscle: "Arms" },
] as const;

/** Each kind of set, as it's said beside one. */
export const TOUR_SET_KINDS: Record<BadgeKind, { name: string; what: string }> = {
  warmup:  { name: "Warm-up", what: "Doesn't count towards your PRs" },
  working: { name: "Working set", what: "Your main sets" },
  failure: { name: "Failure set", what: "Go until you can't do another rep" },
  drop:    { name: "Drop set", what: "Drop the weight and keep going" },
};

/** The example comparison: two programs, and how far each took the lifts in
 *  both, as a percentage. */
export const TOUR_COMPARE = {
  green: { name: "Push Pull Legs", status: "Week 6 of 8" },
  blue: { name: "Upper Lower", status: "Finished" },
  lifts: [
    { name: "Bench Press", green: 12, blue: 7 },
    { name: "Squat", green: 8, blue: 11 },
    { name: "Barbell Row", green: 14, blue: 5 },
  ],
} as const;

/** The Workout tab's + menu, row by row, as its step draws it open. */
export const TOUR_PLUS_MENU = ["Workout Options", "Add Session Notes", "Add Exercise"] as const;

/** The hidden extras. */
export const TOUR_EXTRAS = [
  { id: "reorder", name: "Reorder your week", what: "Tap a day in This Week's Schedule" },
  { id: "copy", name: "Copy a workout day", what: "Bring one in from another program" },
  { id: "how", name: "See how it's done", what: "Tap an exercise's name" },
  { id: "plates", name: "Plate calculator", what: "What to load on each side" },
  { id: "lock", name: "Lock screen", what: "Tick off sets without unlocking" },
  { id: "widgets", name: "Widgets", what: "Today's workout on your Home Screen" },
] as const;

export type TourExtraId = (typeof TOUR_EXTRAS)[number]["id"];

/** The mark in a step's round orb. */
export type TourIcon = "home" | "list" | "insights" | "dumbbell" | "chart" | "compare" | "book" | "users" | "bulb" | "send" | "chat";

/** Its colour (TOUR_ORBS, constants/theme.ts), which also glows softly behind
 *  the pop-up's glass. */
export type TourTone = "green" | "aqua" | "lilac" | "blue" | "pink" | "gold";

/** The part of the app a step is about: the small line under its title. */
export const TOUR_CHAPTERS: Record<TourStepId, { label: string; icon: TourIcon; tone: TourTone }> = {
  home:      { label: "Home", icon: "home", tone: "green" },
  days:      { label: "Build a program", icon: "list", tone: "aqua" },
  exercises: { label: "Build a program", icon: "list", tone: "aqua" },
  kinds:     { label: "Build a program", icon: "list", tone: "aqua" },
  superset:  { label: "Build a program", icon: "list", tone: "aqua" },
  ai:        { label: "Programs and Insights", icon: "insights", tone: "green" },
  journal:   { label: "Journal", icon: "book", tone: "lilac" },
  log:       { label: "Workout", icon: "dumbbell", tone: "green" },
  plus:      { label: "Workout", icon: "dumbbell", tone: "green" },
  progress:  { label: "Progress", icon: "chart", tone: "blue" },
  compare:   { label: "Progress", icon: "compare", tone: "blue" },
  trainer:   { label: "Trainer", icon: "users", tone: "pink" },
  clients:   { label: "Trainer", icon: "users", tone: "pink" },
  send:      { label: "Programs", icon: "send", tone: "aqua" },
  review:    { label: "Programs", icon: "send", tone: "aqua" },
  chat:      { label: "Messages", icon: "chat", tone: "pink" },
  groups:    { label: "Trainer", icon: "users", tone: "pink" },
  extras:    { label: "Good to know", icon: "bulb", tone: "gold" },
};

/** The last pop-up: `go` for an account still to make its first program (a
 *  trainer, its first client), or none for one that's past that. */
export const TOUR_DONE: Record<TourAccount, {
  first: { body: string; go: string; route: "/programs" | "/connect" };
  again: { body: string; go: string };
}> = {
  gym_user: {
    first: { body: "Time to build your first program. This tour is in Settings any time.", go: "Build a Program", route: "/programs" },
    again: { body: "That's everything. Now go get a workout in. This tour is in Settings any time.", go: "Let's Go" },
  },
  pt: {
    first: { body: "Connect your first client and send them a program. This tour is in Settings any time.", go: "Connect a Client", route: "/connect" },
    again: { body: "That's everything. Your clients are waiting. This tour is in Settings any time.", go: "Let's Go" },
  },
};

export const TOUR_DONE_TITLE = "You're all set";
