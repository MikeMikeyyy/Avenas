// utils/chatMessages.ts
//
// What holding a chat message works with (0072), worked out one way for a
// chat with one person and a group's: the reactions on it, a reply's quote
// and the words over it, and when it was sent; Delete for you's ticking, its
// words and its Undo (0078); and, in a chat with one person, which message
// "Seen" goes under. Pure, no React.

import { relativeDayLabel } from "./dates";
import type { QuotedMessage } from "../constants/chat";

/** What these work from: a ChatMessage or a GroupMessage. */
type MessageLike = {
  id: string;
  mine: boolean;
  text: string;
  deleted?: boolean;
  deletedForMe?: boolean;
  senderId?: string;
  reactions?: Record<string, string>;
  replyTo?: QuotedMessage | null;
};

/** A message as a reply quotes it. */
export function quoteOf(m: MessageLike): QuotedMessage {
  return { id: m.id, mine: m.mine, senderId: m.senderId, text: m.deleted ? "" : m.text, deleted: !!m.deleted };
}

/** Its reactions with `userId`'s set to `emoji`, or taken off (null). One each:
 *  a new one takes the last one's place, as the server keeps them. */
export function withReaction(
  reactions: Record<string, string> | undefined,
  userId: string,
  emoji: string | null,
): Record<string, string> {
  const next = { ...(reactions ?? {}) };
  if (emoji) next[userId] = emoji;
  else delete next[userId];
  return next;
}

/** Its reactions without those from `hidden` people (whoever I've blocked:
 *  their messages are gone from the thread, and so are their reactions). */
export function reactionsWithout(
  reactions: Record<string, string> | undefined,
  hidden: ReadonlySet<string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [uid, emoji] of Object.entries(reactions ?? {})) if (!hidden.has(uid)) out[uid] = emoji;
  return out;
}

/** What the pill under a bubble shows: its emoji, the most used first and at
 *  most three, and how many reactions there are in all. */
export function reactionSummary(reactions: Record<string, string> | undefined): { emoji: string[]; total: number } {
  const counts = new Map<string, number>();
  for (const e of Object.values(reactions ?? {})) counts.set(e, (counts.get(e) ?? 0) + 1);
  const emoji = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e]) => e);
  return { emoji, total: Object.keys(reactions ?? {}).length };
}

/** Each message with its reply's quote marked hidden where `isHidden` says
 *  (a message deleted for me, reported, or from someone I've blocked): the
 *  quote then says it's unavailable, never its words. */
export function withHiddenQuotes<T extends MessageLike>(messages: T[], isHidden: (q: QuotedMessage) => boolean): T[] {
  return messages.map(m => (m.replyTo && !m.replyTo.hidden && isHidden(m.replyTo)
    ? { ...m, replyTo: { ...m.replyTo, hidden: true } }
    : m));
}

// ── Delete for you (0078; user request, 2026-12-06, after Instagram's) ──

/** Whether a message can be deleted for me (held, or ticked): someone else's,
 *  still there to see. Never my own (user decision, 2026-12-06: deleted for
 *  me, it would still be there for everyone else; mine have Delete for
 *  everyone), nor one deleted for everyone, already deleted for me, or still
 *  sending. */
export function canDeleteForMe(m: { mine: boolean; deleted?: boolean; deletedForMe?: boolean; sending?: boolean }): boolean {
  return !m.mine && !m.deleted && !m.deletedForMe && !m.sending;
}

/** These messages marked deleted for me, each kept in its place (with its
 *  words, for Undo), and every other the same one. */
export function markDeletedForMe<T extends MessageLike>(messages: T[], ids: ReadonlySet<string>): T[] {
  return messages.map(m => (ids.has(m.id) && !m.deletedForMe ? { ...m, deletedForMe: true } : m));
}

/** ...and back, after Undo. */
export function unmarkDeletedForMe<T extends MessageLike>(messages: T[], ids: ReadonlySet<string>): T[] {
  return messages.map(m => (ids.has(m.id) && m.deletedForMe ? { ...m, deletedForMe: false } : m));
}

/** Each reply's quote of one of these shown again, its words back, after
 *  Undo (a message deleted for me is quoted as unavailable: withHiddenQuotes). */
export function withQuotesShown<T extends MessageLike>(messages: T[], ids: ReadonlySet<string>): T[] {
  return messages.map(m => (m.replyTo?.hidden && ids.has(m.replyTo.id)
    ? { ...m, replyTo: { ...m.replyTo, hidden: false } }
    : m));
}

/** What Delete for you asks before it deletes `count` messages (Instagram's
 *  words, user request, 2026-12-06), `others` being who still sees them: the
 *  person, or everyone else in a group. */
export function deleteForMeQuestion(count: number, others: string): { title: string; body: string; confirm: string } {
  const one = count === 1;
  return {
    title: one ? "Delete message?" : "Delete messages?",
    body: one
      ? `This message will be deleted from all of your devices, but ${others} can still see it.`
      : `Messages will be deleted from all of your devices, but ${others} can still see them.`,
    confirm: `Delete for you (${count})`,
  };
}

/** The banner once they're deleted: "1 message deleted for you." */
export function deletedForMeLine(count: number): string {
  return `${count} ${count === 1 ? "message" : "messages"} deleted for you.`;
}

/** The line over a reply: who answered whom. `replierName` is whoever sent the
 *  reply, `quotedName` whoever wrote what it answers (both only read when
 *  they aren't me). */
export function replyLabel(
  reply: { mine: boolean; senderId?: string },
  quote: { mine: boolean; senderId?: string },
  replierName: string,
  quotedName: string,
): string {
  if (reply.mine) return quote.mine ? "You replied to yourself" : `You replied to ${quotedName}`;
  if (quote.mine) return `${replierName} replied to you`;
  // A chat with one person has one other author; a group's names each.
  const sameAuthor = !reply.senderId || !quote.senderId || reply.senderId === quote.senderId;
  return sameAuthor ? `${replierName} replied to their own message` : `${replierName} replied to ${quotedName}`;
}

/** What a reply's quote says: the words it answers, or why they aren't there. */
export function quoteText(q: QuotedMessage): string {
  if (q.hidden) return "Message unavailable";
  if (q.deleted) return "Message deleted";
  return q.text;
}

/** A message's time of day, "7:05 PM". "" for a time that doesn't parse. */
export function clockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  let h = d.getHours();
  const m = d.getMinutes();
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${String(m).padStart(2, "0")} ${ampm}`;
}

/** When a message was sent, as its held menu says: the time today,
 *  "Yesterday at 7:05 PM", and the date before that. */
export function sentLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = relativeDayLabel(d);
  return day === "Today" ? clockTime(iso) : `${day} at ${clockTime(iso)}`;
}

/**
 * The message "Seen" goes under in a chat with one person (0075; user request,
 * 2026-12-03, never a group's chat): the thread's newest message, when it's
 * mine and they've read up to it (`peerReadISO`, their read stamp of our
 * thread). Nothing when the newest is theirs (their reply says they saw it),
 * deleted (for everyone, or for me), still on its way, or not read yet.
 * Newest first, as the thread holds them.
 */
export function seenMessageId(
  messages: readonly { id: string; mine: boolean; sentAtISO: string; deleted?: boolean; deletedForMe?: boolean; sending?: boolean }[],
  peerReadISO: string | null | undefined,
): string | null {
  const last = messages[0];
  if (!last || !last.mine || last.deleted || last.deletedForMe || last.sending || !peerReadISO) return null;
  const read = new Date(peerReadISO).getTime();
  const sent = new Date(last.sentAtISO).getTime();
  if (!Number.isFinite(read) || !Number.isFinite(sent)) return null;
  return read >= sent ? last.id : null;
}
