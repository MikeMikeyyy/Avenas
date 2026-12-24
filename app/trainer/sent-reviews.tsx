// app/trainer/sent-reviews.tsx
//
// A gym user's Sent for Review page, opened from the second tile on their
// Trainer tab (components/trainer/MyPTHome.tsx; user decisions, 2026-10-21, the
// Trainer Page canvas, "Tap Sent for Review"): Send a Program for Review at the
// top, then what they've asked for, each row saying where it stands. Still
// waiting on a trainer reads "Awaiting review", in the trainer's own orange
// (ReviewStatusPill, so both ends of a review say the same thing); one a
// trainer removed without sending it back reads "Not reviewed", in red, with
// who removed it and when (user request, 2026-10-29: it read "Awaiting review"
// for good); one they've taken the changes from reads "Accepted". One sent back
// and not taken up yet is on the From page instead, since it's waiting on them
// now.
//
// Each is a card of its own (user request, 2026-12-24, when they were rows in
// one card) that opens in place, as on the trainer's Programs page
// (components/trainer/ProgramRow.tsx): its cycle, with View and Remove. Remove
// on one still waiting takes it back from the trainer (they won't see it any
// more; your own copy stays); on one not reviewed it clears it for good. On one
// accepted it only tidies this list, on this phone, and the changes stay in
// your programs. The round search at the top right (components/PageSearch.tsx;
// user request, 2026-12-24) finds one by its name, as on the Programs page.
//
// It reads and saves the same page copy as the Trainer tab (utils/trainerHub.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Keyboard, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, View, type ScrollViewInstance,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scrollEndPadding } from "../../constants/floatingBars";
import { useFloatingBarsReach } from "../../hooks/useFloatingBars";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "../../components/MaskedView";
import * as Haptics from "expo-haptics";

import FadeScreen from "../../components/FadeScreen";
import NeuCard from "../../components/NeuCard";
import GlassButton from "../../components/GlassButton";
import BackButton, { BACK_SIZE, BACK_TOP } from "../../components/BackButton";
import OfflineBanner from "../../components/OfflineBanner";
import KeyboardDismissButton from "../../components/KeyboardDismissButton";
import { PageSearchButton, PageSearchField, cornerRoom, usePageSearch } from "../../components/PageSearch";
import SendIcon from "../../components/icons/SendIcon";
import ProgramRow, { CycleStrip, ProgramList, RowActions } from "../../components/trainer/ProgramRow";
import ReviewStatusPill, { reviewStatusLabel } from "../../components/trainer/ReviewStatusPill";
import ReviewNote from "../../components/trainer/ReviewNote";
import SendForReviewSheet from "../../components/trainer/SendForReviewSheet";
import { ACCT, APP_DARK, APP_LIGHT, AWAITING_ORANGE, FontFamily } from "../../constants/theme";
import { PILL_H_SM } from "../../constants/buttons";
import { useTheme } from "../../contexts/ThemeContext";
import { useAuth } from "../../contexts/AuthContext";
import { EMPTY_GYM_HUB, fetchGymHub, peekGymHub, saveGymHub, type GymHubData } from "../../utils/trainerHub";
import { acceptedChangesProgramId, type SentProgram } from "../../utils/trainerStore";
import { firstName, nameMatches, reviewStage, sentForReviewList } from "../../utils/trainerLists";
import { askRemoveReturned, confirmTakeBack } from "../../utils/reviewRemoval";
import { fmtAgo } from "../../utils/dates";

export default function SentForReviewScreen() {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const router = useRouter();
  const { userId } = useAuth();
  const owner = userId ?? "";

  const [hub, setHub] = useState<GymHubData | null>(() => peekGymHub(owner));
  const loaded = hub !== null;
  const { pt, trainers = [], sent, dismissedKeys, groups } = hub ?? EMPTY_GYM_HUB;
  const dismissed = useMemo(() => new Set(dismissedKeys), [dismissedKeys]);

  useEffect(() => {
    if (hub) saveGymHub(owner, hub);
  }, [hub, owner]);

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    void fetchGymHub(owner).then(next => { if (!cancelled) setHub(next); });
    return () => { cancelled = true; };
  }, [owner]));

  // Pull down for what the server says now: a review your trainer has just
  // sent back. Its own read (`fresh`), never a shared one.
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setHub(await fetchGymHub(owner, { fresh: true }));
    setRefreshing(false);
  }, [owner]);

  const list = useMemo(() => sentForReviewList(sent, dismissed), [sent, dismissed]);

  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const toggleRow = useCallback((id: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setOpenRows(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  /** The line under a request: who has it and since when, or when I took the
   *  changes (or, sent back with none, when it was reviewed). A group's name is
   *  looked up live, so a rename carries. */
  const metaOf = useCallback((s: SentProgram) => {
    const stage = reviewStage(s);
    if (stage === "accepted") {
      return s.noChanges
        ? `Reviewed with no changes · ${fmtAgo(s.returnedAtISO ?? s.sentAtISO)}`
        : `Changes added ${fmtAgo(s.appliedAtISO ?? s.returnedAtISO ?? s.sentAtISO)}`;
    }
    const group = s.groupId ? groups.find(g => g.group.id === s.groupId)?.group.name ?? "a group" : undefined;
    const to = !s.groupId && s.recipientId ? trainers.find(tr => tr.id === s.recipientId)?.name : undefined;
    // A trainer took it off their list without a review: who declined it
    // (user decision, 2026-12-24, as their Remove became Decline).
    if (stage === "removed") {
      const when = fmtAgo(s.removedUnreviewedAtISO ?? s.sentAtISO);
      if (group) return `${group} declined it · ${when}`;
      return to ? `${firstName(to)} declined it · ${when}` : `Declined · ${when}`;
    }
    const when = fmtAgo(s.sentAtISO);
    if (group) return `Sent to ${group} ${when}`;
    return to ? `Sent to ${firstName(to)} ${when}` : `Sent ${when}`;
  }, [groups, trainers]);

  // Worded to match the button that opens it ("Remove"), and saying plainly
  // that your own copy is safe, since that's the worry a red button raises.
  // One not reviewed is already off the trainer's list: this clears it here.
  // Every page's (utils/reviewRemoval.ts confirmTakeBack): it said "your
  // trainer" for a group's too. A failure is said there, and it stays: it
  // used to leave the list whatever happened, while the trainer still had it.
  const handleUnsend = useCallback((entry: SentProgram) => {
    void confirmTakeBack(entry).then(gone => {
      if (gone) setHub(h => h && { ...h, sent: h.sent.filter(s => s.id !== entry.id) });
    });
  }, []);

  const handleRemoveAccepted = useCallback((entry: SentProgram) => {
    askRemoveReturned(entry, key => {
      setHub(h => h && (h.dismissedKeys.includes(key) ? h : { ...h, dismissedKeys: [...h.dismissedKeys, key] }));
    });
  }, []);

  const [sendOpen, setSendOpen] = useState(false);
  const onSent = useCallback((next: SentProgram[]) => setHub(h => h && { ...h, sent: next }), []);

  const nothingYet = loaded && list.length === 0;

  // The search at the top right, by the program's name (components/PageSearch.tsx).
  // It goes back to the page's top as it opens.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const search = usePageSearch(scrollRef);
  const { query } = search;
  const shown = useMemo(() => list.filter(s => nameMatches(s.programName, query)), [list, query]);
  // Something typed that no program's name has.
  const noMatch = !nothingYet && query.trim() !== "" && shown.length === 0;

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
          reach: a plain ScrollView, as its cards open in place
          (components/PageSearch.tsx). */}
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
        {/* Back on the left, the search on the right: sides as wide, so the
            title stays centred. */}
        <View style={styles.header}>
          <View style={{ width: cornerRoom(1) }} />
          <Text style={[styles.screenTitle, { color: t.tp }]} numberOfLines={1}>Sent for Review</Text>
          <View style={{ width: cornerRoom(1) }} />
        </View>

        <PageSearchField search={search} />

        <OfflineBanner />

        {/* Only with someone to send to: with no trainer the Trainer tab's own
            card has the one green action, Connect a Trainer. */}
        {pt ? (
          <GlassButton
            brand
            pill
            grow
            size={PILL_H_SM}
            contentStyle={styles.sendContent}
            // The keyboard first: a search left up would hold the sheet over it.
            onPress={() => { Keyboard.dismiss(); setSendOpen(true); }}
            needsConnection
            accessibilityLabel={`Send a program to ${pt.name} for review`}
          >
            {ink => (
              <>
                <SendIcon size={18} color={ink} />
                <Text style={[styles.sendText, { color: ink }]}>Send a Program for Review</Text>
              </>
            )}
          </GlassButton>
        ) : null}

        {shown.length > 0 ? (
          <ProgramList style={styles.list}>
            {shown.map(s => {
              const stage = reviewStage(s);
              const accepted = stage === "accepted";
              return (
                <ProgramRow
                  key={s.id}
                  open={openRows.has(s.id)}
                  onToggle={() => toggleRow(s.id)}
                  accessibilityLabel={`${s.programName}, ${reviewStatusLabel(s).toLowerCase()}, ${metaOf(s)}`}
                  title={s.programName}
                  meta={metaOf(s)}
                  trailing={<ReviewStatusPill review={s} />}
                >
                  {/* Why it wasn't reviewed, when the trainer said (0053), or,
                      once taken, the comments it came back with (0054), kept
                      to re-read (user decision, 2026-11-06). */}
                  <ReviewNote review={s} />
                  <CycleStrip cycle={s.programSnapshot?.cyclePattern ?? []} />
                  {/* Once the changes are in, View is your own program with
                      them (the new one, when you saved them apart); before,
                      what you sent. */}
                  <RowActions
                    onOpen={async () => router.navigate(
                      accepted
                        ? { pathname: "/programs", params: { focus: await acceptedChangesProgramId(s) } }
                        : { pathname: "/program-view", params: { sentId: s.id } },
                    )}
                    onRemove={() => (accepted ? handleRemoveAccepted(s) : handleUnsend(s))}
                    accessibilityLabel={accepted ? `Open ${s.programName} in your programs` : `View ${s.programName}`}
                    removeLabel={accepted || stage === "removed" ? `Remove ${s.programName} from this list` : `Take ${s.programName} back from your trainer`}
                    removeNeedsConnection={!accepted}
                  />
                </ProgramRow>
              );
            })}
          </ProgramList>
        ) : null}

        {noMatch ? (
          <Text style={[styles.noMatch, { color: t.ts }]}>{`No programs match “${query.trim()}”.`}</Text>
        ) : null}

        {nothingYet ? (
          <NeuCard dark={isDark} radius={20} style={{ marginTop: 24 }}>
            <View style={styles.emptyInner}>
              {/* The Sent for Review tile's orange, so the page is the tile's. */}
              <View style={[styles.emptyIcon, { backgroundColor: `${AWAITING_ORANGE}29` }]}>
                <SendIcon size={24} color={AWAITING_ORANGE} />
              </View>
              <Text style={[styles.emptyTitle, { color: t.tp }]}>Nothing sent yet</Text>
              <Text style={[styles.emptyBody, { color: t.ts }]}>
                {pt
                  ? `Send ${firstName(pt.name)} one of your programs and they can review it and send it back with changes.`
                  : "Connect with a trainer to send them your programs to review."}
              </Text>
            </View>
          </NeuCard>
        ) : null}
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Down with nothing typed, the search shuts too. */}
      <KeyboardDismissButton onPress={search.onKeyboardDown} />

      <SendForReviewSheet
        visible={sendOpen}
        trainer={pt}
        onClose={() => setSendOpen(false)}
        onSent={onSent}
      />
    </FadeScreen>
  );
}

const styles = StyleSheet.create({
  topGradient: { position: "absolute", left: 0, right: 0, zIndex: 5 },
  fill: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", height: BACK_SIZE, marginBottom: 18 },
  screenTitle: { fontFamily: FontFamily.bold, fontSize: 22, textAlign: "center", flex: 1 },
  sendContent: { gap: 10 },
  sendText: { fontFamily: FontFamily.bold, fontSize: 15, letterSpacing: 0.2 },
  list: { marginTop: 24 },
  // The Programs page's words for a search that finds nothing.
  noMatch: { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", marginTop: 32 },
  emptyInner: { padding: 28, alignItems: "center", gap: 10 },
  emptyIcon: { width: 64, height: 64, borderRadius: 20, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyTitle: { fontFamily: FontFamily.bold, fontSize: 17 },
  emptyBody: { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", lineHeight: 18 },
});
