// A photo or video sent in a chat (user request, 2026-12-02; migration 0074),
// as its message shows it in the thread: the photo, or the video's first frame
// with a play mark and its length, in its own shape inside the bubble's
// limits and on its corners. While it's still on its way, it's drawn from the
// files on this phone under a spinner. A tap opens it full screen
// (MediaViewer), a hold the message's menu, as on any message (ChatBubble).
//
// The picture comes through a signed link to this project's storage
// (lib/chatMedia.ts), cached by its path: a fresh link to the same file loads
// nothing again.

import { ActivityIndicator, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";

import { APP_DARK, APP_LIGHT, FontFamily, MEDIA_SCRIM, ON_FILL } from "../../constants/theme";
import type { MediaAttachment } from "../../constants/chat";
import { useTheme } from "../../contexts/ThemeContext";
import { durationLabel, fitMedia } from "../../utils/chatMedia";

/** The most a photo or video takes in the thread. */
export const MEDIA_MAX_W = 240;
export const MEDIA_MAX_H = 320;

export default function MediaMessageBubble({ attachment, uri, sending, style }: {
  attachment: MediaAttachment;
  /** What to draw: the photo, or the video's first frame. Absent while its
   *  link is on its way. */
  uri?: string;
  sending?: boolean;
  /** The bubble's corners. */
  style?: StyleProp<ViewStyle>;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const size = fitMedia(attachment.width, attachment.height, MEDIA_MAX_W, MEDIA_MAX_H);
  const video = attachment.kind === "video";
  // Its path keeps it in the image cache whatever link it came by.
  const cacheKey = attachment.local ? undefined : video ? attachment.thumb : attachment.path;

  return (
    <View
      style={[styles.frame, size, { backgroundColor: t.field }, style]}
      accessibilityRole="image"
      accessibilityLabel={video ? `Video${attachment.durationMs ? `, ${durationLabel(attachment.durationMs)}` : ""}` : "Photo"}
    >
      {uri ? (
        <Image source={{ uri, cacheKey }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
      ) : null}
      {video ? (
        <>
          <View style={styles.center} pointerEvents="none">
            <View style={[styles.play, { backgroundColor: MEDIA_SCRIM }]}>
              <Ionicons name="play" size={22} color={ON_FILL} style={styles.playGlyph} />
            </View>
          </View>
          {attachment.durationMs ? (
            <View style={[styles.length, { backgroundColor: MEDIA_SCRIM }]} pointerEvents="none">
              <Text style={styles.lengthText}>{durationLabel(attachment.durationMs)}</Text>
            </View>
          ) : null}
        </>
      ) : null}
      {sending ? (
        <View style={[styles.center, { backgroundColor: MEDIA_SCRIM }]} pointerEvents="none">
          <ActivityIndicator color={ON_FILL} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame:      { overflow: "hidden" },
  center:     { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  play:       { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  // The triangle's weight sits left of its box: a nudge centres it by eye.
  playGlyph:  { marginLeft: 3 },
  length:     { position: "absolute", left: 8, bottom: 8, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8 },
  lengthText: { color: ON_FILL, fontFamily: FontFamily.semibold, fontSize: 11 },
});
