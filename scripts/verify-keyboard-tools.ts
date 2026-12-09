// The keyboard's tools and what stands clear of them
// (constants/floatingBars.ts): the session notes card's Save stands where the
// keyboard's down key is for every other field and is no taller than the
// tools, so the card over it and a rest timer riding there clear it as they
// clear any key; each page's notes card is placed over the tools and never by
// a number of its own (user report, 2026-12-08: 12 above the keyboard, the
// key at the right covered the card's corner and what was typed under it);
// and the Save is glass that never fades, a view of its own on a sheet's
// backing and not a key in the row that fades with the keyboard (the same
// day: a solid green key with white words was hard to read).
//
// Where things land on a phone can't be read here. Past the numbers, what's
// checked is that the two pages and the button are written the way that puts
// them there.
//
// Run:  npx tsx scripts/verify-keyboard-tools.ts
// Exits non-zero if any assertion fails.

import {
  ABOVE_KEYBOARD_TOOLS, ABOVE_REST_ON_KEYBOARD, BAR_STACK_GAP, KEYBOARD_TOOLS_GAP, KEYBOARD_TOOLS_H, NOTES_SAVE_H, REST_PILL_H,
} from "../constants/floatingBars";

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

/* eslint-disable @typescript-eslint/no-require-imports -- Node built-ins, no @types/node (see ./harness/db.ts) */
const { readFileSync } = require("node:fs") as { readFileSync(file: string, enc: "utf8"): string };
const nodePath = require("node:path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */
declare const __dirname: string;
const read = (file: string) => readFileSync(nodePath.join(__dirname, "..", file), "utf8");

// ─── The numbers ─────────────────────────────────────────────────────────────
// Everything here is measured up from the keyboard's top edge.
{
  eq(ABOVE_KEYBOARD_TOOLS, KEYBOARD_TOOLS_GAP + KEYBOARD_TOOLS_H + BAR_STACK_GAP, "what clears the tools stands a bar's gap over their top");
  ok(NOTES_SAVE_H <= KEYBOARD_TOOLS_H, "the notes card's Save is no taller than the tools");
  ok(NOTES_SAVE_H >= 44, "and no smaller than a finger needs");
  const saveTop = KEYBOARD_TOOLS_GAP + NOTES_SAVE_H;
  ok(ABOVE_KEYBOARD_TOOLS - saveTop >= BAR_STACK_GAP, "the card's foot, and a rest timer's, are a bar's gap or more over the Save");
  eq(ABOVE_REST_ON_KEYBOARD, ABOVE_KEYBOARD_TOOLS + REST_PILL_H + BAR_STACK_GAP, "with a rest riding the tools, the card stands a bar's gap over the rest");
}

// ─── The two pages ───────────────────────────────────────────────────────────
// The Workout tab's card and Log Workout's are the same card.
const PAGES = [
  { name: "the Workout tab", file: "app/(tabs)/workout.tsx", there: "notesCardThere" },
  { name: "Log Workout", file: "app/log-workout.tsx", there: "notesMounted" },
];
for (const page of PAGES) {
  const src = read(page.file);

  // The card's place with the keyboard up: over the tools, by the constant.
  ok(src.includes("-keyboardAnim.value + ABOVE_KEYBOARD_TOOLS"), `${page.name}: the notes card rides the keyboard clear of its tools`);
  ok(!/-keyboardAnim\.value \+ \d/.test(src), `${page.name}: and nothing rides the keyboard by a number of its own`);

  // The tools' own keys fit the height everything else clears.
  const key = /kbFloatBtn:\s*\{[^}]*\bheight:\s*(\d+)/.exec(src);
  ok(key !== null && Number(key[1]) <= KEYBOARD_TOOLS_H, `${page.name}: the tools' keys are no taller than the tools`);
  ok(/bottom: (KEYBOARD_TOOLS_GAP|8), flexDirection: "row"/.test(src), `${page.name}: the tools stand their gap over the keyboard`);

  // The Save in the down key's place while the card is there, never both.
  ok(src.includes(`{${page.there} && <NotesSaveKey open={showNotes} onPress={closeNotes} />}`), `${page.name}: the card's Save is there for as long as the card is, closing it`);
  const guard = src.indexOf(`{!${page.there} && (`);
  const downKey = src.indexOf('accessibilityLabel="Hide keyboard"');
  ok(guard >= 0 && downKey > guard && downKey - guard < 400, `${page.name}: the down key isn't drawn while the card is there`);
  eq(src.split("<KeyboardDismissIcon").length - 1, 1, `${page.name}: and it's the page's one down key`);

  // One haptic a tap: the glass Save makes its own, so closing makes none.
  const close = /const closeNotes = \(\) => \{([\s\S]*?)\n  \};/.exec(src);
  ok(close !== null && !close[1].includes("Haptics"), `${page.name}: closing the card makes no haptic of its own (the button tapped does)`);
}

// ─── The button ──────────────────────────────────────────────────────────────
{
  const src = read("components/NotesSaveKey.tsx");
  // Glass draws wrongly under anything that fades, so nothing here does: it
  // comes and goes by its size.
  ok(!/opacity/i.test(src), "the Save never fades: nothing in it sets an opacity");
  ok(/transform: \[\{ translateY: keyboardY\.get\(\) \}, \{ scale: size \}\]/.test(src), "it rides the keyboard and comes and goes by its size alone");
  const button = src.slice(src.indexOf("<GlassButton"), src.indexOf("</GlassButton>"));
  ok(/^\s*still\s*$/m.test(button), "changing size as it's tapped, it's `still`");
  ok(/^\s*pill\s*$/m.test(button) && button.includes("size={NOTES_SAVE_H}"), "it's a pill, round at both ends, at the Save's height");
  const backing = src.indexOf("<SheetBacking");
  ok(backing >= 0 && backing < src.indexOf("<GlassButton"), "its glass stands on a sheet's backing, drawn behind it");
  ok(src.includes("right: BAR_INSET_X, bottom: KEYBOARD_TOOLS_GAP"), "it stands on the tools' line, its right edge the card's");

  // One recipe for the backing: a sheet's glass draws the same one.
  const chrome = read("components/SheetChrome.tsx");
  const sheetGlass = chrome.slice(chrome.indexOf("export function SheetGlass"), chrome.indexOf("export function SheetBacking"));
  ok(sheetGlass.includes("<SheetBacking radius={radius} />"), "a sheet's glass stands on that same backing");
}

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\nverify-keyboard-tools: ${failures.length} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`verify-keyboard-tools: all ${passed} checks passed`);
