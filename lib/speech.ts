// The phone's speech recognition (expo-speech-recognition), for voice typing
// in every chat (hooks/useDictation.ts). RN-only.
//
// The package loads its native part as soon as it's imported, and Expo Go
// doesn't have it, so importing it there would crash the app. It's loaded
// here on first use instead, and where it isn't there (Expo Go, a build from
// before voice typing) this is null and the mic button doesn't show.
//
// Whether it's there is asked first (requireOptionalNativeModule, which
// answers null rather than throwing), and the package is only required when it
// is. A try/catch round the require alone doesn't do it: a module that throws
// as it loads, required at runtime, is caught by Metro's own require, which
// reports it as a fatal error (the red screen every chat showed in Expo Go,
// 2026-11-21) and hands back undefined, before any catch here sees anything.

import { requireOptionalNativeModule } from "expo";

type SpeechModule = typeof import("expo-speech-recognition")["ExpoSpeechRecognitionModule"];

let loaded: SpeechModule | null | undefined;

/** The speech recognizer, or null where this build has none. */
export function speechRecognizer(): SpeechModule | null {
  if (loaded !== undefined) return loaded;
  if (!requireOptionalNativeModule("ExpoSpeechRecognition")) {
    loaded = null;
    return loaded;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded on first use, see above
    loaded = (require("expo-speech-recognition") as typeof import("expo-speech-recognition")).ExpoSpeechRecognitionModule ?? null;
  } catch {
    loaded = null;
  }
  return loaded;
}
