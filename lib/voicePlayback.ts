// lib/voicePlayback.ts
//
// Playing voice messages (0076): one at a time, across the app. Playing one
// stops whichever was playing; it plays out loud even on silent, and ends back
// at its start. Each message (and the recording being looked over before it's
// sent) follows its own state through hooks/useVoicePlayback.ts, by its key.
// A message's file is read through a signed link (lib/chatMedia.ts); one still
// on this phone (on its way, or not sent yet) plays from there. RN-only.

import { audioPackage, playbackMode } from "./voiceAudio";
import { chatMediaLinks } from "./chatMedia";

type Player = ReturnType<NonNullable<ReturnType<typeof audioPackage>>["createAudioPlayer"]>;

/** What's playing: which, whether it's going, and how far through. */
export type VoicePlayState = { key: string | null; playing: boolean; positionMs: number; durationMs: number };

const IDLE: VoicePlayState = { key: null, playing: false, positionMs: 0, durationMs: 0 };

let state: VoicePlayState = IDLE;
let player: Player | null = null;
let unlisten: (() => void) | null = null;
const listeners = new Set<() => void>();

function set(next: VoicePlayState) {
  state = next;
  listeners.forEach(l => l());
}

export const voicePlayState = (): VoicePlayState => state;

export function subscribeVoicePlayback(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Stop whatever's playing, and let its player go. */
export function stopVoice(): void {
  unlisten?.();
  unlisten = null;
  if (player) {
    try {
      player.pause();
      player.remove();
    } catch { /* already gone */ }
  }
  player = null;
  if (state.key !== null) set(IDLE);
}

/** Where a message's file is: on this phone, or through a signed link. Null
 *  when it can't be had (offline, or no longer in the conversation). */
async function sourceOf(source: { localUri?: string; path?: string }): Promise<string | null> {
  if (source.localUri) return source.localUri;
  if (!source.path) return null;
  return (await chatMediaLinks([source.path])).get(source.path) ?? null;
}

/**
 * Play `key` (a message's id, or the recording being looked over), or pause
 * it if it's the one playing, or carry on from where it paused. Throws when
 * its file can't be had, which the screen says.
 */
export async function toggleVoice(key: string, source: { localUri?: string; path?: string }, durationMs: number): Promise<void> {
  const audio = audioPackage();
  if (!audio) return;
  if (state.key === key && player) {
    if (state.playing) {
      player.pause();
      set({ ...state, playing: false });
    } else {
      player.play();
      set({ ...state, playing: true });
    }
    return;
  }
  stopVoice();
  // Shown as starting at once, before its link comes back.
  set({ key, playing: true, positionMs: 0, durationMs });
  let uri: string | null;
  try {
    uri = await sourceOf(source);
  } catch (e) {
    if (state.key === key) set(IDLE);
    throw e;
  }
  if (state.key !== key) return; // another was tapped meanwhile
  if (!uri) {
    set(IDLE);
    throw new Error("It isn't there any more.");
  }
  await playbackMode();
  if (state.key !== key) return;
  const p = audio.createAudioPlayer(uri, { updateInterval: 100 });
  player = p;
  const sub = p.addListener("playbackStatusUpdate", s => {
    if (player !== p) return;
    const total = s.duration > 0 ? s.duration * 1000 : durationMs;
    if (s.didJustFinish) {
      // Ends back at its start, ready to play again.
      void p.seekTo(0).catch(() => {});
      p.pause();
      set({ key, playing: false, positionMs: 0, durationMs: total });
      return;
    }
    set({ key, playing: state.key === key ? state.playing : false, positionMs: s.currentTime * 1000, durationMs: total });
  });
  unlisten = () => sub.remove();
  p.play();
}
