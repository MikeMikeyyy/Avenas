import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Animated, Easing, Modal, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";

import BounceButton from "./BounceButton";
import GlassButton from "./GlassButton";
import SavedWorkoutList from "./SavedWorkoutList";
import PeopleIcon from "./icons/PeopleIcon";
import WorkoutSummaryPages from "./summary/WorkoutSummaryPages";
import ShareToGroupSheet, { SHARE_SHEET_OUT_MS } from "./story/ShareToGroupSheet";
import { SummaryButtonRow, SummaryPill, type SummaryFade } from "./summary/SummaryButtons";
import { useCelebrationClock } from "./celebrations/Celebration";
import { APP_DARK, APP_LIGHT, FontFamily, accentTextColor } from "../constants/theme";
import { PILL_H, PILL_SHADOW, pill } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";
import { useUnit } from "../contexts/UnitContext";
import { useOffline } from "../contexts/ConnectivityContext";
import { useAccountType } from "../contexts/AccountTypeContext";
import { useAuth } from "../contexts/AuthContext";
import { useSavedWorkouts } from "../hooks/useSavedWorkouts";
import { fetchMyGroups } from "../lib/groups";
import { shareWorkout } from "../lib/groupWins";
import { getJSON, setJSON } from "../utils/storage";
import { SAVED_WORKOUTS_MAX, isSavedAsIs, roomNeeded } from "../utils/savedWorkouts";
import { confirmDeleteSaved, saveAfterRoom, saveCustomWorkout, savedMessage, type SaveDone, type SaveRequest } from "../utils/savedWorkoutPrompts";
import {
  LAST_CELEBRATION_KEY, PROGRAMS_KEY, WORKOUT_HISTORY_KEY,
  type CompletedWorkout, type Exercise, type SavedProgram, type SavedWorkout,
} from "../constants/programs";
import type { Group } from "../constants/groups";
import type { CustomExercise } from "../constants/exercises";
import { loadKnownCustomExercises } from "../lib/exerciseMedia";
import { buildStory, storyMoment } from "../utils/workoutStory";
import { celebrationFor, isEveryday, type CelebrationKind } from "../utils/celebration";
import { sessionRowOf } from "../utils/groupWins";
import { sharedWorkoutLine, type SharedWorkoutNotice } from "../utils/sharedWorkoutNotice";
import { weekOf } from "../utils/summaryPages";
import { hubKindFor, keptGroups } from "../utils/trainerHub";

// ─── WorkoutSummarySheet ─────────────────────────────────────────────────────
// What opens over the Workout tab once a workout's finished: its pages (the
// first row of the "Workout Complete Redesign" canvas, user pick 2026-12-10;
// components/summary/WorkoutSummaryPages.tsx, their words
// utils/summaryPages.ts's, their numbers utils/workoutStory.ts's) in the
// app's own light or dark, with a celebration over the first page that
// changes with what the session did (utils/celebration.ts: Fireworks for a
// finished program or a milestone, Gold Rush for a PR, else one of four in
// turn), and Done.
//
// Share to Group (0079, utils/groupWins.ts): the groups the account is in,
// ticked on a sheet over the pages (ShareToGroupSheet, a step of this page's
// one Modal), and Share. The workout goes to each as its story
// (components/story/WorkoutStoryView.tsx: the story is what a group sees,
// never what Finish opens), which the group's members, you included, open
// from Group Activity. Shared, the pages go as Done takes them, the sheet
// sliding away with them (user request, 2026-12-10: "so we dont have to do
// both"), and Home, where they land, says where it went, with Undo
// (utils/sharedWorkoutNotice.ts, UndoToast). Only with a group to share to.
//
// A custom workout's has Save Workout as well (user request, 2026-11-21;
// utils/savedWorkouts.ts), to do it again or build a program from it. Its
// questions are utils/savedWorkoutPrompts.ts's; with five kept, the page
// becomes Make Room (each saved one's delete, Back, and Save once there's
// room), and what the save did is said over the buttons.

/** The longest the story waits on Finish's writes to say whether the program
 *  just ended, before going on as if it didn't. They're local and quick. Also
 *  the longest the pages wait on the server for the groups to share to, on a
 *  phone with no copy of them yet. */
const FINISH_WAIT_MS = 1500;

/** What the story is told from, read as the summary opens. */
type Loaded = {
  /** Every session logged before this one. */
  prior: CompletedWorkout[];
  /** The program the session's day is in. */
  program: SavedProgram | null;
  customs: CustomExercise[];
  /** The everyday celebration played last time. */
  last: CelebrationKind | null;
  /** Your own custom exercises' photos, by name. */
  photos: Record<string, string>;
  /** The groups you're in, as this phone last had them. Null with no copy. */
  groups: Group[] | null;
};

export default function WorkoutSummarySheet({
  visible, workout, onDone, save, onSaved, finished,
}: {
  visible: boolean;
  workout: CompletedWorkout;
  /** Done, or shared (Share closes the pages too): where it was shared, for
   *  Home to say so with Undo. */
  onDone: (shared?: SharedWorkoutNotice) => void;
  /** A custom workout's: what Save Workout keeps of it (made as it was
   *  finished). None, no Save Workout. */
  save?: SaveRequest | null;
  /** Saved: the saved workout it is now, which the session just logged is
   *  then tied to (CompletedWorkout.savedId). */
  onSaved?: (saved: SavedWorkout) => void;
  /** The program this session finished (utils/programFinish.ts
   *  completeIfFinished), once Finish's writes say: undefined while they're
   *  under way, null when it finished none. */
  finished?: SavedProgram | null;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { isKg } = useUnit();
  const insets = useSafeAreaInsets();
  const offline = useOffline();
  const { accountType } = useAccountType();
  const me = useAuth().userId;

  // Finish's writes, or as good as: past FINISH_WAIT_MS it goes on without.
  // What they said is kept as it first stood, so the story and its
  // celebration never change under it.
  const [waitedOut, setWaitedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWaitedOut(true), FINISH_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  const [ended, setEnded] = useState<{ program: SavedProgram | null } | null>(null);
  if (!ended && (finished !== undefined || waitedOut)) setEnded({ program: finished ?? null });

  // ── Save Workout ───────────────────────────────────────────────────────────
  const [saveDone, setSaveDone] = useState<SaveDone | null>(null);
  const [saving, setSaving] = useState(false);
  const [room, setRoom] = useState<{ name: string; exercises: Exercise[] } | null>(null);
  // Read as it opens: Save Workout isn't offered for a workout that's its
  // saved one as saved (saved before it was finished, or begun from one and
  // not changed: user request, 2026-11-21), only once something's changed.
  const { saved: savedList, loaded: savedRead, reload } = useSavedWorkouts(!!save);
  const offersSave = !!save && savedRead && (saveDone !== null || !isSavedAsIs(save, savedList));
  const need = roomNeeded(savedList.length);
  const saveWorkout = async () => {
    if (!save || saving || saveDone) return;
    setSaving(true);
    const outcome = await saveCustomWorkout(save);
    setSaving(false);
    if (outcome.kind === "room") {
      await reload();
      setRoom({ name: outcome.name, exercises: outcome.exercises });
    } else if (outcome.kind === "saved" || outcome.kind === "unchanged") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSaveDone(outcome);
      onSaved?.(outcome.saved);
    }
  };
  const saveIntoRoom = async () => {
    if (!room || saving) return;
    setSaving(true);
    const made = await saveAfterRoom(room.name, room.exercises);
    setSaving(false);
    // Another phone's merged in meanwhile: still no room.
    if (!made) { void reload(); return; }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setRoom(null);
    setSaveDone({ kind: "saved", saved: made, updated: false, first: false });
    onSaved?.(made);
  };

  // The story needs the history, the programs and the custom exercises (your
  // own, and a trainer's that your programs carry), and whether the session
  // finished its program. The session just finished may or may not be in the
  // history yet (the write runs in the background), so it's left out by id
  // either way.
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const [history, programs, customs, last, groups] = await Promise.all([
        getJSON<CompletedWorkout[]>(WORKOUT_HISTORY_KEY, []),
        getJSON<SavedProgram[]>(PROGRAMS_KEY, []),
        loadKnownCustomExercises(),
        getJSON<CelebrationKind | null>(LAST_CELEBRATION_KEY, null),
        me ? keptGroups(hubKindFor(accountType), me) : null,
      ]);
      if (!alive) return;
      const photos: Record<string, string> = {};
      for (const ex of workout.exercises) {
        const own = customs.find(c => (ex.customId && c.id === ex.customId) || c.name === ex.name);
        if (own?.imageUri) photos[ex.name.trim()] = own.imageUri;
      }
      setLoaded({
        prior: history.filter(w => w.id !== workout.id),
        program: workout.programId ? programs.find(p => p.id === workout.programId) ?? null : null,
        customs, last, photos, groups,
      });
    })();
    return () => { alive = false; };
  }, [workout, me, accountType]);

  // The groups to share to: as this phone last had them, so Share to Group is
  // beside Done from the first frame (user report, 2026-12-17: read off the
  // server alone, Done stood the row's width for a second, then shrank as
  // Share came in beside it), and as the server has them once it says (again
  // once back online). A phone with no copy yet waits on the server before the
  // pages come, and never past FINISH_WAIT_MS.
  const [fetched, setFetched] = useState<Group[] | null>(null);
  useEffect(() => {
    if (!me || fetched || offline) return;
    let alive = true;
    fetchMyGroups(me).then(
      mine => { if (alive) setFetched(mine); },
      e => { if (__DEV__) console.warn("[avenas]", "summary groups", e); },
    );
    return () => { alive = false; };
  }, [me, fetched, offline]);
  const groups = fetched ?? loaded?.groups ?? null;
  // Once settled it stays so: the pages never go again for the signal changing.
  const [groupsSettled, setGroupsSettled] = useState(false);
  if (!groupsSettled && (groups || !me || offline || waitedOut)) setGroupsSettled(true);

  const story = useMemo(
    () => (loaded && ended && groupsSettled ? buildStory(workout, loaded.prior, { customs: loaded.customs, program: loaded.program, finished: ended.program }) : null),
    [loaded, ended, groupsSettled, workout],
  );
  // The overview's This Week: the week the session's in, this one included.
  const week = useMemo(
    () => (loaded ? weekOf([workout, ...loaded.prior], workout.date) : null),
    [loaded, workout],
  );
  // Which celebration: rolled once, as it opens.
  const [roll] = useState(() => Math.random());
  const celebration = story && loaded ? celebrationFor(storyMoment(story), loaded.last, roll) : null;
  const kind = celebration?.kind ?? null;
  useEffect(() => {
    if (!kind) return;
    // Kept, so the next everyday one is another.
    if (isEveryday(kind)) void setJSON(LAST_CELEBRATION_KEY, kind);
    // PRs and milestones are announced (the notification, Home's card) by
    // utils/achievements.ts as the session is saved, never from here.
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [kind]);
  const { clock, done: celebrated } = useCelebrationClock(kind);

  // Enter: fade + slight rise. Exit: fade, then hand control back to the parent.
  // The rise moves the whole page; the fade never goes on the whole of it, as
  // its buttons are glass, which iOS draws wrongly under any opacity above it.
  // The page's colour, the pages (WorkoutSummaryPages) and each button
  // (SummaryPill) take it one by one.
  const [enterOpacity] = useState(() => new Animated.Value(0));
  const [enterY] = useState(() => new Animated.Value(24));
  useEffect(() => {
    Animated.parallel([
      Animated.timing(enterOpacity, { toValue: 1, duration: 280, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      Animated.timing(enterY, { toValue: 0, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [enterOpacity, enterY]);

  /** Where the workout was just shared: read as the pages finish going, and
   *  handed on for Home to say. */
  const sharedNow = useRef<SharedWorkoutNotice | null>(null);
  const closing = useRef(false);
  /** How long the way out takes, once it's going: the buttons' glass dissolves
   *  in the same time. */
  const [leaving, setLeaving] = useState<number | null>(null);
  const fade: SummaryFade = { opacity: enterOpacity, out: leaving };
  /** Away (a fade, as long as the share sheet takes to slide away when it's
   *  going too), then back to the Workout tab, which lands on Home. */
  const close = (duration = 180) => {
    if (closing.current) return;
    closing.current = true;
    setLeaving(duration);
    Animated.timing(enterOpacity, { toValue: 0, duration, useNativeDriver: true })
      .start(() => onDone(sharedNow.current ?? undefined));
  };
  const handleDone = () => close();

  // ── Share to Group ─────────────────────────────────────────────────────────
  const [sharing, setSharing] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  /** Shared: the sheet slides away and the pages go with it, as Done takes
   *  them; it didn't go, and the sheet stays to try again. */
  const share = async (picked: Group[]) => {
    if (!story || !me || sharing || picked.length === 0) return;
    setSharing(true);
    const rows = picked.map(g => sessionRowOf(workout, story, g.id));
    try {
      await shareWorkout(me, rows);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      sharedNow.current = { owner: me, ids: rows.map(r => r.id), message: sharedWorkoutLine(picked.map(g => g.name)) };
      setSheetOpen(false);
      close(SHARE_SHEET_OUT_MS);
    } catch (e) {
      if (__DEV__) console.warn("[avenas]", "share workout", e);
      Alert.alert("Couldn't Share", "Your workout wasn't shared. Check your connection and try again.");
    } finally {
      setSharing(false);
    }
  };

  // Make Room: in place of the pages, five saved and one waiting. The app's
  // own page, as Save Workout's questions are.
  const roomPage = room ? (
    <View style={[styles.roomRoot, { backgroundColor: t.bg, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: t.tp }]}>Make Room</Text>
        <Text style={[styles.roomSub, { color: t.ts }]}>
          {need === 0
            ? `There's room to save ${room.name} now.`
            : `You can keep ${SAVED_WORKOUTS_MAX} saved workouts. Delete ${need === 1 ? "one" : need} to save ${room.name}.`}
        </Text>
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.roomList} showsVerticalScrollIndicator={false}>
        <SavedWorkoutList
          saved={savedList}
          history={[workout, ...(loaded?.prior ?? [])]}
          today={workout.date}
          onDelete={s => { void confirmDeleteSaved(s).then(gone => { if (gone) void reload(); }); }}
        />
      </ScrollView>
      <View style={[styles.footer, styles.pairRow]}>
        <BounceButton onPress={() => setRoom(null)} style={styles.half} accessibilityRole="button" accessibilityLabel="Back">
          <View style={[styles.pairBtn, { backgroundColor: t.ctrl }, PILL_SHADOW]}>
            <Text style={[styles.pairText, { color: t.tp }]}>Back</Text>
          </View>
        </BounceButton>
        <GlassButton
          brand
          pill
          grow
          size={PILL_H}
          style={styles.half}
          contentStyle={styles.saveContent}
          onPress={() => void saveIntoRoom()}
          disabled={need > 0 || saving}
          accessibilityLabel={`Save ${room.name}`}
        >
          {ink => <Text style={[styles.pairText, { color: ink }]}>{`Save ${room.name}`}</Text>}
        </GlassButton>
      </View>
    </View>
  ) : null;

  const canShare = !!groups && groups.length > 0;
  const shareButton = canShare ? (
    <SummaryPill
      label="Share to Group"
      icon={c => <PeopleIcon size={19} color={c} />}
      onPress={() => setSheetOpen(true)}
      fade={fade}
      needsConnection
    />
  ) : null;
  // Share to Group beside Done, Done its word's width so Share's words stay on
  // one line (user request, 2026-12-10); Done alone, the row's width.
  const lastRow = (
    <SummaryButtonRow>
      {shareButton}
      <SummaryPill label="Done" done fit={!!shareButton} onPress={handleDone} fade={fade} />
    </SummaryButtonRow>
  );

  // A custom workout's Save Workout on a row of its own, over them.
  const footer = save && offersSave ? (
    <>
      {saveDone ? <Animated.Text style={[styles.saveLine, { color: t.ts, opacity: enterOpacity }]}>{savedMessage(saveDone).message}</Animated.Text> : null}
      <SummaryButtonRow>
        <SummaryPill
          label={saveDone ? "Saved" : "Save Workout"}
          icon={c => <Ionicons name={saveDone ? "checkmark" : "bookmark-outline"} size={18} color={saveDone ? accentTextColor(isDark) : c} />}
          onPress={() => void saveWorkout()}
          fade={fade}
          disabled={!!saveDone || saving}
        />
      </SummaryButtonRow>
      {lastRow}
    </>
  ) : lastRow;

  const closeTopmost = () => {
    if (sheetOpen) setSheetOpen(false);
    else if (room) setRoom(null);
    else handleDone();
  };

  return (
    <Modal visible={visible} transparent presentationStyle="overFullScreen" statusBarTranslucent animationType="none" onRequestClose={closeTopmost}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Animated.View style={[styles.root, { transform: [{ translateY: enterY }] }]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, opacity: enterOpacity }]} />
        {roomPage ?? (story && loaded && week ? (
          <WorkoutSummaryPages
            story={story}
            isKg={isKg}
            photos={loaded.photos}
            week={week}
            contentTop={insets.top + 14}
            opacity={enterOpacity}
            footer={footer}
            celebration={celebrated || !celebration ? null : { kind: celebration.kind, clock }}
          />
        ) : null)}
      </Animated.View>
      {canShare && me ? (
        <ShareToGroupSheet
          visible={sheetOpen}
          groups={groups}
          sharing={sharing}
          onShare={picked => void share(picked)}
          onClose={() => setSheetOpen(false)}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  roomRoot: { flex: 1 },
  header: { alignItems: "center", paddingHorizontal: 24, paddingTop: 20, gap: 4 },
  title: { fontFamily: FontFamily.bold, fontSize: 26 },
  scroll: { flex: 1, marginTop: 8 },
  footer: { paddingHorizontal: 28, paddingTop: 16, gap: 20 },

  // What a save did, over the buttons.
  saveLine: { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 18, textAlign: "center" },
  // Make Room's Back / Save.
  pairRow: { flexDirection: "row", gap: 12 },
  half: { flex: 1 },
  // A workout's name wraps in its Save rather than being cut short.
  pairBtn: { ...pill(PILL_H), paddingVertical: 10, gap: 8 },
  pairText: { fontFamily: FontFamily.bold, fontSize: 16, textAlign: "center", flexShrink: 1 },
  saveContent: { paddingVertical: 10 },
  roomSub: { fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 21, textAlign: "center", marginTop: 2 },
  roomList: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16 },
});
