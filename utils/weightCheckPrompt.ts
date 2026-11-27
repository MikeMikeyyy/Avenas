// utils/weightCheckPrompt.ts
//
// The typo guard's questions (utils/weightCheck.ts says when one asks). The
// way out ("Fix It", "Show Me", "Go Back") is the cancel button, the bold one
// on iOS, so a tap that wasn't read logs nothing.

import { Alert } from "react-native";
import { weightCheckMessage, weightChecksMessage, type WeightCheck } from "./weightCheck";

/** Before a set is ticked: "Fix It" leaves it unticked (`onFix`, back to its
 *  weight), "Yes, Log It" ticks it (`onConfirm`). */
export function askWeightCheck(
  name: string,
  check: WeightCheck,
  isKg: boolean,
  { onFix, onConfirm }: { onFix: () => void; onConfirm: () => void },
): void {
  Alert.alert("Check the Weight", weightCheckMessage(name, check, isKg), [
    { text: "Fix It", style: "cancel", onPress: onFix },
    { text: "Yes, Log It", onPress: onConfirm },
  ]);
}

/** Before a session is saved, about every ticked set that asks: `fixLabel`
 *  goes back to them (`onFix`), "It's Right" / "They're Right" saves
 *  (`onConfirm`). */
export function askWeightChecks(
  items: readonly { name: string; check: WeightCheck }[],
  isKg: boolean,
  { fixLabel, onFix, onConfirm }: { fixLabel: string; onFix: () => void; onConfirm: () => void },
): void {
  const many = items.length > 1;
  Alert.alert(many ? "Check the Weights" : "Check the Weight", weightChecksMessage(items, isKg), [
    { text: fixLabel, style: "cancel", onPress: onFix },
    { text: many ? "They're Right" : "It's Right", onPress: onConfirm },
  ]);
}
