import Svg, { Path } from "react-native-svg";

/** A poll, three bars as its answers are: one on a group's board, and New Poll
 *  (the group board's canvas, 2026-12-13). */
export default function PollIcon({ size = 24, color = "#000" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M5 20V10M12 20V4M19 20v-7" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
