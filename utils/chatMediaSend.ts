// utils/chatMediaSend.ts
//
// Sending a photo or video from a chat's + (user request, 2026-12-02; 0074):
// picked from the library (lib/photoPicker.ts, the one way the app opens it),
// held to the limits a custom exercise's demo has (60 seconds, 50 MB) before
// anything is copied or sent, made ready (lib/chatMediaReady.ts), and only
// sent on Send (user decision: Instagram's way, never on the pick itself).
// Sending uploads its files to my folder of the conversation, then posts the
// message carrying them; a message that doesn't land takes its files back
// out, so nothing's left in the bucket that no message shows.

import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";

import { pickFromLibrary } from "../lib/photoPicker";
import { fileBytes, removeChatFiles, uploadChatFile, type ReadyMedia } from "../lib/chatMedia";
import { readyPhoto, readyVideo } from "../lib/chatMediaReady";
import { getMyUid, sendCloudMessage } from "../lib/chat";
import { sendGroupMessage } from "../lib/groups";
import { alertMessage } from "./errors";
import {
  CHAT_MEDIA_MAX_BYTES, CHAT_VIDEO_MAX_SECONDS, chatMediaFolder, mediaMessageBody,
} from "./chatMedia";
import type { ChatMessage, MediaAttachment } from "../constants/chat";
import type { GroupMember, GroupMessage } from "../constants/groups";

/**
 * Pick a photo or video from the library and make it ready to look at and
 * send. Null when nothing was picked, or what was is over a limit (said so).
 */
export async function pickChatMedia(): Promise<ReadyMedia | null> {
  let asset: ImagePicker.ImagePickerAsset | null;
  try {
    asset = await pickFromLibrary({
      mediaTypes: ["images", "videos"],
      // A 4K clip re-encoded down on pick, as a demo video's.
      videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
      // HEIC and HEVC come as JPEG and H.264, which every phone plays.
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      quality: 1,
    });
  } catch (e) {
    Alert.alert("Couldn't open your photos", alertMessage(e, "Please try again."));
    return null;
  }
  if (!asset) return null;
  if (asset.type === "video") {
    // The picker's own length limit only applies to recording.
    if ((asset.duration ?? 0) > (CHAT_VIDEO_MAX_SECONDS + 0.5) * 1000) {
      Alert.alert("Video too long", `Videos can be up to ${CHAT_VIDEO_MAX_SECONDS} seconds. Trim it in your Photos app, then send it again.`);
      return null;
    }
    const bytes = asset.fileSize ?? (await fileBytes(asset.uri));
    if (bytes > CHAT_MEDIA_MAX_BYTES) {
      Alert.alert("Video too large", `Videos can be up to ${Math.round(CHAT_MEDIA_MAX_BYTES / (1024 * 1024))} MB. Try a shorter clip.`);
      return null;
    }
  }
  try {
    return asset.type === "video" ? await readyVideo(asset) : await readyPhoto(asset);
  } catch (e) {
    Alert.alert(asset.type === "video" ? "Couldn't use that video" : "Couldn't use that photo", alertMessage(e, "Try another one."));
    return null;
  }
}

/** The files it sends: the photo or video, and a video's first frame. */
export function filesOf(a: Pick<MediaAttachment, "path" | "thumb">): string[] {
  return [a.path, a.thumb].filter((p): p is string => !!p);
}

/** Upload `media` to my folder of the conversation, and the attachment that
 *  carries it. Throws (having taken back any half of it) when it didn't go. */
async function upload(uid: string, to: { peerId: string } | { groupId: string }, media: ReadyMedia, note: string): Promise<MediaAttachment> {
  const folder = chatMediaFolder(uid, to);
  const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const ext = media.kind === "image" ? "jpg" : media.contentType === "video/quicktime" ? "mov" : "mp4";
  const path = `${folder}/${stamp}.${ext}`;
  const thumb = media.thumb ? `${folder}/${stamp}_frame.jpg` : undefined;
  await uploadChatFile(path, media.uri, media.contentType);
  if (thumb && media.thumb) {
    try {
      await uploadChatFile(thumb, media.thumb, "image/jpeg");
    } catch (e) {
      void removeChatFiles([path]).catch(() => {});
      throw e;
    }
  }
  const said = note.trim();
  return {
    kind: media.kind,
    path,
    ...(thumb ? { thumb } : {}),
    width: media.width,
    height: media.height,
    ...(media.durationMs ? { durationMs: media.durationMs } : {}),
    ...(said ? { note: said } : {}),
  };
}

/** The message that'll show while it uploads: drawn from the files on this
 *  phone, with the words it will carry. */
export function sendingMessage(media: ReadyMedia, note: string): ChatMessage {
  const said = note.trim();
  return {
    id: `local_${Date.now()}`,
    mine: true,
    text: mediaMessageBody({ kind: media.kind, note: said || undefined }),
    sentAtISO: new Date().toISOString(),
    sending: true,
    attachment: {
      kind: media.kind,
      path: "",
      width: media.width,
      height: media.height,
      ...(media.durationMs ? { durationMs: media.durationMs } : {}),
      ...(said ? { note: said } : {}),
      local: { uri: media.uri, thumb: media.thumb },
    },
  };
}

/** The thread (newest first) with the message `sent` in place of the one
 *  that showed while it uploaded, once: a refresh may have brought the sent
 *  one in already, or dropped the one sending. */
export function withSent<T extends { id: string }>(thread: T[], sendingId: string, sent: T): T[] {
  const rest = thread.filter(m => m.id !== sendingId);
  return rest.some(m => m.id === sent.id) ? rest : [sent, ...rest];
}

/** A thread read afresh, keeping what's still uploading on top: it isn't on
 *  the server yet, and a refresh mid-upload would otherwise take it away. */
export function keepSending<T extends { sending?: boolean }>(shown: T[], fresh: T[]): T[] {
  const sending = shown.filter(m => m.sending);
  return sending.length ? [...sending, ...fresh] : fresh;
}

/** Send `media` to the person in this chat. Returns its message for the
 *  thread. Throws when it didn't go, and then nothing of it is left behind. */
export async function sendMediaToPerson(peerId: string, media: ReadyMedia, note: string): Promise<ChatMessage> {
  const uid = await getMyUid();
  if (!uid) throw new Error("Sign in to send photos and videos.");
  const attachment = await upload(uid, { peerId }, media, note);
  try {
    return await sendCloudMessage(uid, peerId, mediaMessageBody(attachment), undefined, attachment);
  } catch (e) {
    void removeChatFiles(filesOf(attachment)).catch(() => {});
    throw e;
  }
}

/** Send `media` to the group's chat. Returns its message for the thread.
 *  Throws when it didn't go, and then nothing of it is left behind. */
export async function sendMediaToGroup(groupId: string, members: GroupMember[], media: ReadyMedia, note: string): Promise<GroupMessage> {
  const uid = await getMyUid();
  if (!uid) throw new Error("Sign in to send photos and videos.");
  const attachment = await upload(uid, { groupId }, media, note);
  try {
    return await sendGroupMessage(uid, groupId, mediaMessageBody(attachment), members, undefined, attachment);
  } catch (e) {
    void removeChatFiles(filesOf(attachment)).catch(() => {});
    throw e;
  }
}
