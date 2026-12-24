// What the + beside a chat's text box opens (user request, 2026-12-02): a
// small menu over the composer's right end, one row per thing to send (Send a
// Program or Send for Review, as the chat allows: the screen's to offer), the
// keyboard put away first. A tap on a row closes it and does that; a tap
// anywhere off it just closes it.
//
// Drawn over the thread inside the screen, never a Modal: each chat already
// has its one (SimpleSheet), where what a row opens then happens. The menu
// itself is components/GlassMenu.tsx, which the Workout tab's + opens too.

import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Pressable } from "../Touchables";

import GlassMenu from "../GlassMenu";

/** One thing the + offers. */
export type AttachOption = {
  key: string;
  label: string;
  icon: (color: string) => ReactNode;
  onPress: () => void;
};

export default function AttachMenu({ options, bottom, right, onClose }: {
  options: AttachOption[];
  /** Its foot's distance from the foot of the view it's drawn in: just over
   *  the composer. */
  bottom: number;
  /** Its right edge's: the composer's. */
  right: number;
  onClose: () => void;
}) {
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" />
      <GlassMenu options={options} onClose={onClose} style={[styles.menu, { bottom, right }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  menu: { position: "absolute", minWidth: 230 },
});
