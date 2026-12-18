// The progress rail under a workout card: one dot per scheduled session of that
// day, joined by short lines, with the session you're looking at marked. Every
// card draws the track as it stands today (utils/sessionTrack.ts trackDots), so
// a session logged after this one is green here too.
//
// Five dot states, and the differences between the middle three are the point of
// this component:
//   done      filled accent — a session logged, before or after this one
//   current   filled accent, larger, brighter glow
//   REPLACED  filled orange — the day came round and something ELSE was trained
//             on it (a custom workout, a Change Workout Day swap)
//   MISSED    filled grey — the day came round and nothing was logged
//   future    hollow, a thin ring in the track colour — it hasn't come round yet
//             (or the program stopped before it did)
//
// A missed dot is FILLED grey rather than hollow because it is not the same thing
// as a session still to come: it already happened and went untrained. A replaced
// one is orange rather than grey because the user did train that day, just not
// this workout, and grey said "nothing" for both. The lines either side of either
// fade between the two colours instead of switching at the joint, so the gap
// reads as a dip in the run rather than as a gap in the rail.
//
// The colour stops AT the last session that's come round, never on the line
// past it: that line starts a faint grey and is the rail a little after the dot
// (user requests, 2026-12-17, the green used to run halfway to the next dot,
// and 2026-12-18, the grey that took its place stood out too much).
//
// Shared: this was duplicated verbatim in app/(tabs)/home.tsx and app/journal.tsx,
// which render the same card.

import { Fragment } from "react";
import { View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { REPLACED_ORANGE } from "../constants/theme";
import { trackDots, type TrackDot } from "../utils/sessionTrack";

/** Past `total`, dots would be thinner than the gaps between them, so the rail
 *  becomes a bar. */
const MAX_DOTS = 12;

/** A connector touching a missed (or replaced) dot, measured from THAT end:
 *  solid grey (or orange) up to the first stop, fully the neighbour's colour by
 *  the second. */
const OFF_FADE = [0.2, 0.4] as const;
/** The same between a missed dot and a session logged: the grey goes a little
 *  short of halfway (user request, 2026-12-18: a third of the way read as too
 *  little). Centred on the middle, [0.4, 0.6], it had looked like too much. */
const MISSED_FADE = [0.33, 0.55] as const;

/** The line to the first session still to come: the missed grey at this
 *  strength (an alpha on its hex) at the dot, the rail by the stop. */
const AHEAD_ALPHA = "59";
const AHEAD_FADE = [0, 0.3] as const;

/** The line from one still to come to one logged early, past it. */
const INTO_LOGGED_FADE = [0, 0.55] as const;

interface Props {
  /** Which session this card is, 1-based. */
  current: number;
  /** How many the program schedules for this day in total. */
  total: number;
  /** Session numbers that came round with nothing logged (utils/sessionTrack). */
  missed?: number[];
  /** Session numbers that came round and had something else trained in their
   *  place (utils/sessionTrack). */
  replaced?: number[];
  /** Session numbers logged, wherever they fall (utils/sessionTrack). Without
   *  it, every dot before `current` reads as done and every one after as to
   *  come. */
  done?: number[];
  accent: string;
  /** The rail's own colour: future dots' ring, and the unfilled bar. */
  track: string;
  /** Missed dots and the fade towards them, and the grey the line ahead starts
   *  in: the theme's secondary text colour, which reads on both themes. A
   *  #rrggbb, as an alpha goes on it. */
  missedColor: string;
}

/** A dot the day came round for and didn't get: missed or replaced. Both are
 *  drawn with the held-close fade on their connectors. */
const isOff = (s: TrackDot) => s === "missed" || s === "replaced";
const isLogged = (s: TrackDot) => s === "done" || s === "current";

/** Where the colour of one that's off ends on its line to `next`. */
const offFade = (off: TrackDot, next: TrackDot) => (off === "missed" && isLogged(next) ? MISSED_FADE : OFF_FADE);

export default function SessionTrack({ current, total, missed, replaced, done, accent, track, missedColor }: Props) {
  const grey = missedColor;

  // Never fewer dots than the session being shown: a program can end up with one
  // more occurrence than it scheduled (a pushed day extends it), and a rail whose
  // current dot fell off the end would light every dot with none of them current.
  const states = trackDots({ current, total, missed, replaced, done });
  const stateAt = (i: number): TrackDot => states[i];
  // What the rail is drawn in AT that dot — the colour a connector fades to.
  const colorAt = (i: number): string => {
    const s = stateAt(i);
    return s === "replaced" ? REPLACED_ORANGE : s === "missed" ? grey : s === "future" ? track : accent;
  };

  const dots = states.length;

  if (dots <= MAX_DOTS) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {states.map((state, i) => {
          const isCurrent = state === "current";
          const isFuture  = state === "future";
          const isMissed  = state === "missed";
          const from = i > 0 ? colorAt(i - 1) : null;
          const to = colorAt(i);
          // On to what's still to come. A missed dot's own grey already fades
          // out that way.
          const before: TrackDot | null = i > 0 ? stateAt(i - 1) : null;
          const ahead = isFuture && before !== null && before !== "future" && before !== "missed";
          const fade =
            ahead || before === null ? AHEAD_FADE
            : isOff(before) ? offFade(before, state)
            : isOff(state) ? [1 - offFade(state, before)[1], 1 - offFade(state, before)[0]] as const
            : INTO_LOGGED_FADE;
          // The dot's own fill, which is also the colour its glow is in.
          const fill = isFuture ? "transparent" : to;
          return (
            <Fragment key={i}>
              {from !== null && (
                from === to ? (
                  <View style={{
                    flex: 1, height: 2,
                    backgroundColor: to,
                    shadowColor: to === accent ? accent : "transparent",
                    shadowOffset: { width: 0, height: 0 },
                    shadowOpacity: to === accent ? 0.7 : 0,
                    shadowRadius: 2,
                  }} />
                ) : (
                  // Between two states: fade rather than switch, so a missed or
                  // replaced dot sits in a dip in the rail instead of behind a
                  // hard joint. Beside one, its grey (or orange) is held close
                  // to it (`offFade`), so it reads as the line going out AT
                  // the circle rather than the whole segment washing over.
                  <LinearGradient
                    colors={[ahead ? `${grey}${AHEAD_ALPHA}` : from, to]}
                    locations={[fade[0], fade[1]]}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={{ flex: 1, height: 2 }}
                  />
                )
              )}
              <View style={{
                width: isCurrent ? 9 : 7, height: isCurrent ? 9 : 7, borderRadius: 999,
                backgroundColor: fill,
                borderWidth: isFuture ? 1.5 : 0, borderColor: track,
                // No glow on a missed dot: the glow is what makes a dot read as
                // lit, and this one deliberately isn't. A replaced dot does glow,
                // in its own orange: that day was trained.
                shadowColor: isFuture || isMissed ? "transparent" : fill,
                shadowOffset: { width: 0, height: 0 },
                shadowOpacity: isCurrent ? 0.95 : state === "done" || state === "replaced" ? 0.55 : 0,
                shadowRadius: isCurrent ? 3 : 2,
              }} />
            </Fragment>
          );
        })}
      </View>
    );
  }

  const pct = Math.min(1, current / total);
  return (
    <View style={{ height: 4, borderRadius: 2, backgroundColor: track, overflow: "hidden" }}>
      <View style={{
        width: `${Math.round(pct * 100)}%`, height: "100%", backgroundColor: accent, borderRadius: 2,
        shadowColor: accent, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.8, shadowRadius: 6,
      }} />
    </View>
  );
}
