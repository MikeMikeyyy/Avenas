// scripts/verify-voice-messages.ts
//
// Voice messages (user request and picks, 2026-12-03; migration 0076) sent on
// simulated phones, the app's own code against every migration in an
// in-memory Postgres under Row Level Security (scripts/harness/app.ts), the
// file upload stood in for:
//
//   one person   uploaded to my folder of our conversation as `audio/mp4`,
//                over the foreground session, then the message carrying it,
//                read back on the other phone as a voice message
//   a reply      answers the message it quotes
//   a group      into my folder of the group
//   New message  one to each person picked, in each of their conversations;
//                someone it can't reach is said, the rest still get it
//   no signal    an upload that fails sends no message
//
// Run: npx tsx scripts/verify-voice-messages.ts

import { freshApp, on, stubModule } from "./harness/app";
import { CARA, CODY, COLE, GROUP, TARA, closeWorld, db, resetWorld, setupWorld } from "./harness/world";
import { quoteOf } from "../utils/chatMessages";
import type { MessageAttachment } from "../constants/chat";
import type * as VoiceSend from "../utils/voiceSend";
import type * as ChatStore from "../utils/chatStore";

declare const process: { exitCode?: number };

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}
const failure = <T>(p: Promise<T>) => p.then(() => null, (e: unknown) => e);

// The upload: what was sent where, and whether it lands.
const uploads: { url: string; uri: string; type: string; session: number }[] = [];
let uploadStatus = 200;
stubModule({ request: "expo-file-system/legacy" }, {
  getInfoAsync: async () => ({ exists: false }),
  uploadAsync: async (url: string, uri: string, opts: { headers: Record<string, string>; sessionType: number }) => {
    uploads.push({ url, uri, type: opts.headers["Content-Type"], session: opts.sessionType });
    return { status: uploadStatus, body: uploadStatus === 200 ? "" : "no signal" };
  },
  FileSystemUploadType: { BINARY_CONTENT: 0 },
  FileSystemSessionType: { BACKGROUND: 0, FOREGROUND: 1 },
});

type AppCopy = { voice: typeof VoiceSend; chatStore: typeof ChatStore };
/* eslint-disable @typescript-eslint/no-require-imports -- a fresh copy per phone, see freshApp */
const launch = (): AppCopy => freshApp(() => ({
  voice: require("../utils/voiceSend") as typeof VoiceSend,
  chatStore: require("../utils/chatStore") as typeof ChatStore,
}));
/* eslint-enable @typescript-eslint/no-require-imports */

/** A message's file, if it carries one. */
const pathOf = (a: MessageAttachment | undefined): string => (a && "path" in a ? a.path : "");

const RECORDING = { uri: "file:///phone/voice.m4a", durationMs: 12_345.6 };
const pair = (a: string, b: string) => [a, b].sort().join("_");
const rowsTo = async (to: string) => (await db.query<{ body: string; attachment: { kind: string; path: string; durationMs: number } | null; reply_to: string | null }>(
  `select body, attachment, reply_to from public.messages where recipient_id = $1 order by created_at`, [to])).rows;

async function main() {
  await setupWorld();
  await resetWorld();
  const tara = launch();
  const cara = launch();

  // To one person.
  const msg = await on(TARA, () => tara.voice.sendVoiceToPerson(CARA.uid, RECORDING));
  const folder = `dm/${pair(TARA.uid, CARA.uid)}/${TARA.uid}/`;
  eq([msg.attachment?.kind, pathOf(msg.attachment).startsWith(folder), pathOf(msg.attachment).endsWith(".m4a"),
    msg.attachment?.kind === "voice" ? msg.attachment.durationMs : null, msg.text],
  ["voice", true, true, 12346, "Sent a voice message"],
  "one person: uploaded to my folder of our conversation, its length kept, said in words for older builds");
  eq([uploads.length, uploads[0]?.uri, uploads[0]?.type, uploads[0]?.session, uploads[0]?.url.endsWith(`/chat-media/${pathOf(msg.attachment)}`)],
    [1, RECORDING.uri, "audio/mp4", 1, true], "one person: the recording went up as audio/mp4, over the foreground session");
  const back = (await on(CARA, () => cara.chatStore.loadAllThreads()))[TARA.uid] ?? [];
  const got = back[back.length - 1];
  eq([got?.mine, got?.attachment], [false, msg.attachment], "one person: Cara's phone reads it back as a voice message");

  // A reply.
  const reply = await on(CARA, () => cara.voice.sendVoiceToPerson(TARA.uid, RECORDING, quoteOf(got!)));
  eq([(await rowsTo(TARA.uid)).at(-1)?.reply_to, reply.replyTo?.id], [got?.id, got?.id], "a reply: it answers the message it quotes");

  // A group.
  const inGroup = await on(CARA, () => cara.voice.sendVoiceToGroup(GROUP, [], RECORDING));
  eq([inGroup.attachment?.kind, pathOf(inGroup.attachment).startsWith(`group/${GROUP}/${CARA.uid}/`)], ["voice", true],
    "a group: into my folder of the group");

  // New message: one each; someone Tara isn't connected with isn't reached.
  const stranger = "eeeeeeee-0000-4000-8000-00000000000e";
  await db.query(`insert into auth.users (id, email) values ($1::uuid, 'stranger@example.com')`, [stranger]);
  uploads.length = 0;
  const many = await on(TARA, () => tara.voice.sendVoiceToMany([CARA.uid, CODY.uid, COLE.uid, stranger], RECORDING));
  eq([many.sent, many.failed], [[CARA.uid, CODY.uid, COLE.uid], [stranger]], "New message: everyone picked gets it, someone it can't reach is said");
  const codys = (await rowsTo(CODY.uid)).filter(r => r.attachment?.kind === "voice");
  eq([codys.length, codys[0]?.attachment?.path.startsWith(`dm/${pair(TARA.uid, CODY.uid)}/${TARA.uid}/`)], [1, true],
    "New message: each in their own conversation's folder");
  eq(new Set(uploads.map(u => u.url)).size, 4, "New message: a file for each conversation (one can't be shared between two)");

  // No signal: the upload fails, and no message goes.
  uploadStatus = 500;
  const before = (await rowsTo(CARA.uid)).length;
  const failed = await failure(on(TARA, () => tara.voice.sendVoiceToPerson(CARA.uid, RECORDING)));
  uploadStatus = 200;
  eq([failed !== null, (await rowsTo(CARA.uid)).length], [true, before], "no signal: the upload fails, says so, and no message goes");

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
