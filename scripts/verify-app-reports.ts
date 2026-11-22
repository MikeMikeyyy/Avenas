// scripts/verify-app-reports.ts
//
// What a crash report says and when it goes (utils/appReports.ts, sent by
// lib/appReports.ts to migration 0065's app_reports): the error's own words
// and trace, the screen as a route with no ids in it, sizes kept in bounds,
// one report per error a launch, a crash kept from last launch sent only as
// the account it happened under and not once it's a week old, and a lost
// connection never reported as a fault. The server's side is verify-db's.
//
// Run: npx tsx scripts/verify-app-reports.ts

import {
  CRASH_DETAIL_MAX, CRASH_MESSAGE_MAX, PENDING_CRASH_MAX_AGE_MS,
  crashKey, crashMessage, crashReportFrom, pendingCrashToSend, screenOf,
} from "../utils/appReports";
import { isNetworkFailure } from "../utils/errors";

declare const process: { exitCode?: number };

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, what: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed++; return; }
  failed++;
  console.error(`✗ ${what}\n    expected ${b}\n    actual   ${a}`);
}

// ─── What it says ────────────────────────────────────────────────────────────
eq(crashMessage(new TypeError("x is not a function")), "TypeError: x is not a function", "a TypeError keeps its kind");
eq(crashMessage(new Error("Couldn't read the program")), "Couldn't read the program", "a plain Error is its words");
eq(crashMessage(new Error("")), "Error", "an Error with no words");
eq(crashMessage("Something broke"), "Something broke", "a thrown string");
eq(crashMessage({ code: 42 }), "{\"code\":42}", "a thrown object");
eq(crashMessage(undefined), "undefined", "a thrown undefined");
eq(crashMessage(new Error("x".repeat(5000))).length, CRASH_MESSAGE_MAX, "a long message is cut to the most sent");

{
  const err = new RangeError("Maximum call stack size exceeded");
  err.stack = "RangeError: Maximum call stack size exceeded\n    at render (main.jsbundle:1:2345)";
  const report = crashReportFrom(err, "screen", " workout-detail ", "\n    in WorkoutDetail\n    in CommunityGate");
  eq(report.message, "RangeError: Maximum call stack size exceeded", "the report's message");
  eq(report.screen, "workout-detail", "the screen, trimmed");
  eq(report.detail?.startsWith("source: screen\n\nRangeError"), true, "the detail starts with how it came, then the trace");
  eq(report.detail?.endsWith("components:\nin WorkoutDetail\n    in CommunityGate"), true, "...and ends with the components it was drawn in");
}
eq(crashReportFrom("x", "promise", null).detail, "source: promise", "no trace: just how it came");
eq(crashReportFrom("x", "error", "  ").screen, null, "no screen");
{
  const err = new Error("deep");
  err.stack = "s".repeat(40000);
  eq(crashReportFrom(err, "fatal", "index").detail?.length, CRASH_DETAIL_MAX, "a long trace is cut to the most sent");
}

// ─── Told once a launch ──────────────────────────────────────────────────────
eq(crashKey(crashReportFrom(new Error("a"), "screen", "journal")), crashKey(crashReportFrom(new Error("a"), "promise", "journal")),
  "the same error on the same screen is the same report, however it came");
eq(crashKey(crashReportFrom(new Error("a"), "screen", "journal")) === crashKey(crashReportFrom(new Error("a"), "screen", "programs")), false,
  "...on another screen it's another");

// ─── The screen ──────────────────────────────────────────────────────────────
eq(screenOf(["trainer", "group", "[id]", "chat"]), "trainer/group/[id]/chat", "a route, with its id a placeholder");
eq(screenOf(["(tabs)", "workout"]), "(tabs)/workout", "a tab");
eq(screenOf([]), "index", "the first screen");

// ─── A crash kept from last launch ───────────────────────────────────────────
{
  const now = 1_800_000_000_000;
  const kept = { message: "TypeError: boom", detail: "source: fatal", screen: "journal", userId: "me", at: now - 60_000 };
  eq(pendingCrashToSend(kept, "me", now), { message: "TypeError: boom", detail: "source: fatal", screen: "journal" },
    "sent as the account it happened under");
  eq(pendingCrashToSend(kept, "someone-else", now), null, "never as someone who signed in since");
  eq(pendingCrashToSend({ ...kept, at: now - PENDING_CRASH_MAX_AGE_MS - 1 }, "me", now), null, "not once it's a week old");
  eq(pendingCrashToSend({ ...kept, at: now + 3_600_000 }, "me", now), null, "not one from the phone's future (its clock was moved)");
  eq(pendingCrashToSend({ ...kept, message: "" }, "me", now), null, "not one with nothing to say");
  eq(pendingCrashToSend("garbage", "me", now), null, "not something unreadable");
  eq(pendingCrashToSend({ ...kept, detail: 5, screen: null }, "me", now), { message: "TypeError: boom", detail: null, screen: null },
    "a part it can't read is left out");
}

// ─── A lost connection isn't a fault ─────────────────────────────────────────
eq(isNetworkFailure(new TypeError("Network request failed")), true, "no signal");
eq(isNetworkFailure(new Error("send report: FetchError: Network request failed")), true, "no signal, through lib");
eq(isNetworkFailure(new Error("The request timed out.")), true, "a timeout");
eq(isNetworkFailure(Object.assign(new Error("signal is aborted without reason"), { name: "AbortError" })), true, "a call cut short");
eq(isNetworkFailure(new TypeError("undefined is not an object (evaluating 'program.days')")), false, "a fault in the app is reported");
eq(isNetworkFailure("Network request failed"), true, "the words thrown as a string");

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
