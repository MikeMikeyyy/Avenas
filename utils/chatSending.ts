// utils/chatSending.ts
//
// A message on its way in a chat thread (1:1 and group): drawn at once as
// sending, then as the server has it, or gone again if it didn't go (the
// thread then says so). A photo or video (utils/chatMediaSend.ts) and a voice
// message (utils/voiceSend.ts) make their own sending message while they
// upload; a text one is made here, under the id the thread gives it
// (components/trainer/ChatThreadView.tsx), which flies it in from the box to
// its row and keeps that row for it once it's sent (user request, 2026-12-10,
// after Instagram's: the message used to show only once the server had it).
// Pure, no React.

import type { ChatMessage, QuotedMessage } from "../constants/chat";

/** What a message on its way is told apart by. */
type Sendable = { id: string; sending?: boolean; localId?: string };

/** A text message as it shows while it sends: under `localId`, the thread's
 *  own id for it, which its row keeps once it's sent (withTextSent). */
export function sendingTextMessage(
  localId: string,
  text: string,
  replyTo: QuotedMessage | null,
  now: Date = new Date(),
): ChatMessage {
  return {
    id: localId,
    localId,
    mine: true,
    text,
    sentAtISO: now.toISOString(),
    sending: true,
    ...(replyTo ? { replyTo } : {}),
  };
}

/** The thread (newest first) with the message `sent` in place of the one
 *  that showed while it uploaded, once: a refresh may have brought the sent
 *  one in already, or dropped the one sending. */
export function withSent<T extends { id: string }>(thread: T[], sendingId: string, sent: T): T[] {
  const rest = thread.filter(m => m.id !== sendingId);
  return rest.some(m => m.id === sent.id) ? rest : [sent, ...rest];
}

/** withSent for a text message: the one sent keeps the row it was drawn in
 *  (its `localId`), so the thread doesn't remake the row as it lands, even
 *  when a refresh brought it in first. */
export function withTextSent<T extends Sendable>(thread: T[], localId: string, sent: T): T[] {
  const rest = thread.filter(m => m.id !== localId);
  return rest.some(m => m.id === sent.id)
    ? rest.map(m => (m.id === sent.id ? { ...m, localId } : m))
    : [{ ...sent, localId }, ...rest];
}

/** A thread read afresh, keeping what's still on its way on top (it isn't on
 *  the server yet, and a refresh then would otherwise take it away), and each
 *  message sent from here in the row it was first drawn in. */
export function keepSending<T extends Sendable>(shown: T[], fresh: T[]): T[] {
  const sending = shown.filter(m => m.sending);
  const rows = new Map<string, string>();
  for (const m of shown) if (m.localId && !m.sending) rows.set(m.id, m.localId);
  const kept = rows.size === 0 ? fresh : fresh.map(m => {
    const localId = rows.get(m.id);
    return localId ? { ...m, localId } : m;
  });
  return sending.length ? [...sending, ...kept] : kept;
}
