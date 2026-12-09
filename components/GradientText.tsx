import React from "react";
import { Text, StyleSheet, type StyleProp, type TextStyle } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "./MaskedView";

// ─── Words in a gradient ──────────────────────────────────────────────────────
// A line of text filled with a gradient running along it: the name beside the
// AI's badge at the top of its chats, in the badge's own green into blue
// (ai/AiChatScreen; user request, 2026-12-08).
//
// The words are the mask and the gradient is what shows through them. The
// same words again, unseen, are inside the gradient only to give it their
// size, so it fits them whatever the text size is set to. Nothing reads a mask
// aloud, so the view itself is the text for VoiceOver.

interface Props {
  children: string;
  /** The gradient, from the words' start to their end. */
  colors: readonly [string, string, ...string[]];
  /** The words' own style (its colour is never seen). */
  style?: StyleProp<TextStyle>;
}

export default function GradientText({ children, colors, style }: Props) {
  return (
    <MaskedView
      accessible
      accessibilityRole="text"
      accessibilityLabel={children}
      maskElement={<Text style={style}>{children}</Text>}
    >
      <LinearGradient colors={colors} start={ALONG.start} end={ALONG.end}>
        <Text style={[style, styles.unseen]}>{children}</Text>
      </LinearGradient>
    </MaskedView>
  );
}

/** Left to right along the line. */
const ALONG = { start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 } };

const styles = StyleSheet.create({
  unseen: { opacity: 0 },
});
