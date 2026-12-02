// A chat's Send a Photo or Video, once one's picked (user request and
// decision, 2026-12-02: Instagram's way, it goes on Send, never on the pick):
// who it's going to, the photo or video to look at, and a box for a message
// to go with it, which may stay empty. Send and Cancel are the sheet's
// footer, the screen's (one sheet per chat, its steps).
//
// Content only, not a sheet: a step of the chat's one SimpleSheet.

import { StyleSheet, Text, TextInput, View } from "react-native";

import MediaMessageBubble from "./MediaMessageBubble";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { MEDIA_NOTE_MAX, fitMedia } from "../../utils/chatMedia";
import type { ReadyMedia } from "../../lib/chatMedia";

/** The most the preview takes. */
const PREVIEW_MAX_W = 280;
const PREVIEW_MAX_H = 340;

export function MediaSendStep({ media, to, note, onNoteChange }: {
  media: ReadyMedia;
  /** Who it goes to, in words: "To Sam", "To everyone in Block 2". */
  to: string;
  note: string;
  onNoteChange: (note: string) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const video = media.kind === "video";
  const size = fitMedia(media.width, media.height, PREVIEW_MAX_W, PREVIEW_MAX_H);
  return (
    <>
      <View style={styles.header}>
        <Text style={[styles.title, { color: t.tp }]}>{video ? "Send a Video" : "Send a Photo"}</Text>
        <Text style={[styles.to, { color: t.ts }]}>{to}</Text>
      </View>
      <View style={styles.preview}>
        {/* As it'll show in the thread, bigger. */}
        <MediaMessageBubble
          attachment={{
            kind: media.kind, path: "", width: size.width, height: size.height,
            ...(media.durationMs ? { durationMs: media.durationMs } : {}),
            local: { uri: media.uri, thumb: media.thumb },
          }}
          uri={video ? media.thumb : media.uri}
          style={[styles.rounded, size]}
        />
      </View>
      <View style={[styles.field, { backgroundColor: t.field, borderColor: t.div }]}>
        <TextInput
          style={[styles.input, { color: t.tp }]}
          value={note}
          onChangeText={onNoteChange}
          placeholder="Add a message (optional)"
          placeholderTextColor={t.ts}
          maxLength={MEDIA_NOTE_MAX}
          multiline
          accessibilityLabel="A message to go with it"
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  header:  { paddingHorizontal: 24, paddingBottom: 12, gap: 4 },
  title:   { fontFamily: FontFamily.bold, fontSize: 20 },
  to:      { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  preview: { alignItems: "center", paddingHorizontal: 24 },
  rounded: { borderRadius: 18 },
  // The app's faded field, as the chat's own box.
  field:   { marginHorizontal: 20, marginTop: 14, marginBottom: 8, minHeight: 44, maxHeight: 120, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 22, borderWidth: 1 },
  input:   { fontFamily: FontFamily.regular, fontSize: 15, padding: 0, maxHeight: 96 },
});
