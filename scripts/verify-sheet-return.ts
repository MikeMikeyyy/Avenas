// An exercise's ··· pop-up opens again when its page is come back to from
// Exercise History (utils/sheetReturn.ts; user request, 2026-12-23): only
// when back from that page, straight or by the Progress tab's Back after See
// All Progress, which carries the visit's `at` back in Exercise History's
// params; never on the page come back to any other way (the nav bar), and
// never later. And the pages it covers wire it: History holds it, and the
// picker's and reorder sheet's back go to the pop-up they came from, on every
// page with the pop-up (the builder's too, which has no History).
//
// And a send picker from View Program (user request, 2026-12-24): its View
// steps the pop-up aside, back from the page brings it up as it was, and the
// page's Send answers for it, sent back on the picker's page and never opened
// again.
//
// Run:  npx tsx scripts/verify-sheet-return.ts
// Exits non-zero if any assertion fails.

import {
  SHEET_RETURN_PARAM, answerSheetReturn, armSheetReturn, disarmSheetReturn, heldSheetReturn, holdSheetReturn, takeSheetReturn,
} from "../utils/sheetReturn";
import { returnFromState, type NavState } from "../utils/progressReturn";

// Node's own, without its types (as verify-one-tap reads files).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { readFileSync } = require("node:fs") as { readFileSync(file: string, enc: "utf8"): string };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { join } = require("node:path") as { join(...parts: string[]): string };
declare const __dirname: string;

let passed = 0;
const failures: string[] = [];
function ok(cond: boolean, label: string) {
  if (cond) passed += 1;
  else failures.push(`✗ ${label}`);
}
const read = (rel: string) => readFileSync(join(__dirname, "..", rel), "utf8");

// ─── Straight back ───────────────────────────────────────────────────────────
{
  const at = holdSheetReturn("tab", "ex-1");
  armSheetReturn(at);
  ok(takeSheetReturn("other") === null, "another page coming into view doesn't take it");
  ok(heldSheetReturn()?.at === at, "and it's still held for its own");
  ok(takeSheetReturn("tab")?.key === "ex-1", "back from Exercise History: the pop-up opens on its exercise");
  ok(takeSheetReturn("tab") === null && heldSheetReturn() === null, "once: the next time the page comes into view, nothing");
}

// ─── Never armed (Exercise History never came into view) ─────────────────────
{
  holdSheetReturn("tab", "ex-1");
  ok(takeSheetReturn("tab") === null, "not armed: nothing opens");
  ok(heldSheetReturn() === null, "and it's let go");
}

// ─── The long way: See All Progress, then the Progress tab's Back ────────────
{
  const at = holdSheetReturn("log", "ex-2");
  armSheetReturn(at);
  disarmSheetReturn(at);
  ok(heldSheetReturn()?.armed === false, "See All Progress disarms it");
  armSheetReturn(at);
  ok(takeSheetReturn("log")?.key === "ex-2", "Progress's Back opens Exercise History again, and back from it opens the pop-up");
}

// ─── The nav bar from Progress instead ───────────────────────────────────────
{
  const at = holdSheetReturn("log", "ex-2");
  armSheetReturn(at);
  disarmSheetReturn(at);
  ok(takeSheetReturn("log") === null, "back to the page by the nav bar: nothing opens");
  armSheetReturn(at);
  ok(heldSheetReturn() === null && takeSheetReturn("log") === null, "and never later, whatever opens that visit again");
}

// ─── One at a time ───────────────────────────────────────────────────────────
{
  const first = holdSheetReturn("tab", "ex-1");
  const second = holdSheetReturn("detail", "ex-9");
  ok(first !== second, "each History is a visit of its own");
  armSheetReturn(first);
  ok(heldSheetReturn()?.armed === false, "an older visit doesn't arm the newer");
  ok(takeSheetReturn("tab") === null, "the older's page takes nothing");
  armSheetReturn(undefined);
  ok(heldSheetReturn()?.armed === false, "Exercise History opened some other way (no param) arms nothing");
  armSheetReturn(second);
  ok(takeSheetReturn("detail")?.key === "ex-9", "the newer opens its own");
}

// ─── View Program's Back and Send, for a send picker ────────────────────────
{
  const at = holdSheetReturn("picker", "prog-1");
  armSheetReturn(at);
  const back = takeSheetReturn("picker");
  ok(back?.key === "prog-1" && back.answer === null, "its Back: the picker up again, on the program it was viewing");
}
{
  const at = holdSheetReturn("picker", "prog-1");
  armSheetReturn(at);
  answerSheetReturn(at, "send");
  ok(takeSheetReturn("other") === null && heldSheetReturn()?.answer === "send", "its Send waits for the picker's own page");
  const back = takeSheetReturn("picker");
  ok(back?.key === "prog-1" && back.answer === "send", "its Send: back on the picker's page, that program to send");
  ok(heldSheetReturn() === null && takeSheetReturn("picker") === null, "sent once: nothing on the page's next visit");
}
{
  const older = holdSheetReturn("picker", "prog-1");
  const newer = holdSheetReturn("picker", "prog-2");
  armSheetReturn(newer);
  answerSheetReturn(older, "send");
  ok(takeSheetReturn("picker")?.answer === null, "an older visit's Send doesn't send the newer's program");
}
{
  const at = holdSheetReturn("picker", "prog-1");
  answerSheetReturn(at, "send");
  ok(takeSheetReturn("picker") === null, "View Program never in view: nothing sent, the picker let go");
}

// ─── Its param goes round with the Progress tab's way back ──────────────────
{
  const at = holdSheetReturn("tab", "ex-1");
  const root: NavState = {
    index: 0,
    routes: [{
      name: "__root",
      state: {
        index: 1,
        routes: [
          { name: "(tabs)", state: { index: 1, routes: [{ name: "home" }, { name: "workout" }, { name: "progress" }] } },
          { name: "exercise-history", params: { exerciseName: "Bench Press", [SHEET_RETURN_PARAM]: at } },
        ],
      },
    }],
  };
  const trip = returnFromState(root, "visit");
  ok(trip?.pages[0]?.params[SHEET_RETURN_PARAM] === at, "the Progress tab's Back opens Exercise History with the visit's at");
  takeSheetReturn("tab");
}

// ─── The pages wire it ───────────────────────────────────────────────────────
{
  const sheets = ["app/(tabs)/workout.tsx", "app/log-workout.tsx", "app/workout-detail.tsx"];
  for (const file of sheets) {
    const src = read(file);
    ok(/useSheetReturn\(/.test(src), `${file}: the pop-up opens again from Exercise History`);
    ok(/pathname: "\/exercise-history", params: \{.*\.\.\.sheetReturnParams\(/.test(src), `${file}: History holds the way back`);
  }
  for (const file of [...sheets, "app/new-program.tsx"]) {
    const src = read(file);
    const picker = src.match(/<ExercisePicker\b(?:(?!<ExercisePicker)[\s\S])*?changing=[\s\S]*?\/>/);
    ok(!!picker && /onBack=\{[^}]*backToSheet !== null/.test(picker[0]), `${file}: Change's picker has a back to the pop-up`);
    const reorder = src.match(/<ReorderExercisesSheet\b[\s\S]*?\/>/);
    ok(!!reorder && /onBack=\{backToSheet !== null/.test(reorder[0]), `${file}: the reorder sheet has a back to the pop-up`);
    ok(/setBackToSheet\(/.test(src.slice(src.search(/<(ExerciseSheet|ProgramExerciseSheet)\b/))), `${file}: Change and Re-order in the pop-up say which they came from`);
  }
  for (const file of ["components/trainer/ProgramPickerSheet.tsx", "components/trainer/MyCoachesSection.tsx"]) {
    const src = read(file);
    ok(/useSheetAway\(/.test(src), `${file}: View steps the picker aside and back`);
    ok(/visible=\{[^}]*&& !away\}/.test(src), `${file}: the picker drawn shut while View Program's in front`);
    ok(/onView=\{p => \{ setChosenId\(p\.id\); viewing\.current = p; close\(\); \}\}/.test(src), `${file}: View picks it and waits for the sheet to slide away`);
    ok(/pathname: "\/program-view", params: \{ programId: view\.id, send: [^,}]+, \.\.\.goAway\(view\.id\) \}/.test(src), `${file}: then opens View Program holding the way back`);
    ok(/came\.answer === "send"|came\?\.answer === "send"/.test(src), `${file}: View Program's Send sends it from the picker's page`);
  }
  const view = read("app/program-view.tsx");
  ok(/armSheetReturn\(sheetReturn\)/.test(view), "View Program arms a picker's way back while in view");
  ok(/answerSheetReturn\(sheetReturn, "send"\);\s*router\.back\(\);/.test(view), "its Send answers for the picker and goes back to it");
  const history = read("app/exercise-history.tsx");
  ok(/armSheetReturn\(sheetReturn\)/.test(history), "Exercise History arms it while in view");
  ok(/disarmSheetReturn\(sheetReturn\);\s*router\.dismissTo\(\{ pathname: "\/\(tabs\)\/progress"/.test(history), "See All Progress disarms it first");
  for (const file of ["components/ExerciseSheet.tsx", "components/ProgramExerciseSheet.tsx"]) {
    ok(/onStepBack=\{step !== "/.test(read(file)), `${file}: every step but the first has the sheet's back to it`);
  }
}

if (failures.length) {
  console.log(failures.join("\n"));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exit(1);
}
console.log(`verify-sheet-return: all ${passed} checks passed`);
