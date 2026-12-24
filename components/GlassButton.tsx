// A button that stays put over a page (back, close, a page's corner actions,
// the Workout page's top bar and its + at the bottom right, the pills floating at a
// page's foot), drawn in Apple's Liquid Glass on iOS 26 and later, the same
// glass as the tab bar there (user request, 2026-10-22, after Bevel's buttons).
// Below 26 and on Android it's the solid control it always was: `t.ctrl`, or
// its tint, bouncing under a press.
//
// The glass is interactive: iOS swells and lights it under a finger, as it
// does the tab bar, so it takes no bounce of its own. `tint` is coloured glass,
// Apple's own treatment for a primary button (the tick in its sheets): the red
// of a delete, the slate of the app's other primary, the words on it as before.
// It follows the app's Appearance (Settings: Light, Dark, or Automatic, the
// phone's own).
//
// `brand` is the app's GREEN button, every one of them, on a page and in a
// pop-up (SheetPill's `primary`): the app icon's green going to light blue
// (GREEN_BUTTON, constants/theme.ts; user request, 2026-12-17). iOS's glass
// takes one colour, so the two are laid BEHIND clear glass, which shows them
// through with its own edge and shine over them. Of the looks tried on the
// phone, green glass with the blue washed in on top was too dark. Below iOS 26
// it's the gradient by itself with its glow, bouncing. A picture of one (the
// tour's, the sign-up pages') lays the same gradient with GreenFill.
//
// Glass can't be in anything that's fading (next), so a green button in
// something that fades is one of three: `flat`, the gradient with no glass (a
// row that opens with a fade); in a pop-up's step, which fades in once, its
// glass held back till that's done (GlassWaits, set by components/
// SheetSteps.tsx, so nothing to do there); or `fade`, for one that goes with
// its page (the pages after Finish), its colours fading and its glass
// dissolving in the same time.
//
// iOS draws glass from whatever is behind it, and draws it wrongly under any
// opacity below 1 on the glass or on anything above it. So a glass button
// never dims as a whole: no activeOpacity, and `disabled` and
// `needsConnection` (BounceButton's, which fades the button) fade what's on
// it instead. FadeScreen fades a page in under a cover rather than by the
// page's own opacity for the same reason. Nor does the glass take a background
// or a shadow, which would sit under it and show through: `solidStyle` (a
// shadow, a glow) styles the solid button only.
//
// A button with a colour (`brand`, `tint`) that can be off takes a function,
// handed the colour its words, icons and spinner go in (fillInk,
// constants/theme.ts). Off, its colour fades and they stay whole, dark on light
// and white on dark: white words that faded with the colour under them couldn't
// be read (user report, 2026-12-18, Filter sessions' "No sessions to show"). On
// a plain one they go to the app's grey.
//
// The glass is iOS's alone, as the tab bar's is (user request, 2026-10-30:
// ours didn't look like the tab bar or Apple's own buttons). Its shape is the
// style's borderRadius, which expo-glass-effect hands to the glass itself
// (UIKit's cornerConfiguration), so iOS draws its own edge highlight and
// shadow round that shape. Never paint over it: a rim, inner shading and a
// drop shadow of our own (added 2026-10-23 for more depth) read as a plastic
// outline on top of the real edge. Never clip it either (`overflow: hidden`):
// under a finger the interactive glass swells past its edge and lights where
// it's touched, and a clip cut both off at the button's own outline.
//
// That swell is iOS's own, a scale it puts on the glass and whatever is on it
// and bounces back off once the finger lifts (interactive glass scales and
// bounces under a touch, as Apple describes it), with nothing to stop or
// follow it. So a button that changes size as it's tapped is `still`, with no
// press effect at all: the tab bar's copy (components/TabBarStandIn.tsx) grew
// from a tap to under the bar's size, iOS's scale not yet back off it, and
// jumped out to it when the real bar took its place (user report,
// 2026-12-08). Taken to be the cause from the report, not seen: the tap is
// the one way back that puts a finger on the glass.
//
// Chrome buttons were glass once before and went solid on 2026-09-02: they drew
// as almost nothing over a flat page (expo-glass-effect 0.1 on SDK 54, before
// the app's own light/dark could be passed in).

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  Animated, StyleSheet, View,
  type AccessibilityRole, type AccessibilityState, type StyleProp, type ViewStyle,
} from "react-native";
import { GlassView, isGlassEffectAPIAvailable } from "expo-glass-effect";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";

import BounceButton from "./BounceButton";
import { Pressable } from "./Touchables";
import { APP_DARK, APP_LIGHT, ICON_GRADIENT, OFF_FILL, fillInk, greenButton, offFill } from "../constants/theme";
import { PILL_H_XS, haloGlow, pillGlow } from "../constants/buttons";
import { alertOffline, useOffline } from "../contexts/ConnectivityContext";
import { useTheme } from "../contexts/ThemeContext";

/** Whether this phone draws Liquid Glass: iOS 26 and later, with the API there
 *  (some iOS 26 betas shipped without it). Fixed for the life of the app. */
export const GLASS = isGlassEffectAPIAvailable();

/** How long what a green button is mounted in takes to fade in, ms: its glass
 *  comes on after that, dissolving in, its colours there from the start. 0:
 *  nothing's fading, so it's glass at once. */
export const GlassWaits = createContext(0);

/** The surface alone: inside GlassButton, and for a control that only shows
 *  something (the Workout page's running clock, the timer's mode switch). */
export function GlassSurface({ tint, clear = false, interactive = false, shown, dissolve = true, style, solidStyle, children }: {
  /** Coloured glass, and the solid surface's fill. */
  tint?: string;
  /** Apple's clear glass, the page showing through it more, in place of the
   *  regular frosted one (GlassButton's `clear`). Below iOS 26 it changes
   *  nothing. */
  clear?: boolean;
  /** Swells and lights under a finger. Only a button's. */
  interactive?: boolean;
  /** For glass that comes and goes (the builder's pinned day name): false
   *  takes the glass away and true brings it back, iOS dissolving it out and
   *  in as it does its own bars, since glass can't be faded. The solid
   *  surface isn't drawn while false. Left out, it's always there. */
  shown?: boolean;
  /** False: `shown` takes the glass away and brings it back at once, with no
   *  dissolve (the tab bar's copy, components/TabBarStandIn.tsx, which takes
   *  the real bar's place in the same frame the bar goes). A number: how long
   *  the dissolve takes, ms, for glass that goes with something fading round
   *  it (the pages after Finish, components/summary/SummaryButtons.tsx); left
   *  to itself it's iOS's own length. */
  dissolve?: boolean | number;
  /** Shape and layout (size, radius, padding, the row inside), never a fill. */
  style?: StyleProp<ViewStyle>;
  /** The solid surface's extras: a shadow, a glow, another fill. */
  solidStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { isDark } = useTheme();
  if (GLASS) {
    // iOS's glass and nothing else: its shape is the style's borderRadius,
    // which the glass takes natively (cornerConfiguration), not a clip.
    return (
      <GlassView
        glassEffectStyle={shown === undefined ? (clear ? "clear" : "regular") : {
          style: shown ? (clear ? "clear" : "regular") : "none",
          animate: dissolve !== false,
          ...(typeof dissolve === "number" ? { animationDuration: dissolve / 1000 } : null),
        }}
        isInteractive={interactive}
        tintColor={tint}
        colorScheme={isDark ? "dark" : "light"}
        style={style}
      >
        {children}
      </GlassView>
    );
  }
  if (shown === false) return <View style={style}>{children}</View>;
  const fill = tint ?? (isDark ? APP_DARK : APP_LIGHT).ctrl;
  return <View style={[style, { backgroundColor: fill }, solidStyle]}>{children}</View>;
}

/** The green button's colours, filling the view they're laid in, under what's
 *  on it: GlassButton's own, and a picture of a green button's (the tour's, the
 *  sign-up pages'). */
export function GreenFill({ radius, style }: { radius: number; style?: StyleProp<ViewStyle> }) {
  const { isDark } = useTheme();
  return (
    <LinearGradient
      pointerEvents="none"
      colors={greenButton(isDark).colors}
      start={ICON_GRADIENT.start}
      end={ICON_GRADIENT.end}
      style={[StyleSheet.absoluteFill, { borderRadius: radius }, style]}
    />
  );
}

/** A green button's surface: its colours, behind clear glass where there's
 *  glass to be had. Or, with `under`, that colour in their place, or with
 *  `colors`, those two (GlassButton's). */
function BrandSurface({ glass, under, colors, radius, interactive, dim, shown, dissolve, fade, style, solidStyle, children }: {
  /** False: its colours alone. */
  glass: boolean;
  under?: string;
  colors?: readonly [string, string];
  radius: number;
  interactive: boolean;
  /** It can't be used now: its colours fade too, as they aren't the glass. */
  dim: boolean;
  shown?: boolean;
  dissolve?: boolean | number;
  fade?: Animated.Value;
  style: StyleProp<ViewStyle>;
  solidStyle?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { isDark } = useTheme();
  const wait = useContext(GlassWaits);
  // Fixed as it's mounted: it's only ever in the one thing that fades in.
  const [waits] = useState(wait);
  const [waiting, setWaiting] = useState(wait > 0);
  useEffect(() => {
    if (waits === 0) return;
    const timer = setTimeout(() => setWaiting(false), waits);
    return () => clearTimeout(timer);
  }, [waits]);

  const colours = under
    ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, backgroundColor: under }, dim && styles.dim]} />
    : colors
      ? (
        <LinearGradient
          pointerEvents="none"
          colors={colors}
          start={COLORS_FROM}
          end={COLORS_TO}
          style={[StyleSheet.absoluteFill, { borderRadius: radius }, dim && styles.dim]}
        />
      )
      : <GreenFill radius={radius} style={dim && styles.dim} />;
  if (!glass) return <View style={[style, solidStyle]}>{colours}{children}</View>;
  const { width } = StyleSheet.flatten(style) ?? {};
  const on = !waiting && shown !== false;
  return (
    <View style={{ width }}>
      {fade ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: fade }]}>{colours}</Animated.View> : colours}
      <GlassView
        glassEffectStyle={waits === 0 && shown === undefined ? "clear" : {
          style: on ? "clear" : "none",
          animate: dissolve !== false,
          ...(typeof dissolve === "number" ? { animationDuration: dissolve / 1000 } : null),
        }}
        isInteractive={interactive}
        colorScheme={isDark ? "dark" : "light"}
        style={style}
      >
        {children}
      </GlassView>
    </View>
  );
}

/** `colors` runs corner to corner, as a chat's sent bubbles do. */
const COLORS_FROM = { x: 0, y: 0 };
const COLORS_TO = { x: 1, y: 1 };

export default function GlassButton({
  onPress, tint, under, colors, clear = false, brand = false, flat = false, pill = false, grow = false, size = PILL_H_XS, radius = size / 2, disabled = false, inert = false, needsConnection = false,
  fill = false, still = false, ghost = false, shown, dissolve, fade, repeat = false,
  style, contentStyle, solidStyle, badge, children,
  accessibilityLabel, accessibilityRole = "button", accessibilityState,
}: {
  onPress: () => void;
  tint?: string;
  /** A plain colour laid behind clear glass, as a `brand` button's green is:
   *  the grey buttons on the workout bar, beside its green Skip, and the
   *  timer's white and slate ones. Below iOS 26 it's the solid button's fill. Never with `brand` or `fill`. */
  under?: string;
  /** A plain button in Apple's clear glass, the page showing through it, where
   *  the regular glass is frosted: a quiet button among a page's own (My
   *  Trainers' Remove a trainer and its Done, Connect's Copy and Share; user
   *  request, 2026-12-23). Below iOS 26 it's the solid button as ever. Never
   *  with `brand`, `under` or `tint`. */
  clear?: boolean;
  /** Two colours, corner to corner, behind clear glass, as `brand` lays its
   *  green: a chat's send in the thread's own colours (its sent bubbles',
   *  sentGradient; user request, 2026-12-23). Below iOS 26 the gradient with
   *  its glow in the second. Never with `brand`, `under`, `tint` or `fill`. */
  colors?: readonly [string, string];
  /** The app's green button, in the app icon's green and light blue (above).
   *  Never with `fill`. Its glow below iOS 26 is its own, unless `solidStyle`
   *  gives it another. */
  brand?: boolean;
  /** A `brand` button with no glass, its colours and its glow alone: for one in
   *  something that fades by its opacity, which glass can't be in. */
  flat?: boolean;
  /** Sizes to what's inside, `size` tall (Start), rather than a `size` circle. */
  pill?: boolean;
  /** A pill whose words may wrap: `size` tall at least, taller for a second
   *  line, its ends keeping their round (a program's name, never cut short
   *  with "…": user request, 2026-11-06). */
  grow?: boolean;
  size?: number;
  /** Its corners, for a pill beside squarer buttons (a Board post's Join, a
   *  chat's Accept). Its ends are round without it. */
  radius?: number;
  /** Off (the builder's Next before the program has a name): it takes no taps
   *  and looks it (above). */
  disabled?: boolean;
  /** Takes no taps but isn't faded: what it did is said on it (the pages after
   *  Finish's Save Workout, once it reads Saved). */
  inert?: boolean;
  /** The action needs the server: offline, it fades and a tap says so (as
   *  BounceButton's). */
  needsConnection?: boolean;
  /** The button takes its parent's size, its ends `size` round: a box whose
   *  size moves (the Progress page's filter dock, components/progress/
   *  FilterDock.tsx, where a pill shrinks to a circle as the page scrolls).
   *  What's on it lays itself out. */
  fill?: boolean;
  /** No press effect, iOS's or the app's own: the glass doesn't swell and
   *  light under a finger, the solid button doesn't bounce. For a button that
   *  changes size as it's tapped (the tab bar's copy): either one is a scale
   *  still easing off as the button reaches its new size, so it ends short of
   *  it. The tap's haptic is its answer. */
  still?: boolean;
  /** Its place and size alone, unseen and untouchable, for a button drawn
   *  somewhere else to hold its place in a layout (the filter dock's buttons
   *  in the Progress page's rows). Plain views, so no glass is faded. */
  ghost?: boolean;
  /** Glass that comes and goes (GlassSurface's): false takes it away, iOS
   *  dissolving it out. Left out, it's always there. */
  shown?: boolean;
  /** False: it comes and goes at once, with no dissolve. A number: how long
   *  the dissolve takes, ms (GlassSurface's). */
  dissolve?: boolean | number;
  /** How much of a `brand` (or `under`) button's colours show, for one whose page fades
   *  round it: its glass goes with `shown`, what's on it by the caller. Glass
   *  only, the solid one being the caller's to fade whole. */
  fade?: Animated.Value;
  /** A tap made several times in a row in place (Focus Mode's ‹ ›): a run of
   *  them all land, where every other tap holds every button for a moment
   *  (one tap at a time, utils/tapGate.ts). Never on one that opens, pushes,
   *  asks or saves, or whose tap moves what's under the finger. */
  repeat?: boolean;
  /** Where the button sits: absolute placement, margins, a flex share. */
  style?: StyleProp<ViewStyle>;
  /** Lays out what's on it: a pill's padding, the row's gap, a minimum width. */
  contentStyle?: StyleProp<ViewStyle>;
  /** The solid button's extras: a shadow, a glow. A `brand` one has its own. */
  solidStyle?: StyleProp<ViewStyle>;
  /** Drawn over the button, outside the glass: a mark on its corner (Log
   *  Workout's notes button's +, a count waiting). */
  badge?: ReactNode;
  /** What's on it. A coloured button that can be off takes a function, handed
   *  the colour to draw it in (above). */
  children: ReactNode | ((ink: string) => ReactNode);
  accessibilityLabel?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
}) {
  const offline = useOffline();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const glass = GLASS && !(brand && flat);
  // Two colours behind the glass: the green's, or the caller's.
  const graded = brand || !!colors;
  const glow = colors ? colors[1] : greenButton(isDark).glow;
  // Filled under its gradient too, so iOS can work its glow out from the shape.
  const solid = graded
    ? [{ backgroundColor: glow }, pill ? pillGlow(glow, 0.4, isDark) : haloGlow(glow, 0.5, 8, isDark), solidStyle]
    : solidStyle;
  const blocked = needsConnection && offline;
  const off = disabled || blocked;
  const colour = graded ? glow : tint;
  const inked = typeof children === "function";
  const face = inked ? children(colour ? fillInk(colour, isDark, off) : off ? t.ts : t.tp) : children;
  // Off, what it's filled with fades and what's on it doesn't. Glass with no
  // tint has nothing of its own to fade.
  const faded = off && inked;
  const ownFill = tint ?? (glass ? undefined : under ?? t.ctrl);
  const surfaceTint = faded && ownFill ? offFill(ownFill) : tint ?? under;
  const shape = fill
    ? [StyleSheet.absoluteFill, { borderRadius: radius }]
    : pill
      ? (grow ? { minHeight: size, borderRadius: radius } : { height: size, borderRadius: radius })
      : { width: size, height: size, borderRadius: radius };
  const content = fill ? styles.fillContent : glassContentStyle(pill, grow, size);

  if (ghost) {
    return (
      <View style={style} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[shape, styles.ghost]}>
          <View style={[content, contentStyle]}>{face}</View>
        </View>
      </View>
    );
  }

  // The solid button bounces under a press (BounceButton). Not one that fills
  // its parent, which BounceButton can't hold: the view it bounces sizes to
  // what's inside it, and a surface that only fills gives it no height, so the
  // button drew 0 high, its taps still landing (below iOS 26, the Progress
  // page's top buttons since they were made and the tab bar's copy; found
  // 2026-12-08 by running the layout, never seen on a phone). Nor one that's
  // `still`. Those are the plain button below, glass or solid.
  if (!glass && !fill && !still) {
    // Faded, it casts nothing: a glow shows through a colour that can be seen
    // through.
    const extras = faded ? null : [solid, disabled && styles.dim];
    const drawn = (
      <>
        {graded ? (
          <BrandSurface glass={false} colors={colors} radius={radius} interactive={false} dim={faded} style={shape} solidStyle={extras}>
            <View style={[content, contentStyle]}>{face}</View>
          </BrandSurface>
        ) : (
          <GlassSurface clear={clear} tint={surfaceTint} shown={shown} dissolve={dissolve} style={shape} solidStyle={extras}>
            <View style={[content, contentStyle]}>{face}</View>
          </GlassSurface>
        )}
        {badge}
      </>
    );
    return (
      <BounceButton
        onPress={disabled || inert ? undefined : onPress}
        style={style}
        needsConnection={needsConnection}
        repeat={repeat}
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={accessibilityRole}
        accessibilityState={disabled || inert ? { ...accessibilityState, disabled: true } : accessibilityState}
      >
        {/* Given a function, BounceButton leaves its offline look to it. */}
        {faded ? () => drawn : drawn}
      </BounceButton>
    );
  }

  return (
    <Pressable
      // One tap at a time (utils/tapGate.ts): a quick second tap here or on any
      // other button does nothing, no haptic either.
      repeat={repeat}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        if (blocked) { alertOffline(); return; }
        onPress();
      }}
      disabled={disabled || inert}
      style={style}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={disabled || inert || blocked ? { ...accessibilityState, disabled: true } : accessibilityState}
      accessibilityHint={blocked ? "Needs a connection" : undefined}
    >
      {graded || (under && glass) ? (
        <BrandSurface
          glass={glass}
          under={graded ? undefined : under}
          colors={colors}
          radius={radius}
          interactive={!disabled && !inert && !still}
          dim={off}
          shown={shown}
          dissolve={dissolve}
          fade={fade}
          style={shape}
          solidStyle={faded ? null : solid}
        >
          <View style={[content, contentStyle, off && !faded && styles.dim]}>{face}</View>
        </BrandSurface>
      ) : (
        <GlassSurface
          clear={clear}
          tint={surfaceTint}
          shown={shown}
          dissolve={dissolve}
          interactive={!disabled && !inert && !still}
          style={shape}
          solidStyle={faded ? null : solid}
        >
          <View style={[content, contentStyle, off && !faded && styles.dim]}>{face}</View>
        </GlassSurface>
      )}
      {badge}
    </Pressable>
  );
}

/** How a button lays out what's on it, for a face drawn the same somewhere
 *  else (the filter dock's big buttons, the page's own faces). */
export function glassContentStyle(pill: boolean, grow: boolean, size: number = PILL_H_XS): StyleProp<ViewStyle> {
  return pill ? (grow ? [styles.pillGrowContent, { minHeight: size }] : styles.pillContent) : styles.circleContent;
}

const styles = StyleSheet.create({
  circleContent: { flex: 1, alignItems: "center", justifyContent: "center" },
  fillContent: { flex: 1 },
  ghost: { opacity: 0 },
  pillContent: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  // Its height from what's on it, so a second line makes the pill taller. Never
  // a flexGrow or flex: in a page that centres the button, Yoga measures what
  // grows at all the height left, and the button ran to the page's foot (the
  // Workout tab's Custom Workout, user report, 2026-12-17).
  pillGrowContent: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 16, paddingVertical: 6 },
  dim: { opacity: OFF_FILL },
});
