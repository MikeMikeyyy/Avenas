// Notification switches and mutes on the phone (user request, 2026-11-22;
// migration 0068): a switch split out of another (group chats out of
// messages, programs in groups out of programs shared, a group's board out of
// its chat: 0081) starts where that one was, so nobody who'd turned messages off starts getting group chats with the
// update; the settings page lists every switch once; the server asks the same
// parent of a phone that has never sent the new switch; and a mute is kept,
// and read back, as it should be.
//
// The server's half (who may mute, what a mute stops, the switches as the
// push triggers read them) is in scripts/verify-db.ts.
//
// Run:  npx tsx scripts/verify-notification-prefs.ts

import type { NotificationCategory } from "../constants/notifications";
import { isMuted, mutesFromSaved, NO_MUTES, sameMutes, savedMutes, withMute } from "../utils/mutes";

/* eslint-disable @typescript-eslint/no-require-imports -- Node built-ins, no @types/node (see ./harness/db.ts) */
const { readFileSync, readdirSync } = require("node:fs") as { readFileSync(file: string, enc: "utf8"): string; readdirSync(dir: string): string[] };
const path = require("node:path") as { resolve(...parts: string[]): string };
// The settings page's icons are images, which Metro bundles and Node can't
// read: here one is its file name. Set before the constants are loaded.
const Module = require("node:module") as { _extensions: Record<string, (m: { exports: unknown }, file: string) => void> };
/* eslint-enable @typescript-eslint/no-require-imports */
Module._extensions[".png"] = (m, file) => { m.exports = file; };
declare const __dirname: string;
declare const process: { exitCode?: number };
/* eslint-disable @typescript-eslint/no-require-imports -- loaded after the image loader above */
const { DEFAULT_NOTIFICATION_PREFS, NOTIFICATION_SECTIONS, PUSH_CATEGORIES, SPLIT_FROM } =
  require("../constants/notifications") as typeof import("../constants/notifications");
const { prefsWithDefaults } = require("../utils/notificationPrefs") as typeof import("../utils/notificationPrefs");
/* eslint-enable @typescript-eslint/no-require-imports */

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed += 1;
  else failures.push(`✗ ${label}\n    expected ${e}\n    got      ${a}`);
}

// ── The switches as stored, made whole (utils/notificationPrefs.ts) ─────────
const fresh = prefsWithDefaults(null);
eq([fresh.categories.groupMessages, fresh.categories.groupPrograms], [true, true], "prefs: someone new gets group chats and programs in groups on");
const mutedMessages = prefsWithDefaults({ categories: { coachMessages: false } as Record<NotificationCategory, boolean> });
eq([mutedMessages.categories.coachMessages, mutedMessages.categories.groupMessages, mutedMessages.categories.groupPrograms], [false, false, true],
  "prefs: messages turned off before the split keeps group chats off too (and programs as they were)");
eq([fresh.categories.groupBoard, mutedMessages.categories.groupBoard], [true, false],
  "prefs: group boards start on, and off for someone with messages off, through group chats they've never set");
const chatOff = prefsWithDefaults({ categories: { coachMessages: true, groupMessages: false } as Record<NotificationCategory, boolean> });
eq([chatOff.categories.coachMessages, chatOff.categories.groupMessages, chatOff.categories.groupBoard], [true, false, false],
  "prefs: group chats off keeps their boards off until that's set");
const boardOn = prefsWithDefaults({ categories: { groupMessages: false, groupBoard: true } as Record<NotificationCategory, boolean> });
eq([boardOn.categories.groupMessages, boardOn.categories.groupBoard], [false, true], "prefs: ...and once it is, it's its own");
const mutedPrograms = prefsWithDefaults({ categories: { programShared: false } as Record<NotificationCategory, boolean> });
eq([mutedPrograms.categories.programShared, mutedPrograms.categories.groupPrograms], [false, false],
  "prefs: programs shared turned off keeps programs in groups off");
const setSince = prefsWithDefaults({ categories: { coachMessages: false, groupMessages: true } as Record<NotificationCategory, boolean> });
eq([setSince.categories.coachMessages, setSince.categories.groupMessages], [false, true], "prefs: once set, a split switch is its own");
const junk = prefsWithDefaults({ master: "no" as unknown as boolean, categories: { groupMessages: "off" } as unknown as Record<NotificationCategory, boolean> });
eq([junk.master, junk.categories.groupMessages], [true, true], "prefs: anything stored that isn't a yes or no is the default");
eq(prefsWithDefaults({ master: false }).master, false, "prefs: the master switch off stays off");
eq(prefsWithDefaults({ workoutReminderTime: { hour: 25, minute: 0 } }).workoutReminderTime, DEFAULT_NOTIFICATION_PREFS.workoutReminderTime,
  "prefs: a broken reminder time is the default");
eq(prefsWithDefaults({ workoutReminderTime: { hour: 6.7, minute: 30 } }).workoutReminderTime, { hour: 6, minute: 30 }, "prefs: ...a good one kept");

// ── The switches and the settings page (constants/notifications.ts) ──────────
const listed = NOTIFICATION_SECTIONS.flatMap(s => s.items.map(i => i.key));
eq([...listed].sort(), Object.keys(DEFAULT_NOTIFICATION_PREFS.categories).sort(), "settings: the page lists every switch...");
eq(listed.length, new Set(listed).size, "settings: ...each once");
eq(PUSH_CATEGORIES.includes("groupMessages") && PUSH_CATEGORIES.includes("groupPrograms") && PUSH_CATEGORIES.includes("groupBoard"), true,
  "push: the new switches are sent to the server with the rest");
for (const [split, parent] of Object.entries(SPLIT_FROM) as [NotificationCategory, NotificationCategory][]) {
  eq([PUSH_CATEGORIES.includes(split as typeof PUSH_CATEGORIES[number]), PUSH_CATEGORIES.includes(parent as typeof PUSH_CATEGORIES[number])], [true, true],
    `push: ${split} and the ${parent} it came out of are both server switches`);
}

// The server asks a phone that has never sent a split switch the same parent
// (send_expo_push, as the newest migration to write it has it), and tells it
// that name.
const MIGRATIONS = path.resolve(__dirname, "../supabase/migrations");
const migration = readdirSync(MIGRATIONS).filter(f => f.endsWith(".sql")).sort()
  .map(f => readFileSync(path.resolve(MIGRATIONS, f), "utf8"))
  .filter(sql => sql.includes("create or replace function public.send_expo_push("))
  .pop() ?? "";
for (const [split, parent] of Object.entries(SPLIT_FROM)) {
  eq(migration.includes(`when '${split}' then '${parent}'`), true, `push: the server falls back from ${split} to ${parent}, as the app does`);
}

// ── Mutes (utils/mutes.ts) ──────────────────────────────────────────────────
const sam = { person: "sam" };
const crew = { group: "crew" };
const one = withMute(NO_MUTES, sam, true);
eq([isMuted(one, sam), isMuted(one, crew), isMuted(NO_MUTES, sam)], [true, false, false], "mutes: muting a person mutes them, nothing else");
eq(withMute(one, sam, true) === one, true, "mutes: muting again changes nothing (the same copy, so nothing re-renders)");
const both = withMute(one, crew, true);
eq([isMuted(both, sam), isMuted(both, crew)], [true, true], "mutes: a group too");
eq(isMuted(withMute(both, sam, false), sam), false, "mutes: unmuted");
eq(withMute(NO_MUTES, sam, false) === NO_MUTES, true, "mutes: unmuting someone not muted changes nothing");
eq([sameMutes(both, withMute(withMute(NO_MUTES, crew, true), sam, true)), sameMutes(both, one)], [true, false], "mutes: the same mutes, in any order");
eq(savedMutes("me", withMute(both, { person: "alex" }, true)), { owner: "me", people: ["alex", "sam"], groups: ["crew"] }, "mutes: kept on the phone, stamped with whose");
const back = mutesFromSaved(savedMutes("me", both), "me");
eq(back && sameMutes(back, both), true, "mutes: read back as kept");
eq(mutesFromSaved(savedMutes("me", both), "someone else"), null, "mutes: another account's copy is never read");
eq([mutesFromSaved(null, "me"), mutesFromSaved("junk", "me"), mutesFromSaved([], "me"), mutesFromSaved({ owner: "me", people: "x" }, "")],
  [null, null, null, null], "mutes: nothing that isn't a copy is read as one");
const messy = mutesFromSaved({ owner: "me", people: ["sam", 4, "", null], groups: "crew" }, "me");
eq(messy && [[...messy.people], [...messy.groups]], [["sam"], []], "mutes: only ids are read from a broken copy");

if (failures.length) {
  console.log(failures.join("\n"));
  console.log(`\n${passed} passed, ${failures.length} failed`);
  process.exitCode = 1;
} else {
  console.log(`${passed} passed, 0 failed`);
}
