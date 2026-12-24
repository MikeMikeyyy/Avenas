import { useState, useCallback, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Keyboard,
  type TextInputInstance,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ABOVE_KEYBOARD_TOOLS, scrollEndPadding } from "../constants/floatingBars";
import { useFloatingBarsReach } from "../hooks/useFloatingBars";
import { useRouter, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import NeuCard from "../components/NeuCard";
import BounceButton from "../components/BounceButton";
import GlassButton from "../components/GlassButton";
import FadeScreen from "../components/FadeScreen";
import AuroraBackdrop from "../components/AuroraBackdrop";
import KeyboardDismissButton from "../components/KeyboardDismissButton";
import SearchField from "../components/SearchField";
import ActiveBadge, { STATUS_BADGE_H } from "../components/ActiveBadge";
import { Image } from "expo-image";
import { PROGRAM_DONE_ICON } from "../constants/icons";
import { APP_LIGHT, APP_DARK, FontFamily, ACCT, PAUSED_ORANGE } from "../constants/theme";
import {
  PROGRAMS_KEY,
  getCurrentWeek,
  type SavedProgram,
} from "../constants/programs";
import { useTheme } from "../contexts/ThemeContext";
import { loadCachedClientData } from "../utils/trainerStore";
import { parseStoredDate, todayYMD } from "../utils/dates";
import { runStartDate, runStartYMD } from "../utils/programHolds";
import { startsLabel, startsLater } from "../utils/programStart";
import BackButton, { BACK_LEFT, BACK_TOP, BACK_SIZE } from "../components/BackButton";


function statusLabel(status: SavedProgram["status"]): string {
  if (status === "active") return "Active";
  if (status === "completed") return "Completed";
  if (status === "paused") return "Paused";
  return "Not Started";
}

/** A status badge's colour; one not started yet takes the page's quiet grey. */
function statusColor(status: SavedProgram["status"], quiet: string): string {
  if (status === "active" || status === "completed") return ACCT;
  if (status === "paused") return PAUSED_ORANGE;
  return quiet;
}

const TP  = APP_LIGHT.tp;
const TS  = APP_LIGHT.ts;

export default function ProgramHistoryScreen() {
  const router = useRouter();
  // `clientId` makes it a TRAINER reading a client's programs, from the client
  // page's Journal tab: the copy that page loaded, each card opening that
  // program's page for the same client.
  const { clientId } = useLocalSearchParams<{ clientId?: string }>();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();

  const [programs, setPrograms] = useState<SavedProgram[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  useFocusEffect(
    useCallback(() => {
      if (clientId) {
        loadCachedClientData(clientId)
          .then(d => setPrograms(Array.isArray(d.programs) ? d.programs : []))
          .catch(() => {});
        return;
      }
      AsyncStorage.getItem(PROGRAMS_KEY)
        .then(raw => { if (raw) setPrograms(JSON.parse(raw)); })
        .catch(() => {});
    }, [clientId])
  );

  const searchInputRef = useRef<TextInputInstance>(null);
  // Closing clears the query AND drops the keyboard together, so the X never
  // leaves one of the two behind, and reopening shows no stale filter. The
  // keyboard's down button does the same while you're typing a search.
  const closeSearch = useCallback(() => {
    setQuery("");
    Keyboard.dismiss();
    setSearchOpen(false);
  }, []);
  // The light haptic is the button's (GlassButton).
  const toggleSearch = useCallback(() => {
    if (searchOpen) closeSearch();
    else setSearchOpen(true);
  }, [searchOpen, closeSearch]);
  // Asked before anything is dismissed: once the keyboard drops, nothing is
  // focused any more.
  const onKeyboardDown = useCallback(() => {
    if (searchInputRef.current?.isFocused()) closeSearch();
    else Keyboard.dismiss();
  }, [closeSearch]);

  const sorted = useMemo(() => {
    // Creation order comes from the array's position, not the id or startDate:
    // ids become uuids after a cloud round-trip, and several programs made the
    // same day share a startDate. Local writes append, and the cloud pull is
    // ordered by created_at, so a higher index means newer.
    //
    // Except a client's copy (a trainer reading it): every backup rewrites all
    // of a client's programs in one statement, so the order they arrive in
    // means nothing. There the start date is the best "newest" there is.
    const startMs = (p: SavedProgram) => parseStoredDate(runStartDate(p))?.getTime() ?? -Infinity;
    const ranked = clientId
      ? [...programs].sort((a, b) => startMs(a) - startMs(b))
      : programs;
    const byRecency = ranked.map((p, createdRank) => ({ p, createdRank }));

    const q = query.trim().toLowerCase();
    const matched = q
      ? byRecency.filter(({ p }) => p.name.toLowerCase().includes(q))
      : byRecency;

    return matched
      .sort((a, b) => {
        // The active program stays pinned, searching or not.
        if (a.p.status === "active") return -1;
        if (b.p.status === "active") return 1;
        return b.createdRank - a.createdRank; // newest created first
      })
      .map(({ p }) => p);
  }, [programs, query, clientId]);

  const hasQuery = query.trim().length > 0;

  return (
    <FadeScreen style={{ backgroundColor: t.bg }}>
      {/* Blush glow — carries the Journal flow's tint into this history list */}
      <AuroraBackdrop dark={isDark} tint="blush" />
      {/* Top gradient blur */}
      <View pointerEvents="none" style={[styles.topGradient, { top: 0, height: insets.top + 10 }]}>
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <LinearGradient
              colors={["black", "rgba(0,0,0,0.8)", "rgba(0,0,0,0.6)", "rgba(0,0,0,0.4)", "rgba(0,0,0,0.2)", "transparent"]}
              locations={[0, 0.45, 0.65, 0.8, 0.9, 1]}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>

      {/* Back button */}
      <BackButton />

      {/* Search toggle — mirrors the trainer hub's search affordance */}
      <GlassButton
        onPress={toggleSearch}
        size={BACK_SIZE}
        style={[styles.searchFloat, { top: insets.top + BACK_TOP }]}
        accessibilityLabel={searchOpen ? "Close search" : "Search programs"}
      >
        <Ionicons name={searchOpen ? "close" : "search"} size={searchOpen ? 22 : 19} color={t.tp} />
      </GlassButton>

      {/* Searching, the keyboard's height goes under the page, so every
          program scrolls clear of it (user request, 2026-10-30). */}
      <KeyboardAwareScrollView
        bottomOffset={ABOVE_KEYBOARD_TOOLS}
        showsVerticalScrollIndicator={false}
        // The keyboard would otherwise eat the first tap on the clear button and
        // on any program card while the search field is focused.
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 40, barsReach) }]}
      >
        {/* Page header */}
        <View style={styles.header}>
          <View style={{ width: 66 }} />
          <Text style={[styles.screenTitle, { color: t.tp }]}>PROGRAMS</Text>
          <View style={{ width: 66 }} />
        </View>

        {searchOpen && (
          <SearchField
            inputRef={searchInputRef}
            value={query}
            onChangeText={setQuery}
            placeholder="Search program names"
            autoFocus
            style={styles.searchBox}
          />
        )}

        {/* Empty state — distinguishes "no programs" from "nothing matched" */}
        {sorted.length === 0 && (
          hasQuery ? (
            <NeuCard dark={isDark} style={styles.emptyCard}>
              <View style={styles.emptyInner}>
                <Text style={[styles.emptyTitle, { color: t.tp }]}>No matches</Text>
                <Text style={[styles.emptyBody, { color: t.ts }]}>
                  {`Nothing matched "${query.trim()}". Try a different name.`}
                </Text>
              </View>
            </NeuCard>
          ) : (
            <NeuCard dark={isDark} style={styles.emptyCard}>
              <View style={styles.emptyInner}>
                <Text style={[styles.emptyTitle, { color: t.tp }]}>No programs yet</Text>
                <Text style={[styles.emptyBody, { color: t.ts }]}>
                  {clientId
                    ? "Programs your client starts will show here."
                    : "Create a program to start tracking workouts here."}
                </Text>
              </View>
            </NeuCard>
          )
        )}

        {/* Program cards */}
        {sorted.map(prog => {
          const week = getCurrentWeek(prog);
          // Set to start later (utils/programStart.ts): when, in place of its week.
          const startsOn = startsLater(prog);
          const sColor = statusColor(prog.status, t.ts);

          return (
            <BounceButton
              key={prog.id}
              style={styles.cardWrap}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                router.navigate({ pathname: "/program-history-detail", params: { programId: prog.id, ...(clientId ? { clientId } : {}) } });
              }}
            >
              <NeuCard dark={isDark} style={styles.card}>
                <View style={styles.cardInner}>
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.cardNameRow}>
                        <Text style={[styles.progName, { color: t.tp, flex: 1 }]}>{prog.name}</Text>
                        {/* The active one wears the pulsing pill the Journal and
                            My Programs give it, so it's the same program in all
                            three places; the rest keep their quiet status tag. */}
                        {prog.status === "active" || prog.status === "paused" ? (
                          <ActiveBadge paused={prog.status === "paused"} />
                        ) : (
                          <View style={[styles.badge, { backgroundColor: isDark ? `${sColor}22` : `${sColor}18` }]}>
                            {/* A finished one's clipboard, as My Programs' badge
                                wears it; a trainer reading a client's sees it too. */}
                            {prog.status === "completed" && (
                              <Image source={PROGRAM_DONE_ICON} style={styles.badgeDoneIcon} contentFit="contain" />
                            )}
                            <Text style={[styles.badgeText, { color: sColor }]}>{statusLabel(prog.status)}</Text>
                          </View>
                        )}
                        <Ionicons name="chevron-forward" size={16} color={t.ts} style={{ marginLeft: 6 }} />
                      </View>
                      <Text style={[styles.progSub, { color: t.ts }]}>
                        {startsOn ? startsLabel(startsOn) : `Week ${week} of ${prog.totalWeeks}`}
                      </Text>
                      <View style={{ gap: 4, marginTop: 4 }}>
                        {/* Created, not started, for one never begun; none for a day
                            still to come (one let go before its set start). */}
                        {prog.status === "created" && (runStartYMD(prog) ?? "") > todayYMD() ? null : (
                          <View style={styles.progDatesRow}>
                            <Ionicons name="calendar-outline" size={13} color={t.ts} />
                            <Text style={[styles.progDates, { color: t.ts }]}>
                              {prog.status === "created" ? "Created" : startsOn ? "Starts" : "Started"} {runStartDate(prog)}
                            </Text>
                          </View>
                        )}
                        {prog.status === "completed" && prog.completedDate && (
                          <View style={styles.progDatesRow}>
                            <Ionicons name="flag-outline" size={13} color={ACCT} />
                            <Text style={[styles.progDates, { color: ACCT }]}>Completed {prog.completedDate}</Text>
                          </View>
                        )}
                      </View>
                    </View>
                  </View>
                  <View style={styles.progressRow}>
                    {Array.from({ length: prog.totalWeeks }).map((_, i) => (
                      <View
                        key={i}
                        style={[
                          styles.progressSeg,
                          { backgroundColor: i < week ? ACCT : t.div },
                          i < week && { shadowColor: ACCT, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 0.7, shadowRadius: 4 },
                        ]}
                      />
                    ))}
                  </View>
                </View>
              </NeuCard>
            </BounceButton>
          );
        })}
      </KeyboardAwareScrollView>

      <KeyboardDismissButton onPress={onKeyboardDown} />
    </FadeScreen>
  );
}

const styles = StyleSheet.create({
  topGradient: { position: "absolute", left: 0, right: 0, zIndex: 5 },
  searchFloat: { position: "absolute", right: BACK_LEFT, zIndex: 10 },
  scroll: { paddingHorizontal: 20 },

  header: { flexDirection: "row", alignItems: "center", height: BACK_SIZE, marginBottom: 24 },
  searchBox: { marginBottom: 16 },
  screenTitle: { fontFamily: FontFamily.bold, fontSize: 17, letterSpacing: 1.5, textAlign: "center", flex: 1, color: TP },

  emptyCard: { borderRadius: 24, marginBottom: 20 },
  emptyInner: { padding: 32, alignItems: "center", gap: 12 },
  emptyTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: TP, textAlign: "center" },
  emptyBody: { fontFamily: FontFamily.regular, fontSize: 14, color: TS, textAlign: "center", lineHeight: 20 },

  cardWrap: { marginBottom: 12 },
  card: { borderRadius: 20 },
  cardInner: { padding: 18, gap: 12 },
  cardTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  cardNameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  progName: { fontFamily: FontFamily.bold, fontSize: 16, color: TP },
  progSub: { fontFamily: FontFamily.regular, fontSize: 13, color: TS, marginTop: 2 },
  progDatesRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  progDates: { fontFamily: FontFamily.regular, fontSize: 13, color: TS },

  // ActiveBadge's height, so a card stays one size whatever its status.
  badge: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 8, paddingHorizontal: 9, height: STATUS_BADGE_H },
  badgeText: { fontFamily: FontFamily.semibold, fontSize: 12 },
  // My Programs' Completed badge's clipboard, at its size.
  badgeDoneIcon: { width: 14, height: 14 },

  progressRow: { flexDirection: "row", gap: 4 },
  progressSeg: { flex: 1, height: 6, borderRadius: 3 },
});
