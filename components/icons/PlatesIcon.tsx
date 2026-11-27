import Svg, { Path, Rect } from "react-native-svg";

/** A bar with a big and a small plate each side: the plates key on the
 *  Workout tab's keyboard tools, which opens the Plate Calculator
 *  (components/PlateCalculatorSheet.tsx). */
export default function PlatesIcon({ size = 24, color = "#000" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M1.5 12H22.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <Rect x={5} y={5} width={3} height={14} rx={1} fill={color} />
      <Rect x={8.8} y={8} width={1.8} height={8} rx={0.8} fill={color} />
      <Rect x={16} y={5} width={3} height={14} rx={1} fill={color} />
      <Rect x={13.4} y={8} width={1.8} height={8} rx={0.8} fill={color} />
    </Svg>
  );
}
