import { useContext, useEffect, useState, type ReactNode } from "react";
import { View, StyleSheet } from "react-native";
import { GlassView } from "expo-glass-effect";
import { LinearGradient } from "expo-linear-gradient";
import { ORB_GLASS_GLOW, SETTINGS_TILE, SETTINGS_TILES, type SettingsTileColor } from "../constants/theme";
import { useTheme } from "../contexts/ThemeContext";
import { GLASS, GlassWaits } from "./GlassButton";

// ─── A setting's icon on its coloured tile ────────────────────────────────────
// Bevel's look (user request, 2026-12-09): a small rounded square in the
// setting's own colour, light at its top right and deep at its bottom left,
// with the icon white on it (ON_FILL, a filled glyph SETTINGS_TILE.icon big).
// The colours and the shape are in constants/theme.ts (SETTINGS_TILES).
//
// On iOS 26 its colour lies behind clear glass, iOS drawing the glass's own
// edge and shine round the tile, as the exercise menus' circles are (user
// request, 2026-12-23: "make them glassy", Settings and the exercise menus).
// Settings' are the glass alone, as iOS's own Settings (user pick A of three
// tried on the phone); the exercise menus' have a soft glow of the colour
// round them too (`glow`, pick B there, as the menus' circles have). Below iOS 26, and
// `flat` (in something that fades by its opacity, which glass can't be in: the
// app tour's pictures), it's the tile it was, the view clipping the gradient to
// its corners. The glass is never clipped: its shape is its own radius.
//
// Its corners are iOS's continuous curve, as every tile in iOS's own Settings.
// It takes no taps: a row holding it fades its words when pressed, never the
// tile (glass can't fade).

interface Props {
  color: SettingsTileColor;
  /** No glass: for one in something that fades by its opacity. */
  flat?: boolean;
  /** A soft glow of its colour round its glass, as the exercise menus'
   *  circles have (Home's, ORB_GLASS_GLOW): the menus' rows. */
  glow?: boolean;
  /** The icon, drawn in ON_FILL. */
  children: ReactNode;
}

export default function SettingsTile({ color, flat = false, glow = false, children }: Props) {
  const { isDark } = useTheme();
  // Held back while the pop-up step it's in fades in (components/SheetSteps.tsx),
  // as a GlassOrb's is. Fixed as it's mounted.
  const wait = useContext(GlassWaits);
  const [waits] = useState(wait);
  const [waiting, setWaiting] = useState(wait > 0);
  useEffect(() => {
    if (waits === 0) return;
    const timer = setTimeout(() => setWaiting(false), waits);
    return () => clearTimeout(timer);
  }, [waits]);

  const glass = GLASS && !flat;
  const own = SETTINGS_TILES[color];
  const gradient = {
    colors: own,
    locations: SETTINGS_TILE.locations,
    start: SETTINGS_TILE.start,
    end: SETTINGS_TILE.end,
  };

  if (!glass) {
    return (
      <View style={[styles.tile, styles.clip]}>
        <LinearGradient {...gradient} style={StyleSheet.absoluteFill} />
        {children}
      </View>
    );
  }

  const mode = isDark ? "dark" : "light";
  return (
    <View style={styles.shape}>
      <LinearGradient
        pointerEvents="none"
        {...gradient}
        style={[StyleSheet.absoluteFill, styles.shape, glow && {
          shadowColor: own[2],
          shadowOpacity: ORB_GLASS_GLOW[mode],
          shadowRadius: GLOW_REACH,
          shadowOffset: { width: 0, height: GLOW_REACH / 2 },
        }]}
      />
      <GlassView
        glassEffectStyle={waits === 0 ? "clear" : { style: waiting ? "none" : "clear", animate: true }}
        isInteractive={false}
        colorScheme={isDark ? "dark" : "light"}
        style={styles.tile}
      >
        {children}
      </GlassView>
    </View>
  );
}

/** Home's glow is 6pt round a 56pt circle, 3pt down: the same share of a tile. */
const GLOW_REACH = Math.max(3, Math.round(SETTINGS_TILE.size * 6 / 56));

const styles = StyleSheet.create({
  shape: {
    width: SETTINGS_TILE.size,
    height: SETTINGS_TILE.size,
    borderRadius: SETTINGS_TILE.radius,
    borderCurve: "continuous",
  },
  tile: {
    width: SETTINGS_TILE.size,
    height: SETTINGS_TILE.size,
    borderRadius: SETTINGS_TILE.radius,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  clip: { overflow: "hidden" },
});
