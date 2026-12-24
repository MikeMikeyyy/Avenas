// app/trainer/received.tsx
//
// A gym user's Programs page, opened from the Programs tile on their Trainer
// tab (components/trainer/MyPTHome.tsx; user decisions, 2026-10-21, the Trainer
// Page canvas, "Tap From Jordan"): what their trainers have handed them. TO
// ACCEPT holds their own programs sent back with changes, then programs sent to
// them, each with the green Accept; ADDED holds the programs they've taken.
// Each row says who it's from. It was "From Jordan" at first, page and tile,
// which didn't say it was programs (user feedback, 2026-10-21).
//
// Each program is a card of its own, always open, as a program sent to a
// trainer is on their Programs page (components/trainer/ProgramRow.tsx
// ProgramCard; user request, 2026-12-24, when they were rows in one card that
// opened on a tap): its cycle, what the trainer wrote, View (See Changes for a
// review) and the green Accept along its foot, and a bin at its top right.
// Remove only takes it off this list, on this phone: an accepted program stays
// in My Programs, and the trainer's view doesn't change. The search at the top
// right (components/PageSearch.tsx) finds one by its name.
//
// It reads and saves the same page copy as the Trainer tab (utils/trainerHub.ts),
// so it opens at once on what the tab last saw.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, View, type ScrollViewInstance,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scrollEndPadding } from "../../constants/floatingBars";
import { useFloatingBarsReach } from "../../hooks/useFloatingBars";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "../../components/MaskedView";

import FadeScreen from "../../components/FadeScreen";
import NeuCard from "../../components/NeuCard";
import BackButton, { BACK_SIZE, BACK_TOP } from "../../components/BackButton";
import OfflineBanner from "../../components/OfflineBanner";
import KeyboardDismissButton from "../../components/KeyboardDismissButton";
import { PageSearchButton, PageSearchField, cornerRoom, usePageSearch } from "../../components/PageSearch";
import ProgramsIcon from "../../components/icons/ProgramsIcon";
import { CycleStrip, ProgramCard, ProgramList, RowActions } from "../../components/trainer/ProgramRow";
import ReviewNote from "../../components/trainer/ReviewNote";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, compareBlue } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { useAuth } from "../../contexts/AuthContext";
import { scheduleCloudPush } from "../../lib/syncManager";
import { EMPTY_GYM_HUB, fetchGymHub, peekGymHub, saveGymHub, type GymHubData } from "../../utils/trainerHub";
import {
  acceptSharedProgramBatch,
  batchKeyOf,
  removeReceivedShare,
  ReviewChangedError,
  ShareUnavailableError,
  type Accepted,
  type SentProgram,
  type SharedProgram,
} from "../../utils/trainerStore";
import { takeFailedTitle, takeReturnedReview, type TakenReview } from "../../utils/reviewAccept";
import { firstName, fromTrainerLists, nameMatches, shareRejected, type FromTrainerItem } from "../../utils/trainerLists";
import { acceptedWords } from "../../utils/programCopies";
import { removeReceivedWords } from "../../utils/removeShare";
import { askRemoveReturned } from "../../utils/reviewRemoval";
import { alertMessage } from "../../utils/errors";
import { fmtAgo } from "../../utils/dates";

export default function ReceivedProgramsScreen() {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const router = useRouter();
  const { userId } = useAuth();
  const owner = userId ?? "";

  // The Trainer tab's page copy (utils/trainerHub.ts): this page opens on it,
  // refreshes it, and saves what changes here (an accepted program, a removed
  // one) so the tab's tiles count it too.
  const [hub, setHub] = useState<GymHubData | null>(() => peekGymHub(owner));
  const loaded = hub !== null;
  const { pt, trainers = [], received, sent, dismissedKeys, groups } = hub ?? EMPTY_GYM_HUB;
  const dismissed = useMemo(() => new Set(dismissedKeys), [dismissedKeys]);

  useEffect(() => {
    if (hub) saveGymHub(owner, hub);
  }, [hub, owner]);

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    void fetchGymHub(owner).then(next => { if (!cancelled) setHub(next); });
    return () => { cancelled = true; };
  }, [owner]));

  // Pull down for what the server says now: a program your trainer has just
  // sent, or sent back. Its own read (`fresh`), never a shared one.
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setHub(await fetchGymHub(owner, { fresh: true }));
    setRefreshing(false);
  }, [owner]);

  const { waiting, added } = useMemo(() => fromTrainerLists(received, sent, dismissed), [received, sent, dismissed]);

  // The search at the top right: both lists, by the program's name
  // (components/PageSearch.tsx). It goes back to the page's top as it opens.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const search = usePageSearch(scrollRef);
  const { query } = search;
  const shownWaiting = useMemo(
    () => waiting.filter(item => nameMatches(item.kind === "review" ? item.review.programName : item.share.programName, query)),
    [waiting, query],
  );
  const shownAdded = useMemo(() => added.filter(s => nameMatches(s.programName, query)), [added, query]);

  const groupName = useCallback(
    (id: string) => groups.find(g => g.group.id === id)?.group.name ?? "A group",
    [groups],
  );
  const trainerName = useCallback(
    (id?: string) => (id ? trainers.find(tr => tr.id === id)?.name : undefined),
    [trainers],
  );

  /** The line under a program sent to me: who it's from (or the group it came
   *  through), and when. A group's name is looked up live, so a renamed group
   *  reads correctly on old sends. */
  const programMeta = useCallback((s: SharedProgram) => {
    // Accepted once, then deleted from My Programs: Accept adds it back.
    // Turned down (removed, or taken once and deleted since), on another phone
    // or before a restore: Accept still takes it.
    if (shareRejected(s)) return "You removed it";
    const when = fmtAgo(s.sentAtISO);
    if (s.groupId) return `${groupName(s.groupId)} · ${when}`;
    // A local entry carries no sender: it came from the trainer on the tab.
    const from = s.senderId ? trainerName(s.senderId) : pt?.name;
    return from ? `From ${firstName(from)} · ${when}` : `Sent ${when}`;
  }, [groupName, trainerName, pt]);

  /** The line under my own program, back reviewed: it's mine, back with their
   *  changes, so it can't be mistaken for a new program they wrote; or back
   *  reviewed with none (only their comments: Got it). */
  const reviewMeta = useCallback((r: SentProgram) => {
    const when = fmtAgo(r.returnedAtISO ?? r.sentAtISO);
    if (r.groupId) return `Back from ${groupName(r.groupId)}${r.noChanges ? ", no changes" : ""} · ${when}`;
    // Whoever it went to; a local entry from before that was recorded went to
    // the trainer on the tab. One since disconnected goes unnamed.
    const by = r.recipientId ? trainerName(r.recipientId) : pt?.name;
    if (r.noChanges) return `Reviewed by ${by ? firstName(by) : "your trainer"}, no changes · ${when}`;
    return `Back with ${by ? `${firstName(by)}'s` : "your trainer's"} changes · ${when}`;
  }, [groupName, trainerName, pt]);

  // Accepts in flight, by row: a second tap while the first is still on its
  // way would otherwise say "added" twice (the store adds it once either way).
  const accepting = useRef(new Set<string>());

  const handleAccept = useCallback(async (share: SharedProgram) => {
    const key = batchKeyOf(share);
    if (share.acceptedAtISO || accepting.current.has(key)) return;
    accepting.current.add(key);
    let accepted: Accepted;
    try {
      accepted = await acceptSharedProgramBatch(key);
    } catch (e) {
      Alert.alert("Couldn't add program", alertMessage(e, "Check your connection and try again."));
      // Deleted or archived since this row was drawn: it's gone, so is its row.
      if (e instanceof ShareUnavailableError) {
        setHub(h => h && {
          ...h,
          received: h.received.filter(r => batchKeyOf(r) !== key),
          shares: h.shares.filter(r => batchKeyOf(r) !== key),
        });
      }
      return;
    } finally {
      accepting.current.delete(key);
    }
    scheduleCloudPush(); // the accept materialised/updated @avenas/programs (a synced key)
    const acceptedAt = new Date().toISOString();
    setHub(h => h && {
      ...h,
      received: h.received.map(r => batchKeyOf(r) === key
        ? { ...r, acceptedAtISO: acceptedAt, acceptedProgramId: accepted.programId ?? undefined, deletedByRecipientAtISO: undefined }
        : r),
    });
    const words = acceptedWords(share.programName, accepted.again);
    Alert.alert(words.title, words.body);
  }, []);

  const handleApplyReturned = useCallback(async (entry: SentProgram) => {
    if (entry.appliedAtISO || accepting.current.has(entry.id)) return;
    accepting.current.add(entry.id);
    // The trainer's changes, into the program I sent or saved as a new one;
    // or, sent back with none, Got it (utils/reviewAccept.ts).
    let taken: TakenReview | null = null;
    try {
      taken = await takeReturnedReview(entry);
    } catch (e) {
      Alert.alert(takeFailedTitle(entry), alertMessage(e, "Check your connection and try again."));
      // Changes sent while this said Got it: show them.
      if (e instanceof ReviewChangedError) void onRefresh();
      return;
    } finally {
      accepting.current.delete(entry.id);
    }
    if (!taken) return;
    if (taken.programsChanged) scheduleCloudPush(); // applyReturnedProgram wrote @avenas/programs (a synced key)
    const appliedAt = new Date().toISOString();
    setHub(h => h && { ...h, sent: h.sent.map(s => s.id === entry.id ? { ...s, appliedAtISO: appliedAt } : s) });
    if (taken.words) Alert.alert(taken.words.title, taken.words.body);
  }, [onRefresh]);

  /**
   * Take a program someone sent me off this list.
   *
   * One I've accepted only leaves the list, on this phone (DISMISSED_SHARES_KEY):
   * my copy stays in My Programs, and the trainer still sees I have it. One I
   * haven't, I've turned down, and the trainer sees it Rejected
   * (removeReceivedShare; user request, 2026-11-06). The prompt says which,
   * because the two lose different things: nothing at all once it's accepted,
   * the chance to accept it (until an update) if it isn't.
   */
  const handleRemoveProgram = useCallback((entry: SharedProgram) => {
    const from = entry.senderId ? trainerName(entry.senderId) : pt?.name;
    const words = removeReceivedWords({
      programName: entry.programName,
      accepted: !!entry.acceptedAtISO,
      sender: from ? firstName(from) : "Your trainer",
    });
    Alert.alert(words.title, words.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: words.action,
        style: "destructive",
        onPress: async () => {
          const key = batchKeyOf(entry);
          try {
            // Hides this version: a Send Update brings it back (dismissKeyOf).
            await removeReceivedShare(entry);
          } catch (e) {
            Alert.alert(`Couldn't ${words.action.toLowerCase()} it`, alertMessage(e, "Check your connection and try again."));
            return;
          }
          // The group badges count from `shares` too, so a removed program
          // stops counting as waiting on me straight away.
          setHub(h => h && {
            ...h,
            received: h.received.filter(r => batchKeyOf(r) !== key),
            shares: h.shares.filter(r => batchKeyOf(r) !== key),
          });
        },
      },
    ]);
  }, [trainerName, pt]);

  const handleRemoveReview = useCallback((entry: SentProgram) => {
    askRemoveReturned(entry, key => {
      setHub(h => h && (h.dismissedKeys.includes(key) ? h : { ...h, dismissedKeys: [...h.dismissedKeys, key] }));
    });
  }, []);

  /** View opens the program itself, or once it's accepted your copy in My
   *  Programs, since that's the one you'll be training from. */
  const viewProgram = useCallback((s: SharedProgram) => {
    router.navigate(
      s.acceptedAtISO
        ? (s.acceptedProgramId ? { pathname: "/programs", params: { focus: s.acceptedProgramId } } : "/programs")
        : { pathname: "/program-view", params: { sharedId: s.id } },
    );
  }, [router]);

  const renderWaiting = (item: FromTrainerItem) => {
    if (item.kind === "review") {
      const r = item.review;
      return (
        <ProgramCard
          key={`r:${r.id}`}
          accessibilityLabel={`${r.programName}, your program back reviewed, ${reviewMeta(r)}`}
          title={r.programName}
          meta={reviewMeta(r)}
          onRemove={() => handleRemoveReview(r)}
          removeLabel={`Remove ${r.programName} from this list`}
          removeNeedsConnection={false}
        >
          {/* What the trainer wrote as they sent it back (Send Back's box). */}
          <ReviewNote review={r} />
          <CycleStrip cycle={r.programSnapshot?.cyclePattern ?? []} />
          <RowActions
            label={r.noChanges ? undefined : "See Changes"}
            onOpen={() => router.navigate({ pathname: "/program-view", params: { sentId: r.id } })}
            accessibilityLabel={r.noChanges ? `View ${r.programName}` : `See the changes to ${r.programName}`}
            // Got it, when it came back with no changes: nothing to take.
            accept={r.noChanges
              ? { label: "Got it", onPress: () => handleApplyReturned(r), accessibilityLabel: `Got it: ${r.programName} was reviewed with no changes` }
              : { onPress: () => handleApplyReturned(r), accessibilityLabel: `Accept the changes to ${r.programName}` }}
          />
        </ProgramCard>
      );
    }
    const s = item.share;
    return (
      <ProgramCard
        key={`p:${s.id}`}
        accessibilityLabel={`${s.programName}, ${programMeta(s)}`}
        title={s.programName}
        meta={programMeta(s)}
        onRemove={() => handleRemoveProgram(s)}
        removeLabel={`Decline ${s.programName}`}
        // Not accepted: it's turned down, which the trainer has to hear
        // (removeReceivedShare), so it says Decline.
        removeNeedsConnection
        decline
      >
        <CycleStrip cycle={s.programSnapshot?.cyclePattern ?? []} />
        <RowActions
          onOpen={() => viewProgram(s)}
          accessibilityLabel={`View ${s.programName}`}
          accept={{ onPress: () => handleAccept(s), accessibilityLabel: `Accept ${s.programName}` }}
        />
      </ProgramCard>
    );
  };

  const nothingYet = loaded && waiting.length === 0 && added.length === 0;
  // Something typed that no program's name has.
  const noMatch = loaded && !nothingYet && query.trim() !== "" && shownWaiting.length === 0 && shownAdded.length === 0;

  return (
    <FadeScreen style={{ backgroundColor: t.bg }}>
      <View pointerEvents="none" style={[styles.topGradient, { top: 0, height: insets.top + 10 }]}>
        <MaskedView style={StyleSheet.absoluteFill} maskElement={
          <LinearGradient
            colors={["black", "rgba(0,0,0,0.8)", "rgba(0,0,0,0.5)", "transparent"]}
            locations={[0, 0.6, 0.85, 1]}
            style={StyleSheet.absoluteFill}
          />
        }>
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>

      <BackButton />
      <PageSearchButton search={search} disabled={!loaded} />

      {/* Searching, the page ends at the keyboard, so every card is still in
          reach (components/PageSearch.tsx). */}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.fill}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        // A tap on a card's button lands while the search has the keyboard.
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 40, barsReach) }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={ACCT}
            colors={[ACCT]}
            progressViewOffset={insets.top}
          />
        }
      >
        <View style={styles.header}>
          <View style={{ width: cornerRoom(1) }} />
          <Text style={[styles.screenTitle, { color: t.tp }]} numberOfLines={1}>Programs</Text>
          <View style={{ width: cornerRoom(1) }} />
        </View>

        <PageSearchField search={search} />

        <OfflineBanner />

        {shownWaiting.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>TO ACCEPT</Text>
            <ProgramList>{shownWaiting.map(renderWaiting)}</ProgramList>
          </>
        ) : null}

        {shownAdded.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>ADDED</Text>
            <ProgramList>
              {shownAdded.map(s => (
                <ProgramCard
                  key={`p:${s.id}`}
                  accessibilityLabel={`${s.programName}, added to your programs, ${programMeta(s)}`}
                  title={s.programName}
                  meta={programMeta(s)}
                  onRemove={() => handleRemoveProgram(s)}
                  removeLabel={`Remove ${s.programName} from this list`}
                  // A hide on this phone: my copy stays in My Programs.
                  removeNeedsConnection={false}
                >
                  <CycleStrip cycle={s.programSnapshot?.cyclePattern ?? []} />
                  <RowActions onOpen={() => viewProgram(s)} accessibilityLabel={`Open ${s.programName} in your programs`} />
                </ProgramCard>
              ))}
            </ProgramList>
          </>
        ) : null}

        {noMatch ? (
          <Text style={[styles.noMatch, { color: t.ts }]}>{`No programs match “${query.trim()}”.`}</Text>
        ) : null}

        {/* Only once we've looked: before that, "none" would be a lie. */}
        {nothingYet ? (
          <NeuCard dark={isDark} radius={20} style={{ marginTop: 24 }}>
            <View style={styles.emptyInner}>
              {/* The Programs tile's periwinkle, so the page is the tile's. */}
              <View style={[styles.emptyIcon, { backgroundColor: `${compareBlue(isDark)}29` }]}>
                <ProgramsIcon size={30} color={compareBlue(isDark)} />
              </View>
              <Text style={[styles.emptyTitle, { color: t.tp }]}>No programs yet</Text>
              <Text style={[styles.emptyBody, { color: t.ts }]}>
                Programs your trainer sends you show here, and so do your own when they come back reviewed.
              </Text>
            </View>
          </NeuCard>
        ) : null}
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Down with nothing typed, the search shuts too. */}
      <KeyboardDismissButton onPress={search.onKeyboardDown} />
    </FadeScreen>
  );
}

const styles = StyleSheet.create({
  topGradient: { position: "absolute", left: 0, right: 0, zIndex: 5 },
  fill: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", height: BACK_SIZE, marginBottom: 18 },
  screenTitle: { fontFamily: FontFamily.bold, fontSize: 22, textAlign: "center", flex: 1 },
  sectionLabel: { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 0.6, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  // My Programs' words for a search that finds nothing, where the lists begin.
  noMatch: { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", marginTop: 32 },
  emptyInner: { padding: 28, alignItems: "center", gap: 10 },
  emptyIcon: { width: 64, height: 64, borderRadius: 20, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyTitle: { fontFamily: FontFamily.bold, fontSize: 17 },
  emptyBody: { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", lineHeight: 18 },
});
