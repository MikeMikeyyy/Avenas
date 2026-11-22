// utils/aiChat.ts
//
// The AI chats' pure parts (Insights and the Program Builder,
// components/ai/AiChatScreen.tsx): what the model is sent from one, what's
// kept, how a reply is tidied for the screen, and the builder chat Insights
// hands a program over to. RN-free, so scripts/verify-ai.ts runs it.

import type { ChatMessage } from "../constants/chat";
import { AI_CHAT_KEEP, AI_CHATS_KEEP } from "../constants/ai";
import { CHOICES_MAX, LIMITS, splitChoices, splitHandoff, splitReady, type Turn } from "../supabase/functions/ai/request";

/** One conversation in an account's list of chats. */
export type AiChat = {
  id: string;
  /** Its first question, on one line ("" until there is one). */
  title: string;
  createdAtISO: string;
  /** When it last had a message: the list's order. */
  updatedAtISO: string;
  messages: ChatMessage[];
  /** Program Builder: the interview knows enough to build (its last reply
   *  said so), so Build my program is offered. */
  ready?: boolean;
  /** Program Builder: the program it built, by name, and when. */
  built?: { name: string; atISO: string };
  /** Program Builder: which opening it began with (none: the first time's).
   *  "returning": someone it remembered (utils/aiProfile.ts). "handover":
   *  brought over from Insights, its first message what they asked for there. */
  intro?: "returning" | "handover";
  /** Program Builder: the answers its last reply offers to tap (CHOICES_MARK),
   *  until the next message. */
  choices?: string[];
  /** Insights: its last reply offers to carry on in the Program Builder
   *  (HANDOFF_MARK) with `brief`, until the next message. `chatId` is the
   *  builder chat made from it, opened again rather than made twice. */
  handoff?: { brief: string; chatId?: string };
};

/** Longest a chat's title is kept (the list shows one line of it). */
const TITLE_MAX = 120;

/** A chat's title from its first question: one line, at most TITLE_MAX. */
export function chatTitle(question: string): string {
  return question.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX);
}

export function newChatId(now: number = Date.now()): string {
  return `chat_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** A message of a chat: the person's (`mine`) or the assistant's. */
export function newMessage(mine: boolean, text: string, now: Date = new Date()): ChatMessage {
  return { id: `${now.getTime()}-${Math.random().toString(36).slice(2)}`, mine, text, sentAtISO: now.toISOString() };
}

/** A chat not yet in the list (it joins with its first message). */
export function blankChat(id: string, now: Date = new Date()): AiChat {
  const iso = now.toISOString();
  return { id, title: "", createdAtISO: iso, updatedAtISO: iso, messages: [] };
}

/** `chat` holding `messages` now: titled by its first question if it isn't
 *  yet, its last AI_CHAT_KEEP messages kept, and moved to the top. */
export function withMessages(chat: AiChat, messages: readonly ChatMessage[], now: Date = new Date()): AiChat {
  const firstQuestion = messages.find(m => m.mine)?.text ?? "";
  return {
    ...chat,
    title: chat.title || chatTitle(firstQuestion),
    updatedAtISO: now.toISOString(),
    messages: keptThread(messages),
  };
}

/** The list with `chat` in it (in place of the one with its id): newest
 *  first, empty chats left out, no more than AI_CHATS_KEEP. */
export function putChat(chats: readonly AiChat[], chat: AiChat): AiChat[] {
  return [chat, ...chats.filter(c => c.id !== chat.id)]
    .filter(c => c.messages.length > 0)
    .sort((a, b) => b.updatedAtISO.localeCompare(a.updatedAtISO))
    .slice(0, AI_CHATS_KEEP);
}

/** The list without the chat `id`. */
export function dropChat(chats: readonly AiChat[], id: string): AiChat[] {
  return chats.filter(c => c.id !== id);
}

const isMessage = (m: unknown): m is ChatMessage =>
  !!m && typeof m === "object" && typeof (m as ChatMessage).text === "string" && typeof (m as ChatMessage).mine === "boolean";

/** What's stored for an account as a list of chats, keeping only what reads
 *  as one, newest first. */
export function chatsFrom(stored: unknown): AiChat[] {
  if (!Array.isArray(stored)) return [];
  return stored
    .filter((c): c is AiChat =>
      !!c && typeof c === "object" &&
      typeof (c as AiChat).id === "string" && typeof (c as AiChat).updatedAtISO === "string" &&
      Array.isArray((c as AiChat).messages))
    .map(c => ({
      ...c,
      title: typeof c.title === "string" ? c.title : "",
      createdAtISO: typeof c.createdAtISO === "string" ? c.createdAtISO : c.updatedAtISO,
      messages: c.messages.filter(isMessage),
      intro: c.intro === "returning" || c.intro === "handover" ? c.intro : undefined,
      choices: Array.isArray(c.choices)
        ? c.choices.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, CHOICES_MAX)
        : undefined,
      handoff: c.handoff && typeof c.handoff === "object" && typeof c.handoff.brief === "string"
        ? { brief: c.handoff.brief, ...(typeof c.handoff.chatId === "string" ? { chatId: c.handoff.chatId } : {}) }
        : undefined,
    }))
    .filter(c => c.messages.length > 0)
    .sort((a, b) => b.updatedAtISO.localeCompare(a.updatedAtISO))
    .slice(0, AI_CHATS_KEEP);
}

/** The one conversation kept before chats were a list, as a chat, dated by
 *  its own messages (null when there's nothing in it). */
export function chatFromOldThread(stored: unknown, now: Date = new Date()): AiChat | null {
  const messages = Array.isArray(stored) ? stored.filter(isMessage) : [];
  if (!messages.length) return null;
  // A message's own time, or now when it has none that reads as one.
  const at = (iso: string | undefined) => {
    const d = iso ? new Date(iso) : null;
    return d && !Number.isNaN(d.getTime()) ? d : now;
  };
  const first = at(messages[0].sentAtISO);
  const last = at(messages[messages.length - 1].sentAtISO);
  return withMessages({ ...blankChat(newChatId(now.getTime()), first) }, messages, last);
}

/** The conversation as the model is sent it: the last LIMITS.turns messages,
 *  the person's as `user`. (The greeting the screen opens with is the app's,
 *  not the model's; the server drops anything before the first question.) */
export function turnsFor(messages: readonly ChatMessage[]): Turn[] {
  return messages
    .slice(-LIMITS.turns)
    .map(m => ({ role: m.mine ? "user" as const : "assistant" as const, text: m.text }));
}

/** What's said when a reply was nothing but its mark. */
const ONLY_CHOICES = "Which would you like?";
const ONLY_HANDOFF = "The Program Builder can build that and put it straight into the app. Tap Continue in Program Builder and I'll pass on what you've told me.";

/** A Program Builder reply (tidied, cleanReply) as it's kept: its words, and
 *  what it leaves the chat offering, Build my program (READY_MARK) or answers
 *  to tap (CHOICES_MARK), never both. */
export function builderReply(text: string): { text: string; patch: Pick<AiChat, "ready" | "choices"> } {
  const { text: said, ready } = splitReady(text);
  const { text: words, choices } = splitChoices(said);
  const offered = !ready && choices.length ? choices : undefined;
  return { text: words || (offered ? ONLY_CHOICES : ""), patch: { ready, choices: offered } };
}

/** An Insights reply (tidied, cleanReply) to `thread` as it's kept: its words,
 *  and the hand-over to the Program Builder it offers, if any (HANDOFF_MARK). */
export function insightsReply(text: string, thread: readonly ChatMessage[]): { text: string; patch: Pick<AiChat, "handoff"> } {
  const { text: words, brief } = splitHandoff(text);
  if (brief === null) return { text: words, patch: { handoff: undefined } };
  return { text: words || ONLY_HANDOFF, patch: { handoff: { brief: handoverText(brief, thread) } } };
}

/** What a hand-over opens the Program Builder with: the brief Insights wrote
 *  (request.ts splitHandoff), or the person's own last question when it wrote
 *  none. Never longer than a message they may write. */
export function handoverText(brief: string, thread: readonly ChatMessage[]): string {
  const asked = [...thread].reverse().find(m => m.mine)?.text ?? "";
  return (brief.trim() || asked.trim()).slice(0, LIMITS.userChars);
}

/** The Program Builder chat a hand-over from Insights opens (user ask,
 *  2026-11-22): what they asked for as its first message, theirs, waiting for
 *  the builder's answer. */
export function handedOverChat(text: string, now: Date = new Date()): AiChat {
  const chat: AiChat = { ...blankChat(newChatId(now.getTime()), now), intro: "handover" };
  return withMessages(chat, [newMessage(true, text, now)], now);
}

/** What's kept of a conversation on the phone: its last AI_CHAT_KEEP messages. */
export function keptThread(messages: readonly ChatMessage[]): ChatMessage[] {
  return messages.slice(-AI_CHAT_KEEP);
}

/**
 * A reply made fit for plain text. The model is asked for plain text, but in
 * case markdown slips through: bold and heading marks go, "- " and "* " list
 * items become "• ", and an em dash becomes a comma (the app's copy never
 * has one). An en dash, as in "6–8 reps", stays.
 */
export function cleanReply(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/\s*—\s*/g, ", ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
