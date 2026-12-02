// A photo or video picked for a chat, made ready on this phone before it goes
// (migration 0074): a photo as a JPEG no bigger than it needs to be, a video
// with its first frame as a JPEG for the thread to draw. Apart from
// lib/chatMedia.ts (the bucket's links, uploads and removals) because this is
// the part that needs the phone's image and video modules, which nothing that
// only talks to the server should load. RN-only.

import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { createVideoPlayer } from "expo-video";
import type { ImagePickerAsset } from "expo-image-picker";

import { CHAT_PHOTO_MAX_PX, CHAT_THUMB_MAX_PX } from "../utils/chatMedia";
import type { ReadyMedia } from "./chatMedia";

const PHOTO_QUALITY = 0.82;
const FRAME_QUALITY = 0.7;

/** `width` by `height` with its longer side `max` at most, or null when it's
 *  already that small. */
function within(width: number, height: number, max: number): { width: number; height: number } | null {
  const long = Math.max(width, height);
  if (!(long > max)) return null;
  const scale = max / long;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** A photo from the library, as a JPEG no longer than CHAT_PHOTO_MAX_PX a
 *  side (a HEIC or a 48 MP photo would be a slow, heavy send for nothing). */
export async function readyPhoto(asset: ImagePickerAsset): Promise<ReadyMedia> {
  const ctx = ImageManipulator.manipulate(asset.uri);
  const size = within(asset.width, asset.height, CHAT_PHOTO_MAX_PX);
  if (size) ctx.resize(size);
  const saved = await (await ctx.renderAsync()).saveAsync({ compress: PHOTO_QUALITY, format: SaveFormat.JPEG });
  return { kind: "image", uri: saved.uri, width: saved.width, height: saved.height, contentType: "image/jpeg" };
}

/** A video from the library (already 720p, the picker's export), with its
 *  first frame as a JPEG for the thread to draw before anyone plays it. */
export async function readyVideo(asset: ImagePickerAsset): Promise<ReadyMedia> {
  const player = createVideoPlayer(asset.uri);
  try {
    const [frame] = await player.generateThumbnailsAsync(0);
    if (!frame) throw new Error("no first frame");
    const ctx = ImageManipulator.manipulate(frame);
    const size = within(frame.width, frame.height, CHAT_THUMB_MAX_PX);
    if (size) ctx.resize(size);
    const saved = await (await ctx.renderAsync()).saveAsync({ compress: FRAME_QUALITY, format: SaveFormat.JPEG });
    const quicktime = asset.mimeType === "video/quicktime" || /\.mov$/i.test(asset.fileName ?? asset.uri);
    return {
      kind: "video",
      uri: asset.uri,
      thumb: saved.uri,
      width: asset.width || frame.width,
      height: asset.height || frame.height,
      ...(asset.duration ? { durationMs: Math.round(asset.duration) } : {}),
      contentType: quicktime ? "video/quicktime" : "video/mp4",
    };
  } finally {
    player.release();
  }
}
