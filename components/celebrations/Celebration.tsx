// components/celebrations/Celebration.tsx
//
// The celebration the pages after Finish open with (components/summary; user
// picks, 2026-12-10, the "Workout Complete Redesign" canvas's C1 to C6, drawn
// on its first row's page; which plays is utils/celebration.ts's): confetti
// falling (onboarding's own), confetti fired from the two bottom corners (the
// app tour's end alone), streamers falling, rings rippling out from the tick, sparkles twinkling
// round the page, Gold Rush (gold rays turning behind the trophy, gold glitter
// falling) and Fireworks. It plays once, then the page lets it go.
//
// Two layers, as on the canvas: what's behind the words (the ripple's rings,
// Gold Rush's rays, the fireworks) is drawn by the first page under them,
// `layer="back"`; what falls over everything (confetti, streamers, sparkles,
// glitter) over the pages, `layer="front"`. Both read one clock,
// the milliseconds since it began (useCelebrationClock), each piece working
// out where it is from it on the UI thread, never through React. A burst of
// fireworks is drawn once at its full size and grown out of its centre, so
// it's a handful of moving views, not hundreds.
//
// Reduce Motion plays none (useCelebrationClock reports it done at once).
// Pieces are laid out at random once a celebration mounts.

import { useEffect, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, Line, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";

import { CELEBRATION } from "../../constants/theme";
import Confetti from "../onboarding/Confetti";
import type { CelebrationKind } from "../../utils/celebration";

/** How long each plays, ms. */
export const CELEBRATION_MS: Record<CelebrationKind, number> = {
  confetti: 5500, cannons: 3600, streamers: 4600, ripple: 3600, sparkles: 4200, gold: 4600, fireworks: 4800,
};

/** The clock a celebration runs on, from 0 to its length, and whether it's
 *  over (at once with Reduce Motion, or with no celebration). */
export function useCelebrationClock(kind: CelebrationKind | null): { clock: SharedValue<number>; done: boolean } {
  const reduced = useReducedMotion();
  const clock = useSharedValue(0);
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!kind || reduced) return;
    const ms = CELEBRATION_MS[kind];
    clock.set(0);
    clock.set(withTiming(ms, { duration: ms, easing: Easing.linear }, finished => {
      if (finished) runOnJS(setOver)(true);
    }));
  }, [kind, reduced, clock]);
  return { clock, done: !kind || reduced || over };
}

// ─── Motion, worked out on the UI thread ─────────────────────────────────────

const clamp01 = (v: number) => {
  "worklet";
  return v < 0 ? 0 : v > 1 ? 1 : v;
};
const easeOut = (p: number, power: number) => {
  "worklet";
  return 1 - Math.pow(1 - p, power);
};
const easeIn = (p: number) => {
  "worklet";
  return p * p;
};
/** Up to 1 over `inMs`, held, then down to 0 over the last `outMs` of `ms`. */
const envelope = (t: number, ms: number, inMs: number, outMs: number) => {
  "worklet";
  if (t <= 0 || t >= ms) return 0;
  if (t < inMs) return t / inMs;
  if (t > ms - outMs) return (ms - t) / outMs;
  return 1;
};

// Same pieces through a celebration, a different layout each time.
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
type Rand = () => number;
const between = (r: Rand, a: number, b: number) => a + (b - a) * r();
const pick = <T,>(r: Rand, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length];

const STAR = "M12 0C12.9 7.6 16.4 11.1 24 12C16.4 12.9 12.9 16.4 12 24C11.1 16.4 7.6 12.9 0 12C7.6 11.1 11.1 7.6 12 0Z";

function Star({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={STAR} fill={color} />
    </Svg>
  );
}

// ─── Confetti falling ────────────────────────────────────────────────────────

const CONFETTI_OUT_MS = 500;

/** Onboarding's confetti, which falls for as long as it's drawn: faded out as
 *  the clock ends. */
function FallingConfetti({ clock }: { clock: SharedValue<number> }) {
  const ms = CELEBRATION_MS.confetti;
  const style = useAnimatedStyle(() => ({ opacity: clamp01((ms - clock.get()) / CONFETTI_OUT_MS) }));
  return <Animated.View style={[StyleSheet.absoluteFill, style]}><Confetti /></Animated.View>;
}

// ─── C1 Confetti cannons ─────────────────────────────────────────────────────

type Shot = {
  x0: number; dir: 1 | -1; kx: number; ky: number; delay: number; w: number; h: number; round: number;
  color: string; rot0: number; spin: number; settle: number; flutter: number;
};
const SHOT_MS = 3000;

function makeShots(r: Rand, width: number): Shot[] {
  const out: Shot[] = [];
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < 26; i++) {
      const w = Math.round(between(r, 6, 10));
      const h = Math.round(w * between(r, 1.3, 1.9));
      out.push({
        x0: side === 0 ? 4 : width - 10, dir: side === 0 ? 1 : -1,
        kx: between(r, 0.3, 3.1), ky: between(r, 3.8, 6.6),
        delay: Math.round((side * 0.2 + between(r, 0, 0.12)) * 1000),
        w, h, round: r() < 0.25 ? Math.ceil(h / 2) : 2, color: pick(r, CELEBRATION.party),
        rot0: between(r, 0, 180), spin: r() < 0.5 ? 560 : -720, settle: r() < 0.5 ? 52 : 26,
        flutter: between(r, 450, 900),
      });
    }
  }
  return out;
}

function ShotPiece({ p, clock, height }: { p: Shot; clock: SharedValue<number>; height: number }) {
  const style = useAnimatedStyle(() => {
    const t = clock.get();
    const u = clamp01((t - p.delay) / SHOT_MS);
    const rise = 0.355;
    const y = u < rise
      ? -100 * p.ky * easeOut(u / rise, 3)
      : -100 * p.ky + (100 - p.settle) * p.ky * easeIn((u - rise) / (1 - rise));
    const opacity = u <= 0 ? 0 : u < 0.03 ? u / 0.03 : u > 0.84 ? Math.max(0, 1 - (u - 0.84) / 0.16) : 1;
    return {
      opacity,
      transform: [
        { translateX: p.dir * p.kx * 100 * easeOut(u, 3) },
        { translateY: y },
        { rotate: `${p.rot0 + p.spin * u}deg` },
        { scaleY: 0.6 + 0.4 * Math.cos((2 * Math.PI * t) / p.flutter) },
      ],
    };
  });
  return (
    <Animated.View
      style={[styles.abs, { left: p.x0, top: height + 8, width: p.w, height: p.h, borderRadius: p.round, backgroundColor: p.color }, style]}
    />
  );
}

// ─── C2 Streamers, and C5's glitter: pieces falling from the top ─────────────

type Fall = {
  x: number; tilt: number; delay: number; spin: number; rot0: number; sway: number; ms: number;
  kind: "ribbon" | "dot" | "glitter"; color: string; len: number; w: number; h: number; round: number;
};

function makeStreamers(r: Rand, width: number): Fall[] {
  const out: Fall[] = [];
  for (let i = 0; i < 20; i++) {
    out.push({
      x: between(r, 0, width - 18), tilt: between(r, -10, 10), delay: between(r, 0, 1200), ms: 3300,
      spin: r() < 0.5 ? 140 : -170, rot0: between(r, -40, 40), sway: between(r, 1100, 1800),
      kind: "ribbon", color: pick(r, CELEBRATION.party), len: Math.round(between(r, 64, 116)), w: 18, h: 0, round: 0,
    });
  }
  for (let i = 0; i < 18; i++) {
    const s = Math.round(between(r, 5, 8));
    out.push({
      x: between(r, 0, width - 8), tilt: between(r, -6, 6), delay: between(r, 0, 1400), ms: 3200,
      spin: 0, rot0: 0, sway: 0, kind: "dot", color: pick(r, CELEBRATION.party), len: 0, w: s, h: s, round: s / 2,
    });
  }
  return out;
}

function makeGlitter(r: Rand, width: number): Fall[] {
  const out: Fall[] = [];
  for (let i = 0; i < 46; i++) {
    const round = r() < 0.35;
    const w = round ? 6 : Math.round(between(r, 4, 7));
    out.push({
      x: between(r, 0, width - 6), tilt: between(r, -7, 7), delay: between(r, 0, 1500), ms: 3000,
      spin: r() < 0.5 ? 320 : -420, rot0: between(r, 0, 180), sway: between(r, 400, 800),
      kind: "glitter", color: pick(r, CELEBRATION.gold), len: 0, w, h: round ? 6 : Math.round(between(r, 8, 12)), round: round ? 3 : 1.5,
    });
  }
  return out;
}

function ribbonPath(len: number): string {
  let d = "M9 2 Q 16 8 9 14";
  for (let y = 26; y <= len - 4; y += 12) d += ` T 9 ${y}`;
  return d;
}

function FallPiece({ p, clock, height }: { p: Fall; clock: SharedValue<number>; height: number }) {
  const travel = height + 260;
  const rad = (p.tilt * Math.PI) / 180;
  const style = useAnimatedStyle(() => {
    const t = clock.get();
    const u = clamp01((t - p.delay) / p.ms);
    // Eased at its start and end (the canvas's cubic-bezier(.35,.1,.65,1)).
    const d = -130 + travel * (u * u * (3 - 2 * u) * 0.6 + u * 0.4);
    const swayX = p.kind === "ribbon" ? 12 * Math.sin((2 * Math.PI * t) / p.sway) : 0;
    const swayRot = p.kind === "ribbon" ? 8 * Math.sin((2 * Math.PI * t) / p.sway) : 0;
    const flutter = p.kind === "glitter" ? 0.625 + 0.375 * Math.cos((2 * Math.PI * t) / p.sway) : 1;
    const opacity = t < p.delay ? 0 : u > 0.85 ? Math.max(0, 1 - (u - 0.85) / 0.15) : 1;
    return {
      opacity,
      transform: [
        { translateX: -Math.sin(rad) * d + swayX },
        { translateY: Math.cos(rad) * d },
        { rotate: `${p.rot0 + p.spin * u + swayRot}deg` },
        { scaleX: flutter },
      ],
    };
  });
  if (p.kind === "ribbon") {
    return (
      <Animated.View style={[styles.abs, { left: p.x, top: 0, width: 18, height: p.len }, style]}>
        <Svg width={18} height={p.len} viewBox={`0 0 18 ${p.len}`}>
          <Path d={ribbonPath(p.len)} stroke={p.color} strokeWidth={4.5} strokeLinecap="round" fill="none" />
        </Svg>
      </Animated.View>
    );
  }
  return (
    <Animated.View
      style={[
        styles.abs,
        { left: p.x, top: 0, width: p.w, height: p.h, borderRadius: p.round, backgroundColor: p.color },
        p.kind === "glitter" && { shadowColor: p.color, shadowOpacity: 0.6, shadowRadius: 3, shadowOffset: { width: 0, height: 0 } },
        style,
      ]}
    />
  );
}

// ─── Twinkling stars: C4's sparkles, and C5's few round the trophy ───────────

type Twinkle = { x: number; y: number; size: number; color: string; delays: number[] };
const TWINKLE_MS = 1300;

function makeSparkles(r: Rand, width: number, height: number, top: number): Twinkle[] {
  const out: Twinkle[] = [];
  let guard = 0;
  while (out.length < 26 && guard++ < 2000) {
    const x = between(r, 6, width - 28);
    const y = between(r, top + 20, height * 0.8);
    // Round the page's edges, its top right and the band above its buttons:
    // never over the words.
    const edge = x < 26 || x > width - 46;
    const corner = y < top + height * 0.16 && x > width * 0.55;
    const band = y > height * 0.64 && y < height * 0.74;
    if (!(edge || corner || band)) continue;
    const first = between(r, 0, 1400);
    out.push({ x, y, size: Math.round(between(r, 10, 26)), color: pick(r, CELEBRATION.sparkle), delays: [first, first + 1500] });
  }
  return out;
}

function TwinklePiece({ p, clock }: { p: Twinkle; clock: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const t = clock.get();
    let scale = 0;
    let rot = 0;
    let opacity = 0;
    for (const d of p.delays) {
      const u = (t - d) / TWINKLE_MS;
      if (u < 0 || u > 1) continue;
      // The canvas's tw: up and turning, a breath, then gone.
      if (u < 0.3) { scale = 1.1 * (u / 0.3); rot = 45 * (u / 0.3); opacity = u / 0.3; }
      else if (u < 0.65) { const k = (u - 0.3) / 0.35; scale = 1.1 - 0.2 * k; rot = 45 + 35 * k; opacity = 1; }
      else { const k = (u - 0.65) / 0.35; scale = 0.9 * (1 - k); rot = 80 + 40 * k; opacity = 1 - k; }
    }
    return { opacity, transform: [{ scale }, { rotate: `${rot}deg` }] };
  });
  return (
    <Animated.View style={[styles.abs, { left: p.x, top: p.y, width: p.size, height: p.size }, style]}>
      <Star size={p.size} color={p.color} />
    </Animated.View>
  );
}

// ─── C3 Ripple ────────────────────────────────────────────────────────────────

const RING = 76;
const RING_MS = 2600;

function Ring({ index, color, clock, cx, cy }: { index: number; color: string; clock: SharedValue<number>; cx: number; cy: number }) {
  const style = useAnimatedStyle(() => {
    const u = (clock.get() - index * 320) / RING_MS;
    if (u <= 0 || u >= 1) return { opacity: 0, transform: [{ scale: 0.9 }] };
    const opacity = u < 0.06 ? (u / 0.06) * 0.95 : u < 0.7 ? 0.95 * (1 - (u - 0.06) / 0.64) : 0;
    return { opacity, transform: [{ scale: 0.9 + 3.5 * easeOut(clamp01(u / 0.7), 2) }] };
  });
  return (
    <Animated.View
      style={[styles.abs, { left: cx - RING / 2, top: cy - RING / 2, width: RING, height: RING, borderRadius: RING / 2, borderWidth: 2.5, borderColor: color }, style]}
    />
  );
}

/** A soft round glow, from `color` in the middle to nothing at its edge. */
function Glow({ size, colors, id }: { size: number; colors: readonly { color: string; opacity: number; at: number }[]; id: string }) {
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          {colors.map(c => <Stop key={`${c.at}`} offset={c.at} stopColor={c.color} stopOpacity={c.opacity} />)}
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
    </Svg>
  );
}

function PulsingGlow({ clock, ms, cx, cy, size, period, children }: {
  clock: SharedValue<number>; ms: number; cx: number; cy: number; size: number; period: number; children: React.ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const t = clock.get();
    const wave = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period);
    return {
      opacity: (0.45 + 0.55 * wave) * envelope(t, ms, 300, 700),
      transform: [{ scale: 0.9 + 0.18 * wave }],
    };
  });
  return <Animated.View style={[styles.abs, { left: cx - size / 2, top: cy - size / 2, width: size, height: size }, style]}>{children}</Animated.View>;
}

// ─── C5 Gold Rush's rays ─────────────────────────────────────────────────────

const RAYS = 380;

function raysPath(): string {
  const c = RAYS / 2;
  let d = "";
  for (let a = 0; a < 360; a += 20) {
    const a0 = (a * Math.PI) / 180;
    const a1 = ((a + 8) * Math.PI) / 180;
    d += `M${c} ${c} L${(c + c * Math.cos(a0)).toFixed(1)} ${(c + c * Math.sin(a0)).toFixed(1)} `
      + `A${c} ${c} 0 0 1 ${(c + c * Math.cos(a1)).toFixed(1)} ${(c + c * Math.sin(a1)).toFixed(1)} Z `;
  }
  return d;
}

function Rays({ clock, cx, cy }: { clock: SharedValue<number>; cx: number; cy: number }) {
  const [d] = useState(raysPath);
  const ms = CELEBRATION_MS.gold;
  const style = useAnimatedStyle(() => {
    const t = clock.get();
    // A turn every 18 seconds, as the canvas's.
    return { opacity: envelope(t, ms, 400, 900), transform: [{ rotate: `${(t / 18000) * 360}deg` }] };
  });
  return (
    <Animated.View style={[styles.abs, { left: cx - RAYS / 2, top: cy - RAYS / 2, width: RAYS, height: RAYS }, style]}>
      <Svg width={RAYS} height={RAYS}>
        <Defs>
          <RadialGradient id="rays" cx="50%" cy="50%" r="50%">
            <Stop offset={0.16} stopColor={CELEBRATION.gold[0]} stopOpacity={0.42} />
            <Stop offset={0.66} stopColor={CELEBRATION.gold[0]} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Path d={d} fill="url(#rays)" />
      </Svg>
    </Animated.View>
  );
}

// ─── C6 Fireworks ────────────────────────────────────────────────────────────

type Burst = {
  x: number; y: number; t0: number; color: string; core: string; crackle: string;
  streaks: { a: number; s: number; core: boolean }[]; crackles: { x: number; y: number }[];
};
const ROCKET_MS = 880;
const BLAST_MS = 1650;
const BURST = 230;
const RISE = 420;

function makeBursts(r: Rand, width: number, top: number, onLight: boolean): Burst[] {
  // The canvas's five, across the page's top, one after another.
  const spots = [[0.22, 116, 0], [0.78, 92, 520], [0.5, 34, 1150], [0.15, 236, 1650], [0.86, 226, 2100]] as const;
  const palette = onLight ? CELEBRATION.fireworksOnLight : CELEBRATION.fireworks;
  const crackle = palette[palette.length - 1][1];
  return spots.map(([fx, y, t0], i) => {
    const [color, core] = palette[i % palette.length];
    return {
      x: fx * width, y: top + y * 0.9, t0, color, core, crackle,
      streaks: Array.from({ length: 26 }, (_, k) => ({ a: (360 / 26) * k + between(r, -5, 5), s: between(r, 0.64, 1.06), core: k % 4 === 0 })),
      crackles: Array.from({ length: 7 }, () => {
        const a = between(r, 0, Math.PI * 2);
        const d = between(r, 40, 100);
        return { x: Math.cos(a) * d, y: Math.sin(a) * d + 20 };
      }),
    };
  });
}

function BurstPieces({ b, clock }: { b: Burst; clock: SharedValue<number> }) {
  const c = BURST / 2;
  const rocket = useAnimatedStyle(() => {
    const u = (clock.get() - b.t0) / ROCKET_MS;
    if (u <= 0 || u >= 1) return { opacity: 0, transform: [{ translateY: 0 }] };
    return { opacity: u < 0.1 ? u / 0.1 : 1, transform: [{ translateY: -RISE * easeOut(u, 2) }] };
  });
  const flash = useAnimatedStyle(() => {
    const u = (clock.get() - b.t0 - ROCKET_MS) / 660;
    if (u <= 0 || u >= 1) return { opacity: 0, transform: [{ scale: 0.5 }] };
    return { opacity: 0.9 * (1 - u), transform: [{ scale: 0.5 + 1.4 * u }] };
  });
  const blast = useAnimatedStyle(() => {
    const u = (clock.get() - b.t0 - ROCKET_MS) / BLAST_MS;
    if (u <= 0 || u >= 1) return { opacity: 0, transform: [{ translateY: 0 }, { scale: 0.05 }] };
    return {
      opacity: u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4,
      transform: [{ translateY: 40 * easeIn(u) }, { scale: 0.05 + 0.95 * easeOut(u, 4) }],
    };
  });
  const crackle = useAnimatedStyle(() => {
    const u = (clock.get() - b.t0 - ROCKET_MS - 1100) / 520;
    if (u <= 0 || u >= 1) return { opacity: 0, transform: [{ scale: 0.2 }] };
    return { opacity: u < 0.35 ? u / 0.35 : 1 - (u - 0.35) / 0.65, transform: [{ scale: u < 0.35 ? 0.2 + u * 2.9 : 1.2 - (u - 0.35) * 1.4 }] };
  });
  return (
    <>
      <Animated.View style={[styles.abs, { left: b.x - 1.5, top: b.y + RISE, width: 3, height: 48 }, rocket]}>
        <Svg width={3} height={48}>
          <Defs>
            <LinearGradient id={`trail${b.t0}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset={0} stopColor={b.core} stopOpacity={1} />
              <Stop offset={1} stopColor={b.core} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d="M0 0 H3 V48 H0 Z" fill={`url(#trail${b.t0})`} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.abs, { left: b.x - 44, top: b.y - 44, width: 88, height: 88 }, flash]}>
        <Glow size={88} id={`flash${b.t0}`} colors={[{ color: b.core, opacity: 1, at: 0 }, { color: b.core, opacity: 0, at: 0.64 }]} />
      </Animated.View>
      <Animated.View style={[styles.abs, { left: b.x - c, top: b.y - c, width: BURST, height: BURST }, blast]}>
        <Svg width={BURST} height={BURST}>
          {b.streaks.map((s, k) => {
            const rad = (s.a * Math.PI) / 180;
            const out = 100 * s.s;
            const len = 9 * s.s;
            return (
              <Line
                key={k}
                x1={c + Math.cos(rad) * (out - len)} y1={c + Math.sin(rad) * (out - len)}
                x2={c + Math.cos(rad) * out} y2={c + Math.sin(rad) * out}
                stroke={s.core ? b.core : b.color} strokeWidth={3} strokeLinecap="round"
              />
            );
          })}
          {Array.from({ length: 12 }, (_, k) => {
            const rad = (((360 / 12) * k + 15) * Math.PI) / 180;
            return <Circle key={`d${k}`} cx={c + Math.cos(rad) * 40} cy={c + Math.sin(rad) * 40} r={3.5} fill={b.core} />;
          })}
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.abs, { left: b.x - c, top: b.y - c, width: BURST, height: BURST }, crackle]}>
        <Svg width={BURST} height={BURST}>
          {b.crackles.map((p, k) => <Circle key={k} cx={c + p.x} cy={c + p.y} r={1.8} fill={b.crackle} />)}
        </Svg>
      </Animated.View>
    </>
  );
}

// ─── The two layers ───────────────────────────────────────────────────────────

export default function Celebration({ kind, layer, clock, top, anchor, onLight = false }: {
  kind: CelebrationKind;
  /** "back": under the first page's words; "front": over the whole of it. */
  layer: "back" | "front";
  clock: SharedValue<number>;
  /** Where the page's words start (under the status bar). */
  top: number;
  /** Where the ripple spreads from and Gold Rush's rays turn: the middle of
   *  what heads the page (the tick, the trophy), in the layer's own points. */
  anchor: { x: number; y: number };
  /** On a light page: the fireworks' cores a deeper shade, as the pale ones
   *  vanish there (CELEBRATION.fireworksOnLight). */
  onLight?: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const [pieces] = useState(() => {
    const r = seeded(Math.floor(Math.random() * 1e9));
    return {
      shots: kind === "cannons" ? makeShots(r, width) : [],
      falls: kind === "streamers" ? makeStreamers(r, width) : kind === "gold" ? makeGlitter(r, width) : [],
      twinkles: kind === "sparkles" ? makeSparkles(r, width, height, top)
        : kind === "gold"
          ? [[-74, -40, 18], [70, -52, 14], [86, 28, 20], [-90, 40, 12], [20, -86, 10]].map(([dx, dy, s], i) => ({
              x: anchor.x + dx, y: anchor.y + dy, size: s, color: CELEBRATION.gold[1], delays: [i * 420, i * 420 + 2000],
            }))
          : [],
      bursts: kind === "fireworks" ? makeBursts(r, width, top, onLight) : [],
    };
  });

  if (layer === "back") {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {kind === "ripple" ? (
          <>
            <PulsingGlow clock={clock} ms={CELEBRATION_MS.ripple} cx={anchor.x} cy={anchor.y} size={240} period={2000}>
              <Glow size={240} id="rippleGlow" colors={[
                { color: CELEBRATION.ripple[0], opacity: 0.34, at: 0 },
                { color: CELEBRATION.ripple[1], opacity: 0.16, at: 0.46 },
                { color: CELEBRATION.ripple[1], opacity: 0, at: 0.7 },
              ]} />
            </PulsingGlow>
            {CELEBRATION.ripple.map((c, i) => <Ring key={c + i} index={i} color={c} clock={clock} cx={anchor.x} cy={anchor.y} />)}
          </>
        ) : null}
        {kind === "gold" ? (
          <>
            <Rays clock={clock} cx={anchor.x} cy={anchor.y} />
            <PulsingGlow clock={clock} ms={CELEBRATION_MS.gold} cx={anchor.x} cy={anchor.y} size={180} period={3000}>
              <Glow size={180} id="goldGlow" colors={[{ color: CELEBRATION.gold[1], opacity: 0.6, at: 0 }, { color: CELEBRATION.gold[1], opacity: 0, at: 0.7 }]} />
            </PulsingGlow>
          </>
        ) : null}
        {pieces.bursts.map(b => <BurstPieces key={b.t0} b={b} clock={clock} />)}
      </View>
    );
  }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {kind === "confetti" ? <FallingConfetti clock={clock} /> : null}
      {pieces.shots.map((p, i) => <ShotPiece key={i} p={p} clock={clock} height={height} />)}
      {pieces.falls.map((p, i) => <FallPiece key={i} p={p} clock={clock} height={height} />)}
      {pieces.twinkles.map((p, i) => <TwinklePiece key={i} p={p} clock={clock} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: "absolute" },
});
