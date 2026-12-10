// components/MuscleRadar.tsx
//
// A session's sets by muscle group as a six-sided chart, Chest at the top: its
// rings and spokes, the shape of the sets reaching out to each group's share
// of the most, and each group's name round it. A group with none still shows
// a sliver, as Progress's chart does. Drawn on the Muscles page after Finish
// (components/summary/WorkoutSummaryPages.tsx) and on a shared workout's
// story (components/story/WorkoutStoryView.tsx), each in its page's colours.

import { View } from "react-native";
import Svg, { Line, Polygon, Text as SvgText } from "react-native-svg";

import { FontFamily } from "../constants/theme";
import { RADAR_GROUPS } from "../utils/muscleGroups";
import type { StoryMuscle } from "../utils/workoutStory";

/** Its colours: the rings and spokes, the shape's edge and fill, the names. */
export type RadarInk = { grid: string; line: string; fill: string; label: string };

/** Room left round the outer ring for the names. */
const LABEL_ROOM = 34;

export default function MuscleRadar({ muscles, size, ink }: {
  /** The groups trained, most sets first (WorkoutStory.muscles). */
  muscles: readonly StoryMuscle[];
  size: number;
  ink: RadarInk;
}) {
  const most = muscles[0]?.sets ?? 1;
  const c = size / 2;
  const r = size / 2 - LABEL_ROOM;
  const pt = (i: number, v: number) => {
    const a = ((-90 + 60 * i) * Math.PI) / 180;
    return [c + r * v * Math.cos(a), c + r * v * Math.sin(a)] as const;
  };
  const poly = (v: (i: number) => number) => RADAR_GROUPS.map((_, i) => pt(i, v(i)).map(n => n.toFixed(1)).join(",")).join(" ");
  const setsOf = (g: string) => muscles.find(m => m.group === g)?.sets ?? 0;
  const shape = poly(i => Math.max(0.05, setsOf(RADAR_GROUPS[i]) / most));
  const label = muscles.map(m => `${m.group} ${m.sets}`).join(", ");
  return (
    <View accessible accessibilityLabel={`Sets by muscle: ${label}`}>
      <Svg width={size} height={size}>
        {[0.25, 0.5, 0.75, 1].map(v => (
          <Polygon key={v} points={poly(() => v)} fill="none" stroke={ink.grid} strokeWidth={1} />
        ))}
        {RADAR_GROUPS.map((g, i) => {
          const [x, y] = pt(i, 1);
          return <Line key={g} x1={c} y1={c} x2={x} y2={y} stroke={ink.grid} strokeWidth={1} />;
        })}
        <Polygon points={shape} fill={ink.fill} stroke={ink.line} strokeWidth={2.5} strokeLinejoin="round" />
        {RADAR_GROUPS.map((g, i) => {
          const [x, y] = pt(i, 1.24);
          return (
            <SvgText key={g} x={x} y={y + 4} textAnchor="middle" fontFamily={FontFamily.bold} fontSize={12} fill={ink.label}>{g}</SvgText>
          );
        })}
      </Svg>
    </View>
  );
}
