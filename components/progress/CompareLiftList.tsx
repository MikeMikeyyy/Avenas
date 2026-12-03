// components/progress/CompareLiftList.tsx
//
// Exercise Progress while comparing two programs: every exercise at once,
// start to finish (option A on the Program Compare canvas, user pick,
// 2026-10-14), sorted into muscles (D on the Compare Exercise List canvas,
// user pick, 2026-11-29: it ran to 21 rows of three lines each, the chart of
// the one tapped at the very end). Muscle chips on top (All, then each muscle
// either program did, with how many) pick what every list under them shows.
// In both programs comes first, its rows under their muscles' names, whole
// muscles until six exercises are in and the rest behind Show all, which
// never splits a muscle; then each program's own, in a folded card saying how
// many. A row is the exercise's name, a little chart of both lines, green over
// blue, laid out by the times it came round as the full chart is, each line
// its change from its first session, so the two start level, and each
// program's change level with its line, coming in as the lines draw out to
// it. A tap charts the exercise in full below.

import { useCallback, useMemo, useRef, type ReactNode } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import Reanimated, {
  Extrapolation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue,
} from "react-native-reanimated";
import Svg, { Polyline } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import NeuCard from "../NeuCard";
import BounceButton from "../BounceButton";
import FilterChip from "../FilterChip";
import { ExpandablePanel, RotatingChevron } from "../DayExerciseList";
import {
  ACCT, APP_DARK, APP_LIGHT, CUE_INK, CUE_INK_DARK, FontFamily, NEU_BG, NEU_BG_DARK,
  compareBlue, compareBlueText, washOver,
} from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import type { ExerciseDataPoint } from "../../constants/progress";
import type { CustomExercise } from "../../constants/exercises";
import { isDeletedExercise } from "../../utils/customExercises";
import {
  lineChange, lineValue, liftSlots, liftsByMuscle, wholeGroupsShown, type CompareLift, type LiftMuscleGroup, type LiftSlot,
} from "../../utils/programCompare";
import { progressLine, progressScale } from "../../utils/compareChartLayout";
import { fmtChange, hasTopWeight } from "../../utils/exerciseChartLayout";
import { playEntrance } from "./chartEntrance";
import { useRevealOnScroll } from "./revealOnScroll";
import { fmtGain } from "./CompareGlanceCard";

const W = 96;
const H = 36;
const PAD = 4;
/** The pause between the first little chart coming into sight and all of
 *  them drawing out, so there's time to look. */
const DRAW_PAUSE_MS = 1000;
/** How far the lines have drawn out when the changes beside them start to
 *  come in, so each arrives as its line reaches it. */
const CHANGES_FROM = 0.7;
/** Each program's band, green's over blue's, and the space between them. */
const LANE_GAP = 6;
const LANE_H = (H - 2 * PAD - LANE_GAP) / 2;
const LANE_TOP = { green: PAD, blue: PAD + LANE_H + LANE_GAP } as const;
/** A lift only one program did: its band in the middle (user request,
 *  2026-10-14: high in green's band, it read as half of a pair). */
const ALONE_TOP = (H - LANE_H) / 2;
/** How strongly the green washes the row being charted. */
const SELECTED_WASH = 0.12;
/** In both programs shows whole muscles until this many exercises are in, the
 *  rest behind Show all (wholeGroupsShown). */
const FIRST_ROWS = 6;
/** The column each program's change stands in, beside its line. */
const CHANGE_W = 44;
const NO_MISSES: { green: string[]; blue: string[] } = { green: [], blue: [] };

/** What a lift's little chart reads at each place in its row (lineValue):
 *  nothing where it was missed. */
function valuesOf(row: readonly LiftSlot[], weighted: boolean): (number | null)[] {
  return row.map(({ point: p }) => (p ? lineValue(p, weighted) : null));
}

/** A lift's two lines in a few points, laid out by its places as the chart is.
 *  Each line is its change from its first session logged (progressLine; user
 *  request, 2026-12-03: drawn by weight, a program that started lighter began
 *  lower in its band, so a row's two lines started at different heights), so
 *  both start at the row's first place, level in their bands, and go from
 *  there on one scale (progressScale), the bigger gain climbing further.
 *  Green's band is over blue's, always (user request, 2026-10-14: at the same
 *  weight the two lines met, and blue's read as joined to green's dot), and a
 *  lift only one program did is in a band in the middle. Lines only, never a
 *  dot (user requests: 2026-11-25, ten weeks of sessions made a row of dots
 *  crowded together; 2026-12-03, a lone session's dot standing out at the
 *  start of its row), through a missed session carrying the one before it on,
 *  flat, to the next (user request, 2026-11-29). */
function MiniChart({ lift, missed, weighted, isDark, shown, onSeen }: {
  lift: CompareLift;
  missed: { green: string[]; blue: string[] };
  /** Drawn by weight (either program lifted one), else by reps. */
  weighted: boolean;
  isDark: boolean;
  /** How far the whole list's lines have drawn out, 0 to 1. */
  shown: SharedValue<number>;
  /** It's been scrolled into sight. */
  onSeen: () => void;
}) {
  // Drawn out left to right with every other one in the list, once the
  // first of them is seen (CompareLiftList).
  const { ref, onLayout } = useRevealOnScroll(onSeen);
  const revealStyle = useAnimatedStyle(() => ({ width: shown.get() * W }));

  const gRow = liftSlots(lift.green, missed.green);
  const bRow = liftSlots(lift.blue, missed.blue);
  const n = Math.max(gRow.length, bRow.length, 2);
  // An assisted lift's weights are help, less the stronger, so its line
  // climbs as its help comes down, as its change says (utils/assisted.ts).
  const assisted = weighted && [...lift.green, ...lift.blue].some(p => p.isAssisted);
  // With neither to draw it's still watched, being seen starting the list's
  // lines and the changes beside them (CompareLiftList), which wait for it.
  const lines = {
    green: progressLine(valuesOf(gRow, weighted), assisted),
    blue: progressLine(valuesOf(bRow, weighted), assisted),
  };
  const { lo, hi } = progressScale([lines.green, lines.blue]);
  // Only one program did it: its line in the middle, level with its change.
  // Both did, each keeps its own band, a side with nothing to draw (at
  // bodyweight in a chart by weight) leaving its band empty beside its
  // change, so the other's line never jumps to the middle.
  const alone = lift.green.length === 0 || lift.blue.length === 0;
  const x = (slot: number) => PAD + (slot * (W - 2 * PAD)) / (n - 1);
  const lineOf = (side: "green" | "blue", color: string) => {
    const line = lines[side];
    if (line.length === 0) return null;
    const top = alone ? ALONE_TOP : LANE_TOP[side];
    const y = (pct: number) => top + LANE_H - ((pct - lo) / (hi - lo)) * LANE_H;
    return (
      <Polyline
        key={side}
        points={line.map(d => `${x(d.slot)},${y(d.pct)}`).join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    );
  };

  return (
    <View ref={ref} onLayout={onLayout} style={styles.mini}>
      <Reanimated.View style={[styles.miniReveal, revealStyle]}>
        <Svg width={W} height={H} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {lineOf("green", ACCT)}
          {lineOf("blue", compareBlue(isDark))}
        </Svg>
      </Reanimated.View>
    </View>
  );
}

/** Each program's change beside its line, coming in as the lines draw out to
 *  it (user request, 2026-12-03: scrolled to, the numbers were there a second
 *  and more before the lines), there already once they have. */
function Changes({ shown, paired, children }: {
  shown: SharedValue<number>;
  /** Both programs' changes, green's at the top and blue's at the foot, else
   *  the one in the middle. */
  paired: boolean;
  children: ReactNode;
}) {
  const fadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(shown.get(), [CHANGES_FROM, 1], [0, 1], Extrapolation.CLAMP),
  }));
  return (
    <Reanimated.View style={[styles.changes, { justifyContent: paired ? "space-between" : "center" }, fadeStyle]}>
      {children}
    </Reanimated.View>
  );
}

/** What's just above a row or a muscle's name in its card: nothing (the
 *  card's top), a muscle's name, or a row, whose lines go clear when it's the
 *  one charted. */
type Above = { kind: "top" } | { kind: "name" } | { kind: "row"; key: string };
const AT_TOP: Above = { kind: "top" };

type OnlyOpen = { green: boolean; blue: boolean };

interface Props {
  lifts: { both: CompareLift[]; onlyGreen: CompareLift[]; onlyBlue: CompareLift[] };
  /** The days each lift was missed on, by its key (utils/programCompare.ts missedDates). */
  missed: Record<string, { green: string[]; blue: string[] }>;
  names: { green: string; blue: string };
  selected: string | null;
  onSelect: (key: string) => void;
  /** Every custom exercise a lift can be, deleted ones included: a deleted
   *  one says so, which also tells it apart from a new one given its name,
   *  and a custom one's muscle is its own. */
  customExercises: CustomExercise[];
  /** The muscle picked on the chips (its label), or null for All. Held by the
   *  page, which remembers it between visits (utils/progressSession.ts), as it
   *  does Show all and the open Only in cards. */
  muscle: string | null;
  onMuscleChange: (muscle: string | null) => void;
  /** In both programs showing every muscle, past its first few. */
  showAll: boolean;
  onShowAllChange: (showAll: boolean) => void;
  /** Which Only in cards are open. */
  onlyOpen: OnlyOpen;
  onOnlyOpenChange: (open: OnlyOpen) => void;
}

export default function CompareLiftList({
  lifts, missed, names, selected, onSelect, customExercises, muscle, onMuscleChange, showAll, onShowAllChange,
  onlyOpen, onOnlyOpenChange,
}: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  // Green's words in its dot's own green (user decision, 2026-10-14).
  const gInk = ACCT;
  const bInk = compareBlueText(isDark);
  const cue = isDark ? CUE_INK_DARK : CUE_INK;
  const card = isDark ? NEU_BG_DARK : NEU_BG;
  const wash = washOver(card, ACCT, SELECTED_WASH);

  // Every little chart draws out together, a moment after the first of them
  // is scrolled into sight, so the whole list can be watched coming in (user
  // request, 2026-10-14: drawn one by one as each was reached, a short scroll
  // set off only some). A chart that comes in later (another muscle picked,
  // Show all) is drawn already.
  const reduceMotion = useReducedMotion();
  const shown = useSharedValue(reduceMotion ? 1 : 0);
  const started = useRef(false);
  const onSeen = useCallback(() => {
    if (started.current) return;
    started.current = true;
    playEntrance(shown, "draw", DRAW_PAUSE_MS, reduceMotion);
  }, [reduceMotion, shown]);

  // Each list by muscle, and the chips: every muscle either program did, with
  // how many exercises it has in the three lists together.
  const grouped = useMemo(() => ({
    both: liftsByMuscle(lifts.both, customExercises),
    onlyGreen: liftsByMuscle(lifts.onlyGreen, customExercises),
    onlyBlue: liftsByMuscle(lifts.onlyBlue, customExercises),
    all: liftsByMuscle([...lifts.both, ...lifts.onlyGreen, ...lifts.onlyBlue], customExercises),
  }), [lifts, customExercises]);
  // A muscle these two programs don't have (another pair was compared since)
  // reads as All.
  const picked = muscle !== null && grouped.all.some(g => g.label === muscle) ? muscle : null;
  const only = (groups: LiftMuscleGroup[]) => (picked === null ? groups : groups.filter(g => g.label === picked));
  const both = only(grouped.both);
  const onlyGreen = only(grouped.onlyGreen);
  const onlyBlue = only(grouped.onlyBlue);
  const countOf = (groups: readonly LiftMuscleGroup[]) => groups.reduce((n, g) => n + g.lifts.length, 0);
  const plural = (n: number) => `${n} ${n === 1 ? "exercise" : "exercises"}`;

  // A program's change beside its line: as the little chart draws it, else,
  // with only one session to read, how many there were.
  const changeOf = (points: readonly ExerciseDataPoint[], weighted: boolean) => {
    const pct = lineChange(points, weighted);
    const sessions = `${points.length} ${points.length === 1 ? "session" : "sessions"}`;
    if (pct === null) return { text: sessions, up: false, count: true, spoken: sessions };
    const c = fmtChange(pct);
    return {
      text: fmtGain(pct),
      up: c.dir === "up",
      count: false,
      spoken: `${c.dir === "flat" ? "no change" : `${c.dir} ${c.text}`}, ${sessions}`,
    };
  };
  const changeLine = (c: ReturnType<typeof changeOf>, ink: string) => (
    <Text
      style={[c.count ? styles.changeCount : styles.change, { color: c.up ? ink : cue }]}
      numberOfLines={1}
      adjustsFontSizeToFit={c.count}
      minimumFontScale={0.75}
    >
      {c.text}
    </Text>
  );

  // The one charted below is marked as the Exercise Progress list marks its
  // pick (SheetPill `selected`): a soft green wash with a green ring round the
  // row and a tick for its chevron (user request, 2026-10-21: the name alone
  // going green was easy to miss). The lines either side of it go clear, kept
  // in place so nothing moves.
  const row = (lift: CompareLift, line: "line" | "clear" | "none") => {
    const sel = lift.key === selected;
    const m = missed[lift.key] ?? NO_MISSES;
    const deleted = isDeletedExercise(lift, customExercises);
    const weighted = [...lift.green, ...lift.blue].some(hasTopWeight);
    const gc = lift.green.length ? changeOf(lift.green, weighted) : null;
    const bc = lift.blue.length ? changeOf(lift.blue, weighted) : null;
    return (
      <View key={lift.key}>
        {line !== "none" ? <View style={[styles.divider, { backgroundColor: line === "line" ? t.div : "transparent" }]} /> : null}
        <TouchableOpacity
          activeOpacity={0.6}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onSelect(lift.key);
          }}
          style={styles.row}
          accessibilityRole="button"
          accessibilityState={{ selected: sel }}
          accessibilityLabel={`${lift.name}${deleted ? ", a deleted exercise" : ""}. ${gc ? `${names.green}: ${gc.spoken}. ` : ""}${bc ? `${names.blue}: ${bc.spoken}. ` : ""}Shows its chart`}
        >
          {sel ? <View pointerEvents="none" style={[styles.selectedWash, { backgroundColor: wash }]} /> : null}
          <Text style={[styles.name, { color: t.tp }]}>
            {lift.name}
            {deleted ? <Text style={[styles.deletedNote, { color: cue }]}>{" · Deleted"}</Text> : null}
          </Text>
          <MiniChart lift={lift} missed={m} weighted={weighted} isDark={isDark} shown={shown} onSeen={onSeen} />
          {/* Green's change level with its band, blue's with its own; one
              program's, level with its line in the middle. */}
          <Changes shown={shown} paired={!!(gc && bc)}>
            {gc ? changeLine(gc, gInk) : null}
            {bc ? changeLine(bc, bInk) : null}
          </Changes>
          <View style={styles.trail}>
            {sel
              ? <Ionicons name="checkmark-circle" size={18} color={ACCT} />
              : <Ionicons name="chevron-forward" size={14} color={t.ts} />}
          </View>
        </TouchableOpacity>
      </View>
    );
  };

  /** The rows of `groups`, each muscle under its name when `named`, from
   *  `above` (what's over the first of them in the card). */
  const rowsOf = (groups: readonly LiftMuscleGroup[], named: boolean, above: Above): ReactNode[] => {
    const out: ReactNode[] = [];
    let prev = above;
    for (const g of groups) {
      if (named) {
        const line = prev.kind === "row" ? (prev.key === selected ? "clear" : "line") : "none";
        out.push(
          <View key={`muscle-${g.label}`}>
            {line !== "none" ? <View style={[styles.divider, { backgroundColor: line === "line" ? t.div : "transparent" }]} /> : null}
            <Text style={[styles.muscle, { color: t.ts }]} accessibilityRole="header">{g.label}</Text>
          </View>,
        );
        prev = { kind: "name" };
      }
      for (const l of g.lifts) {
        const line = prev.kind === "row" ? (prev.key === selected || l.key === selected ? "clear" : "line") : "none";
        out.push(row(l, line));
        prev = { kind: "row", key: l.key };
      }
    }
    return out;
  };
  // Muscles' names when the list is all of them and holds more than one.
  const named = (groups: readonly LiftMuscleGroup[]) => picked === null && groups.length > 1;

  // In both programs: whole muscles until FIRST_ROWS exercises are in, the
  // rest behind Show all (the user's pick: it never splits a muscle).
  const firstCount = wholeGroupsShown(both, FIRST_ROWS);
  const first = both.slice(0, firstCount);
  const rest = both.slice(firstCount);
  const lastGroup = first.length ? first[first.length - 1].lifts : [];
  const lastFirst = lastGroup.length ? lastGroup[lastGroup.length - 1] : null;

  // Each program's own exercises, in a card that opens to them, folded until
  // it's tapped, saying how many (as A on the canvas).
  const onlyCard = (side: "green" | "blue", groups: LiftMuscleGroup[], marginTop: number) => {
    const open = onlyOpen[side];
    const n = countOf(groups);
    const name = names[side];
    return (
      <NeuCard key={side} dark={isDark} radius={20} style={{ marginTop }}>
        <BounceButton
          onPress={() => onOnlyOpenChange({ ...onlyOpen, [side]: !open })}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`Only in ${name}, ${plural(n)}`}
        >
          <View style={styles.onlyHead}>
            {side === "green"
              ? <View style={[styles.headDot, { backgroundColor: ACCT }]} />
              : <View style={[styles.headRing, { borderColor: compareBlue(isDark) }]} />}
            {/* The program's whole name, wrapping, never cut short. */}
            <View style={styles.onlyText}>
              <Text style={[styles.onlyTitle, { color: t.tp }]}>{`Only in ${name}`}</Text>
              <Text style={[styles.onlySub, { color: t.ts }]}>{plural(n)}</Text>
            </View>
            <RotatingChevron color={t.ts} rotated={open} />
          </View>
        </BounceButton>
        <ExpandablePanel expanded={open}>
          <View style={[styles.onlyBody, { borderTopColor: t.div }]}>{rowsOf(groups, named(groups), AT_TOP)}</View>
        </ExpandablePanel>
      </NeuCard>
    );
  };
  const onlyCards = [
    onlyGreen.length ? { side: "green" as const, groups: onlyGreen } : null,
    onlyBlue.length ? { side: "blue" as const, groups: onlyBlue } : null,
  ].filter((c): c is { side: "green" | "blue"; groups: LiftMuscleGroup[] } => c !== null);

  const none = !lifts.both.length && !lifts.onlyGreen.length && !lifts.onlyBlue.length;
  return (
    <View style={styles.wrap}>
      <Text style={[styles.header, { color: t.tp }]}>Exercise Progress</Text>
      <Text style={[styles.sub, { color: t.ts }]}>Top set, from the 1st session to the last</Text>
      {none ? (
        <Text style={[styles.empty, { color: t.ts }]}>No exercises logged in either program yet.</Text>
      ) : null}

      {grouped.all.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipScroll}
          contentContainerStyle={styles.chipRow}
        >
          <FilterChip label="All" count={countOf(grouped.all)} picked={picked === null} onPress={() => onMuscleChange(null)} />
          {grouped.all.map(g => (
            <FilterChip
              key={g.label}
              label={g.label}
              count={g.lifts.length}
              picked={picked === g.label}
              onPress={() => onMuscleChange(g.label)}
            />
          ))}
        </ScrollView>
      ) : null}

      {both.length ? (
        <View>
          <View style={styles.sectionRow}>
            <Text style={[styles.section, { color: cue }]}>{`In both programs · ${countOf(both)}`}</Text>
          </View>
          <NeuCard dark={isDark} radius={20}>
            <View style={styles.cardInner}>
              {rowsOf(first, named(both), AT_TOP)}
              {rest.length ? (
                <ExpandablePanel expanded={showAll}>
                  {rowsOf(rest, named(both), lastFirst ? { kind: "row", key: lastFirst.key } : AT_TOP)}
                </ExpandablePanel>
              ) : null}
            </View>
            {rest.length ? (
              <TouchableOpacity
                activeOpacity={0.6}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onShowAllChange(!showAll);
                }}
                style={[styles.more, { borderTopColor: t.div }]}
                accessibilityRole="button"
                accessibilityState={{ expanded: showAll }}
              >
                <Text style={[styles.moreText, { color: t.ts }]}>{showAll ? "Show fewer" : `Show all ${countOf(both)}`}</Text>
                <Ionicons name={showAll ? "chevron-up" : "chevron-down"} size={14} color={t.ts} />
              </TouchableOpacity>
            ) : null}
          </NeuCard>
        </View>
      ) : null}

      {onlyCards.map((c, i) => onlyCard(c.side, c.groups, i === 0 ? (both.length ? 16 : 20) : 12))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: 20, marginTop: 28 },
  header: { fontFamily: FontFamily.bold, fontSize: 18 },
  sub: { fontFamily: FontFamily.semibold, fontSize: 13, marginTop: 2 },
  empty: { fontFamily: FontFamily.regular, fontSize: 13, marginTop: 16, textAlign: "center" },
  // Out to the screen's edges, so the chips scroll under them; room round the
  // picked one's glow.
  chipScroll: { marginHorizontal: -20, marginTop: 10 },
  chipRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 20, paddingVertical: 6 },
  sectionRow: { flexDirection: "row", alignItems: "center", marginTop: 14, marginBottom: 10, marginLeft: 6 },
  section: { flexShrink: 1, fontFamily: FontFamily.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.6, textTransform: "uppercase" },
  cardInner: { paddingHorizontal: 16 },
  // A muscle's name over its exercises, in the card.
  muscle: { fontFamily: FontFamily.bold, fontSize: 13, lineHeight: 18, paddingTop: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  // The pick's wash and ring, reaching most of the way to the card's sides
  // (cardInner's 16) and kept off the lines above and below.
  selectedWash: {
    position: "absolute", top: 3, bottom: 3, left: -10, right: -10,
    borderRadius: 14, borderWidth: 1.5, borderColor: ACCT,
  },
  // The exercise's whole name, wrapping.
  name: { flex: 1, minWidth: 0, fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 20 },
  deletedNote: { fontFamily: FontFamily.regular, fontSize: 13 },
  // Each program's change, at the little chart's height so each sits level
  // with its band.
  changes: { width: CHANGE_W, height: H, paddingVertical: 1, alignItems: "flex-end" },
  change: { fontFamily: FontFamily.bold, fontSize: 12, lineHeight: 16 },
  changeCount: { fontFamily: FontFamily.semibold, fontSize: 11, lineHeight: 16 },
  // Holds the chevron or the tick at one width, so the mini chart stays put.
  trail: { width: 18, alignItems: "center" },
  divider: { height: 1 },
  more: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    minHeight: 46, borderTopWidth: 1,
  },
  moreText: { fontFamily: FontFamily.semibold, fontSize: 14 },
  onlyHead: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 14 },
  headDot: { width: 8, height: 8, borderRadius: 4 },
  headRing: { width: 8, height: 8, borderRadius: 4, borderWidth: 2 },
  onlyText: { flex: 1, minWidth: 0 },
  onlyTitle: { fontFamily: FontFamily.bold, fontSize: 17, lineHeight: 22 },
  onlySub: { fontFamily: FontFamily.regular, fontSize: 12, marginTop: 2 },
  onlyBody: { borderTopWidth: 1, paddingHorizontal: 16 },
  // The little chart, and what it's shown through as it draws out.
  mini: { width: W, height: H },
  miniReveal: { height: H, overflow: "hidden" },
});
