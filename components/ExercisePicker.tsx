import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Modal, View, Text, StyleSheet, ScrollView, FlatList,
  TextInput, Animated, Easing,
  Alert, Keyboard, Platform,
} from "react-native";
import { TouchableOpacity } from "./Touchables";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { APP_LIGHT, APP_DARK, FontFamily, ACCT, GOLD, GOLD_DARK, NEU_BG, NEU_BG_DARK, ON_FILL } from "../constants/theme";
import { PILL_H_SM, PILL_RADIUS, PILL_SHADOW } from "../constants/buttons";
import { DEFAULT_SET_COUNT_KEY } from "../constants/programs";
import { getJSON, setJSON } from "../utils/storage";
import {
  MUSCLE_GROUPS, MAX_CUSTOM, FAVOURITE_EXERCISES_KEY,
  type SelectableMuscle, type CarriedExercise, type CustomExercise, type Exercise,
} from "../constants/exercises";
import { EXERCISES } from "../constants/exerciseData";
import { isFavourite as isFav, sortByMuscleThenName, toggleFavourite } from "../utils/exerciseFavourites";
import { exerciseSearchDoc, parseQuery, rankMatch, searchDoc } from "../utils/exerciseSearch";
import { sharedExercises } from "../utils/customExerciseDetails";
import { customIdForName, liveCustoms } from "../utils/customExercises";
import { exerciseKey } from "../utils/exerciseNames";
import { loadCarriedExercises } from "../lib/exerciseMedia";
import ExerciseImage from "./ExerciseImage";
import FavouriteStar from "./FavouriteStar";
import SquarePenIcon from "./SquarePenIcon";
import BounceButton from "./BounceButton";
import GlassButton from "./GlassButton";
import { SHEET_DIM, SHEET_TOP_ROW, SheetBackButton, SheetCloseButton, SheetGlass, sheetFootGap, sheetSurface } from "./SheetChrome";
import FilterChip from "./FilterChip";
import { useSheetDrag } from "../hooks/useSheetDrag";

// The exercises on offer: the catalogue less the retired ones, which stay in
// EXERCISES only so old workouts keep their muscles and steps. Searchable by
// name, former names, other common names, muscles and equipment
// (utils/exerciseSearch.ts), indexed once since the catalogue never changes.
const CATALOGUE = EXERCISES.filter(e => !e.hidden);
const CATALOGUE_DOCS = new Map(CATALOGUE.map(e => [e.id, exerciseSearchDoc(e)]));

// ─── Props ────────────────────────────────────────────────────────────────────

export interface ExercisePickerProps {
  visible: boolean;
  /** Short string shown below the title, e.g. "PUSH DAY" or "CHANGE EXERCISE" */
  subtitle: string;
  /** Your custom exercises, deleted ones included or not: the picker lists
   *  only the live ones (utils/customExercises.ts). */
  customExercises: CustomExercise[];
  /**
   * `setCount` is the picker's "sets per exercise" stepper value — only
   * meaningful when `withSetCount` is on; callers that don't show the stepper
   * can ignore it. `customIds[i]` is which custom exercise `names[i]` is (yours,
   * or a trainer's), for it to record (`Exercise.customId`); undefined for the
   * catalogue and for one made before ids.
   */
  onSelectMultiple: (names: string[], setCount: number, customIds: (string | undefined)[]) => void;
  /**
   * Show the "sets per exercise" stepper next to the confirm button. The value
   * is a device-local preference (DEFAULT_SET_COUNT_KEY) remembered across
   * sessions. Off by default so add/change flows outside the program builder
   * keep their current behavior.
   */
  withSetCount?: boolean;
  /**
   * The name of the exercise being CHANGED, for a swap: the sheet is titled
   * "Change Exercise" and says what it replaces, and a tap on an exercise asks
   * "Replace X with Y?", Swap doing it there and then (the one way to swap; the
   * foot stays Create Custom Exercise). The exercise being replaced is marked
   * Current and can't be picked. Without it, every change flow showed "Add
   * Exercise" with numbered multi-picks and quietly kept only the first.
   */
  changing?: string;
  /** What the swap clears of it, a sentence the question adds (utils/
   *  exerciseSwap.ts swapClears): the sets and note entered for it, or its note
   *  in the builder. They used to go without a word. "" for nothing. */
  clears?: string;
  /** A custom exercise's edit: its page (app/create-custom-exercise.tsx),
   *  where it's deleted too. Without it (a screen that doesn't open that page)
   *  its row has no edit button. Delete used to sit beside it on the row and
   *  left a name "Single Arm Cable Lat Pulldo…" (user request, 2026-11-27). */
  onEditCustom?: (name: string) => void;
  /** `query` is what's in the search box (trimmed, possibly empty): the name
   *  the user was looking for, which the create screen starts from. */
  onCreateCustom: (query: string) => void;
  /** Opened from an exercise's ··· pop-up (Change): a back at the top left,
   *  facing the X, which slides this away and opens that pop-up again (user
   *  request, 2026-12-23: "I want back buttons to go back to the pop up for
   *  this exercise"). Without it there's the X alone. */
  onBack?: () => void;
  onClose: () => void;
  isDark: boolean;
}

// Flat list rows — section headers + the two exercise kinds, mixed into one
// FlatList so the whole sheet scrolls as a single list.
type Row =
  | { type: "header"; key: string; label: string }
  | { type: "custom"; key: string; exercise: CustomExercise }
  /** Someone else's custom exercise that one of your programs carries. */
  | { type: "shared"; key: string; exercise: CarriedExercise }
  | { type: "exercise"; key: string; exercise: Exercise };

// Fixed row heights — both the row styles AND getItemLayout depend on these,
// so the scroll indicator reflects true content height from the first frame.
const ROW_H = 73;
const HEADER_H = 36;

/** Label colour on the active gold chip. GOLD and GOLD_DARK are both light, so
 *  white would sit at roughly 1.9:1 against them; this dark ink is ~8:1. */
const GOLD_INK = APP_LIGHT.tp;

// ─── Component ────────────────────────────────────────────────────────────────

const MIN_SET_COUNT = 1;
const MAX_SET_COUNT = 10;
const FALLBACK_SET_COUNT = 3;

export default function ExercisePicker({
  visible, subtitle, customExercises: allCustomExercises, onSelectMultiple, withSetCount, changing, clears, onEditCustom, onCreateCustom, onBack, onClose, isDark,
}: ExercisePickerProps) {
  // A deleted exercise is kept for its old sessions, never offered again.
  const customExercises = useMemo(() => liveCustoms(allCustomExercises), [allCustomExercises]);
  const isChange = changing !== undefined;
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState("");
  const [selectedMuscles, setSelectedMuscles] = useState<Set<SelectableMuscle>>(new Set());
  const [pickedOrder, setPickedOrder] = useState<string[]>([]);
  const [setCount, setSetCount] = useState(FALLBACK_SET_COUNT);
  const [favourites, setFavourites] = useState<string[]>([]);
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  // The Custom chip (user request, 2026-11-25): only custom exercises, yours
  // and those from your trainer. Another axis ANDed with the others, as
  // Favourites is: Custom + Chest is your chest customs.
  const [customOnlyPicked, setCustomOnly] = useState(false);
  // What your programs carry, for "From your trainer". Read here rather than
  // passed in, like the favourites: five screens mount this picker.
  const [carried, setCarried] = useState<{ carried: CarriedExercise[]; me: string | null }>({ carried: [], me: null });
  const gold = isDark ? GOLD_DARK : GOLD;
  // Height of the keyboard, and of the bottom bar it overlaps. The list needs
  // to scroll past whatever the keyboard hides — see the contentContainerStyle.
  const [kbHeight, setKbHeight] = useState(0);
  const [bottomBarH, setBottomBarH] = useState(0);
  // In state, not a ref's `.current`: read during render, a ref keeps the
  // React Compiler off the whole sheet (hooks/useSheetDrag.ts).
  const [slideY] = useState(() => new Animated.Value(600));
  const [backdropOpacity] = useState(() => new Animated.Value(0));

  // iOS fires the `will` pair (ahead of the animation, so the padding lands in
  // step with it); Android only ever fires the `did` pair.
  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvt, e => setKbHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  const toggleFav = useCallback((name: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setFavourites(prev => {
      const next = toggleFavourite(prev, name);
      // Optimistic: the list re-sorts on this tick, storage catches up.
      setJSON(FAVOURITE_EXERCISES_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  // Slid away as the X does, then to the pop-up it came from.
  const back = () => {
    Animated.parallel([
      Animated.timing(slideY, { toValue: 800, duration: 220, useNativeDriver: true }),
      Animated.timing(backdropOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => { onBack?.(); });
  };
  const dismiss = () => {
    // Only call onClose here — do NOT reset slideY/backdropOpacity first. Resetting
    // slideY to 600 (above the off-screen 800) flashes the sheet back up for a frame
    // before it unmounts. The open effect (useEffect([visible])) already re-inits
    // these on reopen, so the reset is redundant. (Matches the drag-to-dismiss path.)
    Animated.parallel([
      Animated.timing(slideY, { toValue: 800, duration: 220, useNativeDriver: true }),
      Animated.timing(backdropOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
    ]).start(() => { onClose(); });
  };
  // Held by its handle and dragged down, it closes (hooks/useSheetDrag.ts).
  const drag = useSheetDrag({ slideY, backdrop: backdropOpacity, onClose: dismiss });

  // Load the remembered "sets per exercise" preference once. Only relevant
  // when the stepper is shown, but loading is harmless either way.
  useEffect(() => {
    if (!withSetCount) return;
    let cancelled = false;
    getJSON<number>(DEFAULT_SET_COUNT_KEY, FALLBACK_SET_COUNT).then(v => {
      if (cancelled) return;
      const n = Math.round(Number(v));
      if (Number.isFinite(n)) setSetCount(Math.max(MIN_SET_COUNT, Math.min(MAX_SET_COUNT, n)));
    });
    return () => { cancelled = true; };
  }, [withSetCount]);

  const changeSetCount = (delta: number) => {
    const next = Math.max(MIN_SET_COUNT, Math.min(MAX_SET_COUNT, setCount + delta));
    if (next === setCount) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSetCount(next);
    setJSON(DEFAULT_SET_COUNT_KEY, next);
  };

  // Each opening starts with nothing picked and no search, set as it opens
  // rather than in an effect after (which drew the last ones for a frame).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setPickedOrder([]);
      setSearch("");
    }
  }

  useEffect(() => {
    if (visible) {
      // Re-read on every open: another picker instance (workout, log-workout)
      // may have starred something since this one last mounted.
      getJSON<string[]>(FAVOURITE_EXERCISES_KEY, []).then(v => {
        if (Array.isArray(v)) setFavourites(v.filter((n): n is string => typeof n === "string"));
      }).catch(() => {});
      // Re-read too: a program accepted since the last open may carry more.
      loadCarriedExercises().then(setCarried).catch(() => {});
      slideY.setValue(600);
      backdropOpacity.setValue(0);
      Animated.parallel([
        Animated.timing(slideY, { toValue: 0, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 320, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      ]).start();
    }
  }, [visible, slideY, backdropOpacity]);

  // ─── Filtering + list assembly ──────────────────────────────────────────────
  // Returns both the rows and a precomputed layout (length + offset per row) so
  // FlatList's getItemLayout is O(1) and the scrollbar is accurate immediately.
  //
  // With nothing typed, starred exercises are HOISTED to a FAVOURITES block at
  // the top, ordered by muscle group then name (a search is one ranked list
  // instead, below). A starred CATALOGUE exercise leaves EXERCISES, but a
  // starred custom one stays under CUSTOM as well: that section is the user's
  // own inventory (its slots and its edit), and a starred exercise vanishing
  // from it read as lost. The same goes for FROM YOUR TRAINER, which is the
  // trainer's set. Search and the muscle chips filter favourites exactly like
  // everything else, so a filtered view never shows a favourite that doesn't
  // match.
  //
  // FROM YOUR TRAINER is someone else's custom exercises that your programs
  // carry (utils/customExerciseDetails.ts). Picking one adds it with the
  // trainer's photo, video and steps, and it takes none of your slots, so its
  // rows have no edit: it isn't yours to change.
  const shared = useMemo(
    () => sharedExercises(customExercises, carried.carried, carried.me),
    [customExercises, carried],
  );
  // The Custom chip shows only while there's a custom exercise to filter to,
  // so one left on after the last went (deleted on its page or on the other phone)
  // is off.
  const hasCustoms = customExercises.length > 0 || shared.length > 0;
  const customOnly = customOnlyPicked && hasCustoms;
  const noFilters = selectedMuscles.size === 0 && !favouritesOnly && !customOnly;
  const { listData, layout } = useMemo(() => {
    const query = parseQuery(search);
    const muscleOk = (m: SelectableMuscle) => selectedMuscles.size === 0 || selectedMuscles.has(m);
    const customMuscleOk = (e: CustomExercise) => selectedMuscles.size === 0 || e.muscles.some(m => selectedMuscles.has(m));

    // A search is ONE list, closest first (utils/exerciseSearch.ts), whatever
    // kind each exercise is: in sections, a favourite or custom exercise that
    // only half matched sat above the exercise that was exactly what was typed.
    // A tie goes to your favourites, then your own exercises, then A to Z. The
    // chips narrow it as they do the sections.
    if (query !== null) {
      const ranked: { row: Row; score: number; mine: number; name: string }[] = [];
      const add = (row: Exclude<Row, { type: "header" }>, score: number | null) => {
        if (score === null) return;
        const name = row.exercise.name;
        const fav = isFav(favourites, name);
        if (favouritesOnly && !fav) return;
        ranked.push({ row, score, mine: (fav ? 2 : 0) + (row.type === "exercise" ? 0 : 1), name });
      };
      for (const e of customExercises) {
        if (customMuscleOk(e)) add({ type: "custom", key: `custom:${e.name}`, exercise: e }, rankMatch(query, searchDoc(e.name, [], e.muscles)));
      }
      for (const e of shared) {
        if (customMuscleOk(e)) add({ type: "shared", key: `shared:${e.name}`, exercise: e }, rankMatch(query, searchDoc(e.name, [], e.muscles)));
      }
      if (!customOnly) for (const e of CATALOGUE) {
        if (muscleOk(e.primaryMuscle)) add({ type: "exercise", key: `ex:${e.id}`, exercise: e }, rankMatch(query, CATALOGUE_DOCS.get(e.id)!));
      }
      ranked.sort((a, b) => b.score - a.score || b.mine - a.mine || a.name.localeCompare(b.name));
      const rows = ranked.map(r => r.row);
      return { listData: rows, layout: rows.map((_, i) => ({ length: ROW_H, offset: i * ROW_H })) };
    }

    const customs = customExercises.filter(customMuscleOk);
    const shareds = shared.filter(customMuscleOk);
    // The catalogue is already alphabetical. None of it with Custom on.
    const matched = customOnly ? [] : CATALOGUE.filter(e => muscleOk(e.primaryMuscle));

    const favCustoms = customs.filter(e => isFav(favourites, e.name));
    const favShared = shareds.filter(e => isFav(favourites, e.name));
    const favMatched = matched.filter(e => isFav(favourites, e.name));
    // The Favourites chip is a second filter axis, ANDed with the muscle chips:
    // Favourites + Chest means starred chest exercises, not one or the other.
    const customSection = favouritesOnly ? [] : customs;
    const sharedSection = favouritesOnly ? [] : shareds;
    const restMatched = favouritesOnly ? [] : matched.filter(e => !isFav(favourites, e.name));

    const rows: Row[] = [];

    // With Custom on (and not Favourites), a starred custom stays in its own
    // section rather than hoisted too: a FAVOURITES block over CUSTOM would
    // list it twice on a page of customs alone.
    if ((!customOnly || favouritesOnly) && (favCustoms.length || favShared.length || favMatched.length)) {
      // With the filter on, everything below IS a favourite, so the header would
      // just be labelling the whole list.
      if (!favouritesOnly) rows.push({ type: "header", key: "h:fav", label: "FAVOURITES" });
      // One ordering across every kind, so a starred custom sits with the other
      // exercises for its muscle group rather than in a clump of its own.
      const favRows: Row[] = [
        ...favCustoms.map((e): Row => ({ type: "custom", key: `fav-custom:${e.name}`, exercise: e })),
        ...favShared.map((e): Row => ({ type: "shared", key: `fav-shared:${e.name}`, exercise: e })),
        ...favMatched.map((e): Row => ({ type: "exercise", key: `fav-ex:${e.id}`, exercise: e })),
      ];
      sortByMuscleThenName(
        favRows,
        r => (r.type === "custom" || r.type === "shared" ? r.exercise.muscles[0] : r.type === "exercise" ? r.exercise.primaryMuscle : undefined),
        r => (r.type === "header" ? r.label : r.exercise.name),
      ).forEach(r => rows.push(r));
    }

    if (customSection.length) {
      rows.push({ type: "header", key: "h:custom", label: "CUSTOM" });
      customSection.forEach(e => rows.push({ type: "custom", key: `custom:${e.name}`, exercise: e }));
    }
    if (sharedSection.length) {
      rows.push({ type: "header", key: "h:shared", label: "FROM YOUR TRAINER" });
      sharedSection.forEach(e => rows.push({ type: "shared", key: `shared:${e.name}`, exercise: e }));
    }
    if (restMatched.length && (rows.length > 0)) {
      rows.push({ type: "header", key: "h:ex", label: "EXERCISES" });
    }
    restMatched.forEach(e => rows.push({ type: "exercise", key: `ex:${e.id}`, exercise: e }));

    let offset = 0;
    const layout = rows.map(r => {
      const length = r.type === "header" ? HEADER_H : ROW_H;
      const entry = { length, offset };
      offset += length;
      return entry;
    });
    return { listData: rows, layout };
  }, [search, selectedMuscles, customExercises, shared, favourites, favouritesOnly, customOnly]);

  const canAddCustom = customExercises.length < MAX_CUSTOM;

  const togglePick = (name: string) => {
    setPickedOrder(prev => (prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name]));
  };

  // ── A change is a tap on the exercise (user report, 2026-11-19): it was a
  // tick on the row and then "Swap Exercise" at the sheet's foot, in the
  // place of Create Custom Exercise, and a friend ticked the one he wanted,
  // never saw the button change, closed the sheet and nothing had changed.
  // Now the tap asks, and Swap swaps; there's nothing to confirm at the foot,
  // so a sheet closed is never a swap lost. The question stays (the user's
  // pick): a stray tap while scrolling 800 rows mid-workout mustn't swap.
  const changingKey = changing ? exerciseKey(changing) : null;
  /** The exercise being replaced: marked Current, never swapped for itself. */
  const isCurrent = (name: string) => changingKey !== null && exerciseKey(name) === changingKey;
  // One question at a time: a quick second tap mustn't stack another.
  const asking = useRef(false);
  const askSwap = (name: string) => {
    if (asking.current || isCurrent(name)) return;
    asking.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const settled = () => { asking.current = false; };
    Alert.alert(
      "Swap Exercise",
      [changing ? `Replace ${changing} with ${name}?` : `Swap in ${name}?`, clears].filter(Boolean).join(" "),
      [
        { text: "Cancel", style: "cancel", onPress: settled },
        {
          text: "Swap",
          isPreferred: true,
          onPress: () => {
            settled();
            onSelectMultiple([name], setCount, [customIdForName(name, customExercises, shared)]);
            setSearch("");
          },
        },
      ],
      { cancelable: true, onDismiss: settled },
    );
  };
  /** A row's tap: a change asks to swap, an add ticks it. */
  const rowPress = (name: string) => ({
    onPress: () => (isChange ? askSwap(name) : togglePick(name)),
    // Ticked several in a row, a run of taps all land; a change's asks.
    repeat: !isChange,
    activeOpacity: isChange && isCurrent(name) ? 1 : 0.6,
    accessibilityHint: isChange && !isCurrent(name) && changing ? `Asks to replace ${changing} with it` : undefined,
  });

  const confirmPicks = () => {
    if (pickedOrder.length === 0) return;
    // Each name is offered once (your exercises can't take a listed name, and a
    // trainer's of your name is left out), so it says which exercise it is.
    onSelectMultiple(pickedOrder, setCount, pickedOrder.map(name => customIdForName(name, customExercises, shared)));
    setPickedOrder([]);
    setSearch("");
  };

  // ─── Row renderers ──────────────────────────────────────────────────────────
  const renderPickBadge = (name: string) => {
    // A change: the swap mark (the tap asks), or Current on the one replaced.
    if (isChange) {
      return isCurrent(name) ? (
        <Text style={[styles.currentTag, { color: t.ts }]}>Current</Text>
      ) : (
        <View style={[styles.pickerAddBtn, { backgroundColor: ACCT + "22", borderColor: ACCT }]}>
          <Ionicons name="swap-horizontal" size={18} color={ACCT} />
        </View>
      );
    }
    const pickIndex = pickedOrder.indexOf(name);
    const isPicked = pickIndex !== -1;
    return (
      <View style={[styles.pickerAddBtn, isPicked
        ? { backgroundColor: ACCT, borderColor: ACCT }
        : { backgroundColor: ACCT + "22", borderColor: ACCT }
      ]}>
        {isPicked
          ? <Text style={styles.pickerAddNum}>{pickIndex + 1}</Text>
          : <Ionicons name="add" size={18} color={ACCT} />}
      </View>
    );
  };

  /** The thumbnail with its star badge. The star lives ON the image rather than
   *  in the row's button cluster so custom rows don't end up with four controls
   *  side by side — and so catalogue and custom rows toggle in the same place. */
  const renderThumb = (name: string, thumb: React.ReactNode) => {
    const starred = isFav(favourites, name);
    return (
      <View style={styles.thumbWrap}>
        {thumb}
        <TouchableOpacity
          onPress={ev => { ev.stopPropagation(); toggleFav(name); }}
          activeOpacity={0.7}
          hitSlop={10}
          style={[styles.favBadge, {
            backgroundColor: isDark ? NEU_BG_DARK : NEU_BG,
            // The outline is what makes it read as a button, and it's also what
            // lets the disc sit half off the thumbnail without looking broken:
            // the circle is defined by its edge, not by fill-vs-background
            // contrast. t.div disappears on dark, hence the explicit rgba.
            borderColor: isDark ? "rgba(255,255,255,0.22)" : t.div,
          }]}
          accessibilityRole="button"
          accessibilityLabel={starred ? `Unfavourite ${name}` : `Favourite ${name}`}
          accessibilityState={{ selected: starred }}
        >
          <FavouriteStar
            size={13}
            filled={starred}
            inactiveColor={t.ts}
            style={starred ? undefined : styles.favBadgeIdle}
          />
        </TouchableOpacity>
      </View>
    );
  };

  const renderRow = (item: Row) => {
    if (item.type === "header") {
      return (
        <View style={styles.pickerSectionHeader}>
          <Text style={[styles.pickerSectionLabel, { color: t.ts }]}>{item.label}</Text>
        </View>
      );
    }

    if (item.type === "custom") {
      const e = item.exercise;
      return (
        <TouchableOpacity
          {...rowPress(e.name)}
          style={[styles.pickerRow, { borderBottomColor: t.sheetLine }]}
        >
          {renderThumb(e.name, (
            <ExerciseImage exerciseId={`custom:${e.name}`} overrideUri={e.imageUri} variant="thumb" size={52} radius={10}
              backgroundColor={t.div} fallbackColor={t.ts} />
          ))}
          <View style={styles.pickerText}>
            <Text style={[styles.pickerExName, { color: t.tp }]} numberOfLines={2}>{e.name}</Text>
            <Text style={[styles.pickerExMeta, { color: t.ts }]} numberOfLines={1}>
              {e.muscles.join(", ") || "Custom"}
            </Text>
          </View>
          {/* Edit, a round button the size of the add badge in the app's white
              (control surface): its page has Delete at its foot. The inner
              touchable claims the tap, so the row's pick doesn't also fire. */}
          {onEditCustom ? (
            <BounceButton
              onPress={() => onEditCustom(e.name)}
              accessibilityLabel={`Edit ${e.name}`}
              accessibilityRole="button"
            >
              <View style={[styles.circleBtn, { backgroundColor: t.ctrl, ...PILL_SHADOW }]}>
                <SquarePenIcon size={15} color={t.tp} />
              </View>
            </BounceButton>
          ) : null}
          {renderPickBadge(e.name)}
        </TouchableOpacity>
      );
    }

    if (item.type === "shared") {
      const e = item.exercise;
      return (
        <TouchableOpacity
          {...rowPress(e.name)}
          style={[styles.pickerRow, { borderBottomColor: t.sheetLine }]}
        >
          {renderThumb(e.name, (
            <ExerciseImage exerciseId={`custom:${e.name}`} overrideUri={e.imageUri} variant="thumb" size={52} radius={10}
              backgroundColor={t.div} fallbackColor={t.ts} />
          ))}
          <View style={styles.pickerText}>
            <Text style={[styles.pickerExName, { color: t.tp }]} numberOfLines={2}>{e.name}</Text>
            <Text style={[styles.pickerExMeta, { color: t.ts }]} numberOfLines={1}>
              {e.muscles.join(", ") || "From your trainer"}
            </Text>
          </View>
          {renderPickBadge(e.name)}
        </TouchableOpacity>
      );
    }

    // type === "exercise"
    const e = item.exercise;
    return (
      <TouchableOpacity
        {...rowPress(e.name)}
        style={[styles.pickerRow, { borderBottomColor: t.sheetLine }]}
      >
        {renderThumb(e.name, (
          <ExerciseImage exerciseId={e.id} variant="thumb" size={52} radius={10}
            backgroundColor={t.div} fallbackColor={t.ts} />
        ))}
        <View style={styles.pickerText}>
          <Text style={[styles.pickerExName, { color: t.tp }]} numberOfLines={2}>{e.name}</Text>
          <Text style={[styles.pickerExMeta, { color: t.ts }]} numberOfLines={1}>
            {e.equipment} · {e.primaryMuscle}
          </Text>
        </View>
        {renderPickBadge(e.name)}
      </TouchableOpacity>
    );
  };

  // presentationStyle="overFullScreen" presents over the current screen WITHOUT
  // detaching it. Without this, iOS removes the screen behind the modal while it's up
  // and re-attaches it on dismiss, flashing the nav bar / bottom buttons for a frame
  // as the sheet finishes sliding down. statusBarTranslucent does the same on Android.
  return (
    <Modal
      visible={visible}
      animationType="none"
      transparent
      presentationStyle="overFullScreen"
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      <View style={styles.pickerBackdrop}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.pickerOverlay, { opacity: backdropOpacity }]} />
        <Animated.View style={[styles.pickerRoot, sheetSurface(t.bg), { transform: [{ translateY: slideY }] }]}>
          <SheetGlass />
          {/* Drag handle */}
          <View {...drag} style={styles.pickerHandleArea}>
            <View style={styles.pickerHandle} />
          </View>

          {/* Header. The chrome below it used to be three bands each with its own
              hairline (header / chips / search), which is what made the sheet
              feel crowded — now the whole cluster is one block and a single
              divider separates it from the list. */}
          <View style={styles.pickerHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.pickerTitle, { color: t.tp }]}>{isChange ? "Change Exercise" : "Add Exercise"}</Text>
              <Text style={[styles.pickerSubtitle, { color: t.ts }]} numberOfLines={1}>
                {isChange && changing ? `REPLACING ${changing.toUpperCase()}` : subtitle}
              </Text>
            </View>
            {/* Its plain × is the glass X above now (SheetCloseButton, as
                every pop-up's). */}
          </View>

          {/* Search. A filled, fully-rounded field rather than a bare row of text
              between two hairlines — it reads as something you can type into. */}
          <View style={[styles.searchRow, { backgroundColor: t.ctrl, borderColor: t.div }]}>
            <Ionicons name="search" size={17} color={t.ts} />
            <TextInput
              style={[styles.searchInput, { color: t.tp }]}
              placeholder="Search exercises"
              placeholderTextColor={t.ts}
              value={search}
              onChangeText={setSearch}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              clearButtonMode="never"
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch("")} activeOpacity={0.7} hitSlop={8} accessibilityLabel="Clear search" accessibilityRole="button">
                <Ionicons name="close-circle" size={19} color={t.ts} />
              </TouchableOpacity>
            )}
          </View>

          {/* Muscle group filter chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.muscleChipScroll}
            contentContainerStyle={styles.muscleChipContent}
          >
            {/* All — the reset. Active only when nothing else is, favourites
                included, since Favourites is a second filter axis and not a
                muscle group. Glass chips on iOS 26 (components/FilterChip.tsx). */}
            <FilterChip repeat
              label="All"
              picked={noFilters}
              onPress={() => { setSelectedMuscles(new Set()); setFavouritesOnly(false); setCustomOnly(false); }}
            />

            {/* Favourites — gold rather than the accent green, so the filter
                matches the stars it selects for. Combines with the muscle chips
                (Favourites + Chest = starred chest exercises). Gold is light in
                both themes, so white words on it are barely legible: the picked
                chip takes a dark ink instead. */}
            <FilterChip repeat
              label="Favourites"
              picked={favouritesOnly}
              onPress={() => setFavouritesOnly(v => !v)}
              color={gold}
              pickedInk={GOLD_INK}
              glowOpacity={isDark ? 0.4 : 0.55}
              accessibilityLabel="Filter to favourites"
              // A plain glyph, not <FavouriteStar />: on a picked gold chip a
              // gold star disappears into its own background. This star labels
              // the filter, it isn't a favourite indicator.
              icon={ink => <Ionicons name={favouritesOnly ? "star" : "star-outline"} size={12} color={ink} />}
            />

            {/* Custom: your custom exercises and your trainer's, ANDed with
                the rest as Favourites is. There only while you have one. */}
            {hasCustoms ? (
              <FilterChip repeat
                label="Custom"
                picked={customOnly}
                onPress={() => setCustomOnly(!customOnly)}
                accessibilityLabel="Filter to custom exercises"
              />
            ) : null}

            {MUSCLE_GROUPS.filter(g => g !== "All").map(group => {
              const muscle = group as SelectableMuscle;
              return (
                <FilterChip repeat
                  key={group}
                  label={group}
                  picked={selectedMuscles.has(muscle)}
                  onPress={() => {
                    setSelectedMuscles(prev => {
                      const next = new Set(prev);
                      if (next.has(muscle)) next.delete(muscle);
                      else next.add(muscle);
                      return next;
                    });
                  }}
                />
              );
            })}
          </ScrollView>

          <View style={[styles.chromeDivider, { backgroundColor: t.sheetLine }]} />

          {/* Exercise list. Images are bundled require() assets (synchronous),
              so FlatList virtualization stays smooth even across 800+ rows. */}
          <FlatList
            data={listData}
            keyExtractor={item => item.key}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={true}
            indicatorStyle={isDark ? "white" : "black"}
            style={{ flex: 1 }}
            renderItem={({ item }) => renderRow(item)}
            getItemLayout={(_, index) => {
              const l = layout[index] ?? { length: ROW_H, offset: index * ROW_H };
              return { length: l.length, offset: l.offset, index };
            }}
            ListEmptyComponent={
              <Text style={[styles.pickerEmpty, { color: t.ts }]}>
                {favouritesOnly && favourites.length === 0
                  ? "No favourites yet. Tap the star on an exercise to add one."
                  : customOnly && search.trim() === ""
                    ? "No custom exercises match these filters."
                    : "No exercises found"}
              </Text>
            }
            // The sheet is a fixed height anchored to the screen bottom, so the
            // keyboard covers the bottom bar first and then eats into the list.
            // Padding by exactly the overlap lets the last row scroll clear of
            // the keyboard, and collapses back to the default when it goes down
            // so the list still ends at the bottom of the sheet.
            contentContainerStyle={{ paddingBottom: 8 + Math.max(0, kbHeight - bottomBarH) }}
            initialNumToRender={14}
            maxToRenderPerBatch={12}
            windowSize={11}
            removeClippedSubviews
          />

          {/* Bottom bar: confirm picks OR create custom. A change never has
              picks (a tap asks to swap), so it's always Create Custom
              Exercise. */}
          <View
            onLayout={e => setBottomBarH(e.nativeEvent.layout.height)}
            style={[styles.customSection, { borderTopColor: t.sheetLine, paddingBottom: sheetFootGap(insets.bottom) + 16 }]}
          >
            {pickedOrder.length > 0 ? (
              <View style={styles.confirmRow}>
                {withSetCount && (
                  <View style={[styles.setCountBox, { backgroundColor: t.div }]}>
                    <TouchableOpacity repeat
                      onPress={() => changeSetCount(-1)}
                      style={styles.setCountBtn}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
                      accessibilityLabel="Fewer sets per exercise"
                      accessibilityRole="button"
                    >
                      <Ionicons name="remove" size={16} color={setCount <= MIN_SET_COUNT ? t.ts : t.tp} />
                    </TouchableOpacity>
                    <View style={styles.setCountMid}>
                      <Text style={[styles.setCountNum, { color: t.tp }]}>{setCount}</Text>
                      <Text style={[styles.setCountLabel, { color: t.ts }]}>{setCount === 1 ? "set" : "sets"}</Text>
                    </View>
                    <TouchableOpacity repeat
                      onPress={() => changeSetCount(1)}
                      style={styles.setCountBtn}
                      activeOpacity={0.7}
                      hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                      accessibilityLabel="More sets per exercise"
                      accessibilityRole="button"
                    >
                      <Ionicons name="add" size={16} color={setCount >= MAX_SET_COUNT ? t.ts : t.tp} />
                    </TouchableOpacity>
                  </View>
                )}
                <GlassButton
                  brand
                  pill
                  grow
                  size={PILL_H_SM}
                  style={{ flex: 1 }}
                  contentStyle={styles.footContent}
                  onPress={confirmPicks}
                  accessibilityLabel={`Add ${pickedOrder.length} exercise${pickedOrder.length > 1 ? "s" : ""}`}
                >
                  <Ionicons name="checkmark" size={18} color={ON_FILL} />
                  <Text style={styles.footText}>
                    {`Add ${pickedOrder.length} Exercise${pickedOrder.length > 1 ? "s" : ""}`}
                  </Text>
                </GlassButton>
              </View>
            ) : canAddCustom ? (
              <GlassButton brand pill grow size={PILL_H_SM} contentStyle={styles.footContent} onPress={() => onCreateCustom(search.trim())} accessibilityLabel="Create custom exercise">
                <Ionicons name="add-circle-outline" size={18} color={ON_FILL} />
                <Text style={styles.footText}>Create Custom Exercise</Text>
              </GlassButton>
            ) : (
              <Text style={[styles.customSlots, { color: t.ts, textAlign: "center" }]}>
                Custom exercise limit reached ({MAX_CUSTOM}/{MAX_CUSTOM}). Delete one to add more.
              </Text>
            )}
          </View>
          {onBack ? <SheetBackButton onPress={back} /> : null}
          <SheetCloseButton onPress={dismiss} />
        </Animated.View>
      </View>
    </Modal>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  pickerBackdrop:      { flex: 1, justifyContent: "flex-end" },
  // The dim and the grabber row with the X beside it: SheetChrome.
  pickerOverlay:       { backgroundColor: SHEET_DIM },
  pickerRoot:          { height: "88%", borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  pickerHandleArea:    { ...SHEET_TOP_ROW },
  pickerHandle:        { width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(128,128,128,0.4)" },
  pickerHeader:        { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  pickerTitle:         { fontFamily: FontFamily.bold, fontSize: 20, marginBottom: 2 },
  pickerSubtitle:      { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1 },
  muscleChipScroll:    { flexGrow: 0, flexShrink: 0 },
  muscleChipContent:   { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  searchRow:           { flexDirection: "row", alignItems: "center", gap: 9, marginHorizontal: 16, paddingHorizontal: 14, height: 42, borderRadius: PILL_RADIUS, borderWidth: 1, ...PILL_SHADOW },
  searchInput:         { flex: 1, fontFamily: FontFamily.regular, fontSize: 15, padding: 0 },
  chromeDivider:       { height: StyleSheet.hairlineWidth },
  thumbWrap:           { width: 52, height: 52 },
  // Perched on the thumbnail's top-right CORNER, mostly outside it, so it clips
  // about a ninth of the artwork instead of sitting on top of the subject.
  // It survives hanging off the edge because the outline + opaque fill define
  // the circle on their own; the earlier version had neither, filled itself
  // with the row's own background, and so only showed up where it happened to
  // overlap the image.
  favBadge:            { position: "absolute", top: -6, right: -6, width: 22, height: 22, borderRadius: 11, borderWidth: 1, alignItems: "center", justifyContent: "center", ...PILL_SHADOW },
  // The hollow star sits on every unstarred row, so it has to recede rather
  // than read as 800 controls demanding attention.
  favBadgeIdle:        { opacity: 0.45 },
  pickerSectionHeader: { height: HEADER_H, justifyContent: "flex-end", paddingHorizontal: 16, paddingBottom: 6 },
  pickerSectionLabel:  { fontFamily: FontFamily.semibold, fontSize: 11, letterSpacing: 1.2 },
  // Its line is t.sheetLine, as the reorder sheet's rows: t.div all but
  // vanished on the glass sheet (user request, 2026-10-30).
  pickerRow:          { height: ROW_H, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, borderBottomWidth: 1, gap: 12 },
  // A name wraps to a second line rather than end in "…" (user request,
  // 2026-11-27): two lines and the muscles line (19 + 19 + 2 + 15) sit inside
  // the row's fixed ROW_H, so getItemLayout's offsets hold.
  pickerText:          { flex: 1, justifyContent: "center" },
  pickerExName:        { fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 19 },
  pickerExMeta:        { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 15, marginTop: 2 },
  circleBtn:           { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  pickerAddBtn:        { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pickerAddNum:        { fontFamily: FontFamily.bold, fontSize: 13, color: "#fff" },
  // In the swap mark's place on the exercise being replaced.
  currentTag:          { fontFamily: FontFamily.semibold, fontSize: 12 },
  pickerEmpty:         { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", paddingVertical: 40 },
  customSection:       { paddingHorizontal: 16, paddingTop: 14, borderTopWidth: 1, gap: 10 },
  customSlots:         { fontFamily: FontFamily.regular, fontSize: 12 },
  confirmRow:          { flexDirection: "row", alignItems: "stretch", gap: 10 },
  setCountBox:         { flexDirection: "row", alignItems: "center", borderRadius: 14, paddingHorizontal: 4 },
  setCountBtn:         { paddingHorizontal: 9, alignSelf: "stretch", justifyContent: "center" },
  setCountMid:         { alignItems: "center", minWidth: 32 },
  setCountNum:         { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 19 },
  setCountLabel:       { fontFamily: FontFamily.semibold, fontSize: 9, letterSpacing: 0.6, textTransform: "uppercase" },
  // The sheet's one green button at its foot: Add, or Create Custom Exercise.
  footContent:         { gap: 8 },
  footText:            { fontFamily: FontFamily.bold, fontSize: 15, color: ON_FILL },
});
