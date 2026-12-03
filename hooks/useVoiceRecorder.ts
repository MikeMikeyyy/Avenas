// hooks/useVoiceRecorder.ts
//
// A voice message being made (user picks, 2026-12-03: tap to start, tap to
// stop, then listen back and Send or Delete; a minute at most): recording,
// then looking it over, then sent or thrown away. For a chat's composer
// (components/trainer/ChatThreadView.tsx) and New message (MessageComposeSheet);
// the bar is components/trainer/VoiceRecorderBar.tsx. The recording itself is
// lib/voiceAudio.ts.

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking } from "react-native";
import { useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

import { startVoiceRecording, voiceAvailable, type RecordedVoice, type VoiceRecording } from "../lib/voiceAudio";
import { stopVoice, voicePlayState } from "../lib/voicePlayback";
import { VOICE_MAX_SECONDS } from "../utils/chatMedia";

/** The key the recording being looked over plays under (lib/voicePlayback.ts). */
export const DRAFT_VOICE_KEY = "voice-draft";

export type VoiceRecorder = {
  /** This build can record (the mic shows only then). */
  available: boolean;
  phase: "idle" | "recording" | "review";
  /** How long so far (recording), or how long it is (review). */
  durationMs: number;
  /** How loud, 0 to 1, as it records: for the bar's mark. */
  level: SharedValue<number>;
  /** The recording to look over (review). */
  recorded: RecordedVoice | null;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  /** Throw away what's recording or recorded. */
  discard: () => void;
  /** Hand over what's recorded, to send, and be ready for the next. */
  take: () => RecordedVoice | null;
  /** A recording that didn't send, back to look over and send again. */
  restore: (voice: RecordedVoice) => void;
};

const TICK_MS = 100;

export function useVoiceRecorder(): VoiceRecorder {
  const [phase, setPhase] = useState<VoiceRecorder["phase"]>("idle");
  const [durationMs, setDurationMs] = useState(0);
  const [recorded, setRecorded] = useState<RecordedVoice | null>(null);
  const level = useSharedValue(0);
  // Only touched in callbacks and effects, never read in render.
  const recording = useRef<VoiceRecording | null>(null);
  const starting = useRef(false);
  const available = voiceAvailable();

  const stop = useCallback(async () => {
    const rec = recording.current;
    if (!rec) return;
    recording.current = null;
    level.set(withTiming(0, { duration: 150 }));
    const voice = await rec.stop();
    if (!voice) {
      // Too short to be a message: as if it never started.
      setPhase("idle");
      setDurationMs(0);
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRecorded(voice);
    setDurationMs(voice.durationMs);
    setPhase("review");
  }, [level]);

  const start = useCallback(async () => {
    if (starting.current || recording.current) return;
    starting.current = true;
    // Whatever's playing stops: the microphone and a message don't mix.
    stopVoice();
    try {
      const rec = await startVoiceRecording();
      if (rec === "denied") {
        Alert.alert(
          "Microphone is off",
          "Turn on Microphone for Avenas in Settings to record voice messages.",
          [{ text: "Not Now", style: "cancel" }, { text: "Open Settings", onPress: () => { void Linking.openSettings(); } }],
        );
        return;
      }
      if (!rec) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      recording.current = rec;
      setRecorded(null);
      setDurationMs(0);
      setPhase("recording");
    } catch (e) {
      if (__DEV__) console.warn("[avenas] voice start", e);
      Alert.alert("Couldn't record", "Your phone couldn't start recording. Please try again.");
    } finally {
      starting.current = false;
    }
  }, []);

  // While recording: the time and the level, and the stop at a minute.
  useEffect(() => {
    if (phase !== "recording") return;
    const timer = setInterval(() => {
      const rec = recording.current;
      if (!rec) return;
      const s = rec.status();
      setDurationMs(s.durationMs);
      level.set(withTiming(s.level, { duration: TICK_MS }));
      if (s.durationMs >= VOICE_MAX_SECONDS * 1000) void stop();
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [phase, level, stop]);

  const discard = useCallback(() => {
    const rec = recording.current;
    recording.current = null;
    if (rec) void rec.cancel();
    if (voicePlayState().key === DRAFT_VOICE_KEY) stopVoice();
    level.set(0);
    setRecorded(null);
    setDurationMs(0);
    setPhase("idle");
  }, [level]);

  const take = useCallback(() => {
    const voice = recorded;
    if (voicePlayState().key === DRAFT_VOICE_KEY) stopVoice();
    setRecorded(null);
    setDurationMs(0);
    setPhase("idle");
    return voice;
  }, [recorded]);

  const restore = useCallback((voice: RecordedVoice) => {
    if (recording.current) return;
    setRecorded(voice);
    setDurationMs(voice.durationMs);
    setPhase("review");
  }, []);

  // Leaving the screen throws away a recording under way.
  useEffect(() => {
    const held = recording;
    return () => {
      const rec = held.current;
      held.current = null;
      if (rec) void rec.cancel();
      if (voicePlayState().key === DRAFT_VOICE_KEY) stopVoice();
    };
  }, []);

  return { available, phase, durationMs, level, recorded, start, stop, discard, take, restore };
}
