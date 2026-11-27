import { useWindowDimensions } from "react-native";

/** The onboarding mockups' card width: a Workout tab card's on a 390pt phone
 *  (350, the page's 20pt sides off), and as wide as fits on a narrower one. */
export function useMockupWidth(): number {
  const { width } = useWindowDimensions();
  return Math.min(350, width - 40);
}
