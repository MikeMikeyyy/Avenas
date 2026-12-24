// One tap at a time across the app (user request, 2026-12-23: "the whole app
// should have this where you cant double press buttons or two different
// buttons"). A tap on a button holds every button for a moment
// (utils/tapGate.ts), so a quick second tap, on it or another, can't open a
// second pop-up, push a page twice or ask two questions at once. Checks the
// gate itself, that every button in the app goes through it
// (components/Touchables.tsx, which BounceButton and GlassButton are made of),
// and that the few taps let through in a run (`repeat`: a set's tick, + and −)
// are the ones listed here, each with what it is.
//
// Run:  npx tsx scripts/verify-one-tap.ts
// Exits non-zero if any assertion fails.

import { TAP_HOLD_MS, gated, takeRepeatTap, takeTap } from "../utils/tapGate";

/* eslint-disable @typescript-eslint/no-require-imports -- Node built-ins, no @types/node (see ./harness/db.ts) */
const { readFileSync, readdirSync } = require("node:fs") as {
  readFileSync(file: string, enc: "utf8"): string;
  readdirSync(dir: string, opts: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
};
const nodePath = require("node:path") as { join(...parts: string[]): string };
const { setTimeout: wait } = require("node:timers/promises") as { setTimeout(ms: number): Promise<void> };
/* eslint-enable @typescript-eslint/no-require-imports */
declare const __dirname: string;

let passed = 0;
const failures: string[] = [];
function ok(cond: boolean, label: string) {
  if (cond) passed += 1;
  else failures.push(`✗ ${label}`);
}

const ROOT = nodePath.join(__dirname, "..");
const read = (file: string) => readFileSync(nodePath.join(ROOT, file), "utf8");

/** Every source file of the app (the website, web/, is never the app's). */
function sources(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(nodePath.join(ROOT, dir), { withFileTypes: true })) {
      const path = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(e.name)) out.push(path);
    }
  };
  for (const dir of ["app", "components", "hooks", "contexts", "lib", "utils", "modules"]) {
    try { walk(dir); } catch { /* not every folder has code */ }
  }
  return out;
}

/** A file's code without its comments, so words in them never count. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\"'`])\/\/.*$/gm, "$1");
}

async function main() {
  // ─── The gate ─────────────────────────────────────────────────────────────

  // Let any hold from loading go.
  await wait(TAP_HOLD_MS + 50);
  ok(takeTap(), "a first tap goes through");
  ok(!takeTap(), "a second tap straight after is held");
  ok(!takeRepeatTap(), "a repeat tap is stopped by a button's hold");
  // A moment later, if the wait came back in time (a busy machine can be late).
  const t0 = Date.now();
  await wait(TAP_HOLD_MS / 4);
  if (Date.now() - t0 < TAP_HOLD_MS * 0.75) ok(!takeTap(), "still held a moment later");
  await wait(TAP_HOLD_MS + 60);
  ok(takeTap(), "a tap after the hold goes through");
  await wait(TAP_HOLD_MS + 60);

  // Through gated(), as every button's handler goes.
  const ran: string[] = [];
  const tick = gated(() => { ran.push("tick"); }, true);
  const open = gated(() => { ran.push("open"); }, false);
  const other = gated(() => { ran.push("other"); }, false);
  tick?.(); tick?.(); tick?.();
  ok(ran.join() === "tick,tick,tick", `repeat taps in a run all land (${ran.join()})`);
  open?.();
  ok(ran.join() === "tick,tick,tick", "a button tapped as a run of repeat taps goes on does nothing (what came up under the finger: a ticked set's effort chips)");
  // A run keeps the others held till a hold's length after its last tap.
  await wait(TAP_HOLD_MS * 0.6);
  tick?.();
  await wait(TAP_HOLD_MS * 0.6);
  open?.();
  ok(ran.join() === "tick,tick,tick,tick", `held from the run's last tap, not its first (${ran.join()})`);
  await wait(TAP_HOLD_MS + 60);
  open?.(); open?.(); other?.(); tick?.();
  ok(ran.join() === "tick,tick,tick,tick,open", `after a tap that opens, its own second tap, another button's and a repeat one do nothing (${ran.join()})`);
  await wait(TAP_HOLD_MS + 60);
  other?.();
  ok(ran.at(-1) === "other", "a tap once the hold is over goes through");
  await wait(TAP_HOLD_MS + 60);
  ok(gated(undefined, false) === undefined && gated(null, true) === undefined, "no handler, no gate (a button with nothing to do stays as it was)");
  const withEvent = gated((e: { x: number }) => { ran.push(`event ${e.x}`); }, false);
  withEvent?.({ x: 7 });
  ok(ran.at(-1) === "event 7", "the press event reaches the handler");
  await wait(TAP_HOLD_MS + 60);

  // The keyboard's return key, as Touchables' TextInput hands it on: held as a
  // button's tap is.
  const send = gated((what: string) => { ran.push(`sent ${what}`); }, false);
  send?.("code"); send?.("code");
  open?.();
  ok(ran.filter(r => r === "sent code").length === 1 && ran.at(-1) === "sent code", "return twice sends once, and a button straight after does nothing");
  await wait(TAP_HOLD_MS + 60);
  open?.(); send?.("late");
  ok(ran.at(-1) === "open", "return straight after a button's tap does nothing");
  await wait(TAP_HOLD_MS + 60);

  // ─── Every button goes through it ─────────────────────────────────────────

  const touchables = read("components/Touchables.tsx");
  for (const name of ["TouchableOpacity", "Pressable", "TouchableWithoutFeedback"]) {
    const body = touchables.match(new RegExp(`export function ${name}\\(([\\s\\S]*?)\\n\\}`))?.[0] ?? "";
    ok(body.includes("onPress={gated(onPress, repeat)}") && body.includes("onLongPress={gated(onLongPress, repeat)}"),
      `Touchables' ${name} holds back its tap and its long press`);
    ok(/\.\.\.rest/.test(body), `Touchables' ${name} passes the rest through, its ref too`);
  }

  ok(/export function Switch\(\{ onValueChange, repeat = false, \.\.\.rest \}: Omit<ComponentProps<typeof NativeSwitch>, "onChange"> & Repeat\)/.test(touchables)
    && touchables.includes("onValueChange={gated(onValueChange, repeat)}"), "Touchables' Switch holds back its flip, and takes no onChange beside it");
  ok(/import \{ Switch \} from "\.\/Touchables";/.test(read("components/AppSwitch.tsx")), "AppSwitch is the gated switch");
  ok(/export function TextInput\(\{ onSubmitEditing, \.\.\.rest \}: ComponentProps<typeof NativeTextInput>\)/.test(touchables)
    && touchables.includes("onSubmitEditing={gated(onSubmitEditing, false)}"), "Touchables' TextInput holds back its return key");

  const bounce = read("components/BounceButton.tsx");
  ok(/import \{ TouchableOpacity \} from "\.\/Touchables";/.test(bounce), "BounceButton is made of the gated TouchableOpacity");
  ok(bounce.includes("repeat={repeat}") && bounce.includes("onPress={onPress || blocked ? () => {"), "BounceButton passes repeat on, and with nothing to do takes no tap, so holds nothing");
  const glass = read("components/GlassButton.tsx");
  ok(/import \{ Pressable \} from "\.\/Touchables";/.test(glass), "GlassButton's glass is the gated Pressable");
  ok((glass.match(/repeat=\{repeat\}/g) ?? []).length === 2, "GlassButton passes repeat to both its buttons, glass and solid");

  // Nothing else touches React Native's own touchables, or a way round them.
  const TOUCHABLES = /\b(TouchableOpacity|Pressable|TouchableWithoutFeedback|TouchableHighlight|TouchableNativeFeedback|Switch)\b/;
  const files = sources();
  ok(files.length > 300, `the app's files are all read (${files.length})`);
  const ownTouchables = "components/Touchables.tsx";
  for (const file of files) {
    const text = code(read(file));
    // An import of React Native's own, not a type.
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']react-native["']/g)) {
      const values = m[1].split(",").map(s => s.trim()).filter(s => s && !s.startsWith("type "));
      const raw = values.filter(v => TOUCHABLES.test(v.split(/\s+as\s+/)[0]));
      if (file !== ownTouchables) ok(raw.length === 0, `${file} takes its touchables from components/Touchables, never "react-native" (${raw.join(", ")})`);
    }
    ok(!/\bRN\.(TouchableOpacity|Pressable|TouchableWithoutFeedback|TouchableHighlight)\b|require\(["']react-native["']\)\.(TouchableOpacity|Pressable)/.test(text),
      `${file} reaches no touchable of React Native's another way`);
    // Gesture handler's buttons and taps are a way round the gate too.
    for (const m of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']react-native-gesture-handler["']/g)) {
      ok(!/\b(RectButton|BorderlessButton|BaseButton|TouchableOpacity|Pressable|TouchableWithoutFeedback|TouchableHighlight|TouchableNativeFeedback)\b/.test(m[1]),
        `${file} takes no button from react-native-gesture-handler`);
    }
    ok(!/Gesture\.(Tap|LongPress)\(/.test(text), `${file} makes no tap gesture of its own (it would skip the gate)`);
    // Words that are a button by their own onPress skip the gate: a touchable
    // round them instead (the AI chat's Forget this and Try again).
    for (const m of text.matchAll(/<(?:Animated\.|Reanimated\.)?Text\b/g)) {
      const at = m.index ?? 0;
      let depth = 0;
      let end = at + m[0].length;
      for (; end < text.length; end++) {
        const c = text[end];
        if (c === "{") depth++;
        else if (c === "}") depth--;
        else if (c === ">" && depth === 0 && text[end - 1] !== "=") break;
      }
      ok(!/\bon(Long)?Press=/.test(text.slice(at, end)), `${file}: no words tapped by their own onPress (line ${text.slice(0, at).split("\n").length})`);
    }
    // The keyboard's return key, held as a tap is: a file that gives one takes
    // its text box from Touchables, never React Native's.
    if (/onSubmitEditing=/.test(text) && file !== ownTouchables) {
      const rnValues = [...text.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']react-native["']/g)]
        .flatMap(m => m[1].split(",").map(s => s.trim()).filter(s => s && !s.startsWith("type ")));
      ok(!rnValues.includes("TextInput") && /import \{[^}]*\bTextInput\b[^}]*\} from "[./]*(components\/)?Touchables";/.test(text),
        `${file} gives a return key (onSubmitEditing), so its TextInput is Touchables', whose return key is held as a tap`);
    }
    // gated() is the touchables' alone: a handler gated again round a button's
    // own would be held by its own tap and never run.
    if (file !== ownTouchables && file !== "utils/tapGate.ts") {
      ok(!/\bgated\(|\btakeTap\(|\bcanTap\(/.test(text), `${file} leaves the gate to components/Touchables`);
    }
  }

  // ─── The taps let through in a run, each listed ──────────────────────────
  // A run of `repeat` taps all land, holding every other button till it's
  // over: only for a tap made several times in a row in place, never one that
  // opens, pushes, asks, saves, moves a pop-up on or moves what's under the
  // finger (Add Set, a chip that shuts: the second tap would land on what came
  // there). A new one goes in here, with what it is.
  const REPEATS: Record<string, [number, string]> = {
    "app/(tabs)/workout.tsx": [4, "a set's tick; the keyboard tools' ‹ › and down key"],
    "app/log-workout.tsx": [4, "a set's tick; the keyboard tools' ‹ › and down key (a set's kind is the exercise sheet's, 2026-12-23)"],
    "app/workout-detail.tsx": [4, "a set's number (1, W, D); the keyboard tools' ‹ › and down key"],
    "app/new-program.tsx": [6, "a set's badge (1, W, F, D), the days and weeks steppers' − and +; the keyboard tools' ‹ › and down key"],
    "components/DayTypeToggle.tsx": [2, "a cycle day's Training / Rest pill, glass and solid"],
    "app/create-custom-exercise.tsx": [2, "a muscle's chip, the plate kind's chip"],
    "app/report-bug.tsx": [1, "a tap off the box puts the keyboard away"],
    "app/request-feature.tsx": [1, "a tap off the box puts the keyboard away"],
    "app/trainer/review/[id].tsx": [1, "the keyboard's down key"],
    "app/trainer/group/[id]/wins.tsx": [1, "the filter chips"],
    "app/trainer/group-edit.tsx": [2, "a member ticked to remove, a connection ticked to add"],
    "components/BounceButton.tsx": [1, "passes it on"],
    "components/GlassButton.tsx": [2, "passes it on, glass and solid"],
    "components/FilterChip.tsx": [1, "passes it on"],
    "components/SheetPill.tsx": [2, "passes it on, green and plain"],
    "components/trainer/PersonRow.tsx": [1, "passes it on"],
    "components/RestControls.tsx": [3, "passes it on; −15s and +15s on the rest pill and workout bar"],
    "components/WorkoutTimerScreen.tsx": [1, "the timer's −15 and +15"],
    "components/FocusMode.tsx": [2, "Focus Mode's ‹ and ›"],
    "components/ExerciseSheet.tsx": [3, "a rating chip, Failure; a set's number (1, W, D) where its row stays put"],
    "components/ExercisePicker.tsx": [7, "a row ticked to add (not a change's, which asks); the filter chips; sets per exercise − and +"],
    "components/PlateCalculatorSheet.tsx": [4, "− and + on the weight; a plate you have, the bar's weight"],
    "components/KeyboardDismissButton.tsx": [1, "the keyboard's down key"],
    "components/journal/SessionFilter.tsx": [2, "All, a session's chip"],
    "components/journal/WeekFilter.tsx": [2, "All weeks, a week ticked"],
    "components/progress/CompareLiftList.tsx": [2, "the muscle chips"],
    "components/progress/CompareChartPlot.tsx": [3, "a point on the chart, a tap off it"],
    "components/progress/CompareWeeksChart.tsx": [1, "a week's bar"],
    "components/progress/ExerciseChartPlot.tsx": [6, "a point, a set or a missed day on the chart, a tap off it"],
    "components/story/ShareToGroupSheet.tsx": [1, "a group ticked"],
    "components/trainer/GroupInviteSheet.tsx": [1, "someone ticked to invite"],
    "components/trainer/MessageComposeSheet.tsx": [2, "Send to all, someone ticked"],
    "components/trainer/RecipientPickerSheet.tsx": [3, "Send to all, a group or someone ticked"],
    "components/trainer/ProgramPickerSheet.tsx": [2, "a program picked to send (its ring moves, the list stays put); a program ticked for a poll"],
    "components/trainer/SelectableMessageRow.tsx": [1, "a message ticked for Delete for you"],
    "components/tour/TourPractice.tsx": [4, "the tour's practice: a day flipped, an exercise ticked, a set's number, a day ticked"],
  };
  const found: Record<string, number> = {};
  for (const file of files) {
    if (file === ownTouchables || file === "utils/tapGate.ts") continue;
    // As a prop: `<Tag repeat …`, `repeat={…}`, or a spread's `repeat: …`.
    const n = (code(read(file)).match(/\srepeat(?=\s+[A-Za-z{]|\s*\/?>|=\{)|\brepeat:\s/g) ?? []).length;
    if (n) found[file] = n;
  }
  for (const [file, n] of Object.entries(found)) {
    const listed = REPEATS[file];
    ok(!!listed, `${file} lets ${n} tap${n > 1 ? "s" : ""} through in a run: list ${n > 1 ? "them" : "it"} in REPEATS with what ${n > 1 ? "they are" : "it is"}, or take repeat off`);
    if (listed) ok(listed[0] === n, `${file} has ${n} repeat tap${n > 1 ? "s" : ""}, REPEATS lists ${listed[0]} (${listed[1]})`);
  }
  for (const file of Object.keys(REPEATS)) ok(file in found, `${file} is in REPEATS but has no repeat tap now: take it out`);

  // The few that must hold, though they're near the quick ones: each moves
  // what's under the finger.
  ok(!/<TouchableOpacity repeat/.test(read("components/EffortChips.tsx")), "a ticked set's effort chips hold: a pick shuts them, and the next set comes up under the finger");
  const adds = [...read("components/ExerciseSheet.tsx").matchAll(/<SheetPill\b((?:(?!<SheetPill)[\s\S])*?)onPress=\{\(\) => onAddSet\(/g)].map(m => m[1]);
  ok(adds.length === 3 && adds.every(a => !/\brepeat\b/.test(a)), "the exercise sheet's add-a-set pills (Warm-up, Set, Drop Set) hold: the list grows round them");
  ok(/repeat=\{!!tap\?\.stays\}/.test(read("components/ExerciseSheet.tsx")), "a set's number in the exercise sheet is quick only while its row stays: a tap that moves the set (the Workout tab's warm-ups come first) holds, or the next would land on the row come under the finger");
  ok(!/<(TouchableOpacity|BounceButton) repeat\s+onPress=\{\(\) => \{\s*Haptics\.impactAsync\(Haptics\.ImpactFeedbackStyle\.Light\);\s*(onAddSet|\/\/ Duplicate)/.test(read("app/log-workout.tsx") + read("app/new-program.tsx")),
    "Add Set holds, in Log Workout and the builder: the card grows and the new set comes under the finger");
  const picker = read("components/ExercisePicker.tsx");
  ok(/onPress: \(\) => \(isChange \? askSwap\(name\) : togglePick\(name\)\),\s*\/\/[^\n]*\n\s*repeat: !isChange,/.test(picker),
    "the exercise picker's row is quick only while ticking several: a change's tap asks, and holds");
  const effortStep = read("components/ProgramExerciseSheet.tsx");
  ok(!/<FilterChip\s+repeat/.test(effortStep), "the builder's Target Effort chips hold: a pick goes back a step, and a second tap would land on it");
  const timer = read("components/WorkoutTimerScreen.tsx");
  ok(/accessibilityLabel=\{`Complete \$\{upNext\.exerciseName\}/.test(timer) && !/<GlassButton repeat[^>]*\n[^>]*onTick/.test(timer),
    "the timer's tick of the set up next holds: the next set comes under the finger");
}

main().then(() => {
  if (failures.length) {
    console.error(failures.join("\n"));
    console.error(`\n${failures.length} failed, ${passed} passed`);
    process.exit(1);
  }
  console.log(`verify-one-tap: ${passed} passed`);
  process.exit(0);
}, e => { console.error(e); process.exit(1); });
