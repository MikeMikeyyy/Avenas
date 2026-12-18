// components/summary/WorkoutSummaryPages.tsx
//
// What opens once a workout's finished (user request, 2026-12-10: "I want to
// see the design of what we had in the first row", the "Workout Complete
// Redesign" canvas's celebrations row and its A pages): the app's own page in
// light and dark, swiped through a page at a time, dots at its foot over the
// buttons (`footer`, the sheet's own). Its numbers are the workout's story's
// (utils/workoutStory.ts), which is what a group sees once it's shared
// (components/story); what only these pages say is utils/summaryPages.ts's.
//
// Up to four pages: the overview (what heads it by the moment: the tick, the
// trophy or the medal for a PR, a milestone's number, a finished program's
// mark; the volume it beat; Duration, Volume, Sets and PRs with the top set;
// this week's days), the PRs then firsts (only when there are any), the
// exercises with their pictures and best sets, and the muscles worked. The
// celebration Finish rolled plays over the overview (components/
// celebrations): what's behind its words in the page, what falls over all of
// it on top. A page taller than the phone scrolls, clear of the buttons.
//
// It fades in and out with the sheet, a layer at a time (`opacity`) and never
// as a whole: the buttons are glass (SummaryButtons.tsx), which iOS draws
// wrongly under any opacity above it, so their row is in none of the layers
// that fade. The page's colour behind it all is the sheet's.

import { useEffect, useState, type ReactNode } from "react";
import { Animated, ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import Reanimated, {
  Easing, FadeInDown, interpolate, interpolateColor, useAnimatedScrollHandler, useAnimatedStyle,
  useReducedMotion, useSharedValue, withSequence, withTiming, type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";

import NeuCard from "../NeuCard";
import ExerciseImage from "../ExerciseImage";
import DumbbellIcon from "../DumbbellIcon";
import GradientText from "../GradientText";
import MuscleRadar from "../MuscleRadar";
import MedalIcon from "../icons/MedalIcon";
import FlagIcon from "../icons/FlagIcon";
import Celebration from "../celebrations/Celebration";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ON_FILL, accentTextColor, iconGradient, summaryInk } from "../../constants/theme";
import { darkGlow } from "../../constants/buttons";
import { PROGRAM_DONE_ICON, TROPHY_ICON } from "../../constants/icons";
import { useTheme } from "../../contexts/ThemeContext";
import { exerciseIdByName } from "../../utils/exerciseLookup";
import { fmtDuration } from "../../utils/dates";
import { toDisplayWeight } from "../../utils/units";
import type { CelebrationKind } from "../../utils/celebration";
import { hasRecords, musclesTitle, recordsTitle, setText, volumeText, type WorkoutStory } from "../../utils/workoutStory";
import {
  exerciseLine, exercisesLine, firstRow, prRow, recordRow, recordsLine, restedLine, summaryHead, topSetOf, volumeBeat,
  type SummaryHero, type SummaryRow, type WeekDay,
} from "../../utils/summaryPages";

type PageKey = "overview" | "records" | "exercises" | "muscles";

/** The box what heads the first page sits in: the tick with its ring, the
 *  trophy, a milestone's number. */
const HERO = 92;
const SIDE = 20;
const RADAR = 236;
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** The celebration Finish rolled, run on the clock the sheet started. */
export type SummaryCelebration = { kind: CelebrationKind; clock: SharedValue<number> };

/** Each block of a page rises into place in turn as it opens. */
const rise = (i: number) => FadeInDown.duration(420).delay(90 * i);

export default function WorkoutSummaryPages({ story, isKg, photos, week, contentTop, opacity, footer, celebration }: {
  story: WorkoutStory;
  isKg: boolean;
  /** Your own custom exercises' photos, by name. */
  photos?: Readonly<Record<string, string>>;
  /** This week's days, the session just finished among them (utils/
   *  summaryPages.ts weekOf). */
  week: { days: WeekDay[]; workouts: number };
  /** The highest a page's words start, under the status bar: they come down
   *  from it when there's room to spare. */
  contentTop: number;
  /** How much of it shows, as it opens and goes. */
  opacity: Animated.Value;
  /** The buttons at its foot, which see to their own fade. */
  footer: ReactNode;
  celebration: SummaryCelebration | null;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = summaryInk(isDark);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pages: PageKey[] = [
    "overview",
    ...(hasRecords(story) ? ["records" as const] : []),
    ...(story.exercises.length > 0 ? ["exercises" as const] : []),
    ...(story.muscles.length > 0 ? ["muscles" as const] : []),
  ];

  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({ onScroll: e => { scrollX.set(e.contentOffset.x); } });

  // The room the buttons take, so a page's last words stop above them.
  const [footH, setFootH] = useState(0);
  const onFootLayout = (e: LayoutChangeEvent) => setFootH(e.nativeEvent.layout.height);
  const endPad = footH + 24;

  // The first page stands in the middle of the room between the status bar and
  // the dots, rather than at its top with a gap under it. The others come down
  // as far, so their heads don't jump as they're swiped, but never so far that
  // one that fits has to scroll.
  const [bodyH, setBodyH] = useState<Partial<Record<PageKey, number>>>({});
  const onBodyLayout = (key: PageKey, h: number) => setBodyH(was => (was[key] === h ? was : { ...was, [key]: h }));
  const measured = footH > 0 && bodyH.overview !== undefined;
  const spare = (key: PageKey) => Math.max(0, height - contentTop - endPad - (bodyH[key] ?? height));
  const firstDrop = measured ? Math.floor(spare("overview") / 2) : 0;
  const topOf = (key: PageKey) => contentTop + Math.min(firstDrop, Math.floor(spare(key)));

  // Where the ripple spreads from and Gold Rush's rays turn: the middle of
  // what heads the first page. A celebration lays its pieces out once, as it
  // mounts, so it waits for the page's place to be known.
  const anchor = { x: width / 2, y: topOf("overview") + HERO / 2 };
  const playing = measured ? celebration : null;

  const body = (key: PageKey) => {
    switch (key) {
      case "overview": return <Overview story={story} isKg={isKg} photos={photos} week={week} />;
      case "records": return <Records story={story} isKg={isKg} />;
      case "exercises": return <Exercises story={story} isKg={isKg} photos={photos} />;
      case "muscles": return <Muscles story={story} />;
    }
  };

  return (
    <View style={styles.root}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
        <Reanimated.ScrollView
          horizontal
          pagingEnabled
          bounces={false}
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          style={StyleSheet.absoluteFill}
        >
          {pages.map((key, i) => (
            <ScrollView
              key={key}
              style={{ width }}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingTop: topOf(key), paddingBottom: endPad, flexGrow: 1 }}
            >
              {i === 0 && playing ? (
                <Celebration kind={playing.kind} layer="back" clock={playing.clock} top={contentTop} anchor={anchor} onLight={!isDark} />
              ) : null}
              <View onLayout={e => onBodyLayout(key, e.nativeEvent.layout.height)}>{body(key)}</View>
            </ScrollView>
          ))}
        </Reanimated.ScrollView>

        {/* Words scrolled down fade under the buttons rather than meeting them
            head on. */}
        <LinearGradient
          pointerEvents="none"
          colors={[ink.bgClear, t.bg]}
          locations={[0, 0.55]}
          style={[styles.footFade, { height: footH + 28 }]}
        />
      </Animated.View>

      {/* Never faded: the buttons' glass is in it. */}
      <View onLayout={onFootLayout} style={[styles.foot, { paddingBottom: insets.bottom + 20 }]}>
        {pages.length > 1 ? (
          <Animated.View pointerEvents="none" style={{ opacity }}>
            <Dots count={pages.length} width={width} scrollX={scrollX} on={ink.dotOn} idle={ink.dotIdle} />
          </Animated.View>
        ) : null}
        {footer}
      </View>

      {playing ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
          <Celebration kind={playing.kind} layer="front" clock={playing.clock} top={contentTop} anchor={anchor} onLight={!isDark} />
        </Animated.View>
      ) : null}
    </View>
  );
}

// ─── The dots ────────────────────────────────────────────────────────────────

/** A dot a page, the open one drawn out long and solid as the pages slide. */
function Dots({ count, width, scrollX, on, idle }: { count: number; width: number; scrollX: SharedValue<number>; on: string; idle: string }) {
  return (
    <View pointerEvents="none" style={styles.dots}>
      {Array.from({ length: count }, (_, i) => <Dot key={i} index={i} width={width} scrollX={scrollX} on={on} idle={idle} />)}
    </View>
  );
}

function Dot({ index, width, scrollX, on, idle }: { index: number; width: number; scrollX: SharedValue<number>; on: string; idle: string }) {
  const style = useAnimatedStyle(() => {
    const away = Math.min(1, Math.abs(scrollX.get() / width - index));
    return { width: 22 - 14 * away, backgroundColor: interpolateColor(away, [0, 1], [on, idle]) };
  });
  return <Reanimated.View style={[styles.dot, style]} />;
}

// ─── What heads the first page ───────────────────────────────────────────────

/** The canvas's tick: drawn, not a font's, for its weight. */
function Check({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** How each pops in as the page opens (the canvas's): from small, past its
 *  size, then settling; the trophy rising as it comes, the number and the
 *  marks fading up. Still with Reduce Motion. */
const POPS: Record<SummaryHero["kind"], { from: number; peak: number; rise: number; fade: boolean }> = {
  tick: { from: 0.3, peak: 1.14, rise: 0, fade: false },
  trophy: { from: 0.4, peak: 1.12, rise: 26, fade: true },
  medal: { from: 0.4, peak: 1.12, rise: 26, fade: true },
  number: { from: 0.5, peak: 1.1, rise: 0, fade: true },
  program: { from: 0.5, peak: 1.1, rise: 0, fade: true },
};

function Hero({ hero }: { hero: SummaryHero }) {
  const { isDark } = useTheme();
  const ink = summaryInk(isDark);
  const reduced = useReducedMotion();
  const step = useSharedValue(reduced ? 2 : 0);
  useEffect(() => {
    if (reduced) return;
    step.set(0);
    step.set(withSequence(
      withTiming(1, { duration: 560, easing: Easing.out(Easing.cubic) }),
      withTiming(2, { duration: 380, easing: Easing.inOut(Easing.quad) }),
    ));
  }, [step, reduced]);
  const pop = POPS[hero.kind];
  const popStyle = useAnimatedStyle(() => {
    const v = step.get();
    return {
      opacity: pop.fade ? interpolate(v, [0, 0.6], [0, 1], "clamp") : 1,
      transform: [
        { translateY: interpolate(v, [0, 1, 2], [pop.rise, -pop.rise * 0.23, 0]) },
        { scale: interpolate(v, [0, 1, 2], [pop.from, pop.peak, 1]) },
      ],
    };
  });
  const gradient = iconGradient(isDark).ink;

  let mark: ReactNode;
  switch (hero.kind) {
    case "tick":
      mark = (
        <View style={[styles.halo, { backgroundColor: ink.tickHalo }]}>
          <View style={[styles.tick, darkGlow(styles.tick, isDark)]}><Check size={38} color={ON_FILL} /></View>
        </View>
      );
      break;
    case "trophy":
      mark = <Image source={TROPHY_ICON} style={styles.heroPic} contentFit="contain" />;
      break;
    case "medal":
      mark = <MedalIcon size={84} />;
      break;
    case "program":
      mark = <Image source={PROGRAM_DONE_ICON} style={styles.heroPic} contentFit="contain" />;
      break;
    case "number":
      mark = (
        <View style={styles.numberRow}>
          <GradientText colors={gradient} style={styles.number}>{hero.digits}</GradientText>
          <Text style={[styles.suffix, { color: gradient[1] }]}>{hero.suffix}</Text>
        </View>
      );
      break;
  }
  return (
    <View style={styles.heroBox} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Reanimated.View style={popStyle}>{mark}</Reanimated.View>
    </View>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

function Head({ title, subtitle, children }: { title: string; subtitle: string; children?: ReactNode }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={styles.head}>
      {children}
      <Text style={[styles.title, { color: t.tp }, !!children && styles.titleUnder]}>{title}</Text>
      <Text style={[styles.subtitle, { color: t.ts }]}>{subtitle}</Text>
    </View>
  );
}

function Tile({ icon, label, value, unit }: { icon: ReactNode; label: string; value: string; unit?: string }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={[styles.tile, { backgroundColor: summaryInk(isDark).tile }]} accessible accessibilityLabel={`${label}: ${value}${unit ? ` ${unit}` : ""}`}>
      <View style={styles.tileHead}>
        {icon}
        <Text style={[styles.tileLabel, { color: t.ts }]}>{label}</Text>
      </View>
      <Text style={[styles.tileValue, { color: t.tp }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
        {value}
        {unit ? <Text style={[styles.tileUnit, { color: t.ts }]}>{` ${unit}`}</Text> : null}
      </Text>
    </View>
  );
}

/** An exercise's picture in a row. */
function Pic({ name, photos, size }: { name: string; photos?: Readonly<Record<string, string>>; size: number }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <ExerciseImage
      exerciseId={exerciseIdByName(name) ?? `custom:${name}`}
      overrideUri={photos?.[name]}
      size={size}
      radius={12}
      backgroundColor={t.div}
      fallbackColor={t.ts}
    />
  );
}

function Trophy({ size }: { size: number }) {
  return <Image source={TROPHY_ICON} style={{ width: size, height: size }} contentFit="contain" accessibilityLabel="PR" />;
}

// ─── 1 The overview ──────────────────────────────────────────────────────────

function Overview({ story, isKg, photos, week }: {
  story: WorkoutStory;
  isKg: boolean;
  photos?: Readonly<Record<string, string>>;
  week: { days: WeekDay[]; workouts: number };
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = summaryInk(isDark);
  const accent = accentTextColor(isDark);
  const head = summaryHead(story, isKg);
  const beat = volumeBeat(story);
  const top = topSetOf(story);
  const trained = week.days.filter(d => d.trained).map(d => DAYS[week.days.indexOf(d)]);
  return (
    <View>
      <Head title={head.title} subtitle={head.subtitle}>
        <Hero hero={head.hero} />
      </Head>
      {beat ? (
        <Reanimated.View entering={rise(1)} style={[styles.chip, { backgroundColor: ink.wash }]}>
          <Ionicons name="arrow-up" size={14} color={accent} />
          <Text style={[styles.chipText, { color: accent }]}>{beat}</Text>
        </Reanimated.View>
      ) : null}

      <Reanimated.View entering={rise(2)}>
        <NeuCard dark={isDark} radius={24} style={styles.card}>
          <View style={styles.statsInner}>
            <View style={styles.tileRow}>
              <Tile icon={<Ionicons name="time-outline" size={15} color={t.ts} />} label="Duration" value={fmtDuration(story.durationSeconds)} />
              {story.volumeKg > 0 ? (
                <Tile
                  icon={<DumbbellIcon size={15} color={t.ts} />}
                  label="Volume"
                  value={Math.round(toDisplayWeight(story.volumeKg, isKg)).toLocaleString()}
                  unit={isKg ? "kg" : "lbs"}
                />
              ) : (
                <Tile icon={<DumbbellIcon size={15} color={t.ts} />} label="Exercises" value={`${story.exercises.length}`} />
              )}
            </View>
            <View style={styles.tileRow}>
              <Tile icon={<Ionicons name="layers-outline" size={15} color={t.ts} />} label="Sets" value={`${story.sets}`} />
              <Tile icon={<Image source={TROPHY_ICON} style={styles.tileIcon} contentFit="contain" />} label="PRs" value={`${story.prs.length}`} />
            </View>
            {top ? (
              <>
                <View style={[styles.rule, { backgroundColor: t.div }]} />
                <View style={styles.topSet}>
                  <Pic name={top.name} photos={photos} size={44} />
                  <View style={styles.grow}>
                    <Text style={[styles.overline, { color: t.ts }]}>TOP SET</Text>
                    <Text style={[styles.rowName, { color: t.tp }]}>{top.name}</Text>
                  </View>
                  <View style={styles.topValue}>
                    <Text style={[styles.topSetText, { color: accent }]}>{setText(top.set, isKg)}</Text>
                    {top.pr ? <Trophy size={18} /> : null}
                  </View>
                </View>
              </>
            ) : null}
          </View>
        </NeuCard>
      </Reanimated.View>

      <Reanimated.View entering={rise(3)}>
        <NeuCard dark={isDark} radius={20} style={styles.weekCard}>
          <View
            style={styles.weekInner}
            accessible
            accessibilityLabel={`This week: ${week.workouts} ${week.workouts === 1 ? "workout" : "workouts"}${trained.length > 0 ? `, on ${trained.join(", ")}` : ""}`}
          >
            <View style={styles.weekHead}>
              <Text style={[styles.overline12, { color: t.ts }]}>THIS WEEK</Text>
              <Text style={[styles.overline12, { color: accent }]}>{`${week.workouts} ${week.workouts === 1 ? "WORKOUT" : "WORKOUTS"}`}</Text>
            </View>
            <View style={styles.days}>
              {week.days.map(d => <Day key={d.ymd} day={d} />)}
            </View>
          </View>
        </NeuCard>
      </Reanimated.View>
    </View>
  );
}

/** A day of the week: ticked when trained, a dot when not, a dashed ring for
 *  one to come, and the session's own day ringed. */
function Day({ day }: { day: WeekDay }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = summaryInk(isDark);
  return (
    <View style={styles.dayCol}>
      <View style={styles.dayMark}>
        {day.trained ? (
          <View style={styles.dayTick}><Check size={16} color={ON_FILL} /></View>
        ) : day.toCome ? (
          <View style={[styles.dayToCome, { borderColor: ink.dotIdle }]} />
        ) : (
          <View style={[styles.dayDot, { backgroundColor: ink.dotIdle }]} />
        )}
        {day.today ? <View style={styles.todayRing} /> : null}
      </View>
      <Text style={[styles.dayLetter, { color: t.ts }]}>{day.letter}</Text>
    </View>
  );
}

// ─── 2 The PRs, then firsts ──────────────────────────────────────────────────

function Records({ story, isKg }: { story: WorkoutStory; isKg: boolean }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const rows = [...story.prs.map(p => prRow(p, isKg)), ...story.records.map(r => recordRow(r, isKg))];
  const firsts = story.firsts.map(f => firstRow(f, isKg));
  const weight = story.prs.some(p => p.kind === "weight");
  return (
    <View>
      <Head title={recordsTitle(story)} subtitle={recordsLine(story)}>
        {story.prs.length > 0 ? (
          <View style={styles.pageMark}>{weight ? <Trophy size={64} /> : <MedalIcon size={64} />}</View>
        ) : null}
      </Head>
      {rows.length > 0 ? <RowCard rows={rows} /> : null}
      {firsts.length > 0 ? (
        <>
          {rows.length > 0 ? <Text style={[styles.section, { color: t.ts }]}>FIRSTS</Text> : null}
          <RowCard rows={firsts} afterSection={rows.length > 0} />
        </>
      ) : null}
    </View>
  );
}

function RowCard({ rows, afterSection = false }: { rows: SummaryRow[]; afterSection?: boolean }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = summaryInk(isDark);
  const accent = accentTextColor(isDark);
  return (
    <NeuCard dark={isDark} radius={24} style={[styles.card, afterSection && styles.cardAfterSection]}>
      <View style={styles.listInner}>
        {rows.map((r, i) => (
          <View
            key={`${r.mark}-${r.name}-${i}`}
            style={[styles.recordRow, i > 0 && { borderTopWidth: 1, borderTopColor: t.div }]}
            accessible
            accessibilityLabel={`${r.name}, ${r.detail}: ${r.value}, ${r.gain}`}
          >
            <View style={[styles.markCircle, { backgroundColor: r.mark === "trophy" || r.mark === "medal" ? ink.goldWash : ink.wash }]}>
              {r.mark === "trophy" ? <Trophy size={20} />
                : r.mark === "medal" ? <MedalIcon size={22} />
                : r.mark === "best" ? <Ionicons name="trending-up" size={18} color={accent} />
                : <FlagIcon size={18} color={accent} />}
            </View>
            <View style={styles.grow}>
              <Text style={[styles.rowName, { color: t.tp }]}>{r.name}</Text>
              <Text style={[styles.rowDetail, { color: t.ts }]}>{r.detail}</Text>
            </View>
            <View style={styles.rowEnd}>
              <Text style={[styles.rowValue, { color: t.tp }]}>{r.value}</Text>
              <Text style={[styles.rowGain, { color: r.mark === "first" ? t.ts : accent }]}>{r.gain}</Text>
            </View>
          </View>
        ))}
      </View>
    </NeuCard>
  );
}

// ─── 3 The exercises ─────────────────────────────────────────────────────────

function Exercises({ story, isKg, photos }: { story: WorkoutStory; isKg: boolean; photos?: Readonly<Record<string, string>> }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = summaryInk(isDark);
  const accent = accentTextColor(isDark);
  const n = story.exercises.length;
  return (
    <View>
      <Head title={`${n} ${n === 1 ? "exercise" : "exercises"}`} subtitle={exercisesLine(story, volumeText(story.volumeKg, isKg))} />
      <NeuCard dark={isDark} radius={24} style={styles.card}>
        <View style={styles.exInner}>
          {story.exercises.map((e, i) => (
            <View key={`${e.name}-${i}`} style={[styles.exRow, i > 0 && { borderTopWidth: 1, borderTopColor: t.div }]}>
              <Pic name={e.name} photos={photos} size={46} />
              <View style={styles.grow}>
                <Text style={[styles.rowName, { color: t.tp }]}>{e.name}</Text>
                <Text style={[styles.rowDetail, { color: t.ts }]}>{exerciseLine(e, isKg)}</Text>
              </View>
              {e.mark === "pr" ? <Trophy size={20} />
                : e.mark === "reps" ? <View accessible accessibilityLabel="Rep PR"><MedalIcon size={22} /></View>
                : e.first ? (
                  <View style={[styles.firstChip, { backgroundColor: ink.wash }]}>
                    <Text style={[styles.firstChipText, { color: accent }]}>FIRST</Text>
                  </View>
                ) : null}
            </View>
          ))}
        </View>
      </NeuCard>
    </View>
  );
}

// ─── 4 The muscles ───────────────────────────────────────────────────────────

function Muscles({ story }: { story: WorkoutStory }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const ink = summaryInk(isDark);
  const most = story.muscles[0]?.sets ?? 1;
  const rested = restedLine(story);
  return (
    <View>
      <Head title="Muscles worked" subtitle={musclesTitle(story.muscles)} />
      <NeuCard dark={isDark} radius={24} style={styles.card}>
        <View style={styles.musclesInner}>
          <View style={styles.radarBox}>
            <MuscleRadar muscles={story.muscles} size={RADAR} ink={{ grid: t.div, line: ACCT, fill: ink.radarFill, label: t.ts }} />
          </View>
          <View style={styles.bars}>
            {story.muscles.map(m => (
              <View key={m.group} style={styles.barRow}>
                <Text style={[styles.barName, { color: t.tp }]}>{m.group}</Text>
                <View style={[styles.track, { backgroundColor: ink.tile }]}>
                  <View style={[styles.trackFill, { flex: m.sets / most }]} />
                  <View style={{ flex: 1 - m.sets / most }} />
                </View>
                <Text style={[styles.barSets, { color: t.ts }]}>{`${m.sets} ${m.sets === 1 ? "set" : "sets"}`}</Text>
              </View>
            ))}
          </View>
          {rested ? (
            <Text style={[styles.rested, { color: t.ts, borderTopColor: t.div }]}>{rested}</Text>
          ) : null}
        </View>
      </NeuCard>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  foot: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 28, gap: 12 },
  footFade: { position: "absolute", left: 0, right: 0, bottom: 0 },
  dots: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 7, height: 8, marginBottom: 8 },
  dot: { height: 8, borderRadius: 4 },

  // What heads a page
  head: { alignItems: "center", paddingHorizontal: 24 },
  heroBox: { height: HERO, alignItems: "center", justifyContent: "center" },
  halo: { width: HERO, height: HERO, borderRadius: HERO / 2, alignItems: "center", justifyContent: "center" },
  tick: {
    width: 76, height: 76, borderRadius: 38, backgroundColor: ACCT, alignItems: "center", justifyContent: "center",
    shadowColor: ACCT, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.45, shadowRadius: 12,
  },
  heroPic: { width: 84, height: 84 },
  numberRow: { flexDirection: "row", alignItems: "flex-start", gap: 2 },
  number: { fontFamily: FontFamily.bold, fontSize: 76, lineHeight: 84, letterSpacing: -2 },
  suffix: { fontFamily: FontFamily.bold, fontSize: 22, lineHeight: 34 },
  pageMark: { width: 64, height: 64, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: FontFamily.bold, fontSize: 30, lineHeight: 36, textAlign: "center" },
  titleUnder: { marginTop: 8 },
  subtitle: { marginTop: 4, fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 20, textAlign: "center" },
  chip: {
    alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14, marginHorizontal: SIDE,
    paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999,
  },
  chipText: { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 13, lineHeight: 18 },

  // Cards
  card: { marginTop: 18, marginHorizontal: SIDE },
  cardAfterSection: { marginTop: 8 },
  section: { marginTop: 20, marginHorizontal: 24, fontFamily: FontFamily.bold, fontSize: 12, letterSpacing: 0.7 },
  grow: { flex: 1, minWidth: 0, gap: 1 },
  rowName: { fontFamily: FontFamily.bold, fontSize: 15, lineHeight: 20 },
  rowDetail: { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 17 },
  overline: { fontFamily: FontFamily.bold, fontSize: 11, letterSpacing: 0.6 },
  overline12: { fontFamily: FontFamily.bold, fontSize: 12, letterSpacing: 0.6 },

  // The overview's stats
  statsInner: { padding: 14, gap: 10 },
  tileRow: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, gap: 4 },
  tileHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  tileIcon: { width: 15, height: 15 },
  tileLabel: { fontFamily: FontFamily.bold, fontSize: 12, letterSpacing: 0.3 },
  tileValue: { fontFamily: FontFamily.bold, fontSize: 26, lineHeight: 32 },
  tileUnit: { fontFamily: FontFamily.bold, fontSize: 15 },
  rule: { height: 1, marginVertical: 4, marginHorizontal: 2 },
  topSet: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 2, paddingBottom: 2 },
  topValue: { flexDirection: "row", alignItems: "center", gap: 6 },
  topSetText: { fontFamily: FontFamily.bold, fontSize: 15 },

  // This week
  weekCard: { marginTop: 14, marginHorizontal: SIDE },
  weekInner: { paddingVertical: 12, paddingHorizontal: 16, gap: 10 },
  weekHead: { flexDirection: "row", justifyContent: "space-between" },
  days: { flexDirection: "row", justifyContent: "space-between" },
  dayCol: { alignItems: "center", gap: 4 },
  dayMark: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  dayTick: { width: 30, height: 30, borderRadius: 15, backgroundColor: ACCT, alignItems: "center", justifyContent: "center" },
  dayToCome: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderStyle: "dashed" },
  dayDot: { width: 6, height: 6, borderRadius: 3 },
  // Ringed: a gap of the card's own colour, then the accent.
  todayRing: { position: "absolute", left: -5, top: -5, width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: ACCT },
  dayLetter: { fontFamily: FontFamily.bold, fontSize: 11 },

  // The records
  listInner: { paddingVertical: 4, paddingHorizontal: 16 },
  recordRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13 },
  markCircle: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  rowEnd: { alignItems: "flex-end", gap: 1, maxWidth: "45%" },
  rowValue: { fontFamily: FontFamily.bold, fontSize: 18, lineHeight: 22, textAlign: "right" },
  rowGain: { fontFamily: FontFamily.bold, fontSize: 12, lineHeight: 16, textAlign: "right" },

  // The exercises
  exInner: { paddingVertical: 2, paddingHorizontal: 16 },
  exRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  firstChip: { paddingVertical: 3, paddingHorizontal: 8, borderRadius: 999 },
  firstChipText: { fontFamily: FontFamily.bold, fontSize: 11, letterSpacing: 0.5 },

  // The muscles
  musclesInner: { paddingVertical: 4, paddingHorizontal: 16 },
  radarBox: { alignItems: "center", paddingTop: 10, paddingBottom: 4 },
  bars: { gap: 12, paddingTop: 6, paddingBottom: 14 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  barName: { width: 84, fontFamily: FontFamily.bold, fontSize: 14 },
  track: { flex: 1, height: 10, borderRadius: 5, flexDirection: "row", overflow: "hidden" },
  trackFill: { height: 10, borderRadius: 5, backgroundColor: ACCT },
  barSets: { width: 52, textAlign: "right", fontFamily: FontFamily.bold, fontSize: 13 },
  rested: { borderTopWidth: 1, paddingTop: 12, paddingBottom: 14, fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 18 },
});
