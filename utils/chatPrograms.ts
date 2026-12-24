// utils/chatPrograms.ts
//
// A program sent in a chat (user request, 2026-12-02; migration 0073): what
// its message carries, what its words say, and who may send which in a chat.
// Pure, no React and no server: the send itself is lib/chatPrograms.ts, the
// state of a card (waiting, added, declined, reviewed) utils/trainerStore.ts
// loadChatPrograms.
//
// Who may send what (user decisions, 2026-12-02):
//   - a chat with one person: their trainer sends them programs to use; they
//     send their trainer programs for review. A trainer filed as both (each
//     coaches the other) may do either; two people neither of whom coaches
//     the other, neither;
//   - a group's chat: its owner and trainers send the group a program, as the
//     group's own page sends one (constants/groups.ts canCoachGroup).

import type { ConnectionRole } from "../lib/connectionRoles";
import type { AccountType } from "../contexts/AccountTypeContext";
import type { MessageAttachment, ProgramAttachment } from "../constants/chat";
import type { SavedProgram } from "../constants/programs";
import { placeConnection } from "./rosterPlace";
import { mediaAttachmentOf, voiceAttachmentOf } from "./chatMedia";

/** The most a note sent with a program may run to: the message's body (the
 *  line before it included) stays inside the server's 4000, and its card
 *  inside the attachment's 4000 bytes, in any script. */
export const PROGRAM_NOTE_MAX = 500;

/** What a program's message carries (0073), for the send `sentKey`. */
export function programAttachment(
  program: SavedProgram,
  mode: ProgramAttachment["mode"],
  sentKey: string,
  note: string,
): ProgramAttachment {
  const said = note.trim();
  return {
    kind: "program",
    mode,
    programId: program.id,
    sentKey,
    name: program.name,
    weeks: program.totalWeeks,
    days: program.trainingDays,
    cycleDays: program.cycleDays,
    ...(said ? { note: said } : {}),
  };
}

/** A program message's words: what a build without cards shows, what its
 *  preview and its one notification say ('Sent a program: "PPL"'), and the
 *  note under it. */
export function programMessageBody(a: Pick<ProgramAttachment, "mode" | "name" | "note">): string {
  const line = a.mode === "review" ? `Sent "${a.name}" for review` : `Sent a program: "${a.name}"`;
  return a.note ? `${line}\n${a.note}` : line;
}

/** A message's attachment as the server holds it: a program (0073), a photo
 *  or video (0074), a voice message (0076), or nothing for one this app can't
 *  draw. Never trusts its shape. */
export function attachmentOf(raw: unknown): MessageAttachment | undefined {
  return programAttachmentOf(raw) ?? mediaAttachmentOf(raw) ?? voiceAttachmentOf(raw);
}

/** A program as the server holds it, or nothing for anything else. */
export function programAttachmentOf(raw: unknown): ProgramAttachment | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const a = raw as Record<string, unknown>;
  if (a.kind !== "program") return undefined;
  if (a.mode !== "share" && a.mode !== "review") return undefined;
  if (typeof a.programId !== "string" || typeof a.sentKey !== "string" || typeof a.name !== "string") return undefined;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return {
    kind: "program",
    mode: a.mode,
    programId: a.programId,
    sentKey: a.sentKey,
    name: a.name,
    weeks: num(a.weeks),
    days: num(a.days),
    cycleDays: num(a.cycleDays) || 7,
    ...(typeof a.note === "string" && a.note.trim() ? { note: a.note } : {}),
  };
}

/** What Decline asks on a program sent to me (a chat's card, View Program,
 *  and the Programs pages' cards: utils/removeShare.ts removeReceivedWords):
 *  the sender sees it turned down. */
export function declineWords(programName: string, sender: string): { title: string; body: string } {
  return {
    title: "Decline Program",
    body: `Decline "${programName}"? ${sender} will see you didn't take it. It comes back if they send an update.`,
  };
}

/** One send, as every list batches it: the sender, their program, the send. */
export function chatProgramKey(senderId: string, programId: string, sentKey: string): string {
  return `${senderId}|${programId}|${sentKey}`;
}

/** What a chat with one person offers under its +: send them a program (I'm
 *  their trainer), send mine for review (they're my trainer), or neither. */
export function programOptionsWith(
  me: AccountType,
  them: { accountType: AccountType; role?: ConnectionRole } | null,
): { send: boolean; review: boolean } {
  if (!them) return { send: false, review: false };
  if (me === "pt") {
    const place = placeConnection(them.accountType, them.role);
    return { send: place.client, review: place.trainer };
  }
  // A gym user's trainers are trainer accounts; another gym user coaches nobody.
  return { send: false, review: them.accountType === "pt" };
}
