// The pictures in the app tour's pop-ups: what a step is about, drawn small in
// the app's own pieces and colours. They're an example and nobody's: nothing
// here reads or saves anything, and none of it takes a tap. The ones there to
// be tried (a program built, a workout, a send) are in TourPractice.tsx, on
// the same card.

import { useEffect, type ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import Reanimated, {
  Easing, Extrapolation, interpolate, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle, Path, Polyline } from "react-native-svg";

import AiBadge from "../AiBadge";
import Avatar from "../Avatar";
import DrawnIcon from "../DrawnIcon";
import ExerciseImage from "../ExerciseImage";
import FailureTag from "../FailureTag";
import SettingsTile from "../SettingsTile";
import BuilderMark from "../icons/BuilderMark";
import ChatIcon from "../icons/ChatIcon";
import InsightsMark from "../icons/InsightsMark";
import PlatesIcon from "../icons/PlatesIcon";
import ProgramsIcon from "../icons/ProgramsIcon";
import SendIcon from "../icons/SendIcon";
import GroupAvatar from "../trainer/GroupAvatar";
import { GreenFill } from "../GlassButton";
import MemberStack from "../trainer/MemberStack";
import WeekRecap from "../trainer/WeekRecap";
import { BookIcon } from "./TourOrb";
import { TOUR_COMPARE, TOUR_EXTRAS, TOUR_PLUS_MENU, type TourExtraId } from "../../constants/appTour";
import { cardButton, pillGlow } from "../../constants/buttons";
import { sentGradient } from "../../constants/chat";
import { PROGRESS_ICON } from "../../constants/tabIcons";
import {
  ACCT,
  APP_DARK,
  APP_LIGHT,
  AURORA,
  FontFamily,
  NEU_BG,
  NEU_BG_DARK,
  ON_FILL,
  ORB_PASTELS,
  REPLACED_ORANGE,
  SETTINGS_TILE,
  WARMUP_ORANGE,
  accentTextColor,
  compareBlue,
  compareBlueText,
  dropTextColor,
  greenButton,
  replacedTextColor,
  tourInk,
  type SettingsTileColor,
} from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { exampleLift, groupLifted } from "../../utils/appTour";
import type { BadgeKind } from "../../utils/setMarks";

const AnimatedPath = Reanimated.createAnimatedComponent(Path);

// ─── What they're drawn on ───────────────────────────────────────────────────

/** A pastel's mark on a picture's card: its own ink, which a dark card
 *  swallows, so there it's the colour the pastel glows in. */
function pastelMark(name: keyof typeof ORB_PASTELS, isDark: boolean): string {
  const pastel = ORB_PASTELS[name];
  return isDark ? pastel.glow : pastel.light.ink;
}

/** A picture's words. They grow with the phone's text size, as far as the
 *  picture they're in has room for. */
export function Say(props: TextProps) {
  return <Text maxFontSizeMultiplier={1.15} {...props} />;
}

/** The card a picture is on. */
export function DemoCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { isDark } = useTheme();
  const ink = tourInk(isDark);
  return (
    <View style={[styles.card, ink.cardShade, { backgroundColor: ink.card, borderColor: ink.cardEdge }, style]}>
      {children}
    </View>
  );
}

/** A green button as it's drawn in a picture: nothing to tap. */
function Pilled({ label, icon, height, style }: { label: string; icon?: ReactNode; height: number; style?: StyleProp<ViewStyle> }) {
  const { isDark } = useTheme();
  return (
    <View style={[styles.pilled, pillGlow(greenButton(isDark).glow, 0.3, isDark), { height }, style]}>
      <GreenFill radius={height / 2} />
      {icon}
      <Say style={styles.pilledText} numberOfLines={1}>{label}</Say>
    </View>
  );
}

/** A program on its own line: its mark, its name and what there is of it. */
export function ProgramLine({ name, sub, end, boxed = false }: { name: string; sub: string; end?: ReactNode; boxed?: boolean }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={[styles.programLine, boxed && [styles.programBox, { borderColor: t.div }]]}>
      <View style={styles.programMark}>
        <ProgramsIcon size={19} color={accentTextColor(isDark)} />
      </View>
      <View style={styles.fills}>
        <Say style={[styles.name15, { color: t.tp }]}>{name}</Say>
        <Say style={[styles.sub12, { color: t.ts }]}>{sub}</Say>
      </View>
      {end}
    </View>
  );
}

/** An exercise's picture. */
export function ExercisePhoto({ id, size }: { id: string; size: number }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return <ExerciseImage exerciseId={id} size={size} radius={10} backgroundColor={t.div} fallbackColor={t.ts} />;
}

/** A set's number, as the builder has it (app/new-program.tsx): a warm-up's W,
 *  a drop set's D, a failure set's red F on its corner. */
export function SetBadge({ label, kind }: { label: string; kind: BadgeKind }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = kind === "warmup" ? WARMUP_ORANGE : kind === "drop" ? dropTextColor(isDark) : null;
  return (
    <View style={[styles.badge, { borderColor: ink ?? t.div }]}>
      <Say style={[styles.badgeText, { color: ink ?? t.tp }]}>{label}</Say>
      <FailureTag show={kind === "failure"} on="badge" spoken={false} />
    </View>
  );
}

/** Someone who's in the tour's pictures and nowhere else. */
export const TOUR_PEOPLE = [
  { id: "tour-sam", name: "Sam Taylor", first: "Sam", initials: "ST" },
  { id: "tour-alex", name: "Alex Kim", first: "Alex", initials: "AK" },
  { id: "tour-riley", name: "Riley Chen", first: "Riley", initials: "RC" },
] as const;
const [SAM] = TOUR_PEOPLE;

// ─── The AI: its two pages ───────────────────────────────────────────────────

const AI_PAGES = [
  { name: "Build with AI", where: "At the top of My Programs", Mark: BuilderMark },
  { name: "Insights", where: "Further down Home", Mark: InsightsMark },
] as const;

export function AiDemo() {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <DemoCard style={styles.rows}>
      {AI_PAGES.map((page, i) => (
        <View key={page.name} style={[styles.row, i > 0 && [styles.lined, { borderTopColor: t.div }]]}>
          <AiBadge Mark={page.Mark} size={40} radius={12} markSize={24} isDark={isDark} glow={0.5} flat />
          <View style={styles.fills}>
            <Say style={[styles.name16, { color: t.tp }]}>{page.name}</Say>
            <Say style={[styles.sub13, { color: t.ts }]}>{page.where}</Say>
          </View>
        </View>
      ))}
    </DemoCard>
  );
}

// ─── The Journal: its days ───────────────────────────────────────────────────

/** Three weeks: t a day trained, r one off, + the one still to be logged,
 *  o today, . a day to come. */
const CALENDAR = ["ttrtrtr", "trt+rtr", "ttro..."];

export function CalendarDemo() {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = tourInk(isDark);
  const lilac = pastelMark("blush", isDark);

  // The day to tap breathes.
  const breath = useSharedValue(0);
  useEffect(() => {
    breath.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }), -1, true));
  }, [breath]);
  const addStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.12 * breath.get() }] }));

  return (
    <DemoCard style={styles.calendar}>
      <View style={styles.calWeek}>
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <Say key={i} style={[styles.calDay, { color: t.ts }]}>{d}</Say>
        ))}
      </View>
      {CALENDAR.map(week => (
        <View key={week} style={[styles.calWeek, styles.calRow]}>
          {[...week].map((d, i) => {
            if (d === "+") {
              return (
                <Reanimated.View key={i} style={[styles.calCell, styles.calAdd, { borderColor: lilac }, addStyle]}>
                  <Ionicons name="add" size={14} color={lilac} />
                </Reanimated.View>
              );
            }
            const look = d === "t" ? { backgroundColor: ACCT }
              : d === "r" ? { backgroundColor: ink.rest }
              : d === "o" ? { borderWidth: 2, borderColor: ACCT }
              : { backgroundColor: t.div };
            return <View key={i} style={[styles.calCell, look]} />;
          })}
        </View>
      ))}
    </DemoCard>
  );
}

// ─── Progress: a lift's chart ────────────────────────────────────────────────
// One lift's and nothing else: a muscle radar beside it "doesnt show anything
// for bench press" (user feedback, 2026-12-11).

/** Its eight weeks, in the chart's own points (312 by 92). */
const WEEKS = [[6, 80], [48, 73], [91, 75], [134, 58], [177, 52], [220, 37], [263, 33], [304, 12]] as const;
const LINE = `M${WEEKS.map(([x, y]) => `${x} ${y}`).join("L")}`;
/** The line's length, a little over. */
const LINE_LENGTH = 320;
const DRAW = { duration: 1100, easing: Easing.out(Easing.cubic) };
const DRAW_AFTER = 250;

export function ProgressDemo({ isKg }: { isKg: boolean }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { from, to, gain } = exampleLift(isKg);
  const left = useSharedValue(LINE_LENGTH);
  useEffect(() => {
    left.set(withDelay(DRAW_AFTER, withTiming(0, DRAW)));
  }, [left]);
  const line = useAnimatedProps(() => ({ strokeDashoffset: left.get() }));
  return (
    <DemoCard style={styles.padded}>
      <View style={styles.chartHead}>
        <Say style={[styles.fills, styles.name16, { color: t.tp }]}>Bench Press</Say>
        <View style={styles.chip}>
          <Say style={[styles.chipText, { color: accentTextColor(isDark) }]}>{gain}</Say>
        </View>
      </View>
      {/* As wide as there's room for, to the chart's own shape. */}
      <View style={styles.chart}>
        <Svg width="100%" height="100%" viewBox="0 0 312 92" fill="none">
          <Path d="M0 14H312M0 48H312M0 82H312" stroke={t.div} strokeWidth={1} strokeDasharray={[3, 4]} />
          <Path d={`${LINE}V82H${WEEKS[0][0]}Z`} fill={ACCT} fillOpacity={0.16} />
          <AnimatedPath
            d={LINE} stroke={ACCT} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={[LINE_LENGTH, LINE_LENGTH]} animatedProps={line}
          />
          {WEEKS.map(([x, y], i) => (i < WEEKS.length - 1
            ? <Circle key={x} cx={x} cy={y} r={3.5} fill={ACCT} />
            : <Circle key={x} cx={x} cy={y} r={6} fill={ACCT} stroke={isDark ? NEU_BG_DARK : NEU_BG} strokeWidth={2.5} />
          ))}
        </Svg>
      </View>
      <View style={styles.chartFoot}>
        <Say style={[styles.sub13, { color: t.ts }]}>{"Week 1  "}<Text style={[styles.bold, { color: t.tp }]}>{from}</Text></Say>
        <Say style={[styles.sub13, { color: t.ts }]}>{`Week ${WEEKS.length}  `}<Text style={[styles.bold, { color: t.tp }]}>{to}</Text></Say>
      </View>
    </DemoCard>
  );
}

// ─── Progress: two programs compared ─────────────────────────────────────────
// As the page has them (components/progress/CompareHeader.tsx and
// CompareLiftList.tsx): the two programs, then each lift with a little line
// for each, green's over blue's, both from the same start, and how far each
// took it.

/** A lift's two lines: how wide, and where each one's band is. */
const LINES_W = 96;
const LINES_H = 38;
const BAND_H = 13;
const GREEN_FOOT = 16;
const BLUE_FOOT = 35;
/** Ways up, as shares of how far it gets. */
const CLIMBS = [
  [0, 0.2, 0.16, 0.45, 0.55, 0.8, 1],
  [0, 0.12, 0.4, 0.36, 0.6, 0.72, 1],
  [0, 0.3, 0.42, 0.66, 0.6, 0.88, 1],
] as const;

/** A line up its band from `foot`, as far up it as `share`. */
function climbing(climb: readonly number[], foot: number, share: number): string {
  return climb.map((c, i) => `${(2 + (i * (LINES_W - 4)) / (climb.length - 1)).toFixed(1)},${(foot - c * share * BAND_H).toFixed(1)}`).join(" ");
}

function ComparedLift({ at, drawn }: {
  at: number;
  /** How far the lines have drawn out, 0 to 1. */
  drawn: SharedValue<number>;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { name, green, blue } = TOUR_COMPARE.lifts[at];
  const most = Math.max(green, blue);
  // Drawn out left to right, each number coming in as its line reaches it.
  const lines = useAnimatedStyle(() => ({ width: LINES_W * drawn.get() }));
  const gains = useAnimatedStyle(() => ({ opacity: interpolate(drawn.get(), [0.7, 1], [0, 1], Extrapolation.CLAMP) }));
  return (
    <View style={[styles.lift, styles.lined, { borderTopColor: t.div }]}>
      <Say style={[styles.fills, styles.liftName, { color: t.tp }]}>{name}</Say>
      <View style={styles.lines}>
        <Reanimated.View style={[styles.linesDrawn, lines]}>
          <Svg width={LINES_W} height={LINES_H}>
            <Polyline
              points={climbing(CLIMBS[at % CLIMBS.length], GREEN_FOOT, green / most)}
              fill="none" stroke={ACCT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            />
            <Polyline
              points={climbing(CLIMBS[(at + 1) % CLIMBS.length], BLUE_FOOT, blue / most)}
              fill="none" stroke={compareBlue(isDark)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            />
          </Svg>
        </Reanimated.View>
      </View>
      <Reanimated.View style={[styles.gains, gains]}>
        <Say style={[styles.gain, { color: ACCT }]}>{`▲ ${green}%`}</Say>
        <Say style={[styles.gain, { color: compareBlueText(isDark) }]}>{`▲ ${blue}%`}</Say>
      </Reanimated.View>
    </View>
  );
}

export function CompareDemo({ short }: {
  /** With a lift fewer. */
  short: boolean;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { green, blue } = TOUR_COMPARE;
  const lifts = short ? TOUR_COMPARE.lifts.slice(0, -1) : TOUR_COMPARE.lifts;
  const drawn = useSharedValue(0);
  useEffect(() => {
    drawn.set(withDelay(DRAW_AFTER, withTiming(1, DRAW)));
  }, [drawn]);
  const sides = [
    { ...green, dot: { backgroundColor: ACCT } },
    { ...blue, dot: { borderWidth: 2.5, borderColor: compareBlue(isDark) } },
  ];
  return (
    <DemoCard>
      <View style={styles.sides}>
        {sides.map(side => (
          <View key={side.name} style={styles.side}>
            <View style={[styles.sideDot, side.dot]} />
            <Say style={[styles.fills, styles.name15, { color: t.tp }]}>{side.name}</Say>
            <Say style={[styles.sideStatus, { color: t.ts }]}>{side.status}</Say>
          </View>
        ))}
      </View>
      {lifts.map((lift, i) => <ComparedLift key={lift.name} at={i} drawn={drawn} />)}
    </DemoCard>
  );
}

// ─── The Trainer tab: yours ──────────────────────────────────────────────────

const YOUR_TRAINER = { id: "tour-jordan", name: "Jordan Miles", initials: "JM" };

export function TrainerDemo() {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <DemoCard style={styles.padded}>
      <View style={styles.person}>
        <Avatar initials={YOUR_TRAINER.initials} size={40} colorKey={YOUR_TRAINER.id} textStyle={styles.initials} />
        <View style={styles.fills}>
          <Say style={[styles.name15, { color: t.tp }]}>{YOUR_TRAINER.name}</Say>
          <Say style={[styles.sub12, { color: t.ts }]}>Your trainer</Say>
        </View>
        <View style={[styles.round34, cardButton(t)]}>
          <ChatIcon size={17} color={t.tp} />
        </View>
      </View>
      <Bubble words="Great week! Here's your next block." />
      <View style={styles.gap9}>
        <ProgramLine boxed name="Strength Block" sub="8 weeks" end={<Pilled label="Accept" height={34} style={styles.accept} />} />
      </View>
    </DemoCard>
  );
}

/** A message from somebody else. */
function Bubble({ words }: { words: string }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={[styles.bubble, { backgroundColor: tourInk(isDark).quiet }]}>
      <Say style={[styles.bubbleText, { color: t.tp }]}>{words}</Say>
    </View>
  );
}

// ─── Reviews, a client, messages and a group ─────────────────────────────────

export function ReviewDemo() {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const orange = replacedTextColor(isDark);
  return (
    <DemoCard style={styles.padded}>
      <View style={styles.person}>
        <Avatar initials={SAM.initials} size={36} colorKey={SAM.id} textStyle={styles.initials} />
        <Say style={[styles.fills, styles.name15, { color: t.tp }]}>{`${SAM.first}'s program`}</Say>
        <View style={[styles.state, { backgroundColor: `${REPLACED_ORANGE}29` }]}>
          <Say style={[styles.stateText, { color: orange }]}>To review</Say>
        </View>
      </View>
      <View style={[styles.change, { borderTopColor: t.div }]}>
        <Say style={[styles.fills, styles.changeText, { color: t.tp }]}>Bench Press</Say>
        <Say style={[styles.changeText, styles.struck, { color: t.ts }]}>3 × 12</Say>
        <Ionicons name="arrow-forward" size={15} color={t.ts} />
        <Say style={[styles.changeText, styles.bold, { color: orange }]}>4 × 8</Say>
      </View>
      <Bubble words="Fewer reps, go heavier here." />
      <Pilled label={`Send Back to ${SAM.first}`} icon={<SendIcon size={16} color={ON_FILL} />} height={42} style={styles.gap11} />
    </DemoCard>
  );
}

export function ClientDemo() {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const pages = [
    { word: "Progress", wash: `${compareBlue(isDark)}33`, icon: <DrawnIcon drawing={PROGRESS_ICON} size={19} color={compareBlueText(isDark)} /> },
    { word: "Journal", wash: `${ORB_PASTELS.blush.glow}47`, icon: <BookIcon size={18} color={pastelMark("blush", isDark)} /> },
    { word: "Programs", wash: `${AURORA.aqua}38`, icon: <ProgramsIcon size={19} color={pastelMark("aqua", isDark)} /> },
  ];
  return (
    <DemoCard style={styles.padded}>
      <View style={styles.person}>
        <Avatar initials={SAM.initials} size={40} colorKey={SAM.id} textStyle={styles.initials} />
        <View style={styles.fills}>
          <Say style={[styles.name16, { color: t.tp }]}>{SAM.name}</Say>
          <Say style={[styles.sub12, { color: t.ts }]}>Push Pull Legs, week 3 of 8</Say>
        </View>
      </View>
      <View style={styles.pages}>
        {pages.map(p => (
          <View key={p.word} style={[styles.page, cardButton(t)]}>
            <View style={[styles.round36, { backgroundColor: p.wash }]}>{p.icon}</View>
            <Say style={[styles.pageWord, { color: t.tp }]}>{p.word}</Say>
          </View>
        ))}
      </View>
    </DemoCard>
  );
}

/** A voice message's sound, as tall as each moment of it was loud. */
const WAVE = [5, 9, 14, 8, 17, 12, 6, 15, 18, 10, 7, 13, 9, 16, 11, 5, 8, 12, 7, 4];

export function ChatDemo() {
  return (
    <DemoCard style={styles.padded}>
      <View style={styles.first}>
        <Bubble words="Squats felt so good today!" />
      </View>
      <LinearGradient colors={sentGradient("green")} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.voice}>
        <Ionicons name="play" size={17} color={ON_FILL} />
        <View style={styles.wave}>
          {WAVE.map((h, i) => <View key={i} style={[styles.waveBar, { height: h }]} />)}
        </View>
        <Say style={styles.voiceTime}>0:14</Say>
      </LinearGradient>
      <View style={styles.sentProgram}>
        <ProgramLine boxed name="Leg Day Plus" sub="Program, 6 weeks" />
      </View>
    </DemoCard>
  );
}

export function GroupDemo({ isKg, short }: {
  isKg: boolean;
  /** Without its latest win. */
  short: boolean;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <DemoCard style={styles.rows}>
      <View style={styles.row}>
        <GroupAvatar size={36} isDark={isDark} colorKey="tour-crew" flat />
        <Say style={[styles.fills, styles.name16, { color: t.tp }]}>Monday Crew</Say>
        <MemberStack
          members={TOUR_PEOPLE.map(p => ({ id: p.id, initials: p.initials }))}
          size={26} overlap={9} isDark={isDark} ringColor={isDark ? NEU_BG_DARK : NEU_BG} countColor={t.ts}
        />
      </View>
      <View style={[styles.lined, { borderTopColor: t.div }]}>
        <WeekRecap
          stats={[{ value: "12", label: "Workouts" }, { value: "3", label: "PRs" }, groupLifted(isKg)]}
          isDark={isDark}
        />
      </View>
      {short ? null : (
        <View style={[styles.win, styles.lined, { borderTopColor: t.div }]}>
          <Say style={[styles.fills, styles.winText, { color: t.ts }]}>
            <Text style={[styles.bold, { color: t.tp }]}>{SAM.first}</Text>
            {" hit a "}
            <Text style={[styles.bold, { color: t.tp }]}>Bench Press</Text>
            {" PR"}
          </Say>
          <Say style={[styles.sub12, { color: t.ts }]}>2h</Say>
        </View>
      )}
    </DemoCard>
  );
}

// ─── The hidden extras ───────────────────────────────────────────────────────

const glyph = (name: "calendar" | "copy" | "eye" | "phone-portrait" | "apps") => <Ionicons name={name} size={SETTINGS_TILE.icon} color={ON_FILL} />;

/** Each one's tile, as a setting's. */
const EXTRA_TILES: Record<TourExtraId, { tile: SettingsTileColor; icon: ReactNode }> = {
  reorder: { tile: "emerald", icon: glyph("calendar") },
  copy: { tile: "blue", icon: glyph("copy") },
  how: { tile: "lavender", icon: glyph("eye") },
  plates: { tile: "amber", icon: <PlatesIcon size={20} color={ON_FILL} /> },
  lock: { tile: "pink", icon: glyph("phone-portrait") },
  widgets: { tile: "sky", icon: glyph("apps") },
};

export function ExtrasDemo() {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <DemoCard style={styles.rows}>
      {TOUR_EXTRAS.map((e, i) => (
        <View key={e.id} style={[styles.extra, i > 0 && [styles.lined, { borderTopColor: t.div }]]}>
          <SettingsTile flat color={EXTRA_TILES[e.id].tile}>{EXTRA_TILES[e.id].icon}</SettingsTile>
          <View style={styles.fills}>
            <Say style={[styles.name15, { color: t.tp }]}>{e.name}</Say>
            <Say style={[styles.sub13, { color: t.ts }]}>{e.what}</Say>
          </View>
        </View>
      ))}
    </DemoCard>
  );
}

// ─── The + menu, where there's no + to open it over ──────────────────────────

export function PlusMenuDemo() {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <DemoCard style={styles.rows}>
      {TOUR_PLUS_MENU.map((word, i) => (
        <View key={word} style={[styles.extra, i > 0 && [styles.lined, { borderTopColor: t.div }]]}>
          <Say style={[styles.name15, { color: t.tp }]}>{word}</Say>
        </View>
      ))}
    </DemoCard>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 20, borderWidth: 1, shadowOffset: { width: 0, height: 6 }, shadowRadius: 12 },
  padded: { padding: 13 },
  fills: { flex: 1, minWidth: 0 },
  bold: { fontFamily: FontFamily.bold },
  gap9: { marginTop: 9 },
  gap11: { marginTop: 11 },

  name15: { fontFamily: FontFamily.bold, fontSize: 15, lineHeight: 20 },
  name16: { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 21 },
  sub12: { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 16 },
  sub13: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  initials: { fontFamily: FontFamily.bold, fontSize: 13 },

  pilled: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  pilledText: { fontFamily: FontFamily.bold, fontSize: 14, color: ON_FILL },
  accept: { paddingHorizontal: 15 },

  programLine: { flexDirection: "row", alignItems: "center", gap: 11 },
  programBox: { borderWidth: 1, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12 },
  programMark: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: `${ACCT}2E` },

  badge: { width: 28, height: 28, borderRadius: 6, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  badgeText: { fontFamily: FontFamily.semibold, fontSize: 15 },

  rows: { paddingVertical: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  extra: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 14 },
  lined: { borderTopWidth: 1 },

  calendar: { paddingTop: 12, paddingBottom: 14, paddingHorizontal: 14 },
  calWeek: { flexDirection: "row", justifyContent: "space-between" },
  calRow: { marginTop: 8 },
  calDay: { width: 36, textAlign: "center", fontFamily: FontFamily.semibold, fontSize: 12 },
  calCell: { width: 36, height: 18, borderRadius: 7 },
  calAdd: { borderWidth: 2, borderStyle: "dashed", alignItems: "center", justifyContent: "center" },

  chartHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  chip: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: `${ACCT}2E` },
  chipText: { fontFamily: FontFamily.bold, fontSize: 12, lineHeight: 16 },
  chart: { marginTop: 8, aspectRatio: 312 / 92 },
  chartFoot: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginTop: 6 },

  sides: { gap: 6, paddingTop: 11, paddingBottom: 10, paddingHorizontal: 14 },
  side: { flexDirection: "row", alignItems: "center", gap: 10 },
  sideDot: { width: 10, height: 10, borderRadius: 5 },
  sideStatus: { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 18 },
  lift: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7, paddingHorizontal: 14 },
  liftName: { fontFamily: FontFamily.semibold, fontSize: 14.5, lineHeight: 19 },
  lines: { width: LINES_W, height: LINES_H },
  linesDrawn: { height: LINES_H, overflow: "hidden" },
  gains: { minWidth: 44, height: LINES_H, alignItems: "flex-end", justifyContent: "space-between" },
  gain: { fontFamily: FontFamily.bold, fontSize: 12.5, lineHeight: 17 },

  person: { flexDirection: "row", alignItems: "center", gap: 11 },
  round34: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  round36: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  bubble: { alignSelf: "flex-start", marginTop: 11, borderRadius: 18, borderBottomLeftRadius: 6, paddingVertical: 9, paddingHorizontal: 13 },
  bubbleText: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 19 },

  state: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  stateText: { fontFamily: FontFamily.bold, fontSize: 12, lineHeight: 16 },
  change: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 11, paddingTop: 11, borderTopWidth: 1 },
  changeText: { fontFamily: FontFamily.semibold, fontSize: 15 },
  struck: { textDecorationLine: "line-through" },

  pages: { flexDirection: "row", gap: 8, marginTop: 12 },
  page: { flex: 1, alignItems: "center", gap: 6, borderRadius: 16, paddingTop: 10, paddingBottom: 8 },
  pageWord: { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 17 },

  first: { marginTop: -11 },
  voice: { alignSelf: "flex-end", marginTop: 13, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 18, borderBottomRightRadius: 6, paddingVertical: 10, paddingHorizontal: 14 },
  wave: { flexDirection: "row", alignItems: "center", gap: 2.5, height: 20 },
  waveBar: { width: 2.5, borderRadius: 2, backgroundColor: ON_FILL },
  voiceTime: { fontFamily: FontFamily.semibold, fontSize: 12, color: ON_FILL },
  sentProgram: { alignSelf: "flex-end", width: 226, marginTop: 9 },

  win: { flexDirection: "row", alignItems: "baseline", gap: 8, paddingVertical: 10, paddingHorizontal: 14 },
  winText: { fontFamily: FontFamily.regular, fontSize: 13.5, lineHeight: 18 },
});
