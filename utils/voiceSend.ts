// utils/voiceSend.ts
//
// Sending a voice message (user request and picks, 2026-12-03; migration
// 0076): its recording uploaded to my folder of the conversation (as a
// photo's, utils/chatMediaSend.ts), then the message carrying it. A message
// that doesn't land takes its file back out, so nothing's left in the bucket
// that no message shows. To one person, to a group, or from New message to
// several people, one in each of their conversations (a file a message carries
// must be in its own conversation's folder, 0074).

import { getMyUid, sendCloudMessage } from "../lib/chat";
import { sendGroupMessage } from "../lib/groups";
import { removeChatFiles, uploadChatFile } from "../lib/chatMedia";
import type { RecordedVoice } from "../lib/voiceAudio";
import { chatMediaFolder, VOICE_MESSAGE_BODY } from "./chatMedia";
import type { ChatMessage, QuotedMessage, VoiceAttachment } from "../constants/chat";
import type { GroupMember, GroupMessage } from "../constants/groups";

/** AAC in an MPEG-4 box: what the bucket takes for it (0076). */
const VOICE_CONTENT_TYPE = "audio/mp4";

/** Upload the recording to my folder of the conversation, and the attachment
 *  that carries it. Throws when it didn't go. */
async function upload(uid: string, to: { peerId: string } | { groupId: string }, voice: RecordedVoice): Promise<VoiceAttachment> {
  const path = `${chatMediaFolder(uid, to)}/${Date.now()}_${Math.floor(Math.random() * 1e6)}.m4a`;
  await uploadChatFile(path, voice.uri, VOICE_CONTENT_TYPE);
  return { kind: "voice", path, durationMs: Math.round(voice.durationMs) };
}

/** The message that shows while it uploads, played from this phone. */
export function sendingVoiceMessage(voice: RecordedVoice, replyTo?: QuotedMessage | null): ChatMessage {
  return {
    id: `local_${Date.now()}`,
    mine: true,
    text: VOICE_MESSAGE_BODY,
    sentAtISO: new Date().toISOString(),
    sending: true,
    ...(replyTo ? { replyTo } : {}),
    attachment: { kind: "voice", path: "", durationMs: Math.round(voice.durationMs), local: { uri: voice.uri } },
  };
}

/** Send it to the person in this chat, answering `replyTo` if there is one.
 *  Returns its message for the thread. Throws when it didn't go, and then
 *  nothing of it is left behind. */
export async function sendVoiceToPerson(peerId: string, voice: RecordedVoice, replyTo?: QuotedMessage | null): Promise<ChatMessage> {
  const uid = await getMyUid();
  if (!uid) throw new Error("Sign in to send voice messages.");
  const attachment = await upload(uid, { peerId }, voice);
  try {
    const msg = await sendCloudMessage(uid, peerId, VOICE_MESSAGE_BODY, replyTo?.id, attachment);
    return replyTo ? { ...msg, replyTo } : msg;
  } catch (e) {
    void removeChatFiles([attachment.path]).catch(() => {});
    throw e;
  }
}

/** Send it to the group's chat, answering `replyTo` if there is one. Returns
 *  its message for the thread. Throws when it didn't go, and then nothing of
 *  it is left behind. */
export async function sendVoiceToGroup(
  groupId: string, members: GroupMember[], voice: RecordedVoice, replyTo?: QuotedMessage | null,
): Promise<GroupMessage> {
  const uid = await getMyUid();
  if (!uid) throw new Error("Sign in to send voice messages.");
  const attachment = await upload(uid, { groupId }, voice);
  try {
    return await sendGroupMessage(uid, groupId, VOICE_MESSAGE_BODY, members, replyTo ?? undefined, attachment);
  } catch (e) {
    void removeChatFiles([attachment.path]).catch(() => {});
    throw e;
  }
}

/** Send it to each of `peerIds` (New message), one at a time, each in their
 *  own conversation. Who it reached and who it didn't; never throws. */
export async function sendVoiceToMany(peerIds: string[], voice: RecordedVoice): Promise<{ sent: string[]; failed: string[] }> {
  const sent: string[] = [];
  const failed: string[] = [];
  for (const id of peerIds) {
    try {
      await sendVoiceToPerson(id, voice);
      sent.push(id);
    } catch (e) {
      if (__DEV__) console.warn("[avenas] send voice to", id, e);
      failed.push(id);
    }
  }
  return { sent, failed };
}
