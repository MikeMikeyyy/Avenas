// scripts/verify-read-marks.ts
//
// A chat read clears its unread badge everywhere at once, and stays cleared
// (utils/readMarks.ts; user report, 2026-12-03: a group read from its
// notification kept its (1) on the Trainer tab through a relaunch, and any chat
// read showed its (1) a second longer on the page under it).
//
//   rules    a kept count clears once its conversation is seen up to its newest
//            message from someone else, and only then; marks only move forward
//   phones   played out on simulated phones against every migration in an
//            in-memory Postgres (scripts/harness/app.ts): the Trainer tab's
//            kept count clears the moment the chat is read; a read the server
//            never took (no signal) still counts in a fresh load; a message
//            after the read still counts; the mark outlives a relaunch, is the
//            account's own, and goes with the account's chat data; a 1:1 chat
//            the same
//   seen     "Seen" in a chat with one person (0075): a read is stamped with
//            the newest message's own server time, the other side of the
//            thread reads it, nobody else does, nobody but its owner writes
//            it, and a disconnect (a block's too) takes it away
//
// Run: npx tsx scripts/verify-read-marks.ts

import { fakeSupabase, freshApp, on, warnings } from "./harness/app";
import { CARA, CODY, COLE, GROUP, TARA, closeWorld, db, resetWorld, setupWorld } from "./harness/world";
import { groupMark, groupUnreadNow, lastInAt, laterStamp, personMark, seenUpTo, unreadNow, withMark, withMarks } from "../utils/readMarks";
import { seenMessageId } from "../utils/chatMessages";
import type * as GroupStore from "../utils/groupStore";
import type * as ChatStore from "../utils/chatStore";
import type * as ReadMarkStore from "../utils/readMarkStore";
import type * as Groups from "../lib/groups";
import type * as Chat from "../lib/chat";
import { CHATS_KEY } from "../constants/chat";

declare const process: { exitCode?: number };
declare const setImmediate: (fn: () => void) => void;

let passed = 0;
const failures: string[] = [];
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}
const failure = <T>(p: Promise<T>) => p.then(() => null, (e: unknown) => e);

// ─── Rules ───────────────────────────────────────────────────────────────────

function rules() {
  const t = (s: number) => `2026-12-03T10:00:${String(s).padStart(2, "0")}.000Z`;
  const msgs = [
    { mine: false, sentAtISO: t(1) },
    { mine: false, sentAtISO: t(3), deleted: true },
    { mine: true, sentAtISO: t(4) },
    { mine: false, sentAtISO: t(2) },
  ];
  eq(lastInAt(msgs), t(2), "lastInAt: the newest message from someone else, never mine or a deleted one");
  eq(lastInAt([{ mine: true, sentAtISO: t(1) }]), "", "lastInAt: none from anyone else");

  eq(unreadNow(2, t(2), t(2)), 0, "a kept count clears once seen up to its newest message");
  eq(unreadNow(2, t(2), t(5)), 0, "...or past it");
  eq(unreadNow(2, t(6), t(5)), 2, "a message after the mark keeps its badge");
  eq(unreadNow(2, t(2), undefined), 2, "never seen here: as kept");
  eq(unreadNow(2, undefined, t(5)), 2, "kept before its newest message was (an older saved copy): as kept, till its reload");
  eq(unreadNow(0, t(2), undefined), 0, "nothing kept, nothing shown");
  // The server's own stamps are microseconds; a mark is the newest message's.
  eq(unreadNow(1, "2026-12-03T10:03:21.123456+00:00", "2026-12-03T10:03:21.123456+00:00"), 0,
    "a server stamp in microseconds clears against itself");

  eq(laterStamp(t(1), t(2)), t(2), "laterStamp: the later");
  eq(laterStamp(t(3), t(2)), t(3), "...either way round");
  eq([laterStamp(undefined, t(2)), laterStamp(t(2), undefined), laterStamp(undefined, undefined)], [t(2), t(2), undefined],
    "...and whichever there is");
  eq(laterStamp("not a date", t(2)), t(2), "...never one that isn't a time");

  eq(withMark({}, "g:1", t(2)), { "g:1": t(2) }, "a first mark");
  eq(withMark({ "g:1": t(3) }, "g:1", t(2)), null, "a mark never moves back");
  eq(withMark({ "g:1": t(3) }, "g:1", t(3)), null, "...nor changes for the same time");
  eq(withMark({ "g:1": t(3) }, "g:1", t(4)), { "g:1": t(4) }, "...and moves forward");
  eq(withMark({}, "g:1", "never"), null, "...never to something that isn't a time");

  // A program sent to me, marked as it was offered (utils/groupAlerts.ts).
  eq(seenUpTo(t(2), t(2)), true, "seenUpTo: something stamped at the mark has been seen");
  eq(seenUpTo(t(2), t(3)), true, "...and before it");
  eq(seenUpTo(t(4), t(3)), false, "...never after it");
  eq([seenUpTo(t(2), undefined), seenUpTo(undefined, t(2)), seenUpTo("never", t(2))], [false, false, false],
    "...nor when either is missing or isn't a time");
  eq(withMarks({ "o:a": t(3) }, { "o:a": t(2), "o:b": t(2) }), { "o:a": t(3), "o:b": t(2) },
    "withMarks: each moves forward on its own, never back");
  eq(withMarks({ "o:a": t(3) }, { "o:a": t(3) }), null, "...null when none is anything new");
  eq(withMarks({ "o:a": t(3) }, {}), null, "...or there's nothing to mark");

  const kept = { a: 1, b: 2 };
  eq(groupUnreadNow(kept, { a: t(1), b: t(9) }, { [groupMark("a")]: t(2) }), { a: 0, b: 2 },
    "a page's groups: the one read clears, the other stays");
  eq(groupUnreadNow(kept, { a: t(1), b: t(9) }, {}) === kept, true, "...the same object when nothing changes");
  eq(groupUnreadNow(kept, undefined, { [groupMark("a")]: t(2) }) === kept, true,
    "...and a copy saved before the times were kept is left for its reload");
}

// ─── Phones ──────────────────────────────────────────────────────────────────

type AppCopy = { groupStore: typeof GroupStore; chatStore: typeof ChatStore; marks: typeof ReadMarkStore; groups: typeof Groups; chat: typeof Chat };
/* eslint-disable @typescript-eslint/no-require-imports -- a fresh copy per phone or launch, see freshApp */
const launch = (): AppCopy => freshApp(() => ({
  groupStore: require("../utils/groupStore") as typeof GroupStore,
  chatStore: require("../utils/chatStore") as typeof ChatStore,
  marks: require("../utils/readMarkStore") as typeof ReadMarkStore,
  groups: require("../lib/groups") as typeof Groups,
  chat: require("../lib/chat") as typeof Chat,
}));
/* eslint-enable @typescript-eslint/no-require-imports */

async function phones() {
  await resetWorld();
  const tara = launch();
  let cara = launch();

  const post = (text: string) => on(TARA, () => tara.groups.sendGroupMessage(TARA.uid, GROUP, text));
  const rowOf = async (app: AppCopy) => (await on(CARA, () => app.groupStore.loadGroupRows())).find(r => r.group.id === GROUP);
  const seen = (app: AppCopy) => app.marks.peekReadMarks(CARA.uid)[groupMark(GROUP)];
  /** Cara opens the group's chat: read up to its newest message, as the chat does. */
  const readGroup = async (app: AppCopy) => {
    const thread = await on(CARA, () => app.groups.fetchGroupThread(CARA.uid, GROUP, []));
    return on(CARA, () => app.groupStore.markGroupThreadRead(CARA.uid, GROUP, thread[thread.length - 1]?.sentAtISO));
  };

  // Tara posts; Cara's Trainer tab keeps its count, as its saved copy does.
  await post("Session moved to 6pm");
  const kept = await rowOf(cara);
  eq([kept?.unreadCount, !!kept?.lastInAtISO], [1, true], "group: a message from someone else is unread, kept with when it came");
  eq((await on(CARA, () => cara.groupStore.loadGroupUnread(GROUP))).count, 1, "group: ...on the group page's Group Chat count too");

  // Cara reads it: the kept count clears there and then, before any reload.
  await readGroup(cara);
  eq(unreadNow(kept?.unreadCount ?? 0, kept?.lastInAtISO, seen(cara)), 0, "group: reading the chat clears the count the Trainer tab kept, at once");
  eq((await rowOf(cara))?.unreadCount, 0, "group: ...and a fresh load agrees");
  eq((await on(CARA, () => cara.groupStore.loadGroupUnread(GROUP))).count, 0, "group: ...as does the group page's Group Chat count");

  // A read the server never took: the thread came in, then the signal went
  // before its read was sent.
  await post("Bring a towel");
  const kept2 = await rowOf(cara);
  const thread = await on(CARA, () => cara.groups.fetchGroupThread(CARA.uid, GROUP, []));
  CARA.offline = true;
  const serverRefused = await failure(on(CARA, () => cara.groupStore.markGroupThreadRead(CARA.uid, GROUP, thread[thread.length - 1]?.sentAtISO)));
  CARA.offline = false;
  eq(serverRefused !== null, true, "group: with no signal, the server's read fails and says so");
  eq(unreadNow(kept2?.unreadCount ?? 0, kept2?.lastInAtISO, seen(cara)), 0, "group: ...but the badge it kept clears all the same");
  eq((await rowOf(cara))?.unreadCount, 0, "group: ...and a fresh load counts the phone's read, not the server's older one");
  eq((await on(CARA, () => cara.groupStore.loadGroupUnread(GROUP))).count, 0, "group: ...on the group page too");

  // A message after the read still counts, kept or fresh.
  await post("Running 5 min late");
  const kept3 = await rowOf(cara);
  eq(kept3?.unreadCount, 1, "group: a message after the read is unread");
  eq((await on(CARA, () => cara.groupStore.loadGroupUnread(GROUP))).count, 1, "group: ...on the group page too");
  eq(unreadNow(kept3?.unreadCount ?? 0, kept3?.lastInAtISO, seen(cara)), 1, "group: ...and the read before it doesn't clear it");

  // A relaunch: the mark is read back off the phone.
  const before = seen(cara);
  cara = launch();
  eq(cara.marks.peekReadMarks(CARA.uid), {}, "relaunch: nothing in memory before the phone's copy is read");
  await on(CARA, () => cara.marks.hydrateReadMarks());
  eq(seen(cara), before, "relaunch: the mark comes back from the phone");
  eq(cara.marks.peekReadMarks(TARA.uid), {}, "relaunch: ...as Cara's alone: another account on the phone has none");

  // 1:1, through the same reads and marks as a connection's thread: a contact
  // kept on the phone (the harness's client doesn't take a cloud thread's
  // nested `or(and(…))` filter).
  const SAM = "client_local_sam";
  CARA.store.set(CHATS_KEY, JSON.stringify({ [SAM]: [{ id: "m1", mine: false, text: "Done!", sentAtISO: "2026-12-02T18:00:00.000Z" }] }));
  const dm = await on(CARA, () => cara.chatStore.loadThread(SAM));
  const dmKept = cara.chatStore.countUnreadInThread(dm, (await on(CARA, () => cara.chatStore.loadReads()))[SAM]);
  eq(dmKept, 1, "1:1: a message from them is unread");
  await on(CARA, () => cara.chatStore.markThreadRead(SAM, dm[dm.length - 1]?.sentAtISO));
  eq(unreadNow(dmKept, lastInAt(dm), cara.marks.peekReadMarks(CARA.uid)[personMark(SAM)]), 0,
    "1:1: reading it clears the count kept (the Messages button's) at once");
  eq(cara.chatStore.countUnreadInThread(dm, (await on(CARA, () => cara.chatStore.loadReads()))[SAM]), 0,
    "1:1: ...and a fresh count agrees");

  // The account's chat data goes (deleted, or another signs in): its marks too.
  await on(CARA, () => cara.chatStore.clearChatData());
  eq(cara.marks.peekReadMarks(CARA.uid), {}, "clearing the account's chat data takes its marks");
  cara = launch();
  await on(CARA, () => cara.marks.hydrateReadMarks());
  eq(cara.marks.peekReadMarks(CARA.uid), {}, "...off the phone too");

  // Every count above was the app's own read of the server, never a load that
  // failed and fell back to none.
  eq(warnings.filter(w => /load (group|cloud)/.test(w.text)).map(w => w.text), [], "every load reached the server");
}

// ─── "Seen" (0075) ───────────────────────────────────────────────────────────

/** Long enough for a stamp sent in the background (markThreadRead's) to land. */
async function settle(turns = 40) {
  for (let i = 0; i < turns; i++) await new Promise<void>(r => setImmediate(r));
}

async function seen() {
  await resetWorld();
  const tara = launch();
  const cara = launch();
  const cody = launch();

  // Tara messages Cara; nothing's read yet.
  const msg = await on(TARA, () => tara.chat.sendCloudMessage(TARA.uid, CARA.uid, "Form looked great today"));
  const mine = [{ ...msg, mine: true }];
  eq(await on(TARA, () => tara.chat.fetchPeerRead(TARA.uid, CARA.uid)), null, "Seen: nothing before Cara reads");
  eq(seenMessageId(mine, null), null, "Seen: ...so no Seen under Tara's message");

  // Cara opens the chat: read up to the newest message on her screen.
  await on(CARA, () => cara.chatStore.markThreadRead(TARA.uid, msg.sentAtISO));
  await settle();
  const read = await on(TARA, () => tara.chat.fetchPeerRead(TARA.uid, CARA.uid));
  eq(read, msg.sentAtISO, "Seen: Cara's read is stamped with the message's own server time, never her phone's clock");
  eq(seenMessageId(mine, read), msg.id, "Seen: ...and Tara's last message shows Seen");

  // Only the other side of the thread, and only while connected.
  await db.query(`insert into public.chat_reads (user_id, peer_id, last_read_at) values ($1, $2, now())`, [CARA.uid, CODY.uid]);
  eq(await on(CODY, () => cody.chat.fetchPeerRead(CODY.uid, CARA.uid)), null,
    "Seen: someone Cara isn't connected with never sees what she's read, even of a thread with them");
  eq(await on(COLE, () => cara.chat.fetchPeerRead(COLE.uid, CARA.uid)), null,
    "Seen: nor anyone else her read of Tara's thread");
  const tamper = await on(TARA, () => Promise.resolve(fakeSupabase.from("chat_reads")
    .upsert({ user_id: CARA.uid, peer_id: TARA.uid, last_read_at: "2030-01-01T00:00:00Z" })));
  eq(!!tamper.error, true, "Seen: Tara can read Cara's stamp, never write it");
  eq(await on(TARA, () => tara.chat.fetchPeerRead(TARA.uid, CARA.uid)), msg.sentAtISO, "Seen: ...it's as Cara left it");
  const conn = await db.query<{ requester_id: string; addressee_id: string }>(
    `delete from public.connections where (requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1) returning requester_id, addressee_id`,
    [TARA.uid, CARA.uid]);
  eq(await on(TARA, () => tara.chat.fetchPeerRead(TARA.uid, CARA.uid)), null, "Seen: disconnected (a block disconnects), Tara sees none");
  for (const c of conn.rows) {
    await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted')`, [c.requester_id, c.addressee_id]);
  }
  await db.query(`delete from public.chat_reads`);
}

async function main() {
  rules();
  await setupWorld();
  await phones();
  await seen();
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
