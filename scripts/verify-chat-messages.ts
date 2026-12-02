// scripts/verify-chat-messages.ts
//
// What holding a chat message works with (utils/chatMessages.ts, 0072), the
// same in a chat with one person and a group's: one reaction each, the pill's
// emoji and count, a blocked person's reactions gone, a reply's line and
// quote (a message deleted, or hidden from me, never quoted in its words),
// and when a message was sent as the menu says it.
//
// Run: npx tsx scripts/verify-chat-messages.ts

import {
  clockTime, quoteOf, quoteText, reactionSummary, reactionsWithout, replyLabel, sentLabel, withHiddenQuotes, withReaction,
} from "../utils/chatMessages";
import {
  attachmentOf, chatProgramKey, declineWords, programAttachment, programMessageBody, programOptionsWith,
} from "../utils/chatPrograms";
import { scheduleLine } from "../utils/programSchedule";
import { chatMediaFolder, durationLabel, fitMedia, mediaAttachmentOf, mediaMessageBody, reportTextOf } from "../utils/chatMedia";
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

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
