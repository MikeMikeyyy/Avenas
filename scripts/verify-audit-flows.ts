// scripts/verify-audit-flows.ts
//
// The 2026-11-21 audit's changes played out on simulated phones: the app's own
// code, each phone with its own storage and its own copy of the app, against
// every migration in an in-memory Postgres, each phone's requests run AS its
// account under Row Level Security and the storage policies
// (scripts/harness/app.ts).
//
//   group photos  a group's photo goes when its owner deletes the group,
//                 removes the photo or deletes their account (lib/groups.ts);
//                 nobody else's attempt takes it, and with no signal nothing
//                 is half done
//   reports       Report a Bug and Request a Feature reach app_reports as the
//                 sender, and no signal or the day's limit say so; an error is
//                 told once a launch as the signed-in account, never signed
//                 out; one that closes the app is kept, handed on, and sent on
//                 the next launch only as the account it happened under; in a
//                 release build a promise nothing caught is told, a lost
//                 connection never (lib/appReports.ts, migration 0065)
//
// Run: npx tsx scripts/verify-audit-flows.ts

import { freshApp, on, stubModule, warnings, type Phone } from "./harness/app";
import { CARA, CODY, COLE, GROUP, TARA, closeWorld, db, setupWorld } from "./harness/world";
import type * as Groups from "../lib/groups";
import type * as AppReports from "../lib/appReports";
import { alertMessage } from "../utils/errors";

declare const process: { exitCode?: number };
declare const setImmediate: (fn: () => void) => void;

// What lib/appReports.ts reads off the phone.
stubModule({ request: "react-native" }, { Platform: { OS: "ios", Version: "26.1" } });
stubModule({ request: "expo-constants" }, { default: { expoConfig: { version: "2.13.7", ios: { buildNumber: "61" } } } });

// React Native's global error handler and Hermes's rejection tracker, which
// installCrashReporting takes over.
type Handler = (error: unknown, isFatal?: boolean) => void;
const handedOn: { message: string; fatal: boolean }[] = [];
const reactNativeHandler: Handler = (error, isFatal) => {
  handedOn.push({ message: error instanceof Error ? error.message : String(error), fatal: !!isFatal });
};
let globalHandler: Handler = reactNativeHandler;
(globalThis as { ErrorUtils?: unknown }).ErrorUtils = {
  getGlobalHandler: () => globalHandler,
  setGlobalHandler: (h: Handler) => { globalHandler = h; },
};
type Tracker = { onUnhandled: (id: number, rejection: unknown) => void };
let tracker: Tracker | null = null;
(globalThis as { HermesInternal?: unknown }).HermesInternal = {
  enablePromiseRejectionTracker: (options: Tracker) => { tracker = options; },
};
const setDev = (dev: boolean) => { (globalThis as { __DEV__?: boolean }).__DEV__ = dev; };

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}
/** Long enough for a report sent in the background to land. */
async function settle(turns = 40) {
  for (let i = 0; i < turns; i++) await new Promise<void>(r => setImmediate(r));
}
const failure = <T>(p: Promise<T>) => p.then(() => null, (e: unknown) => e);

/* eslint-disable @typescript-eslint/no-require-imports -- a fresh copy per phone or launch, see freshApp */
const groupsApp = () => freshApp(() => require("../lib/groups") as typeof Groups);
/** The app (re)starting: lib/appReports.ts with fresh module state. */
const launch = () => freshApp(() => require("../lib/appReports") as typeof AppReports);
/* eslint-enable @typescript-eslint/no-require-imports */

// ─── Group photos ────────────────────────────────────────────────────────────

async function groupPhotos() {
  const photoOf = (group: string) => `${group}/avatar`;
  const putPhoto = async (owner: string, group: string) => {
    await db.query(`insert into storage.objects (bucket_id, name, owner) values ('group-avatars', $1, $2)`, [photoOf(group), owner]);
    await db.query(`update public.groups set avatar_url = $2 where id = $1`, [group, `https://storage.test/${photoOf(group)}`]);
  };
  const photoThere = async (group: string) =>
    (await db.query(`select 1 from storage.objects where bucket_id = 'group-avatars' and name = $1`, [photoOf(group)])).rows.length === 1;
  const groupThere = async (group: string) =>
    (await db.query(`select 1 from public.groups where id = $1`, [group])).rows.length === 1;
  const avatarOf = async (group: string) =>
    (await db.query<{ avatar_url: string | null }>(`select avatar_url from public.groups where id = $1`, [group])).rows[0]?.avatar_url ?? null;
  const newGroup = async (owner: string, name: string) =>
    (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, $2) returning id`, [owner, name])).rows[0].id;

  const tara = groupsApp();
  const cole = groupsApp();
  const cara = groupsApp();

  await putPhoto(TARA.uid, GROUP);
  // Nobody but the owner takes it: Cole trains the group, Cara is in it.
  await on(COLE, () => cole.deleteGroup(GROUP));
  eq([await groupThere(GROUP), await photoThere(GROUP)], [true, true], "group photo: the group's other trainer deleting the group takes neither");
  await on(CARA, () => cara.setGroupAvatar(GROUP, null));
  eq([await avatarOf(GROUP) !== null, await photoThere(GROUP)], [true, true], "group photo: a member removing the photo takes neither");
  await on(CARA, () => cara.removeOwnedGroupPhotos(TARA.uid));
  eq(await photoThere(GROUP), true, "group photo: nor someone asking to delete the owner's groups' photos");

  // The owner removes the photo: the row first, then the file.
  await on(TARA, () => tara.setGroupAvatar(GROUP, null));
  eq([await avatarOf(GROUP), await photoThere(GROUP)], [null, false], "group photo: the owner removing it clears the group and deletes the file");

  // With no signal, nothing is half done, and it says so.
  await putPhoto(TARA.uid, GROUP);
  TARA.offline = true;
  warnings.length = 0;
  const offline = await on(TARA, () => failure(tara.deleteGroup(GROUP)));
  TARA.offline = false;
  eq(alertMessage(offline, "fallback"), "Check your connection and try again.", "group photo: deleting with no signal says so");
  eq([await groupThere(GROUP), await photoThere(GROUP)], [true, true], "group photo: ...and the group and its photo are both still there");
  eq(warnings.map(w => w.text.split(" ").slice(0, 4).join(" ")), ["[avenas] delete group photo"], "group photo: ...the photo's failure logged, not thrown");

  // The owner deletes the group: its photo goes with it.
  await on(TARA, () => tara.deleteGroup(GROUP));
  eq([await groupThere(GROUP), await photoThere(GROUP)], [false, false], "group photo: deleting the group deletes its photo");

  // Delete Account: every group the account owns, nobody else's.
  const mine = [await newGroup(TARA.uid, "Tue Power"), await newGroup(TARA.uid, "Thu Hypertrophy")];
  const coles = await newGroup(COLE.uid, "Cole's Crew");
  for (const g of mine) await putPhoto(TARA.uid, g);
  await putPhoto(COLE.uid, coles);
  const noPhoto = await newGroup(TARA.uid, "No Photo");
  await on(TARA, () => tara.removeOwnedGroupPhotos(TARA.uid));
  eq([await photoThere(mine[0]), await photoThere(mine[1]), await photoThere(coles)], [false, false, true],
    "group photo: deleting the account deletes the photos of the groups it owns, and nobody else's");
  eq(await groupThere(noPhoto), true, "group photo: (a group with no photo is fine)");
}

// ─── Reports ─────────────────────────────────────────────────────────────────

type ReportRow = { kind: string; message: string; detail: string | null; screen: string | null; app_version: string | null; device: string | null };
const reportsOf = async (uid: string, kind?: string) => (await db.query<ReportRow>(
  `select kind, message, detail, screen, app_version, device from public.app_reports
    where user_id = $1 and ($2::text is null or kind = $2) order by id`, [uid, kind ?? null])).rows;

async function reports() {
  let app = launch();

  // Report a Bug, as its screen sends it.
  eq(await on(CARA, () => app.sendAppReport("bug", "The timer froze", "Start a workout, lock the phone")), true, "reports: a bug report is sent");
  eq(await reportsOf(CARA.uid), [{
    kind: "bug", message: "The timer froze", detail: "Start a workout, lock the phone", screen: null,
    app_version: "2.13.7 (61) dev", device: "ios 26.1",
  }], "reports: ...kept as the sender, with the app's and the phone's versions (a development build marked dev)");

  // No signal: it says so (the screen keeps what was typed).
  CARA.offline = true;
  const noSignal = await on(CARA, () => failure(app.sendAppReport("feature", "Supersets in the AI")));
  CARA.offline = false;
  eq(alertMessage(noSignal, "fallback"), "Check your connection and try again.", "reports: with no signal, Send says so");
  eq((await reportsOf(CARA.uid, "feature")).length, 0, "reports: ...and nothing went");

  // The day's 10 bug reports and ideas.
  for (let i = 0; i < 9; i++) await on(CARA, () => app.sendAppReport(i % 2 ? "bug" : "feature", `idea ${i}`));
  const eleventh = await on(CARA, () => failure(app.sendAppReport("feature", "one more")));
  eq(app.isReportLimitError(eleventh), true, "reports: the day's eleventh is refused as the day's limit, which the screen says in words");

  // Errors: nothing while nobody's signed in.
  app.setReportScreen("(tabs)/workout");
  await on(CARA, async () => { app.reportCrash(new TypeError("boom"), "screen"); await settle(); });
  eq((await reportsOf(CARA.uid, "crash")).length, 0, "errors: signed out, nothing is sent");
  app.setReportUser(CARA.uid);
  await on(CARA, async () => {
    app.reportCrash(new TypeError("boom"), "screen", "\n    in WorkoutScreen");
    app.reportCrash(new TypeError("boom"), "screen", "\n    in WorkoutScreen");
    await settle();
  });
  const [boom] = await reportsOf(CARA.uid, "crash");
  eq([boom?.message, boom?.screen, boom?.detail?.startsWith("source: screen"), boom?.detail?.includes("in WorkoutScreen")],
    ["TypeError: boom", "(tabs)/workout", true, true], "errors: a page that failed is told: the error, its screen, how it came and its components");
  eq((await reportsOf(CARA.uid, "crash")).length, 1, "errors: ...once, however often it's thrown");
  await on(CARA, async () => {
    for (let i = 0; i < 15; i++) app.reportCrash(new Error(`loop ${i}`), "error");
    await settle();
  });
  eq((await reportsOf(CARA.uid, "crash")).length, 10, "errors: no launch tells more than 10");

  // Errors outside drawing, through the global handler.
  app = launch();
  globalHandler = reactNativeHandler;
  handedOn.length = 0;
  app.setReportUser(CARA.uid);
  app.setReportScreen("journal");
  app.installCrashReporting();
  await on(CARA, async () => { globalHandler(new Error("a timer threw"), false); await settle(); });
  eq((await reportsOf(CARA.uid, "crash")).filter(r => r.message === "a timer threw").map(r => [r.screen, r.detail?.split("\n")[0]]),
    [["journal", "source: error"]], "errors: one the app carries on after is told there and then");
  eq(handedOn, [{ message: "a timer threw", fatal: false }], "errors: ...and handed on to React Native's own handler");

  handedOn.length = 0;
  await on(CARA, async () => { globalHandler(new RangeError("closing the app"), true); await settle(); });
  const kept = JSON.parse(CARA.store.get(app.PENDING_CRASH_KEY) ?? "null") as { message: string; screen: string; userId: string } | null;
  eq([kept?.message, kept?.screen, kept?.userId], ["RangeError: closing the app", "journal", CARA.uid],
    "errors: one that closes the app is kept on the phone, as whose it was");
  eq(handedOn, [{ message: "closing the app", fatal: true }], "errors: ...then handed on (React Native closes the app)");
  eq((await reportsOf(CARA.uid, "crash")).some(r => r.message === "RangeError: closing the app"), false, "errors: ...not sent as it closes");

  // The next launch, with no signal: still kept. With one: sent, and gone.
  app = launch();
  CARA.offline = true;
  await on(CARA, () => app.flushPendingCrash(CARA.uid));
  CARA.offline = false;
  eq(CARA.store.has(app.PENDING_CRASH_KEY), true, "errors: the next launch with no signal keeps it");
  await on(CARA, () => app.flushPendingCrash(CARA.uid));
  eq((await reportsOf(CARA.uid, "crash")).filter(r => r.message === "RangeError: closing the app").map(r => r.detail?.split("\n")[0]),
    ["source: fatal"], "errors: ...and the launch after sends it");
  eq(CARA.store.has(app.PENDING_CRASH_KEY), false, "errors: ...once");

  // Kept under Cara, then Cody signs in on her phone: never sent as him.
  app = launch();
  globalHandler = reactNativeHandler;
  app.setReportUser(CARA.uid);
  app.installCrashReporting();
  await on(CARA, async () => { globalHandler(new Error("Cara's crash"), true); await settle(); });
  const codyOnCarasPhone: Phone = { uid: CODY.uid, name: "Cody on Cara's phone", store: CARA.store, offline: false };
  app = launch();
  await on(codyOnCarasPhone, () => app.flushPendingCrash(CODY.uid));
  eq([(await reportsOf(CODY.uid, "crash")).length, CARA.store.has(app.PENDING_CRASH_KEY)], [0, false],
    "errors: a crash kept under one account is dropped, never sent as another");

  // A promise nothing caught: told in a release build, never a lost connection.
  setDev(true);
  tracker = null;
  app = launch();
  globalHandler = reactNativeHandler;
  app.installCrashReporting();
  eq(tracker, null, "errors: in development React Native's own tracker is left to show them");
  setDev(false);
  app = launch();
  globalHandler = reactNativeHandler;
  app.setReportUser(CARA.uid);
  app.setReportScreen("programs");
  app.installCrashReporting();
  const releaseTracker = tracker as Tracker | null;
  await on(CARA, async () => {
    releaseTracker?.onUnhandled(1, new TypeError("Network request failed"));
    releaseTracker?.onUnhandled(2, new TypeError("undefined is not an object (evaluating 'program.days')"));
    await settle();
  });
  setDev(true);
  const promises = (await reportsOf(CARA.uid, "crash")).filter(r => r.detail?.startsWith("source: promise"));
  eq(promises.map(r => [r.message, r.screen, r.app_version]),
    [["TypeError: undefined is not an object (evaluating 'program.days')", "programs", "2.13.7 (61)"]],
    "errors: in a release build a failed save nothing caught is told, a lost connection isn't");
}

async function main() {
  setDev(true);
  await setupWorld();
  await groupPhotos();
  await reports();
  await closeWorld();
  if (failures.length) {
    console.log(failures.join("\n"));
    console.log(`\n${passed} passed, ${failures.length} failed`);
    process.exitCode = 1;
    return;
  }
  console.log(`${passed} passed, 0 failed`);
}

main().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
