// lib/voiceAudio.ts
//
// Recording a voice message (user request and picks, 2026-12-03; migration
// 0076): the mic beside a chat's text box records up to a minute, played back
// and then sent or deleted (hooks/useVoiceRecorder.ts, components/trainer/
// VoiceRecorderBar.tsx). RN-only.
//
// expo-audio loads its native part as it's imported, so it's asked for first
// (requireOptionalNativeModule, which answers null rather than throwing) and
// only required where it's there, as lib/speech.ts does: a build without it
// shows no mic rather than closing (CLAUDE.md).
//
// A voice is mono AAC at 64 kbps (.m4a, `audio/mp4`): clear speech, about
// half a megabyte for the minute. While recording, the phone's audio session
// takes the microphone; afterwards it's put back for playback, or a played
// message would come quietly out of the earpiece.

import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

import { VOICE_MAX_SECONDS, VOICE_MIN_MS } from "../utils/chatMedia";

type AudioPackage = typeof import("expo-audio");
type Recorder = InstanceType<AudioPackage["AudioModule"]["AudioRecorder"]>;

let loaded: AudioPackage | null | undefined;

/** expo-audio, or null where this build has none. */
export function audioPackage(): AudioPackage | null {
  if (loaded !== undefined) return loaded;
  if (!requireOptionalNativeModule("ExpoAudio")) {
    loaded = null;
    return loaded;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded on first use, see above
    loaded = require("expo-audio") as AudioPackage;
  } catch {
    loaded = null;
  }
  return loaded;
}

/** Whether this build can record and play voice messages. */
export const voiceAvailable = (): boolean => audioPackage() !== null;

const warn = (op: string, e: unknown) => {
  if (__DEV__) console.warn("[avenas] voice", op, e);
};

/** The recorder's options as its native side takes them: the shared ones
 *  with this platform's laid over (expo-audio's own createRecordingOptions,
 *  which it doesn't export). */
function recordingOptions(audio: AudioPackage): Record<string, unknown> {
  const preset = audio.RecordingPresets.HIGH_QUALITY;
  const common = { extension: ".m4a", sampleRate: 44100, numberOfChannels: 1, bitRate: 64000, isMeteringEnabled: true };
  return Platform.OS === "ios" ? { ...common, ...preset.ios } : { ...common, ...preset.android };
}

/** A recording done: its file on this phone, and how long it is. */
export type RecordedVoice = { uri: string; durationMs: number };

/** A recording under way. */
export type VoiceRecording = {
  /** How long so far, and how loud now (0 to 1), for the bar. */
  status(): { durationMs: number; level: number };
  /** Stop and keep it: null when it was too short to be a message. */
  stop(): Promise<RecordedVoice | null>;
  /** Stop and throw it away. */
  cancel(): Promise<void>;
};

/** Back to playing out loud through the speaker, even on silent. */
export async function playbackMode(): Promise<void> {
  const audio = audioPackage();
  if (!audio) return;
  try {
    await audio.setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  } catch (e) {
    warn("playback mode", e);
  }
}

/**
 * Start recording. "denied" when the microphone isn't allowed (the screen
 * says how to turn it on), null where this build can't record. Stops by
 * itself at VOICE_MAX_SECONDS; `status()` then says so and `stop()` keeps it.
 * Throws when the phone can't start one (the screen says so).
 */
export async function startVoiceRecording(): Promise<VoiceRecording | "denied" | null> {
  const audio = audioPackage();
  if (!audio) return null;
  const permission = await audio.requestRecordingPermissionsAsync();
  if (!permission.granted) return "denied";
  await audio.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
  const recorder: Recorder = new audio.AudioModule.AudioRecorder(recordingOptions(audio) as never);
  try {
    await recorder.prepareToRecordAsync();
    recorder.record({ forDuration: VOICE_MAX_SECONDS });
  } catch (e) {
    recorder.release();
    await playbackMode();
    throw e;
  }
  let done = false;
  let lastMs = 0;
  const finish = async (): Promise<string | null> => {
    if (done) return null;
    done = true;
    try {
      lastMs = Math.max(lastMs, recorder.getStatus().durationMillis);
      if (recorder.isRecording) await recorder.stop();
      return recorder.uri;
    } catch (e) {
      warn("stop", e);
      return recorder.uri;
    } finally {
      recorder.release();
      await playbackMode();
    }
  };
  return {
    status() {
      if (done) return { durationMs: lastMs, level: 0 };
      const s = recorder.getStatus();
      lastMs = Math.max(lastMs, s.durationMillis);
      // Metering is in decibels, -160 (silence) to 0: speech sits in the
      // top 50, so that's what fills the level.
      const db = typeof s.metering === "number" ? s.metering : -160;
      return { durationMs: lastMs, level: Math.min(1, Math.max(0, (db + 50) / 50)) };
    },
    async stop() {
      const uri = await finish();
      const durationMs = Math.min(lastMs, VOICE_MAX_SECONDS * 1000);
      return uri && durationMs >= VOICE_MIN_MS ? { uri, durationMs } : null;
    },
    async cancel() {
      await finish();
    },
  };
}
