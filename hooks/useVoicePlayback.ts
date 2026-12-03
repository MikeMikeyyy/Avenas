// hooks/useVoicePlayback.ts
//
// One voice message's playback (lib/voicePlayback.ts): whether it's playing
// and how far through, re-rendering only the message whose state moved.

import { useSyncExternalStore } from "react";

import { subscribeVoicePlayback, voicePlayState } from "../lib/voicePlayback";

/** This one's state, or null while another (or none) is playing. Compared by
 *  value per key, so other messages don't re-render as one plays. */
let lastByKey = new Map<string, { playing: boolean; positionMs: number; durationMs: number }>();

function snapshotFor(key: string) {
  const s = voicePlayState();
  if (s.key !== key) {
    lastByKey.delete(key);
    return null;
  }
  const prev = lastByKey.get(key);
  if (prev && prev.playing === s.playing && prev.positionMs === s.positionMs && prev.durationMs === s.durationMs) return prev;
  const next = { playing: s.playing, positionMs: s.positionMs, durationMs: s.durationMs };
  lastByKey = new Map(lastByKey).set(key, next);
  return next;
}

export function useVoicePlayback(key: string): { playing: boolean; positionMs: number; durationMs: number } | null {
  return useSyncExternalStore(subscribeVoicePlayback, () => snapshotFor(key));
}
