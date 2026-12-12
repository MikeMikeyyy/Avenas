// The app tour (constants/appTour.ts, utils/appTour.ts; components/tour draws
// it): straight into its first step, on Home, with no length of it to pick; a
// gym user's and a trainer's, neither with a step that's the other's, your own
// training before the Trainer tab in both, a program built a step at a time,
// and Compare on a step of its own; every step has its words, its place and
// its picture's mark, short enough to be read, with no em dashes; a button,
// page or exercise it names is called that in the app, and what it lights is
// there to light; it goes through every step once and then it's the end;
// what's tried in one step is there in the next, its sets and superset by the
// app's own rules, and none of it's ever saved; it's offered to each account
// once on each phone, through a change of account; every step that's about a
// page has the page's own button ringed in the tab bar; and on every size of
// phone the pop-up is never over that button, and stands clear of what's lit
// on the page, the page scrolled when it must be, whenever there's room for
// both, or leaves a whole ring round the part that's clear of it.
//
// Run:  npx tsx scripts/verify-app-tour.ts
// Exits non-zero if any assertion fails.

import {
  APP_TOUR_SEEN_KEY, APP_TOUR_VERSION, TOUR_CHAPTERS, TOUR_COMPARE, TOUR_COPY, TOUR_DONE, TOUR_DONE_TITLE, TOUR_EXERCISES,
  TOUR_EXTRAS, TOUR_MARK_SHAPES, TOUR_PLACES, TOUR_PLUS_MENU, TOUR_SET_KINDS, TOUR_STEPS,
  type TourAccount, type TourCopy, type TourMarkId, type TourStepId,
} from "../constants/appTour";
import { EXERCISES } from "../constants/exerciseData";
import { NAV_BAR_TOP } from "../constants/floatingBars";
import { TAB_NAMES } from "../constants/tabIcons";
import {
  LEAST_GAP, PANE_GAP, TOP_ROOM, boxAround, boxOfBoth, boxWithin, exampleLift, flipped, groupLifted, litClearOf, nextTick, paneTop,
  pickedAfter, practiceFor, practicePair, practiceSets, practiceWorkout, sameBox, scrollFor, sendNames, setTapped, setsTried, stepOf,
  tabLight, tourIsDueFor, tourStage, tourWords, withTourSeen,
  type TourBox,
} from "../utils/appTour";
import { barLayout } from "../utils/tabBarMorph";

/* eslint-disable @typescript-eslint/no-require-imports -- Node built-ins, no @types/node (see ./harness/db.ts) */
const { existsSync, readFileSync, readdirSync } = require("node:fs") as {
  existsSync(file: string): boolean;
  readFileSync(file: string, enc: "utf8"): string;
  readdirSync(dir: string): string[];
};
const nodePath = require("node:path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */
declare const __dirname: string;

const root = (file: string) => nodePath.join(__dirname, "..", file);
const read = (file: string) => readFileSync(root(file), "utf8");

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}
function ok(cond: boolean, label: string) {
  if (cond) passed += 1;
  else failures.push(`✗ ${label}`);
}

const ACCOUNTS: TourAccount[] = ["gym_user", "pt"];
const STAGES = ["start", "nearly", "done"] as const;
const ALL_STEPS = Object.keys(TOUR_COPY) as TourStepId[];

/** Every size of phone there is to fit on: its screen, its status bar and its
 *  home indicator. Apple's tab bar is as far up on them all. */
const PHONES = [
  { name: "SE", w: 375, h: 667, inset: 20, foot: 0 },
  { name: "mini", w: 375, h: 812, inset: 50, foot: 34 },
  { name: "14", w: 390, h: 844, inset: 47, foot: 34 },
  { name: "16", w: 393, h: 852, inset: 59, foot: 34 },
  { name: "16 Pro", w: 402, h: 874, inset: 62, foot: 34 },
  { name: "Pro Max", w: 440, h: 956, inset: 62, foot: 34 },
];
const APPLE_BAR_TOP = 83;
type Phone = (typeof PHONES)[number];
/** As components/tour/AppTour.tsx has them: the tab's button, as far as the
 *  pop-up may reach, and where the page shows. */
const buttonOn = (phone: Phone) => tabLight("home", { apple: true, screenW: phone.w, screenH: phone.h, barTop: APPLE_BAR_TOP });
const reachOn = (phone: Phone) => ({ top: phone.inset + 8, bottom: buttonOn(phone).y - PANE_GAP });
const seenOn = (phone: Phone) => ({ seenTop: phone.inset - 6, seenBottom: phone.h - APPLE_BAR_TOP - 4 });

// ─── The steps ───────────────────────────────────────────────────────────────
{
  eq(TOUR_STEPS.gym_user.length, 13, "a gym user's tour is thirteen steps");
  eq(TOUR_STEPS.pt.length, 14, "a trainer's is fourteen");
  for (const account of ACCOUNTS) {
    const steps = TOUR_STEPS[account];
    eq(new Set(steps).size, steps.length, `${account}: no step twice`);
    for (const step of steps) {
      ok(!!TOUR_COPY[step] && !!TOUR_PLACES[step] && !!TOUR_CHAPTERS[step], `${account}: ${step} has its words, place and orb`);
    }
    // It's asked for over Home, and it's straight into it from there.
    eq([steps[0], TOUR_PLACES[steps[0]].tab], ["home", "home"], `${account}: it begins on Home`);
    eq(steps[steps.length - 1], "extras", `${account}: it ends on the hidden extras`);
    const days = steps.indexOf("days");
    eq(steps.slice(days, days + 4), ["days", "exercises", "kinds", "superset"],
      `${account}: there's a program to build: its days, its exercises, its kinds of set and a superset`);
    ok(days >= 0 && days < steps.indexOf("log"), `${account}: built before it's trained`);
    eq(steps[steps.indexOf("progress") + 1], "compare", `${account}: comparing programs has a step of its own, after the charts`);
    // Your own training, then the Trainer tab, then the extras: a trainer's too.
    const before = steps.filter(step => step !== "extras");
    const onTrainer = before.map(step => TOUR_PLACES[step].tab === "trainer-hub");
    const from = onTrainer.indexOf(true);
    ok(from > 0 && onTrainer.slice(from).every(Boolean), `${account}: the Trainer tab comes after everything but the extras`);
    const train = before.indexOf("log");
    ok(train >= 0 && train < from, `${account}: the workout page comes before it`);
    const progress = before.indexOf("progress");
    ok(progress > train && progress < from, `${account}: and Progress between the two`);
  }
  const TRAINERS: TourStepId[] = ["clients", "send", "review", "chat"];
  eq(TOUR_STEPS.gym_user.filter(step => TRAINERS.includes(step)), [], "a gym user's has none of a trainer's steps");
  eq(TRAINERS.filter(step => !TOUR_STEPS.pt.includes(step)), [], "a trainer's has them all");
  ok(!TOUR_STEPS.pt.includes("trainer"), "a trainer isn't told to find a trainer");
  const used = new Set(ACCOUNTS.flatMap(account => [...TOUR_STEPS[account]]));
  eq(ALL_STEPS.filter(step => !used.has(step)), [], "every step written is in a tour");
}

// ─── What they say ───────────────────────────────────────────────────────────
{
  const said: [string, TourCopy][] = ALL_STEPS.flatMap(step => {
    const { pt, ...own } = TOUR_COPY[step];
    return [...Object.entries(own), ...Object.entries(pt ?? {}).map(([stage, c]) => [`pt ${stage}`, c] as const)]
      .map(([stage, c]): [string, TourCopy] => [`${step} ${stage}`, c as TourCopy]);
  });
  for (const [where, { title, body, tip }] of said) {
    ok(title.length > 0 && title.length <= 26, `${where}: the title is short (${title.length})`);
    ok(body.length > 0 && body.length <= 110, `${where}: a line or two (${body.length})`);
    ok(tip === undefined || (tip.length > 0 && tip.length <= 90), `${where}: the tip is short (${tip?.length})`);
  }
  const words = JSON.stringify([TOUR_COPY, TOUR_CHAPTERS, TOUR_DONE, TOUR_DONE_TITLE, TOUR_PLUS_MENU, TOUR_SET_KINDS, TOUR_EXTRAS]);
  ok(!/[—–]/.test(words), "no em dashes in what the tour says");
  // What any app does isn't worth a step ("useless info", the user's words).
  ok(!/hold (any|a) message|star a client|\breact\b/i.test(words), "nothing about holding a message or starring a client");
  eq(TOUR_EXTRAS[0].what, "Tap a day in This Week's Schedule", "the first hidden extra is reordering your week");
  for (const { id, name, what } of TOUR_EXTRAS) ok(name.length <= 22 && what.length <= 40, `the extra ${id} is a line of each`);
  for (const [kind, { name, what }] of Object.entries(TOUR_SET_KINDS)) ok(name.length <= 16 && what.length <= 36, `a ${kind} set's is a line of each`);

  for (const account of ACCOUNTS) {
    for (const step of ALL_STEPS) for (const stage of STAGES) {
      const { title, body } = tourWords(step, account, stage);
      ok(!!title && !!body, `${account} ${step} ${stage}: always has something to say`);
    }
    // There's no pop-up before it to say so.
    eq(tourWords(TOUR_STEPS[account][0], account, "start").title, "Let's show you around", `${account}: the first says what's happening`);
  }
  ok(TOUR_STEPS.gym_user.filter(step => tourWords(step, "gym_user", "start").tip).length >= 4, "a gym user's has at least four tips");
  eq(tourWords("log", "pt", "start").title, "Train here", "a trainer's own words for a step");
  eq(tourWords("log", "pt", "done").title, TOUR_COPY.log.done?.title, "and the step's, where a trainer's are no different");
  eq(tourWords("log", "pt", "nearly").title, TOUR_COPY.log.nearly?.title, "half way through, too");
  eq(tourWords("exercises", "gym_user", "done").tip, TOUR_COPY.exercises.done?.tip, "a tip once something's tried");
  eq(tourWords("exercises", "gym_user", "nearly").title, TOUR_COPY.exercises.start.title, "a step with nothing to say half way says what it began with");
  // "lets actually delete the quick tour" (the user, 2026-12-12).
  for (const file of readdirSync(root("components/tour"))) {
    ok(!/quick tour|in-depth|maybe later/i.test(read(`components/tour/${file}`)), `${file}: no length of it to pick`);
  }
}

// ─── What it names is there ──────────────────────────────────────────────────
// A button renamed in the app is renamed in constants/appTour.ts.
{
  const home = read("app/(tabs)/home.tsx");
  const workout = read("app/(tabs)/workout.tsx");
  const builder = read("app/new-program.tsx");
  const sheet = read("components/ProgramExerciseSheet.tsx");
  const named: [string, string, string][] = [
    ["Start Workout", home, "Home"],
    ["This Week's Schedule", home, "Home"],
    ["New\\nProgram", home, "Home"],
    ["My\\nPrograms", home, "Home"],
    ["View\\nJournal", home, "Home"],
    ["Insights", home, "Home"],
    ["Focus Mode", workout, "the Workout tab"],
    ["Build with AI", read("app/programs.tsx"), "My Programs"],
    ["Create Program", builder, "the builder"],
    ["Training", builder, "the builder"],
    ["Summary", read("components/ProgramActionFabs.tsx"), "the builder"],
    ["From Other Programs", builder, "the builder"],
    ["Superset With", sheet, "an exercise's ··· in the builder"],
    ["Rest Timer", sheet, "an exercise's ··· in the builder"],
    ["Rep Range", sheet, "an exercise's ··· in the builder"],
    ["Timed Hold", sheet, "an exercise's ··· in the builder"],
    ["Target Effort", sheet, "an exercise's ··· in the builder"],
    ["Superset With", read("components/ExerciseSheet.tsx"), "an exercise's ··· on the Workout tab"],
    ["Add Drop Set", read("components/ExerciseSheet.tsx"), "an exercise's ··· on the Workout tab"],
    ["Move to Tomorrow", read("utils/skippedDates.ts"), "a day tapped in This Week's Schedule"],
    ["Compare programs", read("components/progress/CompareButton.tsx"), "Progress"],
    ["Finish a program", read("components/progress/CompareSheet.tsx"), "what comparing needs"],
    ["Start another program", read("components/progress/CompareSheet.tsx"), "what comparing needs"],
    ["App Tour", read("app/settings.tsx"), "Settings"],
    ["Plate Calculator", read("app/settings.tsx"), "Settings"],
    ["To review", read("components/trainer/ProgramsCard.tsx").toLowerCase().includes("to review") ? "To review" : "", "a trainer's Programs card"],
  ];
  for (const [name, source, where] of named) ok(source.includes(name), `${where} has "${name.replace("\\n", " ")}"`);

  const rows = [...workout.slice(workout.indexOf("const menuOptions")).matchAll(/label: "([^"]+)"/g)].slice(0, TOUR_PLUS_MENU.length).map(m => m[1]);
  eq(rows, [...TOUR_PLUS_MENU], "the + menu's rows are the Workout tab's own");

  // The exercises to pick are the app's own, by their own names.
  const offered = EXERCISES.filter(e => !e.hidden);
  ok(TOUR_COPY.exercises.start.body.includes("over 400") && offered.length > 400, `there are over 400 to choose from (${offered.length})`);
  const pictures = read("assets/exerciseImages.ts");
  for (const e of TOUR_EXERCISES) {
    const real = offered.find(x => x.id === e.id);
    eq([real?.name, real?.equipment, real?.primaryMuscle], [e.name, e.equipment, e.muscle], `${e.id} is one of them`);
    ok(pictures.includes(`"${e.id}": require(`), `${e.id} has its picture`);
  }

  // Back and Next are the same glass.
  const cards = read("components/tour/TourCards.tsx");
  const footer = cards.slice(cards.indexOf("export function TourFooter"), cards.indexOf("// ─── The end "));
  eq([...footer.matchAll(/<(GlassButton|BounceButton)\b/g)].map(m => m[1]), ["GlassButton", "GlassButton"], "Back and Next are both glass");
  ok(!footer.includes("tint="), "and neither's coloured");

  // Each thing a step lights has its mark, on the page it's on.
  const MARKED: Record<TourMarkId, string> = {
    "home.top": "app/(tabs)/home.tsx",
    "home.today": "app/(tabs)/home.tsx",
    "home.newProgram": "app/(tabs)/home.tsx",
    "home.myPrograms": "app/(tabs)/home.tsx",
    "home.journal": "app/(tabs)/home.tsx",
    "workout.plus": "app/(tabs)/workout.tsx",
    "progress.top": "components/progress/ProgressView.tsx",
    "progress.compare": "components/progress/ProgressView.tsx",
    "trainer.top": "components/trainer/PTHome.tsx",
    "trainer.programs": "components/trainer/ProgramsCard.tsx",
    "trainer.groups": "components/trainer/PTHome.tsx",
    "trainer.clients": "components/trainer/PTHome.tsx",
    "trainer.client": "components/trainer/PTHome.tsx",
    "trainer.messages": "components/trainer/PTHome.tsx",
  };
  for (const [id, file] of Object.entries(MARKED)) {
    const source = read(file);
    ok(source.includes(`<TourMark id="${id}"`) || source.includes(`mark: "${id}"`), `${id} is marked in ${file}`);
    ok(id in TOUR_MARK_SHAPES, `${id} has its ring's shape`);
  }
  // A client's page is Progress's too: the tour's is the tab's own alone.
  const progress = read("components/progress/ProgressView.tsx");
  ok(home.includes(`useTourScroll("home")`) && read("components/trainer/PTHome.tsx").includes(`useTourScroll("trainer-hub")`)
    && progress.includes(`useTourScrollOf(clientId ? null : "progress", scrollRef)`),
    "the pages it scrolls are there to scroll");
  eq([...progress.matchAll(/(.*)<TourMark /g)].map(m => m[1].trim()), ["{clientId ? null :", "{clientId ? null :"], "a client's Progress has no marks");
  const button = progress.slice(progress.indexOf("style={styles.compareInTitle}"));
  ok(button.indexOf(`<TourMark id="progress.compare"`) > button.indexOf("<CompareButton") && button.indexOf(`<TourMark id="progress.compare"`) < button.indexOf("</View>"),
    "Compare's is in with its button");
  const lights = read("components/tour/useTourLight.ts");
  for (const top of ["home.top", "progress.top", "trainer.top"]) ok(lights.includes(`"${top}"`), `${top} says how far down its page is`);
  // The first pop-up isn't put anywhere till what it lights is found or given
  // up on, and no tap reaches the app till it is.
  ok(lights.includes("waited >= (open ? GIVE_UP_MS : NO_PAGE_MS)) show(null)"), "what isn't found is given up on, its page the one open or not");

  for (const step of ALL_STEPS) {
    const place = TOUR_PLACES[step];
    ok((TAB_NAMES as readonly string[]).includes(place.tab), `${step}: ${place.tab} is a tab`);
    ok((place.marks ?? []).every(m => m in TOUR_MARK_SHAPES), `${step}: what it lights has a shape`);
  }
  // "a green and blue gradient outline around that page on the nav bar so
  // people know what area they can find that in" (user request, 2026-12-12):
  // on every step but the one that's about no one page.
  eq(ALL_STEPS.filter(step => TOUR_PLACES[step].anywhere), ["extras"], "every step has its page's button ringed, but for the hidden extras, which are all over the app");
  ok(!TOUR_PLACES.extras.marks, "and they light nothing");
  const tour = read("components/tour/AppTour.tsx");
  ok(tour.includes("const ringed = spot && !spot.anywhere ? tabLight(spot.tab,") && tour.includes("tab={ringed}"), "it's the step's own tab that's ringed, found on its page or not");
  ok(tour.includes("paneTop({ lit: lit ?? ringed,"), "with nothing lit on the page, the pop-up stands on the tab's button");
  ok(tour.includes("const reachBottom = ringed ? ringed.y - PANE_GAP :"), "and it never reaches down over it");
  for (const account of ACCOUNTS) ok(existsSync(root(`app${TOUR_DONE[account].first.route}.tsx`)), `${account}: the last pop-up's page is there`);

  const settings = read("app/settings.tsx");
  const support = settings.slice(settings.indexOf('title: "Support"'));
  ok(support.indexOf('label: "App Tour"') > 0 && support.indexOf('label: "App Tour"') < support.indexOf('label: "Help & FAQ"'),
    "App Tour is the first thing in Settings' Support");
  const layout = read("app/_layout.tsx");
  ok(layout.includes('where="app tour"><AppTourHost /></AppErrorBoundary>'), "the tour is over the app in a quiet error boundary of its own");
  ok(layout.indexOf("<AppTourHost />") > layout.indexOf("<WorkoutActiveBar />") && layout.indexOf("<AppTourHost />") > layout.indexOf("<RestTimerBanner />"),
    "over the workout bar and the rest pill");
}

// ─── Through it ──────────────────────────────────────────────────────────────
{
  for (const account of ACCOUNTS) {
    const steps = TOUR_STEPS[account];
    const seen: TourStepId[] = [];
    for (let at = 0, step = stepOf(account, 0); step; at += 1, step = stepOf(account, at)) seen.push(step);
    eq(seen, [...steps], `${account}: it goes through every step once`);
    eq(stepOf(account, steps.length), null, `${account}: and then it's the end`);
  }
}

// ─── The practice ────────────────────────────────────────────────────────────
{
  let p = practiceFor("log", practiceFor(null));
  eq(p.ticks, [false, false, false], "a workout, all to do");
  eq(nextTick(p.ticks), 0, "from the first set");
  for (const i of [0, 1, 2]) { eq(tourStage("log", p), "start", `still going at set ${i + 1}`); p = { ...p, ticks: flipped(p.ticks, i) }; }
  eq(tourStage("log", p), "nearly", "every set ticked: the PR, and finish it");
  eq(tourStage("log", { ...p, ticks: flipped(p.ticks, 0) }), "start", "one unticked, it's to do again");
  eq(nextTick(p.ticks), -1, "none next");
  eq(tourStage("log", { ...p, finished: true }), "done", "finished");
  eq(nextTick([true, false, true]), 1, "one skipped over is next");
  eq(practiceFor("log", { ...p, finished: true }).ticks, [false, false, false], "opened again, it's to do again");

  // A program, a step at a time: what's picked in one is there in the next.
  let b = practiceFor("days");
  eq(tourStage("days", b), "start", "its days");
  b = practiceFor("exercises", { ...b, days: flipped(b.days, 2) });
  eq(b.days, [true, true, true, true], "the days picked are kept");
  eq(b.picked, [0], "its exercises: one's picked already");
  eq(tourStage("exercises", b), "start", "and not added yet");
  b = { ...b, picked: pickedAfter(b.picked, 2) };
  eq(b.picked, [0, 2], "in the order they're tapped");
  eq(pickedAfter(b.picked, 0), [2], "tapped again, it isn't one");
  eq(pickedAfter(pickedAfter(b.picked, 0), 0), [2, 0], "and again, it's the last");
  b = { ...b, added: true };
  eq(tourStage("exercises", b), "done", "added");
  eq([practiceFor("exercises", b).added, practiceFor("exercises", b).picked], [false, [0, 2]], "opened again, they're to add again");

  b = practiceFor("kinds", b);
  eq(practiceSets(b.sets), [
    { label: "W", kind: "warmup" }, { label: "1", kind: "working" }, { label: "2", kind: "failure" }, { label: "D", kind: "drop" },
  ], "a set of each kind, numbered as the builder numbers them");
  eq(Object.keys(TOUR_SET_KINDS).sort(), practiceSets(b.sets).map(s => s.kind).sort(), "each kind said");
  ok(!setsTried(b), "none tapped yet");
  const round: string[] = [];
  let sets = b.sets;
  for (let i = 0; i < 4; i++) { sets = setTapped(sets, 2); round.push(practiceSets(sets)[2].kind); }
  eq(round, ["drop", "working", "warmup", "failure"], "the one that asks to be tapped goes round all four");
  eq(practiceSets(setTapped(setTapped(b.sets, 0), 0)).map(s => s.label), ["1", "2", "3", "D"], "the top set is never a drop set");
  b = { ...b, sets: setTapped(b.sets, 2) };
  ok(setsTried(b), "one tapped");

  b = practiceFor("superset", b);
  eq(practicePair(b.picked), [0, 2], "a superset of the first two picked");
  eq([practicePair([]), practicePair([1]), practicePair([2, 1, 0])], [[0, 1], [1, 0], [2, 1]], "or the next there are");
  eq(tourStage("superset", b), "start", "one to make");
  eq(tourStage("superset", { ...b, pairing: "asked" }), "start", "··· tapped isn't one made");
  b = { ...b, pairing: "paired" };
  eq(tourStage("superset", b), "nearly", "made: the program's next");
  b = { ...b, made: true };
  eq(tourStage("superset", b), "done", "and that's a program");
  eq(practiceFor("ai", b), b, "a step with nothing of it to try leaves it all");
  const again = practiceFor("superset", b);
  eq([again.pairing, again.made, again.days], ["none", false, b.days], "opened again, it's to make again, of the same days");

  const send = practiceFor("send", b);
  eq(tourStage("send", send), "start", "a program to send");
  eq(tourStage("send", { ...send, sent: true }), "done", "sent");
  eq(sendNames(send.picks, ["Sam", "Alex"]), "Sam", "to the one picked");
  eq(sendNames([true, true], ["Sam", "Alex"]), "Sam and Alex", "to both");
  eq(sendNames([false, false], ["Sam", "Alex"]), "", "to nobody");

  for (const step of ALL_STEPS) eq(tourStage(step, practiceFor(step, b)), "start", `${step}: opened, it's at its start`);

  // The numbers it shows add up, in both units.
  for (const [isKg, volume, unit] of [[true, 1480, "kg"], [false, 3320, "lbs"]] as const) {
    const w = practiceWorkout(isKg);
    eq(w.sets.reduce((sum, s) => sum + Number(s.weight) * Number(s.reps), 0), volume, `${unit}: the sets come to their volume`);
    eq(w.volume, volume.toLocaleString("en-US"), `${unit}: as it's said`);
    eq(w.unit, unit, `${unit}: in the unit you train in`);
    const [last, reps] = w.sets[2].prev.split("×").map(Number);
    ok(Number(w.sets[2].weight) > last && Number(w.sets[2].reps) === reps, `${unit}: the last set beats last time's`);
    ok(groupLifted(isKg).label.startsWith(unit), `${unit}: so does the example group's week`);
    const lift = exampleLift(isKg);
    ok(lift.from.endsWith(` ${unit}`) && lift.to.endsWith(` ${unit}`), `${unit}: and the example lift`);
    eq(lift.gain, `+${Math.round((parseFloat(lift.to) / parseFloat(lift.from) - 1) * 100)}%`, `${unit}: up by as much as it says`);
  }

  // The example comparison: each program ahead on something, or there'd be
  // nothing to look for lift by lift.
  const { lifts } = TOUR_COMPARE;
  ok(lifts.some(l => l.green > l.blue) && lifts.some(l => l.blue > l.green), "neither example program wins every lift");
  ok(lifts.every(l => l.green > 0 && l.blue > 0), "and both come on at all of them");
  // "im also not a fan of the spider graph" (user feedback, 2026-12-11).
  ok(!/MuscleRadar|StrengthRadar|<Polygon/.test(read("components/tour/TourDemos.tsx")), "no muscle radar in the pictures");

  // Never saved. The tour's own files write nothing at all, and what's kept is
  // who has seen it.
  for (const file of readdirSync(root("components/tour"))) {
    const source = read(`components/tour/${file}`);
    ok(!/utils\/storage"|AsyncStorage|lib\/supabase|lib\/cloud"|setJSON|scheduleCloudPush/.test(source), `${file} saves nothing`);
  }
  const store = read("utils/appTourStore.ts");
  const saves = [...store.matchAll(/setJSON\((\w+)/g)].map(m => m[1]);
  ok(saves.length > 0 && saves.every(key => key === "APP_TOUR_SEEN_KEY"), "all that's kept is who has seen it");
}

// ─── Who's offered it ────────────────────────────────────────────────────────
{
  ok(tourIsDueFor(null, "a"), "nobody's seen it: it's offered");
  ok(tourIsDueFor({}, "a"), "nor this account");
  const seen = withTourSeen(null, "a");
  ok(!tourIsDueFor(seen, "a"), "offered once");
  ok(tourIsDueFor(seen, "b"), "another account on the phone is offered it too");
  const both = withTourSeen(seen, "b");
  ok(!tourIsDueFor(both, "a") && !tourIsDueFor(both, "b"), "and neither again");
  ok(tourIsDueFor({ a: APP_TOUR_VERSION - 1 }, "a"), "a new version of it is offered afresh");
  ok(!tourIsDueFor({ a: APP_TOUR_VERSION + 1 }, "a"), "a newer build's isn't, on an older one");
  ok(tourIsDueFor({ a: "yes" as unknown as number }, "a"), "what can't be read is as good as not seen");
  ok(!tourIsDueFor(null, ""), "never with nobody signed in");
  eq(withTourSeen({ a: 1 }, "b"), { a: 1, b: APP_TOUR_VERSION }, "the rest are kept");
  ok(APP_TOUR_SEEN_KEY.startsWith("@avenas/"), "its key is the app's");
  // A change of account clears the phone of the last one's data: not this, or
  // signing back in would offer it again.
  ok(!read("lib/cloud.ts").includes("APP_TOUR_SEEN_KEY"), "kept through a change of account");
}

// ─── Boxes ───────────────────────────────────────────────────────────────────
{
  eq(boxAround({ x: 10, y: 20, w: 30, h: 40 }, 6), { x: 4, y: 14, w: 42, h: 52 }, "room round a thing");
  eq(boxOfBoth({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 5, w: 10, h: 10 }), { x: 0, y: 0, w: 30, h: 15 }, "two things together");
  const room = { x: 4, y: 60, w: 394, h: 700 };
  eq(boxWithin({ x: -2, y: 100, w: 120, h: 50 }, room), { x: 4, y: 100, w: 114, h: 50 }, "cut off at the screen's side");
  eq(boxWithin({ x: 20, y: 740, w: 100, h: 100 }, room), null, "all but off the page: nothing to light");
  eq(boxWithin({ x: 20, y: 900, w: 100, h: 100 }, room), null, "off it");
  ok(sameBox({ x: 1, y: 1, w: 1, h: 1 }, { x: 1.3, y: 0.8, w: 1, h: 1 }), "the same, to half a point");
  ok(!sameBox({ x: 1, y: 1, w: 1, h: 1 }, { x: 2, y: 1, w: 1, h: 1 }), "moved");
  ok(sameBox(null, null) && !sameBox(null, { x: 0, y: 0, w: 1, h: 1 }), "nothing is only nothing");
}

// ─── The page's own button in the tab bar ────────────────────────────────────
{
  for (const phone of PHONES) for (const apple of [true, false]) {
    const barTop = apple ? APPLE_BAR_TOP : NAV_BAR_TOP;
    const bar = barLayout(apple, phone.w, barTop, TAB_NAMES.length);
    const rings = TAB_NAMES.map(tab => tabLight(tab, { apple, screenW: phone.w, screenH: phone.h, barTop }));
    const where = `${phone.name}, ${apple ? "Apple's bar" : "the app's own"}`;
    ok(rings.every(({ x, w }, i) => Math.abs(x + w / 2 - bar.left - bar.tabs[i]) < 0.01), `${where}: each is round its own tab`);
    // Drawn once, and only moved from tab to tab.
    eq(new Set(rings.map(({ y, w, h, r }) => [y, w, h, r].join())).size, 1, `${where}: all the one size, at the one height`);
    ok(rings.every(({ w, h }) => w > bar.pillW && h > bar.pillH), `${where}: outside the highlight behind the open tab`);
    ok(rings.every(({ x, y, w, h }) => x >= bar.left && x + w <= bar.left + bar.w && y >= phone.h - barTop && y + h <= phone.h - bar.bottom),
      `${where}: inside the bar`);
  }
}

// ─── Where the pop-up goes ───────────────────────────────────────────────────
{
  // The tab's button is at 792.
  const at = { top: 70, bottom: 792 - PANE_GAP };
  eq(paneTop({ ...at, lit: null, height: 400 }), 223, "nothing lit: in the middle");
  eq(paneTop({ ...at, lit: { x: 20, y: 200, w: 300, h: 200 }, height: 260 }), 400 + PANE_GAP, "under what's lit, when it fits");
  eq(paneTop({ ...at, lit: { x: 20, y: 550, w: 100, h: 150 }, height: 300 }), 550 - PANE_GAP - 300, "over it when it doesn't");
  eq(paneTop({ ...at, lit: { x: 20, y: 792, w: 104, h: 59 }, height: 500 }), 792 - PANE_GAP - 500, "over the tab's button, when that's all that's lit");
  eq(paneTop({ ...at, lit: { x: 20, y: 100, w: 300, h: 300 }, height: 370 }), 411, "a little short of room under it: as near to it as to the tab's button");
  eq(paneTop({ ...at, lit: { x: 20, y: 450, w: 300, h: 250 }, height: 370 }), 70, "or over it: nearer to it");
  eq(paneTop({ ...at, lit: { x: 20, y: 100, w: 300, h: 600 }, height: 300 }), 792 - LEAST_GAP - 300, "no room either side: against the tab's button, with more room under");
  eq(paneTop({ ...at, lit: { x: 20, y: 200, w: 300, h: 560 }, height: 300 }), 70, "or the top, with more over");
  eq(paneTop({ ...at, lit: { x: 20, y: -80, w: 300, h: 60 }, height: 200 }), 70, "never off the top");
  ok(paneTop({ ...at, lit: null, height: 900 }) === 70, "too tall for the screen: from the top, and it scrolls");

  const lit = { x: 10, y: 200, w: 300, h: 150, r: 26 };
  eq(litClearOf(lit, { top: 350 + LEAST_GAP, height: 300 }), lit, "clear of the pop-up, it's ringed whole");
  eq(litClearOf(lit, { top: 300, height: 400 }), { ...lit, h: 100 - LEAST_GAP }, "its foot under it: the rest is");
  eq(litClearOf(lit, { top: 20, height: 220 }), { ...lit, y: 240 + LEAST_GAP, h: 110 - LEAST_GAP }, "its top under it: the rest is");
  eq(litClearOf(lit, { top: 240, height: 400 }), { ...lit, h: 34, r: 17 }, "a little of it left is a pill");
  eq(litClearOf(lit, { top: 210, height: 400 }), lit, "next to none of it: as it is");
}

// ─── How far the page scrolls ────────────────────────────────────────────────
{
  const view = { seenTop: 56, seenBottom: 787, top: 70, bottom: 792 - PANE_GAP };
  eq(scrollFor({ ...view, box: { x: 20, y: 200, w: 300, h: 200 }, pane: 260, scrolled: 0 }), 0, "in view, with room under it: left alone");
  eq(scrollFor({ ...view, box: { x: 20, y: 560, w: 100, h: 156 }, pane: 460, scrolled: 0 }), 0, "or over it");
  eq(scrollFor({ ...view, box: { x: 14, y: 544, w: 124, h: 156 }, pane: 459, scrolled: 0 }), 0, "a point short of room for it: left alone too");
  ok(scrollFor({ ...view, box: { x: 20, y: 1000, w: 100, h: 156 }, pane: 300, scrolled: 0 }) > 0, "below the screen: down to it");
  eq(scrollFor({ ...view, box: { x: 20, y: -300, w: 300, h: 200 }, pane: 260, scrolled: 500 }), -356 - TOP_ROOM, "above it: back up to it");
  // The small phone: the card's near the top, the pop-up won't go under it, and
  // the page is at its top already, so the card goes to the top of the view.
  const small = { seenTop: 14, seenBottom: 580, top: 28, bottom: 585 - PANE_GAP };
  eq(scrollFor({ ...small, box: { x: 14, y: 192, w: 347, h: 219 }, pane: 264, scrolled: 0 }), 192 - 14 - TOP_ROOM, "it can't go back up past its top: down instead");
  eq(scrollFor({ ...small, box: { x: 14, y: 192, w: 347, h: 219 }, pane: 264, scrolled: 300 }), 192 - (580 - 219), "with further up to go, up");
  // And one with no room for all of it at the top: as much of its foot as
  // there is, its name being there, with the gaps at their least.
  eq(scrollFor({ ...small, box: { x: 14, y: 404, w: 124, h: 156 }, pane: 471, scrolled: 0 }), 560 - (585 - LEAST_GAP - 471 - LEAST_GAP), "no room for all of it there: its foot");

  // On every size of phone, wherever the thing is on its page and however far
  // down the page is: scrolled as it says, the pop-up's never over the tab's
  // button or off the screen, and it's clear of what's lit whenever the two
  // fit on the screen at all. When they don't, what is clear of it is ringed,
  // and that's enough to see what it is.
  const PAGE = 2000;
  let fitting = 0;
  let cut = 0;
  const bad: string[] = [];
  for (const phone of PHONES) {
    const reach = reachOn(phone);
    const seen = seenOn(phone);
    const button = buttonOn(phone);
    // The tallest, comparing programs, is the shorter on a small phone.
    for (const size of [52, 60, 94, 132, 156, 219]) for (const pane of [192, 264, 330, 368, 406, 444, 471, phone.name === "SE" ? 453 : 506]) {
      for (let on = 110; on + size < PAGE - 300; on += 97) for (const scrolled of [0, 150, 600]) {
        const box: TourBox = { x: 14, y: on - scrolled, w: 200, h: size };
        const by = scrollFor({ box, pane, scrolled, ...seen, ...reach });
        const to = Math.min(Math.max(0, scrolled + by), PAGE - phone.h);
        const lit = boxWithin({ ...box, y: on - to }, { x: 4, y: seen.seenTop, w: phone.w - 8, h: seen.seenBottom - seen.seenTop });
        const where = `${phone.name}, ${size} tall at ${on}, scrolled ${scrolled}, a pop-up of ${pane}`;
        if (!lit) { bad.push(`${where}: not on the screen`); continue; }
        const top = paneTop({ lit, height: pane, ...reach });
        if (top < reach.top) bad.push(`${where}: the pop-up's off the screen`);
        if (top + pane > button.y - LEAST_GAP + 0.01) bad.push(`${where}: the pop-up's over the tab's button`);
        const ring = litClearOf({ ...lit, r: 24 }, { top, height: pane });
        const whole = ring.y === lit.y && ring.h === lit.h;
        const clear = top >= ring.y + ring.h + LEAST_GAP - 0.01 || top + pane <= ring.y - LEAST_GAP + 0.01;
        if (!clear) bad.push(`${where}: the pop-up's over the ring`);
        // Both, one over the other: either way up.
        const roomUnder = seen.seenTop + TOP_ROOM + size + PANE_GAP + pane <= reach.bottom;
        const roomOver = reach.top + pane + PANE_GAP + size <= seen.seenBottom;
        if (roomUnder || roomOver) {
          fitting += 1;
          if (!whole) bad.push(`${where}: there's room for all of it`);
        } else {
          cut += 1;
          if (ring.h < Math.min(size, 52)) bad.push(`${where}: only ${Math.round(ring.h)} of it shows`);
        }
      }
    }
  }
  ok(fitting > 5000 && cut > 500, `plenty tried (${fitting} with room, ${cut} without)`);
  eq(bad.slice(0, 8), [], `the pop-up's clear of both, wherever the thing is (${bad.length} aren't)`);

  // "what if we have no clients. will it circle where they will be?" (the
  // user, 2026-12-11): all of the section is lit, its button too, on a page
  // with nothing else on it that's too short to scroll. The pop-up stands over
  // it (under it, on the biggest phone), and goes without its example client
  // to be able to.
  eq(TOUR_PLACES.clients.marks, ["trainer.client", "trainer.clients"], "the first client's lit, or with none the whole section");
  const pictures = read("components/tour/TourPicture.tsx");
  ok(pictures.includes(`case "clients": return onPage && !begun ? null : <ClientDemo />;`), "with none, its pop-up has no example client in it");
  const GROUPS = { top: 50 + 48 + 16 + 73 + 16, size: 48 + 70 };
  const NO_CLIENT = { pane: 192, top: GROUPS.top + GROUPS.size + 16, size: 48 + 203 };
  for (const phone of PHONES) {
    const reach = reachOn(phone);
    const seen = seenOn(phone);
    const box = boxAround({ x: 20, y: phone.inset + NO_CLIENT.top, w: phone.w - 40, h: NO_CLIENT.size }, TOUR_MARK_SHAPES["trainer.clients"].pad);
    eq(scrollFor({ box, pane: NO_CLIENT.pane, scrolled: 0, ...seen, ...reach }), 0, `${phone.name}: with no clients, their section's in view as it is`);
    const lit = boxWithin(box, { x: 4, y: seen.seenTop, w: phone.w - 8, h: seen.seenBottom - seen.seenTop });
    const top = paneTop({ lit, height: NO_CLIENT.pane, ...reach });
    ok(lit !== null && lit.y === box.y && top >= reach.top && top + NO_CLIENT.pane <= reach.bottom
      && (top + NO_CLIENT.pane + PANE_GAP <= lit.y || top >= lit.y + lit.h + PANE_GAP),
      `${phone.name}: and the pop-up's clear of it, its button at the top too`);
  }

  // Their groups, on that same page, which only a small phone can scroll at
  // all: the pop-up's under them and over the tab's button, its example group
  // a little shorter so there's room. All of the section's ringed but on the
  // two smallest, and with few clients and many groups: there it's the top of
  // it, with its name.
  ok(pictures.includes("<GroupDemo isKg={isKg} short={cramped || !begun} />"), "with no clients, the example group is the short one");
  ok(pictures.includes("<CompareDemo short={cramped} />"), "and on a small phone, so is the example comparison");
  const { pad, radius } = TOUR_MARK_SHAPES["trainer.groups"];
  for (const phone of PHONES) for (const [groups, pane] of [[0, 368], [3, phone.name === "SE" ? 368 : 407]]) {
    const size = groups ? 48 + groups * 60 : GROUPS.size;
    const page = phone.inset + GROUPS.top + size + 16 + NO_CLIENT.size + phone.foot + 140;
    const reach = reachOn(phone);
    const seen = seenOn(phone);
    const box = boxAround({ x: 20, y: phone.inset + GROUPS.top, w: phone.w - 40, h: size }, pad);
    const to = Math.min(Math.max(0, scrollFor({ box, pane, scrolled: 0, ...seen, ...reach })), Math.max(0, page - phone.h));
    const lit = boxWithin({ ...box, y: box.y - to }, { x: 4, y: seen.seenTop, w: phone.w - 8, h: seen.seenBottom - seen.seenTop });
    const top = paneTop({ lit, height: pane, ...reach });
    const ring = lit && litClearOf({ ...lit, r: radius }, { top, height: pane });
    const what = `${phone.name}: with ${groups ? `${groups} groups and few clients` : "no clients"}, the pop-up about groups`;
    ok(top + pane <= buttonOn(phone).y - LEAST_GAP + 0.01, `${what} is clear of the tab's button`);
    const all = groups === 0 && phone.name !== "SE" && phone.name !== "mini";
    ok(ring !== null && top >= ring.y + ring.h + LEAST_GAP - 0.01 && ring.y === box.y - to && ring.h >= (all ? box.h : 48 + pad),
      `${what} is clear of their ring (${ring ? Math.round(ring.h) : 0} of ${box.h})`);
  }
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\nverify-app-tour: ${failures.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`verify-app-tour: all ${passed} checks passed`);
