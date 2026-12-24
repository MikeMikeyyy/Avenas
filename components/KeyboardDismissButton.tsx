// Floating "dismiss keyboard" button that hovers just above the keyboard on iOS.
// Mirrors the inline version used in create-custom-exercise / log-workout so the
// down-button looks and behaves identically across every text-entry screen.
// Drop it in as the last child of a screen's root View (a sibling of the scroll
// view); it positions itself absolutely and renders nothing when no keyboard is up.

import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";
import { TouchableOpacity } from "./Touchables";
import Svg, { Path } from "react-native-svg";

import { useTheme } from "../contexts/ThemeContext";
import { KEYBOARD_TOOLS_GAP } from "../constants/floatingBars";

function KeyboardDismissIcon({ color }: { color: string }) {
  return (
    <Svg width={34} height={29} viewBox="0 0 26 22" fill="none">
      <Path d="M2 2.5C2 1.67 2.67 1 3.5 1h19c.83 0 1.5.67 1.5 1.5v10c0 .83-.67 1.5-1.5 1.5h-19C2.67 14 2 13.33 2 12.5v-10z" stroke={color} strokeWidth="1.4" />
      <Path d="M6 5.5h1.2M10 5.5h1.2M14 5.5h1.2M18 5.5h1.2M6 8.5h1.2M10 8.5h1.2M14 8.5h1.2M18 8.5h1.2M8 11.5h10" stroke={color} strokeWidth="1.5" strokeLinecap="round" />
      <Path d="M13 16v4M10.5 18.5l2.5 2.5 2.5-2.5" stroke={color} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export default function KeyboardDismissButton({ onPress }: {
  /** Replaces the plain Keyboard.dismiss(), for a screen that closes something
   *  along with the keyboard (a search pill closes like its X). The handler
   *  must dismiss the keyboard itself. It runs BEFORE anything is dismissed, so
   *  it can still ask which field was focused. */
  onPress?: () => void;
} = {}) {
  const { isDark } = useTheme();
  // From the keyboard already up, for a key that mounts under it (a sheet's
  // Modal mounts its content as it opens).
  const [kbHeight, setKbHeight] = useState(() => (Keyboard.isVisible() ? Keyboard.metrics()?.height ?? 0 : 0));

  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", e => setKbHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardWillHide", () => setKbHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  if (kbHeight === 0 || Platform.OS !== "ios") return null;

  return (
    <TouchableOpacity repeat
      onPress={onPress ?? (() => Keyboard.dismiss())}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel="Dismiss keyboard"
      style={{
        // Its height is KEYBOARD_TOOLS_H, which the rest timer clears.
        position: "absolute",
        right: 10,
        bottom: kbHeight + KEYBOARD_TOOLS_GAP,
        borderRadius: 12,
        paddingHorizontal: 14,
        paddingVertical: 9,
        backgroundColor: isDark ? "rgba(58,58,60,0.97)" : "#fff",
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.15,
        shadowRadius: 4,
        zIndex: 999,
      }}
    >
      <KeyboardDismissIcon color={isDark ? "#fff" : "#333"} />
    </TouchableOpacity>
  );
}
