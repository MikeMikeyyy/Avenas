// utils/chatProgramSend.ts
//
// Sending a program from a chat's + (user request, 2026-12-02; 0073). The
// send is built as every send is: a program to use through
// utils/trainerLists.ts shareEntriesFor (the rule for a send's rows), a
// program for review as the one review request is made
// (utils/reviewRequest.ts); its snapshots made ready to leave the phone as
// every send's are (utils/trainerStore.ts cloudShareRows / cloudReviewRow);
// then lib's one call writes the send and its message together.
//
// Who may send which is the screen's to offer (utils/chatPrograms.ts) and the
// server's to allow, as for every send.

import { shareEntriesFor } from "./trainerLists";
import { cloudReviewRow, cloudShareRows, type SentProgram } from "./trainerStore";
import { programAttachment } from "./chatPrograms";
import { getMyUid, sendCloudProgramMessage } from "../lib/chat";
import { sendGroupProgramMessage } from "../lib/groups";
import type { SavedProgram } from "../constants/programs";
import type { ChatMessage } from "../constants/chat";
import type { GroupMember, GroupMessage } from "../constants/groups";

/**
 * Send `program` to the person in this chat: to use (`share`, I'm their
 * trainer) or for their review (`review`, they're my trainer), with `note`
 * under it. Returns its message for the thread. Throws when it didn't go, and
 * then none of it did.
 */
export async function sendProgramToPerson(
  peerId: string,
  program: SavedProgram,
  mode: "share" | "review",
  note: string,
): Promise<ChatMessage> {
  const uid = await getMyUid();
  if (!uid) throw new Error("Sign in to send programs.");
  const now = Date.now();
  if (mode === "share") {
    const entries = shareEntriesFor(
      program,
      { all: false, groupIds: [], clientIds: [peerId] },
      { clientIds: [peerId], groupMembers: {}, myUid: uid },
      now,
    );
    const rows = await cloudShareRows(entries);
    return sendCloudProgramMessage(uid, peerId, rows, programAttachment(program, "share", entries[0].sentAtISO, note));
  }
  const request: SentProgram = {
    id: `sent_${now}`,
    programId: program.id,
    programName: program.name,
    sentAtISO: new Date(now).toISOString(),
    status: "sent",
    programSnapshot: program,
    recipientId: peerId,
  };
  const row = await cloudReviewRow(request, peerId);
  return sendCloudProgramMessage(uid, peerId, [row], programAttachment(program, "review", request.sentAtISO, note));
}

/**
 * Send `program` to the group, as its own page sends one: to everyone else in
 * it, invites still to be answered too, tagged with the group, so it's on the
 * group's Programs page. Returns its message for the thread. Throws when it
 * didn't go, and then none of it did.
 */
export async function sendProgramToGroup(
  groupId: string,
  members: GroupMember[],
  program: SavedProgram,
  note: string,
): Promise<GroupMessage> {
  const uid = await getMyUid();
  if (!uid) throw new Error("Sign in to send programs.");
  const others = members.filter(m => m.id !== uid).map(m => m.id);
  if (others.length === 0) throw new Error("This group has no other members yet.");
  const entries = shareEntriesFor(
    program,
    { all: false, groupIds: [groupId], clientIds: [] },
    { clientIds: [], groupMembers: { [groupId]: others }, myUid: uid },
    Date.now(),
  );
  const rows = await cloudShareRows(entries);
  return sendGroupProgramMessage(uid, groupId, rows, programAttachment(program, "share", entries[0].sentAtISO, note), members);
}
