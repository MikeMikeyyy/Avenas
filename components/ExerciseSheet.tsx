// The sheet ··· on an exercise card opens, on the Workout tab and on a logged
// workout being edited (app/workout-detail.tsx; user request, 2026-12-20):
// everything that changes an exercise rather than logs it (user request and
// canvas pick, 2026-10-29). Its sets come first, each with its own delete (−);
// a warm-up set is added after the warm-ups and a working set after the working
// sets. No switch between the two on a set (user request, 2026-11-27: "lets
// stop having that toggle button ... just keep it clean"): a set's kind is how
// it was added, shown by its badge (W, its number, D), and changing one is a −
// and a +. Then the exercise's own actions: Move, Change, Timed Hold, Plate
// Calculator, Exercise History and Remove.
//
// Plate Calculator switches the calculator on or off for this exercise
// wherever it's done, and while it's on for a machine, One Side or Both Sides
// shows under it (user request, 2026-12-11: "make it so people can select what
// machines they want the plate calculator on and to be able to toggle between
// one side and two sides"; utils/plates.ts plateLiftFor).
//
// It replaced the card's edit mode, which opened a panel of chips under the
// sets and turned their numbers into toggles: a set changed type only by a tap
// on its number, which nothing said, and only the last set could be removed.
// The card now only logs, so its ticks never rest dimmed while it's edited. The
// logged workout's page kept that panel till the user asked for this there too.
//
// A set's row is what's logged on it and no tick (user request, the same day:
// beside the tick the numbers were cut short). A pair too long for the row
// wraps between the weight and the reps rather than ending in "...".
//
// A drop set (utils/setMarks.ts; user decisions, 2026-11-26): + Drop Set
// beside + Warm-up, + Working the full width under them, since a working set
// is what's added most (user request, 2026-11-27; three to a row cut all
// three labels short). Only with Settings' Drop Sets on and on any exercise but
// a timed hold (dropSetFits; user pick, 2026-11-27: it waited for a weight, so
// a new lift had none); each tap adds one after the working sets, so a program
// day that has none takes as many as wanted. Its row reads D, and goes by its
// delete. An exercise keeps one straight set.
//
// How hard a set was: on the Workout tab it's rated on the card as it's ticked,
// and one that has been shows it here under its numbers ("@8", "F"), to read
// (user request, 2026-12-17: a Rate button on every set, done or not, was "an
// overcomplicated feature"). A logged workout has no tick to rate one at, so
// there each working set has that button, beside its − (`onRateSet`; user
// request, 2026-12-20: "maybe here we have the rate button next to each set",
// in place of a gauge beside every set on the card): Rate, or what it was
// rated, opening the Rate step. A tap on a chip there is the rating, and one on
// the chip it already has keeps it, as on the Workout tab; Clear takes it off,
// and Done goes back to the sets.
//
// The screen binds the exercise into the handlers, so the sheet knows nothing
// of where the exercise is kept: Log Workout can open it too.

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as Haptics from "expo-haptics";
import Reanimated, { FadeIn } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";

import SimpleSheet from "./trainer/SimpleSheet";
import CollapsibleCard from "./CollapsibleCard";
import SheetPill, { SheetToggle } from "./SheetPill";
import ExpandReveal, { useReveal } from "./ExpandReveal";
import PlateSidesControl from "./PlateSidesControl";
import SupersetPickStep, { namesList, type SupersetChoice } from "./SupersetPickStep";
import DeleteCircleButton from "./DeleteCircleButton";
import TrashIcon from "./TrashIcon";
import HistoryIcon from "./HistoryIcon";
import PlatesIcon from "./icons/PlatesIcon";
import { accentTextColor, APP_DARK, APP_LIGHT, ACCT, DANGER, FontFamily, WARMUP_ORANGE, dangerTextColor, dropTextColor } from "../constants/theme";
import FailureTag from "./FailureTag";
import FilterChip from "./FilterChip";
import {
  EFFORT_RPES, effortMark, effortPickOf, effortValueText, isDropSet, marksInWords, setLabels,
  type EffortPick, type EffortScale,
} from "../utils/setMarks";
import { useTheme } from "../contexts/ThemeContext";
import { useUnit } from "../contexts/UnitContext";
import { unitLabel, unitOf } from "../utils/units";
import { firstRows, nextRows, rowsChanged, setRowKey, type SetType } from "../utils/setRows";
import type { PlateLift, PlateSides } from "../utils/plates";

/** What the sheet reads of a set: the id its row goes by, its kind, what's
 *  logged on it, and its marks (utils/setMarks.ts). */
export type SheetSet = { id?: string; type: SetType; weight: string; reps: string; drop?: true; rpe?: number; failure?: true };

/** What's logged on a set in words ("60 kg × 8", "45 s"), null for nothing.
 *  Non-breaking inside the weight and inside the reps, so a pair too long for
 *  its row wraps between the two. */
function loggedText(set: SheetSet, isHold: boolean, unit: string): string | null {
  const weight = set.weight.trim();
  const reps = set.reps.trim();
  const repsAlone = isHold ? `${reps} s` : `${reps} ${reps === "1" ? "rep" : "reps"}`;
  if (weight && reps) return `${weight} ${unit} × ${isHold ? repsAlone : reps}`;
  if (reps) return repsAlone;
  if (weight) return `${weight} ${unit}`;
  return null;
}

/** Room round One Side / Both Sides for its thumb's shadow, which the reveal
 *  would clip. */
const SIDES_BLEED = 6;

interface Props {
  visible: boolean;
  onClose: () => void;
  name: string;
  /** "EXERCISE 2 OF 6", over the name. */
  position?: string;
  /** Its sets, in the order its card lists them. */
  sets: readonly SheetSet[];
  /** A timed hold: its reps are seconds. */
  isHold: boolean;
  /** A warm-up set goes after the warm-ups, a working set after the working
   *  sets, and a drop set after them too (it's a working set). */
  onAddSet: (type: SetType | "drop") => void;
  /** Whether Add Drop Set shows: Settings' Drop Sets on, and not a timed
   *  hold (utils/setMarks.ts dropSetFits). */
  canAddDrop?: boolean;
  /** Which working sets (by place among them) the program says to take to
   *  failure (ProgramSet.failure): a red F on the badge (components/
   *  FailureTag). */
  toFailure?: readonly boolean[];
  /** How a rated set's effort reads. */
  effortScale?: EffortScale;
  /** A set rated, or its rating cleared (null), by its row key: each working
   *  set has its Rate button. Only where none can be rated as it's ticked, a
   *  logged workout. */
  onRateSet?: (rowKey: string, pick: EffortPick) => void;
  /** The set by its row key (utils/setRows.ts setRowKey), once its row has closed. */
  onRemoveSet: (rowKey: string) => void;
  onToggleHold: () => void;
  /** Its plate calculator (utils/plates.ts plateLiftFor), on or off. Absent:
   *  no switch for it (Settings' is off, or the exercise is assisted). */
  plates?: PlateLift | null;
  onPlates?: (on: boolean) => void;
  onPlateSides?: (sides: PlateSides) => void;
  /** What it can be put in a superset with (utils/supersets.ts): the others
   *  here, in order, but its own superset's members. */
  supersetChoices: readonly SupersetChoice[];
  /** Its superset's other members, by name; none when it's in none. */
  supersetWith: readonly string[];
  /** Joins the one picked to its superset; the sheet closes. */
  onSuperset: (key: string) => void;
  onLeaveSuperset: () => void;
  /** These four run once the sheet has slid away and closed, so a sheet one
   *  of them opens never goes up over this one (one RN Modal at a time). */
  onMove: () => void;
  onChange: () => void;
  onHistory: () => void;
  onRemove: () => void;
  /** What Remove's question says goes with it. */
  removeNote?: string;
}

// Superset With, after Change (components/SupersetPickStep.tsx, a step of
// this sheet; user request, 2026-11-15): for today's session alone, like a
// swap (utils/supersets.ts).
function ExerciseSheet({
  visible, onClose, name, position, sets, isHold,
  onAddSet, onRemoveSet, onToggleHold, onMove, onChange, onHistory, onRemove,
  removeNote = "It comes out of today's workout, with anything you've logged on it.",
  supersetChoices, supersetWith, onSuperset, onLeaveSuperset,
  canAddDrop = false, toFailure, effortScale = "rpe", onRateSet,
  plates, onPlates, onPlateSides,
}: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { isKg } = useUnit();
  const unit = unitLabel(unitOf(isKg));

  // Remove asks first, as the sheet's next step rather than an alert over it.
  // Superset With picks what to pair it with, as another step, and Rate says
  // how hard a set was, as another: the set it's on, by its row key.
  const [step, setStep] = useState<"sets" | "remove" | "superset" | "rate">("sets");
  const [ratingKey, setRatingKey] = useState<string | null>(null);

  // What runs once the sheet has slid away (`leave` below): after its close,
  // in the same update.
  const after = useRef<(() => void) | null>(null);
  const handleClose = useCallback(() => {
    const next = after.current;
    after.current = null;
    onClose();
    next?.();
  }, [onClose]);

  // Each with its place among the sets of its type.
  const rows = sets.map((set, i) => ({ set, type: set.type, localIdx: sets.slice(0, i).filter(s => s.type === set.type).length }));
  // W, the straight sets numbered, D for a drop set (utils/setMarks.ts).
  const labels = setLabels(sets);
  const straightCount = sets.filter(s => s.type === "working" && !s.drop).length;

  // Rows by their set's own key, as on the card (utils/setRows.ts): a row
  // opens when its set is added, and closes before its set is removed, one at
  // a time. Each opening of the sheet starts from the rows it shows, so none
  // of them open as it comes up.
  const rowKeys = rows.map(r => setRowKey(r.set, r.type, r.localIdx));
  const [drawn, setDrawn] = useState(() => firstRows(rowKeys));
  const [closingKey, setClosingKey] = useState<string | null>(null);
  const [rowHeight, setRowHeight] = useState(0);
  const [shownFor, setShownFor] = useState(visible);
  if (visible !== shownFor) {
    setShownFor(visible);
    setDrawn(firstRows(rowKeys));
    if (!visible) { setStep("sets"); setClosingKey(null); setRatingKey(null); }
  } else if (rowsChanged(drawn, rowKeys)) {
    setDrawn(nextRows(drawn, rowKeys));
  }
  // Back to the sets from another step, every row there as it was: one just
  // added has opened already.
  const toSets = () => { setStep("sets"); setDrawn(firstRows(rowKeys)); };
  // The row the Rate step is on.
  const rating = step === "rate" && ratingKey !== null ? rowKeys.indexOf(ratingKey) : -1;

  return (
    <SimpleSheet visible={visible} onClose={handleClose} stepKey={step}>
      {close => {
        const leave = (then: () => void) => { after.current = then; close(); };

        if (step === "superset") {
          return (
            <SupersetPickStep
              name={name}
              choices={supersetChoices}
              onPick={key => { onSuperset(key); close(); }}
              onCancel={toSets}
            />
          );
        }

        // How hard a set was: the chips the Workout tab's card shows as a set
        // is ticked (components/EffortChips). Never faded in, as they're glass
        // (components/SheetSteps.tsx): the sheet's glide brings it.
        if (rating >= 0) {
          const { set } = rows[rating];
          const logged = loggedText(set, isHold, unit);
          const picked = effortPickOf(set);
          const word = effortScale === "rir" ? "RIR" : "RPE";
          const rate = (pick: EffortPick) => onRateSet?.(rowKeys[rating], pick);
          return (
            <View key="rate" style={styles.body}>
              <View style={styles.head}>
                <Text style={[styles.title, { color: t.tp }]}>{`How hard was ${set.drop ? "the drop set" : `set ${labels[rating]}`}?`}</Text>
                {/* Which one it is, by what was logged on it. */}
                <Text style={[styles.rated, { color: t.ts }]} numberOfLines={2}>{logged ? `${name} · ${logged}` : name}</Text>
              </View>
              <Text style={[styles.message, { color: t.ts }]}>
                {effortScale === "rir" ? "Reps left in the tank (RIR): 0 is none left." : "RPE: 10 is nothing left, 6 is plenty in the tank."}
              </Text>
              <View style={styles.effortChips}>
                {EFFORT_RPES.map(rpe => (
                  <FilterChip
                    key={rpe}
                    label={effortValueText(rpe, effortScale)}
                    picked={!!picked && "rpe" in picked && picked.rpe === rpe}
                    onPress={() => rate({ rpe })}
                    accessibilityLabel={`${word} ${effortValueText(rpe, effortScale)}`}
                  />
                ))}
                {/* Its words red, as the Workout tab's are (user request,
                    2026-12-20). */}
                <FilterChip
                  label="Failure"
                  color={DANGER}
                  ownInk={dangerTextColor(isDark)}
                  picked={!!picked && "failure" in picked}
                  onPress={() => rate({ failure: true })}
                  accessibilityLabel="To failure"
                />
              </View>
              {/* Side by side, inside the sheet's own sides: a Done the whole
                  width of the sheet touched both (user report, 2026-12-20).
                  Clear is always there, off with nothing to clear, so a tap on
                  a chip moves nothing. */}
              <View style={styles.pair}>
                <SheetPill label="Clear" onPress={() => rate(null)} disabled={!picked} accessibilityLabel="Clear rating" style={styles.pairPill} />
                <SheetPill label="Done" variant="primary" onPress={toSets} style={styles.pairPill} />
              </View>
            </View>
          );
        }

        if (step === "remove") {
          return (
            <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
              <Text style={[styles.title, { color: t.tp }]}>Remove {name}?</Text>
              <Text style={[styles.message, { color: t.ts }]}>{removeNote}</Text>
              <SheetPill label="Remove" variant="danger" icon={c => <TrashIcon size={17} color={c} />} onPress={() => leave(onRemove)} />
              <SheetPill label="Cancel" variant="cancel" onPress={toSets} />
            </Reanimated.View>
          );
        }

        return (
          <View style={styles.body}>
            <View style={styles.head}>
              {position ? <Text style={[styles.position, { color: t.ts }]}>{position}</Text> : null}
              <Text style={[styles.title, { color: t.tp }]} numberOfLines={2}>{name}</Text>
              {supersetWith.length > 0 ? (
                <Text style={[styles.supersetLine, { color: accentTextColor(isDark) }]} numberOfLines={2}>
                  {`Superset with ${namesList(supersetWith)}`}
                </Text>
              ) : null}
            </View>

            <Text style={[styles.section, { color: t.ts }]}>SETS</Text>
            <View style={styles.sets}>
              {rows.map((row, i) => {
                const key = rowKeys[i];
                const warm = row.type === "warmup";
                const drop = isDropSet(row.set);
                const text = loggedText(row.set, isHold, unit);
                // An exercise keeps one straight set: a drop set isn't one.
                const lastWorking = !warm && !drop && straightCount <= 1;
                const isNew = !!drawn.added?.has(key) && rowHeight > 0;
                const isClosing = key === closingKey;
                const failure = !warm && !!toFailure?.[row.localIdx];
                const spoken = warm ? `Warm-up set ${row.localIdx + 1}` : drop ? "Drop set" : `Set ${labels[i]}${failure ? ", to failure" : ""}`;
                const mark = effortMark(row.set, effortScale);
                const markColor = mark?.failure ? dangerTextColor(isDark) : accentTextColor(isDark);
                const labelColor = warm ? WARMUP_ORANGE : drop ? dropTextColor(isDark) : t.tp;
                return (
                  <CollapsibleCard
                    key={key}
                    isCollapsing={isClosing}
                    onCollapsed={() => { setClosingKey(null); onRemoveSet(key); }}
                    expanding={isNew}
                    naturalHeight={isNew ? rowHeight : undefined}
                  >
                    <View
                      style={[styles.row, i > 0 && { borderTopWidth: 1, borderTopColor: t.sheetLine }]}
                      onLayout={!isNew && !isClosing ? e => { const h = e.nativeEvent.layout.height; if (h > 0) setRowHeight(h); } : undefined}
                    >
                      <View style={[styles.badge, { backgroundColor: warm || drop ? `${labelColor}2E` : t.field }]}>
                        <Text style={[styles.badgeText, { color: labelColor }]}>
                          {labels[i]}
                        </Text>
                        <FailureTag show={failure} on="badge" />
                      </View>
                      <View style={styles.loggedCol}>
                        <Text style={[styles.logged, { color: text ? t.tp : t.ts }]} numberOfLines={2}>
                          {text ?? "Empty"}
                        </Text>
                        {mark && !onRateSet ? (
                          <Text style={[styles.effortText, { color: markColor }]}>{mark.text}</Text>
                        ) : null}
                      </View>
                      {onRateSet && !warm ? (
                        <TouchableOpacity
                          onPress={() => {
                            if (isClosing) return;
                            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                            setRatingKey(key);
                            setStep("rate");
                          }}
                          activeOpacity={0.7}
                          style={[styles.ratePill, { borderColor: t.sheetLine }]}
                          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                          accessibilityRole="button"
                          accessibilityLabel={mark ? `${spoken}, ${marksInWords({ ...row.set, drop: undefined }, effortScale)}. Change its rating` : `Rate ${spoken.toLowerCase()}`}
                        >
                          <Text style={[styles.ratePillText, { color: mark ? markColor : t.ts }]}>{mark ? mark.text : "Rate"}</Text>
                        </TouchableOpacity>
                      ) : null}
                      <DeleteCircleButton
                        minus
                        onPress={() => { if (closingKey === null) setClosingKey(key); }}
                        disabled={rows.length <= 1 || lastWorking}
                        accessibilityLabel={`Remove ${spoken.toLowerCase()}`}
                      />
                    </View>
                  </CollapsibleCard>
                );
              })}
            </View>
            {/* + Warm-up and + Drop Set share a row, + Working the full width
                under them: a working set is what's added nine times in ten
                (user request, 2026-11-27). Three to a row cut every label
                short ("+ W…", "+ W…", "+ D…") on every phone; two fit. With
                no drop set to add, + Warm-up has the row. */}
            <View style={styles.addRow}>
              <SheetPill
                label="Warm-up"
                icon={() => <Ionicons name="add" size={20} color={WARMUP_ORANGE} />}
                onPress={() => onAddSet("warmup")}
                accessibilityLabel="Add a warm-up set"
                style={styles.addPill}
              />
              {canAddDrop ? (
                <SheetPill
                  label="Drop Set"
                  icon={() => <Ionicons name="add" size={20} color={dropTextColor(isDark)} />}
                  onPress={() => onAddSet("drop")}
                  accessibilityLabel="Add a drop set"
                  style={styles.addPill}
                />
              ) : null}
            </View>
            <SheetPill
              label="Working"
              icon={() => <Ionicons name="add" size={20} color={ACCT} />}
              onPress={() => onAddSet("working")}
              accessibilityLabel="Add a working set"
            />

            <Text style={[styles.section, styles.sectionAfter, { color: t.ts }]}>EXERCISE</Text>
            <SheetPill
              label="Move Exercise"
              icon={c => <Ionicons name="reorder-three-outline" size={20} color={c} />}
              onPress={() => leave(onMove)}
            />
            <SheetPill
              label="Change Exercise"
              icon={c => <Ionicons name="swap-horizontal-outline" size={18} color={c} />}
              onPress={() => leave(onChange)}
            />
            {supersetWith.length === 0 ? (
              <SheetPill
                label="Superset With"
                icon={c => <Ionicons name="link-outline" size={18} color={c} />}
                onPress={() => setStep("superset")}
              />
            ) : (
              <>
                <SheetPill
                  label="Add to Superset"
                  icon={c => <Ionicons name="link-outline" size={18} color={c} />}
                  onPress={() => setStep("superset")}
                />
                <SheetPill
                  label="Remove from Superset"
                  icon={c => <Ionicons name="unlink-outline" size={18} color={c} />}
                  onPress={() => { onLeaveSuperset(); close(); }}
                />
              </>
            )}
            <SheetToggle
              label="Timed Hold"
              icon={c => <Ionicons name="timer-outline" size={18} color={c} />}
              value={isHold}
              onChange={onToggleHold}
              outline={false}
            />
            {plates ? <PlatesToggle plates={plates} onPlates={onPlates} onSides={onPlateSides} /> : null}
            <SheetPill
              label="Exercise History"
              icon={c => <HistoryIcon size={18} color={c} />}
              onPress={() => leave(onHistory)}
            />
            <SheetPill
              label="Remove Exercise"
              // Red with white words, as its own confirm (user request,
              // 2026-11-27: it was red words on a white pill).
              variant="danger"
              icon={c => <TrashIcon size={17} color={c} />}
              onPress={() => setStep("remove")}
            />
          </View>
        );
      }}
    </SimpleSheet>
  );
}

export default memo(ExerciseSheet);

/** The Plate Calculator switch, and while it's on, One Side or Both Sides
 *  under it for an exercise whose sides are its own to pick. Mounted as the
 *  sheet comes up, so a switch already on has its sides there from the start. */
function PlatesToggle({ plates, onPlates, onSides }: {
  plates: PlateLift;
  onPlates?: (on: boolean) => void;
  onSides?: (sides: PlateSides) => void;
}) {
  const open = plates.on && plates.pickSides;
  const reveal = useReveal(open);
  useEffect(() => { reveal.setOpen(open); }, [open, reveal]);
  return (
    <View>
      <SheetToggle
        label="Plate Calculator"
        icon={c => <PlatesIcon size={20} color={c} />}
        value={plates.on}
        onChange={on => onPlates?.(on)}
        outline={false}
      />
      {plates.pickSides ? (
        <ExpandReveal progress={reveal.progress} fade={reveal.fade} open={open} bleed={SIDES_BLEED} contentStyle={styles.sides}>
          <PlateSidesControl sides={plates.sides} onSides={sides => onSides?.(sides)} />
        </ExpandReveal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body:         { paddingHorizontal: 20, paddingTop: 4, gap: 12 },
  head:         { alignItems: "center", gap: 2, paddingHorizontal: 4, paddingBottom: 4 },
  position:     { fontFamily: FontFamily.semibold, fontSize: 13 },
  title:        { fontFamily: FontFamily.bold, fontSize: 20, textAlign: "center" },
  supersetLine: { fontFamily: FontFamily.semibold, fontSize: 13, textAlign: "center" },
  message:      { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21, textAlign: "center", paddingHorizontal: 8, paddingBottom: 4 },
  section:      { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1, paddingHorizontal: 4, marginBottom: -4 },
  sectionAfter: { marginTop: 8 },
  // Straight on the sheet, a t.sheetLine between rows, as every pop-up's
  // (user request, 2026-11-25: they were in a white card).
  sets:         { paddingHorizontal: 4 },
  row:          { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 56, paddingVertical: 8 },
  badge:        { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  badgeText:    { fontFamily: FontFamily.bold, fontSize: 12 },
  // Wraps to a second line rather than ending in "..." (see the top).
  loggedCol:    { flex: 1, gap: 4, alignItems: "flex-start" },
  logged:       { fontFamily: FontFamily.semibold, fontSize: 14, lineHeight: 18 },
  effortText:   { fontFamily: FontFamily.bold, fontSize: 12 },
  // As wide rated as not, so the numbers beside it stay where they are.
  ratePill:     { minWidth: 58, minHeight: 30, borderRadius: 15, borderWidth: 1, paddingHorizontal: 10, alignItems: "center", justifyContent: "center" },
  ratePillText: { fontFamily: FontFamily.bold, fontSize: 13 },
  rated:        { fontFamily: FontFamily.semibold, fontSize: 14, textAlign: "center" },
  effortChips:  { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center", paddingVertical: 4 },
  pair:         { flexDirection: "row", gap: 12, paddingTop: 4 },
  pairPill:     { flex: 1 },
  addRow:       { flexDirection: "row", gap: 12 },
  addPill:      { flex: 1 },
  sides:        { paddingTop: 12 },
});
