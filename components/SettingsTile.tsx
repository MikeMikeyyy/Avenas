import type { ReactNode } from "react";
import { View, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SETTINGS_TILE, SETTINGS_TILES, type SettingsTileColor } from "../constants/theme";

// ─── A setting's icon on its coloured tile ────────────────────────────────────
// Bevel's look (user request, 2026-12-09): a small rounded square in the
// setting's own colour, light at its top right and deep at its bottom left,
// with the icon white on it (ON_FILL, a filled glyph SETTINGS_TILE.icon big).
// The colours and the shape are in constants/theme.ts (SETTINGS_TILES).
//
// The view clips the gradient to its corners, which are iOS's continuous
// curve, as every tile in iOS's own Settings.

interface Props {
  color: SettingsTileColor;
  /** The icon, drawn in ON_FILL. */
  children: ReactNode;
}

export default function SettingsTile({ color, children }: Props) {
  return (
    <View style={styles.tile}>
      <LinearGradient
        colors={SETTINGS_TILES[color]}
        locations={SETTINGS_TILE.locations}
        start={SETTINGS_TILE.start}
        end={SETTINGS_TILE.end}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: SETTINGS_TILE.size,
    height: SETTINGS_TILE.size,
    borderRadius: SETTINGS_TILE.radius,
    borderCurve: "continuous",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
});
