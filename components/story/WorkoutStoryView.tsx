// components/story/WorkoutStoryView.tsx
//
// A workout shared to a group, told as a story (user pick B of the "Workout
// Complete Redesign" canvas, 2026-12-10, "I want people to see that and when
// they share to a group the group should see that"): what its members open
// from Group Activity, the sharer's own included (app/trainer/group/[id]/
// workout.tsx). It's what a group sees, never what Finish opens: that's the
// canvas's A pages (components/summary/WorkoutSummaryPages.tsx; user request,
// later that day). Its numbers are utils/workoutStory.ts's, the same either
// way.
//
// Up to four pages, each on its own glows, dark in both themes: the overview,
// the PRs and other bests (only when there are any), the exercises and the
// muscles worked. The glows drift and breathe slowly, so the page feels alive
// (user request, 2026-12-10; still with Reduce Motion on). Bars across the
// top fill as it's swiped; a tap on its right two thirds goes on a page, on
// its left third back one. A page taller than the phone scrolls, clear of the
// buttons at its foot (`footer`, the page's own).

import { useEffect, useState, type ReactNode } from "react";
import {
  ScrollView, StyleSheet, Text, View, useWindowDimensions,
  type GestureResponderEvent, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { Pressable } from "../Touchables";
import Reanimated, {
  Easing, FadeInDown, cancelAnimation, interpolate, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle,
  useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";

import ExerciseImage from "../ExerciseImage";
import MuscleRadar, { type RadarInk } from "../MuscleRadar";
import MedalIcon from "../icons/MedalIcon";
import { FontFamily, STORY, STORY_GLOWS, type StoryGlow } from "../../constants/theme";
import { TROPHY_ICON } from "../../constants/icons";
import { exerciseIdByName } from "../../utils/exerciseLookup";
import { fmtDuration } from "../../utils/dates";
import {
  hasRecords, musclesTitle, prWords, recordWords, recordsTitle, setText, storyEyebrow, storyTitle, volumeLine, volumeText,
  type WorkoutStory,
} from "../../utils/workoutStory";

type PageKey = keyof typeof STORY_GLOWS;

/** The page's sides, and where its words start under the bars. */
const SIDE = 28;
const BARS_H = 3;
const BARS_GAP = 6;
const TROPHY = 72;

export default function WorkoutStoryView({ story, isMe, isKg, photos, barsTop, contentTop, footer }: {
  story: WorkoutStory;
  /** Your own ("your last Push Day"), or someone's in a group ("their"). */
  isMe: boolean;
  isKg: boolean;
  /** Your own custom exercises' photos by name (on this phone only): someone
   *  else's show the dumbbell. */
  photos?: Readonly<Record<string, string>>;
  /** Where the bars sit, and where each page's words start. */
  barsTop: number;
  contentTop: number;
  /** The buttons at its foot. */
  footer: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const pages: PageKey[] = [
    "overview",
    ...(hasRecords(story) ? ["records" as const] : []),
    ...(story.exercises.length > 0 ? ["exercises" as const] : []),
    ...(story.muscles.length > 0 ? ["muscles" as const] : []),
  ];

  // The glows' motion, one clock for every page's.
  const reduced = useReducedMotion();
  const motion: GlowMotion | null = reduced ? null : GLOW_MOTION;
  const glowClock = useGlowClock(motion?.loopMs ?? 0);

  const scrollX = useSharedValue(0);
  const pager = useAnimatedRef<Reanimated.ScrollView>();
  const onScroll = useAnimatedScrollHandler({ onScroll: e => { scrollX.set(e.contentOffset.x); } });
  const [page, setPage] = useState(0);
  const onSettled = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / width));
  const go = (to: number) => {
    if (to < 0 || to >= pages.length) return;
    setPage(to);
    pager.current?.scrollTo({ x: to * width, animated: true });
  };
  // A tap on the page's left third goes back, elsewhere on.
  const onTap = (e: GestureResponderEvent) => go(e.nativeEvent.pageX < width / 3 ? page - 1 : page + 1);

  // The room the buttons take, so a page's last words stop above them.
  const [footH, setFootH] = useState(0);
  const onFootLayout = (e: LayoutChangeEvent) => setFootH(e.nativeEvent.layout.height);
  const endPad = footH + 24;

  const trophyMark = story.prs.some(p => p.kind === "weight") ? "trophy" : story.prs.length > 0 ? "medal" : null;

  const body = (key: PageKey) => {
    switch (key) {
      case "overview": return <Overview story={story} isMe={isMe} isKg={isKg} mark={trophyMark} />;
      case "records": return <Records story={story} isKg={isKg} />;
      case "exercises": return <Exercises story={story} isKg={isKg} photos={photos} width={width} />;
      case "muscles": return <Muscles story={story} />;
    }
  };

  return (
    <View style={styles.root}>
      <Reanimated.ScrollView
        ref={pager}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={onSettled}
        style={StyleSheet.absoluteFill}
      >
        {pages.map((key, i) => (
          <View key={key} style={{ width }}>
            <Glows glows={STORY_GLOWS[key]} id={key} page={i} clock={glowClock} motion={motion} />
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingTop: contentTop, paddingBottom: endPad, flexGrow: 1 }}
            >
              <Pressable onPress={onTap} accessible={false} style={styles.tapArea}>
                {body(key)}
              </Pressable>
            </ScrollView>
          </View>
        ))}
      </Reanimated.ScrollView>

      {pages.length > 1 ? (
        <View pointerEvents="none" style={[styles.bars, { top: barsTop }]}>
          {pages.map((key, i) => <Bar key={key} index={i} width={width} count={pages.length} scrollX={scrollX} />)}
        </View>
      ) : null}

      {/* Words scrolled down fade under the buttons rather than meeting them
          head on. */}
      <LinearGradient
        pointerEvents="none"
        colors={[STORY.baseClear, STORY.base]}
        locations={[0, 0.55]}
        style={[styles.footFade, { height: footH + 28 }]}
      />
      <View onLayout={onFootLayout} style={[styles.foot, { paddingBottom: insets.bottom + 16 }]}>{footer}</View>
    </View>
  );
}

// ─── The bars ────────────────────────────────────────────────────────────────

function Bar({ index, width, count, scrollX }: { index: number; width: number; count: number; scrollX: SharedValue<number> }) {
  const barW = (width - 40 - BARS_GAP * (count - 1)) / count;
  const fill = useAnimatedStyle(() => {
    const p = interpolate(scrollX.get() / width, [index - 1, index], [0, 1], "clamp");
    return { width: barW * p };
  });
  return (
    <View style={[styles.bar, { width: barW }]}>
      <Reanimated.View style={[styles.barFill, fill]} />
    </View>
  );
}

// ─── A page's glows ──────────────────────────────────────────────────────────

/** How the glows move (user request, 2026-12-10: "make the story background
 *  colours move a bit so it feels alive"): each wanders a share of the page
 *  across (`x`) and down (`y`) and breathes in size (`scale`) and strength
 *  (`fade`), on a loop of `loopMs` that every glow turns a whole number of
 *  times, so it comes round without a seam. */
type GlowMotion = { loopMs: number; x: number; y: number; scale: number; fade: number };
/** The user's pick, C Bold, tried on the phone beside Gentle and Lively
 *  (2026-12-10). */
const GLOW_MOTION: GlowMotion = { loopMs: 18000, x: 0.16, y: 0.11, scale: 0.16, fade: 0.28 };

/** Each glow's own wander: the whole turns it makes a loop across, down, in
 *  size and in strength, and where in them it starts, so a page's two never
 *  move together, nor one page's as the next's (`page` moves the start on). */
const GLOW_TURNS = [
  { x: 1, y: 2, scale: 3, fade: 2, phase: 0 },
  { x: 2, y: 1, scale: 2, fade: 3, phase: 2.1 },
] as const;

/** A glow is drawn this many times smaller and scaled up to its size: a soft
 *  gradient loses nothing, and its layer takes a sixteenth of the memory. */
const GLOW_DRAWN_AT = 4;

/** 0 to 1 over `loopMs`, round and round; still at 0 with none. */
function useGlowClock(loopMs: number): SharedValue<number> {
  const clock = useSharedValue(0);
  useEffect(() => {
    if (loopMs <= 0) return;
    clock.set(0);
    clock.set(withRepeat(withTiming(1, { duration: loopMs, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(clock);
  }, [loopMs, clock]);
  return clock;
}

/** Its two glows, as the canvas's radial gradients: each reaches a share of
 *  the way to the page's farthest corner from it, and wanders round where it
 *  sits, kept to its own page. */
function Glows({ glows, id, page, clock, motion }: {
  glows: readonly StoryGlow[];
  id: string;
  page: number;
  clock: SharedValue<number>;
  motion: GlowMotion | null;
}) {
  const { width, height } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glows]}>
      {glows.map((g, i) => (
        <Glow
          key={i}
          glow={g}
          id={`${id}${i}`}
          width={width}
          height={height}
          turn={GLOW_TURNS[i % GLOW_TURNS.length]}
          phase={GLOW_TURNS[i % GLOW_TURNS.length].phase + page * 1.3}
          clock={clock}
          motion={motion}
        />
      ))}
    </View>
  );
}

function Glow({ glow, id, width, height, turn, phase, clock, motion }: {
  glow: StoryGlow;
  id: string;
  width: number;
  height: number;
  turn: (typeof GLOW_TURNS)[number];
  phase: number;
  clock: SharedValue<number>;
  motion: GlowMotion | null;
}) {
  const cx = glow.x * width;
  const cy = glow.y * height;
  const far = Math.max(Math.hypot(cx, cy), Math.hypot(width - cx, cy), Math.hypot(cx, height - cy), Math.hypot(width - cx, height - cy));
  const reach = far * glow.reach;
  // Drawn small (`GLOW_DRAWN_AT`), centred where the glow sits.
  const drawn = (reach * 2) / GLOW_DRAWN_AT;
  const dx = width * (motion?.x ?? 0);
  const dy = height * (motion?.y ?? 0);
  const grow = motion?.scale ?? 0;
  const fade = motion?.fade ?? 0;
  const moving = useAnimatedStyle(() => {
    const a = clock.get() * Math.PI * 2;
    return {
      opacity: 1 - fade * (0.5 + 0.5 * Math.sin(a * turn.fade + phase * 3)),
      transform: [
        { translateX: dx * Math.sin(a * turn.x + phase) },
        { translateY: dy * Math.sin(a * turn.y + phase * 2) },
        { scale: GLOW_DRAWN_AT * (1 + grow * Math.sin(a * turn.scale + phase * 5)) },
      ],
    };
  });
  const c = drawn / 2;
  return (
    <Reanimated.View style={[styles.glow, { left: cx - c, top: cy - c, width: drawn, height: drawn }, moving]}>
      <Svg width={drawn} height={drawn}>
        <Defs>
          <RadialGradient id={id} cx={c} cy={c} r={c} fx={c} fy={c} gradientUnits="userSpaceOnUse">
            <Stop offset={0} stopColor={glow.color} stopOpacity={glow.opacity} />
            <Stop offset={1} stopColor={glow.color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={c} cy={c} r={c} fill={`url(#${id})`} />
      </Svg>
    </Reanimated.View>
  );
}

// ─── Small words ─────────────────────────────────────────────────────────────

function Eyebrow({ children, style }: { children: string; style?: object }) {
  return <Text style={[styles.eyebrow, style]}>{children.toUpperCase()}</Text>;
}

/** Each block of the overview rises into place in turn as it opens. */
const rise = (i: number) => FadeInDown.duration(420).delay(90 * i);

// ─── 1 The overview ──────────────────────────────────────────────────────────

function Overview({ story, isMe, isKg, mark }: { story: WorkoutStory; isMe: boolean; isKg: boolean; mark: "trophy" | "medal" | null }) {
  const [line1, line2] = storyTitle(story);
  const stats: { value: string; label: string; gold?: boolean }[] = [
    { value: `${story.sets}`, label: story.sets === 1 ? "set" : "sets" },
    ...(story.prs.length > 0 ? [{ value: `${story.prs.length}`, label: story.prs.length === 1 ? "PR" : "PRs", gold: true }] : []),
    { value: `${story.exercises.length}`, label: story.exercises.length === 1 ? "exercise" : "exercises" },
  ];
  return (
    <View style={styles.page}>
      <Reanimated.View entering={rise(0)}>
        <Eyebrow>{storyEyebrow(story, isMe)}</Eyebrow>
      </Reanimated.View>
      <Reanimated.View entering={rise(1)} style={styles.titleRow}>
        <Text style={styles.heroTitle}>{`${line1}\n${line2}`}</Text>
        {mark === "trophy" ? (
          <Image source={TROPHY_ICON} style={styles.trophy} contentFit="contain" accessibilityLabel="A new PR" />
        ) : mark === "medal" ? (
          <View style={styles.trophy} accessible accessibilityLabel="A new rep PR"><MedalIcon size={TROPHY} /></View>
        ) : null}
      </Reanimated.View>
      <Reanimated.View entering={rise(2)} style={styles.clockBlock}>
        <Text style={styles.clock}>{fmtDuration(story.durationSeconds)}</Text>
        <Text style={styles.soft}>on the clock</Text>
      </Reanimated.View>
      {story.volumeKg > 0 ? (
        <Reanimated.View entering={rise(3)} style={styles.volumeBlock}>
          <Text style={styles.volume}>{volumeText(story.volumeKg, isKg)}</Text>
          <Text style={styles.soft}>{volumeLine(story, isMe)}</Text>
        </Reanimated.View>
      ) : null}
      <Reanimated.View entering={rise(4)} style={styles.stats}>
        {stats.map(s => (
          <View key={s.label}>
            <Text style={[styles.stat, s.gold && { color: STORY.gain }]}>{s.value}</Text>
            <Text style={styles.statLabel}>{s.label}</Text>
          </View>
        ))}
      </Reanimated.View>
    </View>
  );
}

// ─── 2 The records ───────────────────────────────────────────────────────────

function Records({ story, isKg }: { story: WorkoutStory; isKg: boolean }) {
  const weight = story.prs.some(p => p.kind === "weight");
  const rows = [
    ...story.prs.map(p => ({ ...prWords(p, isKg), big: true })),
    ...story.records.map(r => ({ ...recordWords(r, isKg), big: false })),
  ];
  return (
    <View style={[styles.page, styles.centred]}>
      {story.prs.length > 0 ? (
        weight
          ? <Image source={TROPHY_ICON} style={styles.bigTrophy} contentFit="contain" accessibilityLabel="Trophy" />
          : <View style={styles.bigTrophy}><MedalIcon size={104} /></View>
      ) : null}
      <Text style={[styles.title44, styles.centreText, story.prs.length > 0 && { marginTop: 14 }]}>{recordsTitle(story)}</Text>
      <View style={styles.recordList}>
        {rows.map((r, i) => (
          <View key={`${r.over}-${i}`} style={styles.recordRow}>
            <View style={styles.recordLeft}>
              <Eyebrow>{r.over}</Eyebrow>
              <Text style={r.big ? styles.recordValue : styles.recordValueSm}>{r.value}</Text>
            </View>
            <Text style={styles.recordGain}>{r.gain}</Text>
          </View>
        ))}
      </View>
      {story.firsts.map((f, i) => (
        <Text key={`${f.name}-${i}`} style={[styles.firstLine, i === 0 && rows.length > 0 && { marginTop: 16 }]}>
          {`First time: ${f.name}${f.best ? `, ${setText(f.best, isKg)}` : ""}`}
        </Text>
      ))}
    </View>
  );
}

// ─── 3 The exercises ─────────────────────────────────────────────────────────

const PIC_H = 92;

function Exercises({ story, isKg, photos, width }: { story: WorkoutStory; isKg: boolean; photos?: Readonly<Record<string, string>>; width: number }) {
  const tileW = (width - 40 - 10) / 2;
  return (
    <View style={styles.gridPage}>
      <View style={styles.gridHead}>
        <Eyebrow>{`${story.sets} working ${story.sets === 1 ? "set" : "sets"}`}</Eyebrow>
        <Text style={styles.title40}>{`${story.exercises.length} ${story.exercises.length === 1 ? "exercise" : "exercises"}`}</Text>
      </View>
      <View style={styles.grid}>
        {story.exercises.map((e, i) => (
          <View key={`${e.name}-${i}`} style={[styles.tile, { width: tileW }]}>
            {/* The picture fills the tile's width, its middle showing. */}
            <View style={styles.pic}>
              <ExerciseImage
                exerciseId={exerciseIdByName(e.name) ?? `custom:${e.name}`}
                overrideUri={photos?.[e.name]}
                variant="thumb"
                size={tileW}
                radius={0}
                backgroundColor={STORY.tile}
                fallbackColor={STORY.soft}
                style={{ marginTop: (PIC_H - tileW) / 2 }}
              />
              {e.mark === "pr" ? (
                <Image source={TROPHY_ICON} style={styles.tileMark} contentFit="contain" accessibilityLabel="PR" />
              ) : e.mark === "reps" ? (
                <View style={styles.tileMark} accessible accessibilityLabel="Rep PR"><MedalIcon size={22} tight /></View>
              ) : null}
            </View>
            <View style={styles.tileText}>
              <Text style={styles.tileName}>{e.name}</Text>
              <Text style={styles.tileBest}>{e.first ? `First time · ${setText(e.best, isKg)}` : setText(e.best, isKg)}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

// ─── 4 The muscles ───────────────────────────────────────────────────────────

const RADAR = 260;

const RADAR_INK: RadarInk = { grid: STORY.radarGrid, line: STORY.radarLine, fill: STORY.radarFill, label: STORY.soft };

function Muscles({ story }: { story: WorkoutStory }) {
  const most = story.muscles[0]?.sets ?? 1;
  return (
    <View style={styles.page}>
      <Eyebrow>Muscles worked</Eyebrow>
      <Text style={[styles.heroTitle, { marginTop: 8 }]}>{musclesTitle(story.muscles)}</Text>
      <View style={styles.radar}>
        <MuscleRadar muscles={story.muscles} size={RADAR} ink={RADAR_INK} />
      </View>
      <View style={styles.bars3}>
        {story.muscles.slice(0, 3).map(m => (
          <View key={m.group} style={styles.muscleRow}>
            <Text style={styles.muscleName}>{m.group}</Text>
            <View style={styles.track}>
              <View style={[styles.trackFill, { flex: m.sets / most }]} />
              <View style={{ flex: 1 - m.sets / most }} />
            </View>
            <Text style={styles.muscleSets}>{`${m.sets} ${m.sets === 1 ? "set" : "sets"}`}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STORY.base },
  tapArea: { flexGrow: 1 },
  page: { paddingHorizontal: SIDE },
  centred: { alignItems: "center" },
  centreText: { textAlign: "center" },

  bars: { position: "absolute", left: 20, right: 20, flexDirection: "row", gap: BARS_GAP },
  bar: { height: BARS_H, borderRadius: 2, backgroundColor: STORY.barIdle, overflow: "hidden" },
  barFill: { height: BARS_H, borderRadius: 2, backgroundColor: STORY.barOn },

  foot: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: SIDE, gap: 12 },
  footFade: { position: "absolute", left: 0, right: 0, bottom: 0 },

  // A page's glows, kept to it: one wandering past its edge never shows on
  // the next page.
  glows: { overflow: "hidden" },
  glow: { position: "absolute" },

  eyebrow: { fontFamily: FontFamily.bold, fontSize: 12, lineHeight: 16, letterSpacing: 1.6, color: STORY.soft },
  soft: { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 22, color: STORY.soft },

  // The overview
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 },
  heroTitle: { flex: 1, fontFamily: FontFamily.bold, fontSize: 44, lineHeight: 46, letterSpacing: -0.5, color: STORY.ink },
  trophy: { width: TROPHY, height: TROPHY, alignItems: "center", justifyContent: "center" },
  clockBlock: { marginTop: 30 },
  clock: { fontFamily: FontFamily.bold, fontSize: 84, lineHeight: 88, letterSpacing: -2, color: STORY.ink },
  volumeBlock: { marginTop: 18 },
  volume: { fontFamily: FontFamily.bold, fontSize: 56, lineHeight: 60, letterSpacing: -1, color: STORY.ink },
  stats: { flexDirection: "row", gap: 28, marginTop: 22 },
  stat: { fontFamily: FontFamily.bold, fontSize: 44, lineHeight: 48, color: STORY.ink },
  statLabel: { fontFamily: FontFamily.bold, fontSize: 15, color: STORY.soft },

  // The records
  bigTrophy: { width: 104, height: 104, alignItems: "center", justifyContent: "center" },
  title44: { fontFamily: FontFamily.bold, fontSize: 44, lineHeight: 48, color: STORY.ink },
  recordList: { alignSelf: "stretch", marginTop: 22, gap: 18 },
  recordRow: {
    flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12,
    borderBottomWidth: 1, borderBottomColor: STORY.line, paddingBottom: 14,
  },
  recordLeft: { flex: 1, minWidth: 0 },
  recordValue: { marginTop: 2, fontFamily: FontFamily.bold, fontSize: 38, lineHeight: 42, color: STORY.ink },
  recordValueSm: { marginTop: 2, fontFamily: FontFamily.bold, fontSize: 26, lineHeight: 30, color: STORY.ink },
  recordGain: { fontFamily: FontFamily.bold, fontSize: 15, lineHeight: 20, color: STORY.gain, paddingBottom: 6 },
  firstLine: { alignSelf: "stretch", marginTop: 6, fontFamily: FontFamily.bold, fontSize: 14, lineHeight: 20, color: STORY.soft },

  // The exercises
  gridPage: { paddingHorizontal: 20 },
  gridHead: { paddingHorizontal: 8 },
  title40: { marginTop: 6, fontFamily: FontFamily.bold, fontSize: 40, lineHeight: 44, color: STORY.ink },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 16 },
  tile: { borderRadius: 18, overflow: "hidden", backgroundColor: STORY.tile, borderWidth: 1, borderColor: STORY.tileEdge },
  pic: { height: PIC_H, overflow: "hidden" },
  tileMark: { position: "absolute", right: 8, top: 8, width: 22, height: 22, alignItems: "center", justifyContent: "center" },
  tileText: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10 },
  tileName: { fontFamily: FontFamily.bold, fontSize: 13, lineHeight: 17, color: STORY.ink },
  tileBest: { fontFamily: FontFamily.bold, fontSize: 13, lineHeight: 18, color: STORY.soft },

  // The muscles
  radar: { alignItems: "center", marginTop: 8 },
  bars3: { marginTop: 4, gap: 10 },
  muscleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  muscleName: { width: 86, fontFamily: FontFamily.bold, fontSize: 16, color: STORY.ink },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: STORY.track, flexDirection: "row", overflow: "hidden" },
  trackFill: { height: 8, borderRadius: 4, backgroundColor: STORY.ink },
  muscleSets: { width: 54, textAlign: "right", fontFamily: FontFamily.bold, fontSize: 15, color: STORY.ink },
});
