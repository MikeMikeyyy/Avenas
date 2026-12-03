// Photos and videos in a chat (migration 0074): uploaded to the private
// chat-media bucket, read back through short-lived signed links, and removed.
// RN-only (imports the Supabase client). Making one ready to go (a JPEG, a
// video's first frame) is lib/chatMediaReady.ts, which needs the phone's image
// and video modules that this, loaded by the backup's account deletion
// (lib/cloud.ts), shouldn't.
//
// Every link to a chat's photo is a signed link to this project's own
// storage, made here from the file's path: never an address a message
// carries, so a phone only ever loads what this app put there
// (utils/photoLinks.ts's rule, for someone else's photo). Links last an hour
// and are kept until shortly before they end; expo-image caches a file by its
// path (the links' cacheKey), so a fresh link loads nothing again.

import * as FileSystem from "expo-file-system/legacy";

import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from "./supabase";

const BUCKET = "chat-media";
/** How long a signed link lasts, and how long before its end it's made again. */
const LINK_SECONDS = 60 * 60;
const LINK_MARGIN_MS = 5 * 60 * 1000;

const warn = (op: string, e: unknown) => {
  if (__DEV__) console.warn("[avenas] chatMedia", op, e);
};

/** A photo or video ready to go: its file (and a video's first frame) on this
 *  phone, its size and length, and what kind of file it is. */
export type ReadyMedia = {
  kind: "image" | "video";
  uri: string;
  thumb?: string;
  width: number;
  height: number;
  durationMs?: number;
  contentType: "image/jpeg" | "video/mp4" | "video/quicktime";
};

/** A file's size on this phone, in bytes (0 when it can't be read). */
export async function fileBytes(uri: string): Promise<number> {
  const info = await FileSystem.getInfoAsync(uri);
  return info.exists ? info.size : 0;
}

/** Upload one file to `path` in the bucket, streamed from this phone's disk.
 *  Throws when it didn't go (offline, or the folder isn't mine to write). */
export async function uploadChatFile(path: string, localUri: string, contentType: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in to send photos and videos.");
  const res = await FileSystem.uploadAsync(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, localUri, {
    httpMethod: "POST",
    // Never the default background session: see lib/exerciseMedia.ts uploadFile.
    sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: SUPABASE_ANON_KEY,
      "Content-Type": contentType,
      // Each name is one file forever.
      "cache-control": "max-age=31536000",
    },
  });
  if (res.status < 200 || res.status >= 300) throw new Error(`upload: ${res.status} ${res.body}`);
}

/** Every link made, by path, and when it stops working. */
const links = new Map<string, { url: string; until: number }>();

/** Signed links for these files, made in one call for the ones without a
 *  live one. A file this account can't read (no longer in the group) gets
 *  none. Throws when the server can't be asked. */
export async function chatMediaLinks(paths: string[]): Promise<Map<string, string>> {
  const now = Date.now();
  const out = new Map<string, string>();
  const need: string[] = [];
  for (const p of new Set(paths)) {
    const kept = links.get(p);
    if (kept && kept.until - LINK_MARGIN_MS > now) out.set(p, kept.url);
    else need.push(p);
  }
  if (need.length > 0) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(need, LINK_SECONDS);
    if (error) throw new Error(`chat media links: ${error.message}`);
    for (const d of data ?? []) {
      if (!d.path || !d.signedUrl || d.error) continue;
      links.set(d.path, { url: d.signedUrl, until: now + LINK_SECONDS * 1000 });
      out.set(d.path, d.signedUrl);
    }
  }
  return out;
}

/** Take files out of the bucket: mine (deleting my message for everyone), or
 *  a group's as its owner (removing a reported message). Throws when the
 *  server refused. */
export async function removeChatFiles(paths: string[]): Promise<void> {
  const files = paths.filter(Boolean);
  if (files.length === 0) return;
  const { error } = await supabase.storage.from(BUCKET).remove(files);
  if (error) throw new Error(`remove chat files: ${error.message}`);
  for (const p of files) links.delete(p);
}

/**
 * Remove every photo and video this account sent, for account deletion: the
 * auth cascade never reaches Storage, and the files would otherwise stay in
 * the bucket. Best effort, never throws.
 */
export async function deleteMyChatMedia(): Promise<void> {
  try {
    const { data, error } = await supabase.rpc("my_chat_media");
    if (error) throw error;
    const names = ((data as unknown[] | null) ?? []).filter((n): n is string => typeof n === "string");
    for (let i = 0; i < names.length; i += 100) {
      const { error: removeError } = await supabase.storage.from(BUCKET).remove(names.slice(i, i + 100));
      if (removeError) throw removeError;
    }
  } catch (e) {
    warn("deleteMine", e);
  }
}
