// utils/chatMedia.ts
//
// A photo or video sent in a chat (user request, 2026-12-02; migration 0074),
// and a voice message (2026-12-03; 0076):
// where its files go, what its message says, how big it's drawn, and what the
// server's attachment is read as. Pure, no React and no server: the upload and
// the signed links are lib/chatMedia.ts, the send utils/chatMediaSend.ts.

import type { MediaAttachment, MessageAttachment, VoiceAttachment } from "../constants/chat";

/** A voice message's longest (user pick, 2026-12-03): recording stops there. */
export const VOICE_MAX_SECONDS = 60;
/** Shorter than this and it's a tap, not a message: nothing to send. */
export const VOICE_MIN_MS = 600;
/** What a voice message says in words: what a build without them shows, its
 *  preview and its one notification. */
export const VOICE_MESSAGE_BODY = "Sent a voice message";

/** A video's longest, as a custom exercise's demo (constants/exercises.ts). */
export const CHAT_VIDEO_MAX_SECONDS = 60;
/** A file's largest: the bucket's own limit (0074). */
export const CHAT_MEDIA_MAX_BYTES = 50 * 1024 * 1024;
/** A photo's longest side once it's ready to go, and a video frame's. */
export const CHAT_PHOTO_MAX_PX = 2048;
export const CHAT_THUMB_MAX_PX = 720;

/** The note under a photo or video: as a program's (utils/chatPrograms.ts). */
export const MEDIA_NOTE_MAX = 500;

/**
 * My folder of a conversation (0074): dm/<the two ids, sorted, joined by _>/
 * <me>, or group/<group id>/<me>. The sorted pair is the conversation's one
 * name, whichever of the two sends.
 */
export function chatMediaFolder(me: string, to: { peerId: string } | { groupId: string }): string {
  if ("groupId" in to) return `group/${to.groupId}/${me}`;
  return `dm/${[me, to.peerId].sort().join("_")}/${me}`;
}

/** A photo or video message's words: what a build without photos shows, its
 *  preview and its one notification ("Sent a photo"), and the note under it. */
export function mediaMessageBody(a: Pick<MediaAttachment, "kind" | "note">): string {
  const line = a.kind === "video" ? "Sent a video" : "Sent a photo";
  return a.note ? `${line}\n${a.note}` : line;
}

/** A photo or video as the server holds it, or nothing for one that isn't.
 *  Never trusts its shape. */
export function mediaAttachmentOf(raw: unknown): MediaAttachment | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const a = raw as Record<string, unknown>;
  if (a.kind !== "image" && a.kind !== "video") return undefined;
  if (typeof a.path !== "string" || !a.path) return undefined;
  if (a.kind === "video" && (typeof a.thumb !== "string" || !a.thumb)) return undefined;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
  return {
    kind: a.kind,
    path: a.path,
    ...(a.kind === "video" ? { thumb: a.thumb as string } : {}),
    width: num(a.width),
    height: num(a.height),
    ...(a.kind === "video" && num(a.durationMs) ? { durationMs: num(a.durationMs) } : {}),
    ...(typeof a.note === "string" && a.note.trim() ? { note: a.note } : {}),
  };
}

/** A voice message as the server holds it (0076), or nothing for one that
 *  isn't. Never trusts its shape. */
export function voiceAttachmentOf(raw: unknown): VoiceAttachment | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const a = raw as Record<string, unknown>;
  if (a.kind !== "voice" || typeof a.path !== "string" || !a.path) return undefined;
  const ms = typeof a.durationMs === "number" && Number.isFinite(a.durationMs) && a.durationMs > 0 ? a.durationMs : 0;
  return { kind: "voice", path: a.path, durationMs: ms };
}

/** Whether an attachment is a photo or video (drawn as a picture, opened
 *  full screen), never a program or a voice message. */
export function isPictureAttachment(a: MessageAttachment | undefined): a is MediaAttachment {
  return !!a && (a.kind === "image" || a.kind === "video");
}

/** How big a photo or video is drawn in the thread: its own shape, inside
 *  `maxW` by `maxH`; a square when it doesn't say. */
export function fitMedia(width: number, height: number, maxW: number, maxH: number): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: maxW, height: maxW };
  const scale = Math.min(maxW / width, maxH / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** What a report keeps of a message (utils/moderation.ts reportMessage
 *  snapshots it): its words, and a photo's or video's file, where whoever
 *  reviews the report finds it. */
export function reportTextOf(m: { text: string; attachment?: MessageAttachment }): string {
  const a = m.attachment;
  if (!a || a.kind === "program") return m.text;
  const what = a.kind === "voice" ? "voice message" : a.kind === "video" ? "video" : "photo";
  return `${m.text}\n[${what}: chat-media/${a.path}]`;
}

/** A video's length on its frame: "0:42", "1:05". */
export function durationLabel(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
