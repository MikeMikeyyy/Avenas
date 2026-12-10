// scripts/verify-chat-messages.ts
//
// What holding a chat message works with (utils/chatMessages.ts, 0072), the
// same in a chat with one person and a group's: one reaction each, the pill's
// emoji and count, a blocked person's reactions gone, a reply's line and
// quote (a message deleted, or hidden from me, never quoted in its words),
// and when a message was sent as the menu says it. Delete for you (0078):
// what can be ticked, its question and banner, its Undo, and how this phone's
// lists and the server's come together (utils/messageHides.ts). A message on
// its way (utils/chatSending.ts): a text one shown at once and kept in the
// row it flew into once it's sent, one copy whatever a refresh brought in.
//
// Run: npx tsx scripts/verify-chat-messages.ts

import {
  canDeleteForMe, clockTime, deleteForMeQuestion, deletedForMeLine, markDeletedForMe, quoteOf, quoteText, reactionSummary,
  reactionsWithout, replyLabel, seenMessageId, sentLabel, unmarkDeletedForMe, withHiddenQuotes, withQuotesShown, withReaction,
} from "../utils/chatMessages";
import { hidesToSend, listChanged, mergeHides, type ServerHide } from "../utils/messageHides";
import {
  attachmentOf, chatProgramKey, declineWords, programAttachment, programMessageBody, programOptionsWith,
} from "../utils/chatPrograms";
import { scheduleLine } from "../utils/programSchedule";
import { keepSending, sendingTextMessage, withSent, withTextSent } from "../utils/chatSending";
import {
  chatMediaFolder, durationLabel, fitMedia, isPictureAttachment, mediaAttachmentOf, mediaMessageBody, reportTextOf,
  VOICE_MAX_SECONDS, VOICE_MESSAGE_BODY, voiceAttachmentOf,
} from "../utils/chatMedia";
import type { QuotedMessage } from "../constants/chat";
import type { SavedProgram } from "../constants/programs";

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

// ── Reactions ──
eq(withReaction(undefined, "me", "❤️"), { me: "❤️" }, "a first reaction");
eq(withReaction({ me: "❤️", sam: "😂" }, "me", "👍"), { me: "👍", sam: "😂" }, "one each: a new one takes my last one's place");
eq(withReaction({ me: "❤️", sam: "😂" }, "me", null), { sam: "😂" }, "mine taken off, theirs kept");
eq(withReaction({ sam: "😂" }, "me", null), { sam: "😂" }, "taking off one I never put on changes nothing");
const before = { me: "❤️" };
withReaction(before, "me", "👍");
eq(before, { me: "❤️" }, "the reactions it was given are left as they were");

eq(reactionSummary(undefined), { emoji: [], total: 0 }, "no reactions: no pill");
eq(reactionSummary({ a: "❤️" }), { emoji: ["❤️"], total: 1 }, "one reaction");
eq(reactionSummary({ a: "😂", b: "❤️", c: "❤️" }), { emoji: ["❤️", "😂"], total: 3 }, "the most used first, and every reaction counted");
eq(reactionSummary({ a: "❤️", b: "😂", c: "😮", d: "😢", e: "❤️" }).emoji.length, 3, "at most three emoji on the pill");
eq(reactionSummary({ a: "❤️", b: "😂", c: "😮", d: "😢", e: "❤️" }).total, 5, "...with all of them in the count");

eq(reactionsWithout({ me: "❤️", blocked: "😡", sam: "👍" }, new Set(["blocked"])), { me: "❤️", sam: "👍" },
  "someone I've blocked: their reaction gone with their messages");
eq(reactionsWithout(undefined, new Set(["x"])), {}, "no reactions to take any from");

// ── Replies ──
const mine = { id: "m1", mine: true, text: "Squat at 6?", senderId: "me" };
const sams = { id: "m2", mine: false, text: "Yes", senderId: "sam" };
const alexs = { id: "m3", mine: false, text: "Me too", senderId: "alex" };
eq(quoteOf(mine), { id: "m1", mine: true, senderId: "me", text: "Squat at 6?", deleted: false }, "a message as quoted");
eq(quoteOf({ ...mine, text: "", deleted: true }).deleted, true, "a deleted one's quote knows it");

eq(replyLabel(mine, quoteOf(mine), "", ""), "You replied to yourself", "me answering myself");
eq(replyLabel(mine, quoteOf(sams), "", "Sam"), "You replied to Sam", "me answering them");
eq(replyLabel(sams, quoteOf(mine), "Sam", ""), "Sam replied to you", "them answering me");
eq(replyLabel(sams, quoteOf(sams), "Sam", "Sam"), "Sam replied to their own message", "them answering themselves");
eq(replyLabel({ mine: false }, { mine: false }, "Sam", "Sam"), "Sam replied to their own message",
  "a chat with one person: the other side has one author");
eq(replyLabel(alexs, quoteOf(sams), "Alex", "Sam"), "Alex replied to Sam", "in a group, one member answering another");

eq(quoteText({ id: "q", mine: false, text: "Yes" }), "Yes", "a quote says the words answered");
eq(quoteText({ id: "q", mine: false, text: "", deleted: true }), "Message deleted", "...or that they were deleted");
eq(quoteText({ id: "q", mine: false, text: "Rude words", hidden: true }), "Message unavailable",
  "...and never the words of one hidden from me (deleted for me, reported, or from someone I've blocked)");

type Msg = typeof mine & { replyTo?: QuotedMessage | null };
const thread: Msg[] = [
  { ...mine, id: "r1", replyTo: quoteOf(sams) },
  { ...mine, id: "r2", replyTo: quoteOf(alexs) },
  { ...mine, id: "r3" },
];
const marked = withHiddenQuotes(thread, q => q.senderId === "alex");
eq(marked.map(m => m.replyTo?.hidden ?? null), [null, true, null], "only a reply to a hidden message has its quote hidden");
eq(marked[0], thread[0], "...and every other message is the same one, untouched");
eq(thread[1].replyTo?.hidden, undefined, "...and the thread it was given is left as it was");

// ── When it was sent ──
const at = (h: number, m: number, daysAgo = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
eq(clockTime(at(19, 5)), "7:05 PM", "the time of day");
eq(clockTime(at(0, 30)), "12:30 AM", "past midnight");
eq(clockTime("not a date"), "", "a time that doesn't parse says nothing");
eq(sentLabel(at(19, 5)), "7:05 PM", "today: the time alone");
eq(sentLabel(at(19, 5, 1)), "Yesterday at 7:05 PM", "yesterday");
eq(/^[A-Z][a-z]+ \d{1,2}(, \d{4})? at 7:05 PM$/.test(sentLabel(at(19, 5, 9))), true, "before that, the date");

// ── A program sent in a chat (0073) ──
const ppl = { id: "p1", name: "PPL", totalWeeks: 8, trainingDays: 4, cycleDays: 7 } as unknown as SavedProgram;
const card = programAttachment(ppl, "share", "2026-12-02T10:00:00.000Z", "  Your next block  ");
eq(card, { kind: "program", mode: "share", programId: "p1", sentKey: "2026-12-02T10:00:00.000Z", name: "PPL", weeks: 8, days: 4, cycleDays: 7, note: "Your next block" },
  "a program's card: the send it belongs to, what it is, and the note, trimmed");
eq(programAttachment(ppl, "review", "k", "   ").note, undefined, "a note of nothing but spaces is no note");
eq(programMessageBody(card), 'Sent a program: "PPL"\nYour next block', "its words: the line every build and the notification read, then the note");
eq(programMessageBody({ mode: "review", name: "My plan" }), 'Sent "My plan" for review', "a program sent for review says so");
eq(attachmentOf(JSON.parse(JSON.stringify(card))), card, "a card read back from the server is the card sent");
eq([attachmentOf(null), attachmentOf("x"), attachmentOf({ kind: "sticker" }), attachmentOf({ kind: "program", mode: "gift", programId: "p", sentKey: "k", name: "n" })],
  [undefined, undefined, undefined, undefined], "anything else isn't a card: never drawn from a shape it doesn't have");
eq(attachmentOf({ kind: "program", mode: "share", programId: "p", sentKey: "k", name: "n" }),
  { kind: "program", mode: "share", programId: "p", sentKey: "k", name: "n", weeks: 0, days: 0, cycleDays: 7 },
  "a card missing its schedule still draws, without one");
eq(chatProgramKey("me", "p1", "k"), "me|p1|k", "a send's key: who sent it, their program, the send");
eq(declineWords("PPL", "Sam").body, 'Decline "PPL"? Sam will see you didn\'t take it. It comes back if they send an update.',
  "Decline says what the sender will see");

// Who may send what in a chat with one person (user decision, 2026-12-02).
eq(programOptionsWith("pt", { accountType: "gym_user" }), { send: true, review: false }, "a trainer sends their client programs");
eq(programOptionsWith("pt", { accountType: "gym_user", role: "trainer" }), { send: false, review: false },
  "...but not a former trainer turned gym user they haven't filed yet");
eq(programOptionsWith("gym_user", { accountType: "pt" }), { send: false, review: true }, "a client sends their trainer programs for review");
eq(programOptionsWith("gym_user", { accountType: "gym_user" }), { send: false, review: false }, "two gym users: neither coaches the other");
eq(programOptionsWith("pt", { accountType: "pt" }), { send: false, review: true }, "a trainer's own trainer (a trainer not filed yet reads as one)");
eq(programOptionsWith("pt", { accountType: "pt", role: "client" }), { send: true, review: false }, "a trainer filed as my client");
eq(programOptionsWith("pt", { accountType: "pt", role: "both" }), { send: true, review: true }, "a trainer who's both: either");
eq(programOptionsWith("pt", null), { send: false, review: false }, "no connection: nothing");
eq(scheduleLine({ totalWeeks: 8, trainingDays: 5, cycleDays: 9 }), "8 weeks · 5 days in a 9-day cycle", "a cycle that isn't a week says its length");

// ── A photo or video sent in a chat (0074) ──
const ME = "bbbb0000-0000-4000-8000-000000000002";
const THEM = "aaaa0000-0000-4000-8000-000000000001";
eq(chatMediaFolder(ME, { peerId: THEM }), `dm/${THEM}_${ME}/${ME}`, "my folder of a chat with one person: the pair sorted, then me");
eq(chatMediaFolder(THEM, { peerId: ME }), `dm/${THEM}_${ME}/${THEM}`, "...the same conversation whichever of us sends");
eq(chatMediaFolder(ME, { groupId: "g1" }), `group/g1/${ME}`, "my folder of a group's chat");
eq(mediaMessageBody({ kind: "image" }), "Sent a photo", "a photo's words: what every build and the notification read");
eq(mediaMessageBody({ kind: "video", note: "Form check" }), "Sent a video\nForm check", "a video's, with the note under it");
const photo = { kind: "image", path: "dm/a_b/a/1.jpg", width: 1080, height: 1350 };
eq(mediaAttachmentOf(photo), photo, "a photo read back from the server is the photo sent");
eq(attachmentOf(photo), photo, "...as any attachment is read");
const clip = { kind: "video", path: "group/g/a/2.mp4", thumb: "group/g/a/2_frame.jpg", width: 720, height: 1280, durationMs: 42_000, note: "Rep 3" };
eq(mediaAttachmentOf(clip), clip, "a video, its first frame, length and note");
eq([mediaAttachmentOf({ kind: "video", path: "x.mp4", width: 1, height: 1 }), mediaAttachmentOf({ kind: "image", path: "", width: 1, height: 1 }),
  mediaAttachmentOf({ kind: "gif", path: "x" })], [undefined, undefined, undefined],
"a video without its first frame, a photo without a file, anything else: none of them drawn");
eq(mediaAttachmentOf({ kind: "image", path: "p.jpg", width: "big", height: -3 }), { kind: "image", path: "p.jpg", width: 0, height: 0 },
  "sizes that aren't sizes read as unknown");
eq(fitMedia(1080, 1350, 240, 320), { width: 240, height: 300 }, "a tall photo fits the width");
eq(fitMedia(1920, 1080, 240, 320), { width: 240, height: 135 }, "a wide one too");
eq(fitMedia(720, 4000, 240, 320), { width: 58, height: 320 }, "a very tall one fits the height");
eq(fitMedia(0, 0, 240, 320), { width: 240, height: 240 }, "one that doesn't say its size: a square");
eq([durationLabel(42_000), durationLabel(65_400), durationLabel(0)], ["0:42", "1:05", "0:00"], "a video's length on its frame");
eq(reportTextOf({ text: "Sent a photo", attachment: { kind: "image", path: "dm/a_b/a/1.jpg", width: 1, height: 1 } }),
  "Sent a photo\n[photo: chat-media/dm/a_b/a/1.jpg]", "a report keeps where a reported photo is");
eq(reportTextOf({ text: "hi" }), "hi", "...and a message's words alone when that's all it is");

// ── Voice messages (0076) ──
{
  const note = { kind: "voice", path: "dm/a_b/a/1.m4a", durationMs: 12_400 };
  eq(voiceAttachmentOf(note), note, "voice: read back from the server as sent");
  eq(attachmentOf(note), note, "voice: ...as any attachment is read");
  eq([voiceAttachmentOf({ kind: "voice", path: "" }), voiceAttachmentOf({ kind: "audio", path: "x.m4a" }), voiceAttachmentOf(null)],
    [undefined, undefined, undefined], "voice: one without a file, or of a kind the app doesn't send, isn't drawn");
  eq(voiceAttachmentOf({ kind: "voice", path: "x.m4a", durationMs: "long" }), { kind: "voice", path: "x.m4a", durationMs: 0 },
    "voice: a length that isn't one reads as unknown");
  eq([isPictureAttachment(note as never), isPictureAttachment(photo as never), isPictureAttachment(undefined)], [false, true, false],
    "voice: never drawn as a picture or opened full screen");
  eq(reportTextOf({ text: VOICE_MESSAGE_BODY, attachment: note as never }), "Sent a voice message\n[voice message: chat-media/dm/a_b/a/1.m4a]",
    "voice: a report keeps where a reported voice message is");
  eq(VOICE_MAX_SECONDS, 60, "voice: a minute at most (user pick)");
}

// ── "Seen" in a chat with one person (0075) ──
{
  const at = (s: number) => `2026-12-03T10:00:${String(s).padStart(2, "0")}.000Z`;
  const mineLast = [
    { id: "m3", mine: true, sentAtISO: at(30) },
    { id: "m2", mine: false, sentAtISO: at(20) },
  ];
  eq(seenMessageId(mineLast, at(30)), "m3", "Seen: under my last message once they've read up to it");
  eq(seenMessageId(mineLast, at(45)), "m3", "...or past it");
  eq(seenMessageId(mineLast, at(29)), null, "...not before they have");
  eq(seenMessageId(mineLast, null), null, "...nor when they never have");
  eq(seenMessageId([{ id: "m4", mine: false, sentAtISO: at(40) }, ...mineLast], at(50)), null,
    "...never when the last message is theirs: their reply says they saw it");
  eq(seenMessageId([{ ...mineLast[0], deleted: true }, mineLast[1]], at(50)), null, "...nor under a message I deleted");
  eq(seenMessageId([{ ...mineLast[0], deletedForMe: true }, mineLast[1]], at(50)), null, "...nor one I deleted for me");
  eq(seenMessageId([{ ...mineLast[0], sending: true }, mineLast[1]], at(50)), null, "...nor one still on its way");
  eq(seenMessageId([], at(50)), null, "...nor in an empty thread");
  eq(seenMessageId([{ id: "m5", mine: true, sentAtISO: "2026-12-03T10:03:21.123456+00:00" }], "2026-12-03T10:03:21.123456+00:00"), "m5",
    "...a read stamped with the message's own server time (microseconds) reaches it");
}

// ── Delete for you, ticked and undone (0078; user request, 2026-12-06) ──
{
  eq([
    canDeleteForMe({ mine: false }),
    canDeleteForMe({ mine: false, deleted: true }),
    canDeleteForMe({ mine: false, deletedForMe: true }),
    canDeleteForMe({ mine: false, sending: true }),
  ], [true, false, false, false],
  "delete for you: someone else's message can be ticked, but not one deleted for everyone, already deleted for me, or still sending");
  eq(canDeleteForMe({ mine: true }), false,
    "delete for you: never my own message (it would still be there for everyone else; mine have Delete for everyone)");

  type M = { id: string; mine: boolean; text: string; senderId?: string; deletedForMe?: boolean; replyTo?: QuotedMessage | null };
  const a: M = { id: "a", mine: false, text: "Squat at 6?", senderId: "sam" };
  const b: M = { id: "b", mine: true, text: "Yes", replyTo: { ...quoteOf(a) } };
  const c: M = { id: "c", mine: false, text: "Great", senderId: "sam" };
  const thread: M[] = [c, b, a];
  const gone = new Set(["a"]);
  const deleted = withHiddenQuotes(markDeletedForMe(thread, gone), q => gone.has(q.id));
  eq(deleted.map(m => !!m.deletedForMe), [false, false, true], "delete for you: the one deleted is marked, kept in its place");
  eq(deleted[2].text, "Squat at 6?", "...its words kept with it, for Undo to show at once (never drawn)");
  eq(quoteText(deleted[1].replyTo!), "Message unavailable", "...and a reply to it says it's unavailable, never its words");
  eq(deleted[0], c, "...every other message the same one, untouched");
  eq(thread[2].deletedForMe, undefined, "...and the thread it was given is left as it was");

  const back = withQuotesShown(unmarkDeletedForMe(deleted, gone), gone);
  eq(back.map(m => !!m.deletedForMe), [false, false, false], "undo: it's back as sent");
  eq(quoteText(back[1].replyTo!), "Squat at 6?", "undo: ...and a reply's quote has its words again");
  const blockedQuote: M[] = [{ id: "d", mine: true, text: "Hm", replyTo: { id: "x", mine: false, text: "Rude", hidden: true } }];
  eq(withQuotesShown(blockedQuote, gone), blockedQuote, "undo: a quote hidden for anything else (a report, a block) stays hidden");

  eq(deleteForMeQuestion(1, "Sam"), {
    title: "Delete message?",
    body: "This message will be deleted from all of your devices, but Sam can still see it.",
    confirm: "Delete for you (1)",
  }, "delete for you: the question for one message (Instagram's words), naming who still sees it");
  eq(deleteForMeQuestion(3, "everyone else in the group"), {
    title: "Delete messages?",
    body: "Messages will be deleted from all of your devices, but everyone else in the group can still see them.",
    confirm: "Delete for you (3)",
  }, "delete for you: ...for several, in a group, the count on its button");
  eq([deletedForMeLine(1), deletedForMeLine(4)], ["1 message deleted for you.", "4 messages deleted for you."],
    "delete for you: the banner says how many");
  for (const s of [deleteForMeQuestion(2, "Sam").body, deletedForMeLine(2)]) {
    eq(s.includes("—"), false, `delete for you: no em dash in "${s}"`);
  }

  // How this phone's lists and the server's come together.
  const isCloud = (id: string) => id.startsWith("u-");
  const server: ServerHide[] = [
    { id: "u-reported", kind: "hidden" },
    { id: "u-deleted-elsewhere", kind: "deleted" },
    { id: "u-undone-elsewhere", kind: "undone" },
    { id: "u-mine", kind: "deleted" },
  ];
  const local = {
    hidden: ["u-reported", "u-reported-offline", "mock-reported"],
    deletedForMe: ["u-mine", "u-undone-elsewhere", "u-gone", "mock-deleted"],
  };
  eq(hidesToSend(local.hidden, server, isCloud), ["u-reported-offline"],
    "sync: a report hidden here while offline goes up; nothing the server has hidden, nor a mock contact's");
  eq(hidesToSend(["u-deleted-elsewhere"], server, isCloud), ["u-deleted-elsewhere"],
    "sync: ...and one reported here that the server has only as deleted (a report always hides)");
  const merged = mergeHides(local, server, new Set(["u-reported-offline"]), isCloud);
  eq(merged.hidden, ["u-reported", "u-reported-offline", "mock-reported"], "sync: hidden: the server's, the report it just took, a mock contact's");
  eq(merged.deletedForMe, ["mock-deleted", "u-deleted-elsewhere", "u-mine"],
    "sync: deleted for me: as the server has them (deleted on another phone comes here; undone there, or gone, goes), a mock contact's kept");
  eq(mergeHides(local, server, new Set(), isCloud).hidden, ["u-reported", "mock-reported"],
    "sync: a report the server wouldn't take (a message since removed) is let go");
  eq(mergeHides({ hidden: ["u-x"], deletedForMe: [] }, [{ id: "u-x", kind: "deleted" }], new Set(["u-x"]), isCloud),
    { hidden: ["u-x"], deletedForMe: [] }, "sync: one hidden is never also deleted for me (no Undo on a report)");
  eq(mergeHides({ hidden: [], deletedForMe: [] }, [], new Set(), isCloud), { hidden: [], deletedForMe: [] }, "sync: nothing anywhere: nothing");
  eq([listChanged(["a", "b"], ["a", "b"]), listChanged(["a", "b"], ["b", "a"]), listChanged(["a"], ["a", "b"])], [false, true, true],
    "sync: a list is written back only when it changed");
}

// ── A message on its way (user request, 2026-12-10: a text one flies in from
// the box; it used to show only once the server had it) ──
{
  const now = new Date("2026-12-10T10:00:00.000Z");
  eq(sendingTextMessage("local_1", "Squat at 6?", null, now),
    { id: "local_1", localId: "local_1", mine: true, text: "Squat at 6?", sentAtISO: "2026-12-10T10:00:00.000Z", sending: true },
    "sending: a text message shows at once, mine and on its way, under the thread's id for it");
  const asked = quoteOf({ id: "u0", mine: false, text: "Gym?", senderId: "sam" });
  eq(sendingTextMessage("local_1", "Yes", asked, now).replyTo, asked, "sending: ...a reply with the message it answers");

  type S = { id: string; text: string; sending?: boolean; localId?: string };
  const rowOf = (m: S) => m.localId ?? m.id; // ChatThreadView's row key
  const older: S = { id: "u0", text: "Gym?" };
  const flying: S = { id: "local_1", localId: "local_1", text: "Yes", sending: true };
  const sent: S = { id: "u1", text: "Yes" };

  const landed = withTextSent([flying, older], "local_1", sent);
  eq(landed, [{ ...sent, localId: "local_1" }, older], "sent: the message as the server has it, in the sending one's place");
  eq(rowOf(landed[0]), rowOf(flying), "sent: ...in the row it flew into, so the thread doesn't remake the row as it lands");
  const refreshed = withTextSent([flying, sent, older], "local_1", sent);
  eq(refreshed.map(m => m.id), ["u1", "u0"], "sent: a refresh brought it in first: one copy, never two");
  eq(rowOf(refreshed[0]), "local_1", "sent: ...still in the row it flew into");
  eq(withTextSent([older], "local_1", sent).map(m => m.id), ["u1", "u0"], "sent: a refresh dropped the sending one: it's back, sent");
  const given = [flying, older];
  withTextSent(given, "local_1", sent);
  eq(given, [flying, older], "sent: the thread it was given is left as it was");

  const photoUp: S = { id: "sending_p", text: "Sent a photo", sending: true };
  eq(withSent([photoUp, older], "sending_p", { id: "u2", text: "Sent a photo" }).map(m => m.id), ["u2", "u0"],
    "a photo sent: in the uploading one's place");
  eq(withSent([photoUp, { id: "u2", text: "Sent a photo" }, older], "sending_p", { id: "u2", text: "Sent a photo" }).map(m => m.id), ["u2", "u0"],
    "a photo sent: ...one copy when a refresh brought it in first");

  const next: S = { id: "local_2", localId: "local_2", text: "See you there", sending: true };
  const shown = [next, { ...sent, localId: "local_1" }, older];
  const fresh: S[] = [{ id: "u1", text: "Yes" }, { id: "u0", text: "Gym?" }];
  const kept = keepSending(shown, fresh);
  eq(kept.map(m => m.id), ["local_2", "u1", "u0"], "a refresh: what's still on its way stays on top (the server hasn't got it)");
  eq(kept.map(rowOf), ["local_2", "local_1", "u0"], "a refresh: ...and a message sent from here stays in the row it flew into");
  const plain = [{ id: "u1", text: "Yes" }];
  eq(keepSending([{ id: "u1", text: "Yes" }], plain) === plain, true, "a refresh: nothing sent from here: the thread read, as it is");
}

// ── Uploads never open expo-file-system's background session ──
// (user report, 2026-12-03, build 68 on iOS 27: Send on a photo, or on a
// program carrying a custom exercise's photo, closed the app. The legacy
// module makes that session off the main thread through a main-actor API,
// and the Swift runtime stops the app for it: lib/exerciseMedia.ts uploadFile.)
/* eslint-disable @typescript-eslint/no-require-imports -- Node built-ins, no @types/node (see ./harness/db.ts) */
const fs = require("node:fs") as {
  readdirSync(dir: string, opts: { withFileTypes: true }): { name: string; isDirectory(): boolean }[];
  readFileSync(file: string, enc: "utf8"): string;
};
const nodePath = require("node:path") as { join(...parts: string[]): string };
/* eslint-enable @typescript-eslint/no-require-imports */
declare const __dirname: string;
const ROOT = nodePath.join(__dirname, "..");
function sourcesIn(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = nodePath.join(dir, e.name);
    if (e.isDirectory()) return sourcesIn(full);
    return /\.tsx?$/.test(e.name) ? [full] : [];
  });
}
const NETWORK_CALL = /FileSystem\.(uploadAsync|downloadAsync|createUploadTask|createDownloadResumable)\(/g;
let networkCalls = 0;
for (const dir of ["app", "components", "contexts", "hooks", "lib", "utils"]) {
  for (const file of sourcesIn(nodePath.join(ROOT, dir))) {
    const source = fs.readFileSync(file, "utf8");
    for (const m of source.matchAll(NETWORK_CALL)) {
      networkCalls++;
      // The call's options: up to its closing "});".
      const call = source.slice(m.index, source.indexOf("});", m.index));
      eq(call.includes("FileSystemSessionType.FOREGROUND"), true,
        `${file.slice(ROOT.length + 1)}: FileSystem.${m[1]} asks for the foreground session`);
    }
  }
}
eq(networkCalls >= 2, true, "the check found the app's uploads (a chat's photo, a custom exercise's media)");

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
