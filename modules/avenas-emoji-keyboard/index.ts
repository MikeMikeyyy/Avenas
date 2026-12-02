// avenas-emoji-keyboard: the phone's own emoji keyboard, to pick one emoji
// (a held chat message's +, components/trainer/MessageHoldMenu.tsx). The
// native side is ./ios: an invisible field that opens iOS's emoji keyboard,
// every emoji with its search and the ones used most.
//
// iOS only, and only in a build that has it: in Expo Go, on Android and in a
// build from before it, the module isn't there (requireOptionalNativeModule
// says so, never a require that throws as it loads) and the + isn't offered.

import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

type NativeModule = {
  pick(): Promise<string | null>;
  close(): Promise<void>;
};

const native = Platform.OS === "ios" ? requireOptionalNativeModule<NativeModule>("AvenasEmojiKeyboard") : null;

const warn = (op: string, e: unknown) => {
  if (__DEV__) console.warn("[avenas] emojiKeyboard", op, e);
};

/** Whether this build can open the emoji keyboard. */
export const emojiKeyboardAvailable = native != null;

/** Opens the emoji keyboard. Answers with the emoji tapped (the keyboard then
 *  goes), or null once it goes without one: closeEmojiKeyboard(), or not
 *  available here. */
export async function pickEmoji(): Promise<string | null> {
  if (!native) return null;
  try {
    return await native.pick();
  } catch (e) {
    warn("pick", e);
    return null;
  }
}

/** Puts the emoji keyboard away; a pick waiting answers null. */
export function closeEmojiKeyboard(): void {
  if (!native) return;
  native.close().catch(e => warn("close", e));
}
