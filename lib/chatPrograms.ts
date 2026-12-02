// Sending a program in a chat (migration 0073): the send and its message in
// one call to send_program_message, so nobody gets the program without its
// message or the message without its program, and the one notification is the
// message's. RN-only (imports the Supabase client).
//
// lib/chat.ts and lib/groups.ts map what comes back into their own messages;
// utils/chatProgramSend.ts builds what goes (the send's rows, as every other
// send builds them, and the card).

import { supabase } from "./supabase";
import type { NewShareRow } from "./shares";
import type { ProgramAttachment } from "../constants/chat";
import { programMessageBody } from "../utils/chatPrograms";

/** Send `rows` with their message to one person or one group. Returns the
 *  message row as stored (the caller maps it) and the send's row ids. Throws
 *  when it didn't happen: then neither did any of it. */
export async function sendProgramMessage(
  to: { peerId: string } | { groupId: string },
  rows: NewShareRow[],
  attachment: ProgramAttachment,
): Promise<{ message: unknown; shareIds: string[] }> {
  const { data, error } = await supabase.rpc("send_program_message", {
    p_peer: "peerId" in to ? to.peerId : null,
    p_group: "groupId" in to ? to.groupId : null,
    p_shares: rows.map(r => ({
      recipient_id: r.recipientId,
      kind: r.kind,
      sender_program_id: r.senderProgramId,
      program_name: r.programName,
      snapshot: r.snapshot,
      sent_key: r.sentKey,
    })),
    p_body: programMessageBody(attachment),
    p_attachment: attachment,
  });
  if (error) throw new Error(`send program: ${error.message}`);
  const out = data as { message?: unknown; shares?: { id: string }[] } | null;
  if (!out?.message) throw new Error("send program: the server didn't say what it saved.");
  return { message: out.message, shareIds: (out.shares ?? []).map(s => s.id) };
}
