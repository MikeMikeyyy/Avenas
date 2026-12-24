// What there is to try in the app tour: a program built (its days, exercises,
// kinds of set and a superset, a step each), a workout and a send, drawn as
// the app draws the real ones. What's been done in them is the tour's own
// state (utils/appTour.ts TourPractice), which goes with it: nothing here
// reaches the phone's storage, the backup, a streak, a chart or anybody else.

import { useEffect, type ReactNode } from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { TouchableOpacity } from "../Touchables";
import Reanimated, {
  Easing, FadeIn, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming,
} from "react-native-reanimated";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";

import BounceButton from "../BounceButton";
import GlassButton, { GLASS } from "../GlassButton";
import { DayMint } from "../DayTypeToggle";
import DumbbellIcon from "../DumbbellIcon";
import NumberBadge from "../NumberBadge";
import PrTrophy from "../PrTrophy";
import SupersetLink from "../SupersetLink";
import SendIcon from "../icons/SendIcon";
import PersonRow, { Tick } from "../trainer/PersonRow";
import { DemoCard, ExercisePhoto, ProgramLine, Say, SetBadge, TOUR_PEOPLE } from "./TourDemos";
import { TOUR_EXERCISES, TOUR_SET_KINDS } from "../../constants/appTour";
import { haloGlow, setInputSurface, PILL_H } from "../../constants/buttons";
import { TROPHY_ICON } from "../../constants/icons";
import type { ProgramSet } from "../../constants/programs";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ON_FILL, accentTextColor, tourInk } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { nextTick, practiceSets, practiceWorkout, sendNames, type TourPractice } from "../../utils/appTour";

/** Something new in a step's picture comes in on a fade. */
const COME_IN = FadeIn.duration(240);

/** The green button under something to try. */
export function TourPill({ label, icon, faded = false, onPress }: {
  label: string;
  icon?: (color: string) => ReactNode;
  /** Nothing picked for it to act on. */
  faded?: boolean;
  onPress: () => void;
}) {
  return (
    // No glass on it: a step of the tour fades in and out.
    <GlassButton
      brand
      flat
      pill
      grow
      size={PILL_H}
      onPress={onPress}
      disabled={faded}
      contentStyle={styles.pillContent}
      accessibilityLabel={label}
    >
      {ink => (
        <>
          {icon?.(ink)}
          <Text style={[styles.pillText, { color: ink }]} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text>
        </>
      )}
    </GlassButton>
  );
}

/** A ring going out from something, round its own shape (`style`), while it's
 *  the thing to tap. */
function TapRing({ on, style }: { on: boolean; style: StyleProp<ViewStyle> }) {
  const ring = useSharedValue(0);
  useEffect(() => {
    if (!on) {
      cancelAnimation(ring);
      ring.set(0);
      return;
    }
    ring.set(withRepeat(withTiming(1, { duration: 1500, easing: Easing.out(Easing.ease) }), -1));
  }, [on, ring]);
  const going = useAnimatedStyle(() => {
    const p = ring.get();
    // Nothing at either end, so it's never seen to stop.
    return { opacity: p === 0 ? 0 : 0.6 * (1 - p), transform: [{ scale: 1 + 0.8 * p }] };
  });
  return <Reanimated.View pointerEvents="none" style={[styles.ring, style, going]} />;
}

// ─── A program: its days ─────────────────────────────────────────────────────

/** The practice program's days, for the ones that aren't rest. */
const DAYS = ["Push", "Pull", "Legs", "Arms"] as const;

export function DaysPractice({ days, onFlip }: { days: readonly boolean[]; onFlip: (day: number) => void }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { quiet } = tourInk(isDark);
  return (
    <DemoCard style={styles.pattern}>
      {DAYS.map((name, i) => {
        const on = days[i];
        return (
          <View key={name} style={[styles.dayRow, i > 0 && [styles.lined, { borderTopColor: t.div }]]}>
            <Say style={[styles.dayNumber, { color: t.ts }]}>{`Day ${i + 1}`}</Say>
            <Say style={[styles.dayName, { color: on ? t.tp : t.ts }]}>{on ? name : "Rest"}</Say>
            <BounceButton repeat
              onPress={() => onFlip(i)}
              accessibilityRole="button"
              accessibilityLabel={`Day ${i + 1}, ${on ? "training" : "rest"}`}
              accessibilityState={{ selected: on }}
            >
              {/* As tall as its row, so there's room for a finger. */}
              <View style={styles.toggleRoom}>
                {/* The builder's pill (components/DayTypeToggle.tsx): on iOS 26
                    its mint without the glass, which the tour can't hold. */}
                <View style={[styles.toggle, on && !GLASS ? [styles.toggleOn, haloGlow(ACCT, 0.35, 6, isDark)] : { backgroundColor: quiet }]}>
                  {on && GLASS ? <DayMint radius={styles.toggle.borderRadius} /> : null}
                  {on
                    ? <DumbbellIcon size={14} color={GLASS ? accentTextColor(isDark) : ON_FILL} />
                    : <Ionicons name="moon-outline" size={13} color={t.ts} />}
                  <Say style={[styles.toggleText, { color: !on ? t.ts : GLASS ? accentTextColor(isDark) : ON_FILL }]}>{on ? "Training" : "Rest"}</Say>
                </View>
              </View>
            </BounceButton>
          </View>
        );
      })}
    </DemoCard>
  );
}

// ─── A program: its exercises ────────────────────────────────────────────────

const LINE_PAD = 12;
const EXERCISE_PHOTO = 42;
/** What an exercise is added with. */
const ADDED_WITH = "3 sets";

/** What's on an exercise's own line: its picture, its name and what's under
 *  it, and what's at its right. */
function ExerciseLine({ exercise, sub, end }: { exercise: number; sub: string; end: ReactNode }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { id, name } = TOUR_EXERCISES[exercise];
  return (
    <>
      <ExercisePhoto id={id} size={EXERCISE_PHOTO} />
      <View style={styles.fills}>
        <Say style={[styles.lineName, { color: t.tp }]}>{name}</Say>
        <Say style={[styles.lineSub, { color: t.ts }]}>{sub}</Say>
      </View>
      {end}
    </>
  );
}

/** An exercise's ···, as its card has. */
function More() {
  const { isDark } = useTheme();
  return <Ionicons name="ellipsis-horizontal" size={21} color={(isDark ? APP_DARK : APP_LIGHT).ts} />;
}

export function ExercisePractice({ picked, onPick, onAdd }: {
  picked: readonly number[];
  onPick: (exercise: number) => void;
  onAdd: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const n = picked.length;
  return (
    <>
      <DemoCard>
        {TOUR_EXERCISES.map((e, i) => {
          const at = picked.indexOf(i);
          return (
            <TouchableOpacity repeat
              key={e.id}
              activeOpacity={0.7}
              onPress={() => onPick(i)}
              style={[styles.line, i > 0 && [styles.lined, { borderTopColor: t.div }]]}
              accessibilityRole="checkbox"
              accessibilityLabel={e.name}
              accessibilityState={{ checked: at >= 0 }}
            >
              {/* As the app's own list: a + till it's picked, then its place
                  among the ones that are. */}
              <ExerciseLine
                exercise={i}
                sub={`${e.equipment} · ${e.muscle}`}
                end={(
                  <View style={[styles.pick, at >= 0 && styles.picked]}>
                    {at >= 0
                      ? <Say style={styles.pickNumber}>{at + 1}</Say>
                      : <Ionicons name="add" size={18} color={ACCT} />}
                  </View>
                )}
              />
            </TouchableOpacity>
          );
        })}
      </DemoCard>
      <TourPill
        label={n === 0 ? "Add Exercises" : `Add ${n} ${n === 1 ? "Exercise" : "Exercises"}`}
        icon={c => <Ionicons name="checkmark" size={18} color={c} />}
        faded={n === 0}
        onPress={onAdd}
      />
    </>
  );
}

/** The exercises picked, in the workout. */
export function ExercisesAdded({ picked }: { picked: readonly number[] }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <Reanimated.View entering={COME_IN}>
      <DemoCard>
        {picked.map((e, i) => (
          <View key={e} style={[styles.line, i > 0 && [styles.lined, { borderTopColor: t.div }]]}>
            <ExerciseLine exercise={e} sub={ADDED_WITH} end={<More />} />
          </View>
        ))}
      </DemoCard>
    </Reanimated.View>
  );
}

// ─── A program: its sets ─────────────────────────────────────────────────────

/** The set that asks to be tapped: it has a straight set before it, so it goes
 *  round all four kinds. */
const ASKS = 2;

export function KindsPractice({ exercise, sets, tried, onTap }: {
  exercise: number;
  sets: readonly ProgramSet[];
  /** One's been tapped. */
  tried: boolean;
  onTap: (set: number) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <DemoCard>
      <View style={styles.line}>
        <ExerciseLine exercise={exercise} sub={`${sets.length} sets`} end={<More />} />
      </View>
      {practiceSets(sets).map(({ label, kind }, i) => {
        const { name, what } = TOUR_SET_KINDS[kind];
        return (
          <View key={i} style={[styles.kind, styles.lined, { borderTopColor: t.div }]}>
            <BounceButton repeat
              style={styles.badgePlace}
              onPress={() => onTap(i)}
              accessibilityRole="button"
              accessibilityLabel={`Set ${i + 1}, ${name}`}
            >
              <View style={styles.badgeRoom}>
                <TapRing on={!tried && i === ASKS} style={styles.badgeRing} />
                <SetBadge label={label} kind={kind} />
              </View>
            </BounceButton>
            <View style={styles.fills}>
              <Reanimated.View key={kind} entering={COME_IN}>
                <Say style={[styles.kindName, { color: t.tp }]}>{name}</Say>
                <Say style={[styles.kindWhat, { color: t.ts }]}>{what}</Say>
              </Reanimated.View>
            </View>
          </View>
        );
      })}
    </DemoCard>
  );
}

// ─── A program: a superset ───────────────────────────────────────────────────

/** Between its two exercises: room for the line joining them. */
const PAIR_GAP = 20;

export function SupersetPractice({ pair: [first, second], pairing, onAsk, onPair, onCreate }: {
  pair: readonly [number, number];
  pairing: TourPractice["pairing"];
  /** ··· on the first. */
  onAsk: () => void;
  onPair: () => void;
  onCreate: () => void;
}) {
  const { isDark } = useTheme();
  return (
    <>
      <View>
        <View style={styles.pairFirst}>
          <DemoCard style={styles.line}>
            <ExerciseLine
              exercise={first}
              sub={ADDED_WITH}
              end={(
                <BounceButton
                  style={styles.morePlace}
                  onPress={onAsk}
                  accessibilityRole="button"
                  accessibilityLabel={`${TOUR_EXERCISES[first].name} options`}
                >
                  <View style={styles.moreRoom}>
                    <TapRing on={pairing === "none"} style={styles.moreRing} />
                    <More />
                  </View>
                </BounceButton>
              )}
            />
          </DemoCard>
          {pairing === "paired" ? (
            <Reanimated.View entering={COME_IN} pointerEvents="none" style={StyleSheet.absoluteFill}>
              <SupersetLink gap={PAIR_GAP} x={LINE_PAD + EXERCISE_PHOTO / 2} isDark={isDark} />
            </Reanimated.View>
          ) : null}
        </View>
        <DemoCard style={styles.line}>
          <ExerciseLine exercise={second} sub={ADDED_WITH} end={<More />} />
        </DemoCard>
      </View>
      {pairing === "none" ? null : (
        <Reanimated.View key={pairing} entering={COME_IN}>
          {pairing === "asked" ? (
            <TourPill
              label={`Superset With ${TOUR_EXERCISES[second].name}`}
              icon={c => <Ionicons name="link-outline" size={19} color={c} />}
              onPress={onPair}
            />
          ) : <TourPill label="Create Program" onPress={onCreate} />}
        </Reanimated.View>
      )}
    </>
  );
}

// ─── A program: made ─────────────────────────────────────────────────────────

/** Its weeks, the first of them under way. */
const WEEKS = 8;

export function ProgramDone({ days }: { days: readonly boolean[] }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { quiet } = tourInk(isDark);
  return (
    <Reanimated.View entering={COME_IN}>
      <DemoCard style={styles.made}>
        <Say style={[styles.eyebrow, { color: t.ts }]}>ACTIVE PROGRAM</Say>
        <View style={styles.madeLine}>
          <Say style={[styles.madeName, { color: t.tp }]}>My First Program</Say>
          <Say style={[styles.madeWeek, { color: t.ts }]}>{`Week 1 of ${WEEKS}`}</Say>
        </View>
        <View style={styles.weeks}>
          {Array.from({ length: WEEKS }, (_, i) => (
            <View key={i} style={[styles.week, i === 0 ? [styles.weekOn, haloGlow(ACCT, 0.5, 4, isDark)] : { backgroundColor: t.div }]} />
          ))}
        </View>
        <View style={styles.chips}>
          {DAYS.map((name, i) => (
            <View key={name} style={[styles.chip, days[i] ? styles.chipOn : { backgroundColor: quiet }]}>
              <Say style={[styles.chipText, { color: days[i] ? accentTextColor(isDark) : t.ts }]}>{days[i] ? name : "Rest"}</Say>
            </View>
          ))}
        </View>
      </DemoCard>
    </Reanimated.View>
  );
}

// ─── A workout ───────────────────────────────────────────────────────────────

const SET_H = 50;
const SET_GAP = 3;

/** A set's round tick, as the Workout tab's, with a ring going out from it
 *  while it's the one to tap. */
function SetTick({ on, next, label, onPress }: { on: boolean; next: boolean; label: string; onPress: () => void }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  const fill = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    fill.set(on ? withSpring(1, { damping: 12, stiffness: 320 }) : withTiming(0, { duration: 130 }));
  }, [on, fill]);
  const fillStyle = useAnimatedStyle(() => {
    const p = fill.get();
    return { opacity: Math.min(1, p * 2), transform: [{ scale: 0.5 + 0.5 * p }] };
  });

  return (
    <BounceButton
      style={styles.tickPlace}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
    >
      <View style={styles.tickRoom}>
        <TapRing on={next} style={[styles.tick, styles.tickRing]} />
        <View style={[styles.tick, styles.tickEmpty, { borderColor: t.ts }]}>
          <Reanimated.View style={[styles.tick, styles.tickFill, haloGlow(ACCT, 0.5, 6, isDark), fillStyle]}>
            <Ionicons name="checkmark" size={14} color={ON_FILL} />
          </Reanimated.View>
        </View>
      </View>
    </BounceButton>
  );
}

export function WorkoutPractice({ isKg, ticks, onTick, onFinish }: {
  isKg: boolean;
  ticks: readonly boolean[];
  onTick: (set: number) => void;
  /** Complete Workout, once every set's ticked. */
  onFinish: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { faint } = tourInk(isDark);
  const { sets } = practiceWorkout(isKg);
  const next = nextTick(ticks);
  const box = setInputSurface(t, isDark);

  // The set up next's light, going down the card as sets are ticked off.
  const at = useSharedValue(Math.max(0, next));
  const lit = useSharedValue(next < 0 ? 0 : 1);
  useEffect(() => {
    lit.set(withTiming(next < 0 ? 0 : 1, { duration: 200 }));
    if (next >= 0) at.set(withTiming(next, { duration: 260, easing: Easing.out(Easing.cubic) }));
  }, [next, at, lit]);
  const light = useAnimatedStyle(() => ({ opacity: lit.get(), transform: [{ translateY: at.get() * (SET_H + SET_GAP) }] }));

  return (
    <>
      <DemoCard style={styles.workout}>
        <View style={styles.exercise}>
          <NumberBadge n={1} isDark={isDark} size={28} flat />
          <Say style={[styles.exerciseName, { color: t.tp }]}>Bench Press</Say>
          <Ionicons name="ellipsis-horizontal" size={20} color={t.ts} />
        </View>
        <View style={[styles.columns, { borderBottomColor: t.div }]}>
          <Say style={[styles.column, styles.setCol, { color: t.ts }]}>SET</Say>
          <Say style={[styles.column, styles.prevCol, { color: t.ts }]}>PREV</Say>
          <Say style={[styles.column, styles.boxCol, { color: t.ts }]}>WEIGHT</Say>
          <Say style={[styles.column, styles.boxCol, { color: t.ts }]}>REPS</Say>
          <View style={styles.tickCol} />
        </View>
        <View style={styles.sets}>
          <Reanimated.View pointerEvents="none" style={[styles.light, light]} />
          {sets.map((s, i) => {
            const record = i === sets.length - 1;
            // The last one's numbers are in already: more than last time's.
            const shown = ticks[i] || record;
            const ink = { color: shown ? t.tp : faint };
            return (
              <View key={i} style={styles.set}>
                <View style={styles.setCol}>
                  {/* The trophy hangs off the number's own left edge. */}
                  <View>
                    <Say style={[styles.setNumber, { color: t.tp }]}>{i + 1}</Say>
                    <PrTrophy mark={record && ticks[i] ? "weight" : null} />
                  </View>
                </View>
                <Say style={[styles.prev, styles.prevCol, { color: faint }]}>{s.prev}</Say>
                <View style={[styles.box, styles.boxCol, box]}>
                  <Say style={[styles.boxText, ink]}>{shown ? s.weight : "—"}</Say>
                </View>
                <View style={[styles.box, styles.boxCol, box]}>
                  <Say style={[styles.boxText, ink]}>{shown ? s.reps : "—"}</Say>
                </View>
                <SetTick on={ticks[i]} next={i === next} label={`Tick off set ${i + 1}`} onPress={() => onTick(i)} />
              </View>
            );
          })}
        </View>
      </DemoCard>
      {next < 0 ? (
        <Reanimated.View entering={COME_IN}>
          <TourPill label="Complete Workout" onPress={onFinish} />
        </Reanimated.View>
      ) : null}
    </>
  );
}

/** The practice workout finished: its numbers, as the pages after a real one
 *  say them. */
export function WorkoutDone({ isKg }: { isKg: boolean }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { volume, unit, sets } = practiceWorkout(isKg);
  const tiles: { label: string; icon: ReactNode; value: string; unit?: string }[] = [
    { label: "Time", icon: <Ionicons name="time-outline" size={16} color={t.ts} />, value: "2", unit: "min" },
    { label: "Volume", icon: <DumbbellIcon size={17} color={t.ts} />, value: volume, unit },
    { label: "Sets", icon: <Ionicons name="checkmark-circle-outline" size={16} color={t.ts} />, value: String(sets.length) },
    { label: "New PRs", icon: <Image source={TROPHY_ICON} style={styles.trophy} contentFit="contain" />, value: "1" },
  ];
  return (
    <Reanimated.View entering={COME_IN} style={styles.tiles}>
      {tiles.map(tile => (
        <DemoCard key={tile.label} style={styles.tile}>
          <View style={styles.tileHead}>
            {tile.icon}
            <Say style={[styles.tileLabel, { color: t.ts }]}>{tile.label}</Say>
          </View>
          <Say style={[styles.tileValue, { color: t.tp }]} numberOfLines={1} adjustsFontSizeToFit>
            {tile.value}
            {tile.unit ? <Text style={styles.tileUnit}>{` ${tile.unit}`}</Text> : null}
          </Say>
        </DemoCard>
      ))}
    </Reanimated.View>
  );
}

// ─── A send ──────────────────────────────────────────────────────────────────

const SENT = { name: "Push Pull Legs", weeks: "8 weeks" };
/** Who the practice send can go to. */
const CLIENTS = TOUR_PEOPLE.slice(0, 2);
const FIRST_NAMES = CLIENTS.map(c => c.first);

export function SendPractice({ picks, onFlip, onSend }: {
  picks: readonly boolean[];
  onFlip: (person: number) => void;
  onSend: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const names = sendNames(picks, FIRST_NAMES);
  return (
    <>
      <DemoCard>
        <View style={styles.sendProgram}>
          <ProgramLine name={SENT.name} sub={SENT.weeks} />
        </View>
        {CLIENTS.map((c, i) => (
          <View key={c.id} style={[styles.lined, { borderTopColor: t.div }]}>
            <PersonRow repeat
              person={c}
              first
              tags={[]}
              end={<Tick on={picks[i]} tone="add" />}
              onPress={() => onFlip(i)}
              accessibilityLabel={c.name}
              accessibilityState={{ checked: picks[i] }}
            />
          </View>
        ))}
      </DemoCard>
      <TourPill
        label={names ? `Send to ${names}` : "Send"}
        icon={c => <SendIcon size={17} color={c} />}
        faded={!names}
        onPress={onSend}
      />
    </>
  );
}

export function SendDone({ picks }: { picks: readonly boolean[] }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <Reanimated.View entering={COME_IN}>
      <DemoCard style={styles.sent}>
        <View style={[styles.sentTick, haloGlow(ACCT, 0.5, 10, isDark)]}>
          <Ionicons name="checkmark" size={24} color={ON_FILL} />
        </View>
        <View style={styles.fills}>
          <Say style={[styles.madeName, { color: t.tp }]}>{`Sent to ${sendNames(picks, FIRST_NAMES)}`}</Say>
          <Say style={[styles.sentSub, { color: t.ts }]}>{`${SENT.name}, ${SENT.weeks}`}</Say>
        </View>
      </DemoCard>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  fills: { flex: 1, minWidth: 0 },
  lined: { borderTopWidth: 1 },

  pillContent: { gap: 8 },
  pillText: { fontFamily: FontFamily.bold, fontSize: 16 },
  ring: { position: "absolute", borderWidth: 2, borderColor: ACCT },

  line: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingHorizontal: LINE_PAD },
  lineName: { fontFamily: FontFamily.bold, fontSize: 15, lineHeight: 19 },
  lineSub: { fontFamily: FontFamily.regular, fontSize: 12.5, lineHeight: 17 },
  // The app's own list's badge.
  pick: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: ACCT, backgroundColor: `${ACCT}22`, alignItems: "center", justifyContent: "center" },
  picked: { backgroundColor: ACCT },
  pickNumber: { fontFamily: FontFamily.bold, fontSize: 13, color: ON_FILL },

  kind: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 2, paddingLeft: 11, paddingRight: 14 },
  // 44 across for a finger, round a badge of 28.
  badgePlace: { width: 44, height: 44 },
  badgeRoom: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  badgeRing: { top: 8, left: 8, width: 28, height: 28, borderRadius: 6 },
  kindName: { fontFamily: FontFamily.bold, fontSize: 14.5, lineHeight: 18 },
  kindWhat: { fontFamily: FontFamily.regular, fontSize: 12.5, lineHeight: 17 },

  pairFirst: { paddingBottom: PAIR_GAP },
  // 44 across for a finger, its dots where the other's are.
  morePlace: { width: 44, height: 44, margin: -11.5 },
  moreRoom: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  moreRing: { top: 8, left: 8, width: 28, height: 28, borderRadius: 14 },

  workout: { paddingTop: 12, paddingBottom: 8, paddingHorizontal: 9 },
  exercise: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4 },
  exerciseName: { flex: 1, fontFamily: FontFamily.bold, fontSize: 18 },
  columns: { flexDirection: "row", marginTop: 8, paddingHorizontal: 4, paddingBottom: 5, borderBottomWidth: 1 },
  column: { fontFamily: FontFamily.semibold, fontSize: 12, textAlign: "center" },
  setCol: { width: 36, alignItems: "center", justifyContent: "center" },
  prevCol: { width: 56, textAlign: "center" },
  boxCol: { flex: 1, marginHorizontal: 4 },
  tickCol: { width: 36 },
  sets: { marginTop: SET_GAP, gap: SET_GAP },
  set: { flexDirection: "row", alignItems: "center", height: SET_H, paddingHorizontal: 4 },
  light: { position: "absolute", left: 0, right: 0, top: 0, height: SET_H, borderRadius: 14, borderWidth: 1, borderColor: ACCT, backgroundColor: `${ACCT}33` },
  setNumber: { fontFamily: FontFamily.semibold, fontSize: 15 },
  prev: { fontFamily: FontFamily.regular, fontSize: 13 },
  box: { height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  boxText: { fontFamily: FontFamily.bold, fontSize: 15 },
  // 44 across for a finger, taking the tick's column of the row (36).
  tickPlace: { width: 44, height: 44, marginHorizontal: -4 },
  tickRoom: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  tick: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  tickEmpty: { borderWidth: 1 },
  // Over the empty ring exactly, its 1pt border included, in points.
  tickFill: { position: "absolute", top: -1, left: -1, backgroundColor: ACCT },
  tickRing: { top: 10, left: 10 },

  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  // Two across, whatever the pop-up's width.
  tile: { flexGrow: 1, flexBasis: "42%", borderRadius: 18, paddingTop: 11, paddingBottom: 9, paddingHorizontal: 13 },
  tileHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  tileLabel: { fontFamily: FontFamily.bold, fontSize: 12, letterSpacing: 0.3 },
  tileValue: { fontFamily: FontFamily.bold, fontSize: 26, lineHeight: 34 },
  tileUnit: { fontSize: 15 },
  trophy: { width: 16, height: 16 },

  pattern: { paddingHorizontal: 14 },
  dayRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  dayNumber: { width: 44, fontFamily: FontFamily.regular, fontSize: 13 },
  dayName: { flex: 1, fontFamily: FontFamily.semibold, fontSize: 15 },
  toggleRoom: { height: 47, justifyContent: "center" },
  toggle: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 20, paddingVertical: 6, paddingHorizontal: 11 },
  toggleOn: { backgroundColor: ACCT },
  toggleText: { fontFamily: FontFamily.semibold, fontSize: 12, lineHeight: 16 },

  made: { padding: 15 },
  eyebrow: { fontFamily: FontFamily.semibold, fontSize: 13, letterSpacing: 1.2 },
  madeLine: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginTop: 6 },
  madeName: { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 21 },
  madeWeek: { fontFamily: FontFamily.regular, fontSize: 14 },
  weeks: { flexDirection: "row", gap: 5, marginTop: 11 },
  week: { flex: 1, height: 6, borderRadius: 3 },
  weekOn: { backgroundColor: ACCT },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  chip: { borderRadius: 13, paddingVertical: 5, paddingHorizontal: 12 },
  chipOn: { backgroundColor: `${ACCT}2E` },
  chipText: { fontFamily: FontFamily.semibold, fontSize: 12, lineHeight: 16 },

  sendProgram: { paddingVertical: 11, paddingHorizontal: 14 },
  sent: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  sentTick: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: ACCT },
  sentSub: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
});
