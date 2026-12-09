// Renders a bundled exercise image by Exercise.id.
//
//  - variant="thumb" → a small square still. Use this in scrolling lists: it
//    loads synchronously from the app bundle, so fast-scroll never shows a blank.
//  - variant="full"  → the exercise screen's picture. An illustration shows its
//    positions in turn (start, then end), cross-fading, whole inside the square
//    on its own studio backdrop; a kept photo fills the square as before. With
//    Reduce Motion on, an illustration holds its first position.
//
// Falls back to a neutral DumbbellIcon tile when no image is bundled for the id
// (e.g. a custom exercise, or one retired from the list), and when any picture
// won't load, never a blank box: a custom photo whose file isn't on this phone,
// or, in Expo Go, a bundled one the dev server didn't send (Expo Go downloads
// each from the computer running it; an App Store build has them inside it).

import { useEffect, useState } from "react";
import { View, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useReducedMotion } from "react-native-reanimated";

import DumbbellIcon from "./DumbbellIcon";
import { EXERCISE_THUMBS, EXERCISE_FRAMES } from "../assets/exerciseImages";
import { EXERCISE_STUDIO } from "../constants/theme";
import { mediaUri } from "../lib/mediaFiles";
import { isRemoteUri } from "../utils/mediaFiles";

/** How long each position shows before the next, and the fade between them. */
const FRAME_HOLD_MS = 1400;
const FRAME_FADE_MS = 450;

interface Props {
  exerciseId: string;
  /** "thumb" = small still (lists), "full" = the exercise screen's picture. Default "thumb". */
  variant?: "thumb" | "full";
  /**
   * A user-supplied photo (a custom exercise's `imageUri` as saved: a file of
   * your own, found here in this install's folder (utils/mediaFiles.ts), or a
   * URL for one a program carries). When set it takes precedence over the
   * bundled catalogue lookup — custom exercises aren't in the bundle, so
   * without this they'd always fall back to the dumbbell tile.
   */
  overrideUri?: string;
  /** Square side length in px. */
  size: number;
  /** Corner radius. Default 12. */
  radius?: number;
  /** Background behind the image / fallback tile. */
  backgroundColor: string;
  /** Fallback icon tint. */
  fallbackColor: string;
  style?: StyleProp<ViewStyle>;
}

export default function ExerciseImage({
  exerciseId,
  variant = "thumb",
  overrideUri,
  size,
  radius = 12,
  backgroundColor,
  fallbackColor,
  style,
}: Props) {
  // A picture that wouldn't load, by what it was, so it shows the dumbbell. A
  // recycled list row given another exercise or photo tries that one.
  const [failedPicture, setFailedPicture] = useState<string | null>(null);

  // A custom photo (overrideUri) wins; otherwise the bundled positions (the
  // exercise screen) or still. Your own photo is a file found by its name in
  // this install's folder: the full address an older build saved names a
  // folder a new build's install left behind.
  const photo = overrideUri ? mediaUri(overrideUri) : undefined;
  const frames = !photo && variant === "full" ? EXERCISE_FRAMES[exerciseId] : undefined;
  const hasFrames = !!frames && frames.length > 0;
  const picture = photo ?? `${hasFrames ? "frames" : "still"}:${exerciseId}`;
  const failed = failedPicture === picture;

  if (frames && hasFrames && !failed) {
    // Keyed by exercise so a different exercise starts from its first position.
    return (
      <IllustrationFrames
        key={exerciseId}
        frames={frames}
        size={size}
        radius={radius}
        style={style}
        onError={() => setFailedPicture(picture)}
      />
    );
  }

  // Positions that wouldn't load go to the dumbbell too, never the list's
  // still: a small square crop, blurred at this size and cut at head and feet.
  const source = failed ? undefined : photo ? { uri: photo } : EXERCISE_THUMBS[exerciseId];

  return (
    <View style={[{ width: size, height: size, borderRadius: radius, backgroundColor, overflow: "hidden" }, styles.center, style]}>
      {source ? (
        <Image
          source={source}
          style={{ width: size, height: size }}
          // `cover` fills the square box edge-to-edge so every thumbnail is a
          // uniform square regardless of the source photo's aspect ratio.
          contentFit="cover"
          // Bundled assets are already on-device — memory cache is enough and
          // keeps fast-scroll instant. A trainer's photo carried with a program
          // is a URL, so that one is kept on disk too rather than downloaded
          // again every launch.
          cachePolicy={photo && isRemoteUri(photo) ? "memory-disk" : "memory"}
          // The exercise screen's photo fades in; a list's thumbnails don't.
          transition={photo && variant === "full" ? 120 : 0}
          // Not on this phone (taken on another one, or gone with a reinstall),
          // or a bundled still Expo Go's dev server didn't send: the dumbbell,
          // as for an exercise with no picture.
          onError={() => setFailedPicture(picture)}
        />
      ) : (
        <DumbbellIcon size={size * 0.5} color={fallbackColor} />
      )}
    </View>
  );
}

/** An illustration's positions, one after another. Kept apart from the list
 *  thumbnail so a scrolling list carries no timers. */
function IllustrationFrames({ frames, size, radius, style, onError }: {
  /** Bundled assets (assets/exerciseImages.ts). */
  frames: number[];
  size: number;
  radius: number;
  style?: StyleProp<ViewStyle>;
  /** A position wouldn't load: the parent shows the dumbbell instead. */
  onError: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const moving = frames.length > 1 && !reduceMotion;

  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % frames.length), FRAME_HOLD_MS);
    return () => clearInterval(timer);
  }, [frames, moving]);

  // Held still (Reduce Motion, or a single hold), it's the first position.
  const shown = moving ? Math.min(index, frames.length - 1) : 0;

  return (
    <View style={[{ width: size, height: size, borderRadius: radius, overflow: "hidden" }, style]}>
      <LinearGradient colors={EXERCISE_STUDIO} style={StyleSheet.absoluteFill} />
      <Image
        source={frames[shown]}
        style={{ width: size, height: size }}
        // Whole: an illustration is portrait, and a square crop cut off heads
        // and feet. The studio gradient behind fills the sides seamlessly.
        contentFit="contain"
        cachePolicy="memory"
        transition={moving ? { duration: FRAME_FADE_MS, effect: "cross-dissolve" } : 0}
        onError={onError}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
});
