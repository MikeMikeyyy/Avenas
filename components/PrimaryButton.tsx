import { Text, View, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import BounceButton from "./BounceButton";
import { BTN_SLATE, BTN_SLATE_DARK, FontFamily, fillInk } from "../constants/theme";
import { PILL_H, filledSurface, pill } from "../constants/buttons";

// The slate primary button, as onboarding's CTAs: grey slate on light,
// off-white on dark (Home's Start Workout button is the grey slate in both).
// On the sign-in pages (`short`, the height of their Apple and Google
// buttons), the pages after them, Edit Profile and Change Password.
interface Props {
  label: string;
  onPress: () => void;
  dark: boolean;
  /** Off: nothing to save yet, or saving it. Its colour fades, its words don't. */
  disabled?: boolean;
  /** Off, it keeps its colour, as onboarding's Next does, and only takes no
   *  taps: Log In and Continue with Email, which read as a grey button while
   *  the boxes were still empty and while they said "Please wait…" (user
   *  request, 2026-12-23). */
  solid?: boolean;
  /** The action needs the server (BounceButton's). */
  needsConnection?: boolean;
  /** As tall as the app's other pills. */
  short?: boolean;
  /** Where it sits: margins. */
  style?: StyleProp<ViewStyle>;
  /** Defaults to the label, which some change while they're busy. */
  accessibilityLabel?: string;
}

export default function PrimaryButton({ label, onPress, dark, disabled = false, solid = false, needsConnection, short = false, style, accessibilityLabel }: Props) {
  const fill = dark ? BTN_SLATE_DARK : BTN_SLATE;
  const cast: ViewStyle = { ...SHADOW, shadowColor: dark ? "rgba(0,0,0,0.2)" : "rgba(0,0,0,0.45)" };

  return (
    <BounceButton
      onPress={() => { if (!disabled) onPress(); }}
      needsConnection={needsConnection}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={disabled ? { disabled: true } : undefined}
    >
      {blocked => {
        // Offline it still fades: a tap there says why.
        const off = blocked || (disabled && !solid);
        return (
          <View style={[short ? styles.short : styles.btn, filledSurface(fill, cast, off)]}>
            <Text style={[styles.text, { color: fillInk(fill, dark, off) }]}>{label}</Text>
          </View>
        );
      }}
    </BounceButton>
  );
}

const SHADOW: ViewStyle = { shadowOffset: { width: 4, height: 4 }, shadowOpacity: 0.5, shadowRadius: 8 };

const styles = StyleSheet.create({
  btn:   { borderRadius: 28, paddingVertical: 17, alignItems: "center", justifyContent: "center" },
  short: { ...pill(PILL_H) },
  text:  { fontFamily: FontFamily.bold, fontSize: 17, letterSpacing: 0.3 },
});
