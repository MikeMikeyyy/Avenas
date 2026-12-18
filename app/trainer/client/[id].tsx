// PT-side detail screen for a single client.
// Tabs: Progress | Journal | Programs. Chat is a stub.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, RefreshControl, StyleSheet, Text, TouchableOpacity, View, ScrollView } from "react-native";
import Reanimated, { useSharedValue, useAnimatedStyle, withSpring, interpolate, Extrapolation, type SharedValue } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scrollEndPadding } from "../../../constants/floatingBars";
import { useFloatingBarsReach } from "../../../hooks/useFloatingBars";
import { Ionicons } from "@expo/vector-icons";

import NeuCard from "../../../components/NeuCard";
import GlassButton from "../../../components/GlassButton";
import OfflineBanner from "../../../components/OfflineBanner";
import { alertOffline, useOffline } from "../../../contexts/ConnectivityContext";
import ProgressView from "../../../components/progress/ProgressView";
import ClientJournalView from "../../../components/journal/ClientJournalView";
import ProgramPickerSheet from "../../../components/trainer/ProgramPickerSheet";
import SimpleSheet from "../../../components/trainer/SimpleSheet";
import { StatusPill } from "../../../components/trainer/ProgramRow";
import { shareStatus } from "../../../utils/trainerLists";
import FavouriteStar, { useFavouriteGold } from "../../../components/FavouriteStar";
import MutedBell from "../../../components/MutedBell";
import { loadFavouriteMemberIds, toggleFavouriteMember } from "../../../utils/groupStore";
import { useAuth } from "../../../contexts/AuthContext";
import { useReadMarks } from "../../../hooks/useReadMarks";
import { lastInAt, personMark, unreadNow } from "../../../utils/readMarks";
import { useNotificationMutes } from "../../../hooks/useNotificationMutes";
import { setMuted } from "../../../utils/notificationMutes";
import { isCloudContactId } from "../../../lib/chat";
import { ReportReasonList } from "../../../components/trainer/ReportReasonSheet";
import { useSheetStep } from "../../../components/SheetSteps";
import ChatIcon from "../../../components/icons/ChatIcon";
import SendIcon from "../../../components/icons/SendIcon";
import UserRoundMinusIcon from "../../../components/icons/UserRoundMinusIcon";
import UserRoundPlusIcon from "../../../components/icons/UserRoundPlusIcon";
import { loadConnectionRoles, setConnectionRole, type ConnectionRole } from "../../../lib/connectionRoles";
import FlagIcon from "../../../components/icons/FlagIcon";
import TrashIcon from "../../../components/TrashIcon";
import SheetPill from "../../../components/SheetPill";
import JournalProgramsBlock from "../../../components/journal/JournalProgramsBlock";
import { APP_DARK, APP_LIGHT, BUBBLE_LIGHT, FontFamily, ACCT, DANGER_BRIGHT, ON_FILL } from "../../../constants/theme";
import { PILL_SHADOW, PILL_H } from "../../../constants/buttons";
import { useTheme } from "../../../contexts/ThemeContext";
import { useAccountType } from "../../../contexts/AccountTypeContext";
import { UnitLens, useUnit } from "../../../contexts/UnitContext";
import { unitLabel, unitOf } from "../../../utils/units";
import type { ReportReason } from "../../../constants/chat";
import {
  appendSharedPrograms,
  loadClientData,
  loadClients,
  loadSharedPrograms,
  makeInitials,
  removeSharedProgram,
  type Client,
  type ClientData,
  type SharedProgram,
} from "../../../utils/trainerStore";
import { getMyConnections } from "../../../lib/connections";
import Avatar from "../../../components/Avatar";
import UnreadBadge from "../../../components/UnreadBadge";
import { loadThread, loadReads, countUnreadInThread } from "../../../utils/chatStore";
import { loadHiddenMessageIds, blockContact, unaddContact, reportUser } from "../../../utils/moderation";
import { getJSON } from "../../../utils/storage";
import { fmtAgo } from "../../../utils/dates";
import { allProgressRequest } from "../../../utils/progressSession";
import { removeShareConfirm } from "../../../utils/removeShare";
import { PROGRAMS_KEY, type SavedProgram } from "../../../constants/programs";
import { alertMessage } from "../../../utils/errors";
import BackButton, { BACK_TOP, BACK_LEFT, BACK_SIZE } from "../../../components/BackButton";

type Tab = "progress" | "journal" | "programs";

// Hairline separator between adjacent tabs, matching the iOS-style dividers on
// the Progress chart toggles. `gap` is the boundary between tab gap and gap+1;
// it fades out as the white pill (pillX in px) slides onto either side.
function TabDivider({ gap, pillX, segW, color }: {
  gap: number; pillX: SharedValue<number>; segW: number; color: string;
}) {
  const style = useAnimatedStyle(
    () => ({
      opacity: interpolate(
        pillX.value,
        [(gap - 0.15) * segW, gap * segW, (gap + 1) * segW, (gap + 1.15) * segW],
        [1, 0, 0, 1],
        Extrapolation.CLAMP,
      ),
      transform: [{ translateX: (gap + 1) * segW }],
    }),
    [gap, segW],
  );
  return (
    <Reanimated.View pointerEvents="none" style={[styles.tabDividerBox, style]}>
      <View style={[styles.tabDivider, { backgroundColor: color }]} />
    </Reanimated.View>
  );
}

/**
 * How long ago the client's phone last backed up, which is how current
 * everything on this page is. Their app backs up after every change and
 * whenever it leaves the foreground, so a long gap means they haven't opened
 * it, or it can't reach the server. In the words every "ago" uses (fmtAgo):
 * hours for the first day, then days, weeks and months.
 */
function fmtSynced(iso: string): string | null {
  const ago = fmtAgo(iso);
  return ago ? `Synced ${ago}` : null;
}

export default function ClientDetailScreen() {
  const { id, allProgress, allProgressId, allProgressAt } = useLocalSearchParams<{ id: string; allProgress?: string; allProgressId?: string; allProgressAt?: string }>();
  const router = useRouter();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const offline = useOffline();

  const { accountType, loaded: accountLoaded } = useAccountType();
  const { isKg: ownIsKg } = useUnit();
  // Whether I've muted them (0068): kept by the server, so a mute from their
  // chat or a group shows here too. A real account only.
  const { userId } = useAuth();
  const owner = userId ?? "";
  const mutes = useNotificationMutes(owner);
  const canMute = !!id && isCloudContactId(id);
  const clientMuted = canMute && mutes.people.has(id);

  const [client, setClient] = useState<Client | null>(null);
  const [data, setData] = useState<ClientData>({ workoutHistory: [], programs: [], journal: [] });
  /** Unread messages from this person, and when the newest that could count
   *  came: back from the chat, it clears at once (utils/readMarks.ts). */
  const [keptUnread, setKeptUnread] = useState({ count: 0, lastInAtISO: "" });
  const marks = useReadMarks(owner);
  const unreadFromClient = id ? unreadNow(keptUnread.count, keptUnread.lastInAtISO, marks[personMark(id)]) : 0;
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("progress");
  // "See All Progress" on this client's Exercise History: their Progress tab,
  // on that exercise across every program (utils/progressSession.ts). The tab
  // follows each new request while rendering, as React has state follow a
  // prop.
  const show = useMemo(
    () => allProgressRequest({ allProgress, allProgressId, allProgressAt }),
    [allProgress, allProgressId, allProgressAt],
  );
  const [shownAt, setShownAt] = useState<string | null>(null);
  if (show && show.at !== shownAt) {
    setShownAt(show.at);
    setTab("progress");
  }
  const [myPrograms, setMyPrograms] = useState<SavedProgram[]>([]);
  const [shared, setShared] = useState<SharedProgram[]>([]);
  const [shareOpen, setShareOpen] = useState(false);
  const [tabsWidth, setTabsWidth] = useState(0);
  // Client options sheet (Report / Block / Remove — Apple Guideline 1.2, same
  // menu the chat screen offers), and Report's reasons, its next step.
  const [menuOpen, setMenuOpen] = useState(false);
  const { step: menuStep, goTo: goToStep, entering } = useSheetStep<"menu" | "reasons">(menuOpen, "menu");
  /** Starred, from the account-wide favourites list this shares with a group's
   *  roster — star someone here and they're pinned in both. */
  const [isFavourite, setIsFavourite] = useState(false);
  // The gold the star is drawn in, for the label beside it.
  const favouriteGold = useFavouriteGold();
  /** How I file this person (lib/connectionRoles.ts). Only matters for a
   *  trainer account: "client" (coached only) or "both" (also my trainer). */
  const [role, setRole] = useState<ConnectionRole | null>(null);

  const TABS: readonly Tab[] = useMemo(() => ["progress", "journal", "programs"] as const, []);
  const tabIndex = TABS.indexOf(tab);
  const pillX = useSharedValue(0);

  useEffect(() => {
    if (tabsWidth === 0) return;
    const segment = tabsWidth / TABS.length;
    pillX.value = withSpring(tabIndex * segment, { damping: 22, stiffness: 220, mass: 0.7 });
  }, [tabIndex, tabsWidth, TABS.length, pillX]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
  }));

  const selectTab = useCallback((next: Tab) => {
    if (next === tab) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setTab(next);
  }, [tab]);

  /**
   * The whole page in one pass, on arrival and on pull-down. The caller owns
   * the cancel flag, as on the group page: a focus load stops writing state
   * once you've navigated away, while a pull runs to completion.
   */
  const loadAll = useCallback(async (isCancelled: () => boolean) => {
    const [list, d, progs, sharedAll, thread, reads, hidden, favs, roles] = await Promise.all([
      loadClients(),
      id ? loadClientData(id) : Promise.resolve({ workoutHistory: [], programs: [], journal: [] } as ClientData),
      getJSON<SavedProgram[]>(PROGRAMS_KEY, []),
      loadSharedPrograms(),
      id ? loadThread(id) : Promise.resolve([]),
      loadReads(),
      loadHiddenMessageIds(),
      loadFavouriteMemberIds(),
      loadConnectionRoles(),
    ]);
    if (!isCancelled() && id) {
      setIsFavourite(favs.has(id));
      setRole(roles.get(id) ?? null);
    }
    let found: Client | null = list.find(c => c.id === id) ?? null;
    if (!found && id) {
      // Real connected account (not in the local roster) — build a lightweight
      // client from the connection's safe profile (real name + photo). Their
      // training came from their own cloud backup above (loadClientData).
      try {
        const conns = await getMyConnections();
        const conn = conns.find(c => c.status === "accepted" && c.otherId === id);
        if (conn) {
          found = {
            id: conn.otherId,
            name: conn.name || "Client",
            initials: makeInitials(conn.name || "Client"),
            photoUri: conn.photoUri,
            isTrainer: conn.accountType === "pt",
            lastActiveISO: conn.lastActiveAt,
          };
        }
      } catch { /* leave as not-found */ }
    }
    if (isCancelled()) return;
    setClient(found);
    setData(d);
    setMyPrograms(Array.isArray(progs) ? progs : []);
    setShared(sharedAll);
    // Unread count from this person for the chat button badge. Re-runs on
    // focus, so opening the chat (which marks the thread read) clears it.
    const fromThem = thread.filter(m => !hidden.has(m.id));
    setKeptUnread(id
      ? { count: countUnreadInThread(fromThem, reads[id]), lastInAtISO: lastInAt(fromThem) }
      : { count: 0, lastInAtISO: "" });
    setLoaded(true);
  }, [id]);

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    void loadAll(() => cancelled);
    return () => { cancelled = true; };
  }, [loadAll]));

  // Pull down to re-read their training (a session they just finished) and
  // everything else on the page. Every tab's scroller carries it, so it works
  // wherever you are.
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadAll(() => false);
    } finally {
      setRefreshing(false);
    }
  }, [loadAll]);
  const refreshControl = (
    <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ACCT} colors={[ACCT]} />
  );

  // The program the Programs tab leads with, as the client's Journal does.
  const activeClientProgram = useMemo(
    () => data.programs.find(p => p.status === "active") ?? null,
    [data.programs],
  );

  const sharedForClient = useMemo(
    // Everything I've sent them, one they've turned down too (removed without
    // accepting, or deleted their copy since), which reads Rejected in red:
    // it used to vanish from here (user request, 2026-11-06). Not programs a
    // coach sent ME: when that coach is a connected trainer (and thus in the
    // roster) their incoming share would otherwise look like one I sent them.
    () => shared.filter(s => (s.clientId === id || s.clientId === "all") && !s.receivedFromCoachId),
    [shared, id],
  );

  const handleUnshare = useCallback((entry: SharedProgram) => {
    const prompt = removeShareConfirm({
      programName: entry.programName,
      recipients: client?.name ?? "this client",
      total: 1,
      accepted: entry.acceptedAtISO ? 1 : 0,
    });
    Alert.alert(
      prompt.title,
      prompt.body,
      [
        { text: prompt.cancel, style: "cancel" },
        {
          text: prompt.confirm,
          style: "destructive",
          onPress: async () => {
            try {
              await removeSharedProgram(entry.id);
            } catch (e) {
              // It used to drop the card whatever happened, and with no signal
              // it came back on the next load.
              Alert.alert("Couldn't remove it", alertMessage(e, "Check your connection and try again."));
              return;
            }
            setShared(prev => prev.filter(s => s.id !== entry.id));
          },
        },
      ]
    );
  }, [client]);

  const handleShare = useCallback(async (program: SavedProgram) => {
    if (!id) return;
    const entry: SharedProgram = {
      id: `share_${Date.now()}`,
      clientId: id,
      programId: program.id,
      programName: program.name,
      sentAtISO: new Date().toISOString(),
      programSnapshot: program,
    };
    let saved: SharedProgram[];
    try {
      saved = await appendSharedPrograms([entry]);
    } catch (e) {
      Alert.alert("Couldn't send program", alertMessage(e, "Check your connection and try again."));
      return;
    }
    // As saved, never `entry`: its `share_…` id is a local placeholder, and
    // the cloud row has a uuid (appendSharedPrograms hands it back). A card
    // holding the placeholder couldn't be removed — removeSharedProgram took
    // it for a local entry and left the real program in the cloud, where it
    // reappeared on the next load. It was re-read from the server for this.
    setShared(prev => [...saved, ...prev]);
    Alert.alert("Program Sent", `"${program.name}" was sent to ${client?.name ?? "this client"}.`);
  }, [id, client]);

  const openChat = () => {
    if (!client) return;
    router.navigate({ pathname: "/trainer/chat/[id]", params: { id: client.id, name: client.name, initials: client.initials, photo: client.photoUri ?? "" } });
  };

  // Report / Block / Remove — mirrors the chat screen's conversation-options
  // menu so moderation is reachable from the client page too.
  /** Star or unstar this person. Closes the sheet, because the answer is the
   *  list you came from re-ordering itself behind it. */
  const onToggleFavourite = async () => {
    if (!id) return;
    setMenuOpen(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = await toggleFavouriteMember(id);
    setIsFavourite(next.has(id));
  };

  /** Nothing from them (messages, programs, reviews) reaches me while muted. */
  const onToggleMute = async () => {
    if (!canMute || !client) return;
    setMenuOpen(false);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await setMuted(owner, { person: id }, !clientMuted);
    } catch (e) {
      Alert.alert(clientMuted ? `Couldn't unmute ${client.name}` : `Couldn't mute ${client.name}`, alertMessage(e, "Check your connection and try again."));
    }
  };

  const onBlock = () => {
    if (!client) return;
    setMenuOpen(false);
    Alert.alert(
      `Block ${client.name}?`,
      "They'll be removed from your connections and from any group you created, and can no longer message you. You can unblock them later in Settings.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Block", style: "destructive", onPress: async () => {
          const { severed } = await blockContact(client, accountType);
          router.back();
          if (!severed) Alert.alert(`${client.name} is blocked`, "We couldn't reach the server to sever the connection. It will finish when you're back online.");
        } },
      ],
    );
  };

  /** A fellow trainer I coach: also my trainer, or not any more (client ↔
   *  both). The connection is untouched either way. */
  const onToggleAlsoTrainer = async () => {
    if (!client) return;
    setMenuOpen(false);
    const next: ConnectionRole = role === "both" ? "client" : "both";
    try {
      await setConnectionRole(client.id, next);
    } catch (e) {
      Alert.alert("Couldn't save that", alertMessage(e, "Check your connection and try again."));
      return;
    }
    setRole(next);
    Alert.alert(
      next === "both" ? "Added to My Trainers" : "Removed from My Trainers",
      next === "both"
        ? `${client.name} is now in My Trainers as well as your clients.`
        : `${client.name} is no longer listed as your trainer. They're still your client.`,
    );
  };

  const onUnadd = () => {
    if (!client) return;
    setMenuOpen(false);
    // Also my trainer: removing them as a client keeps them as my trainer,
    // and the connection with it.
    if (client.isTrainer && role === "both") {
      Alert.alert(
        `Remove ${client.name} as a client?`,
        "They stay in My Trainers and you stay connected. Programs already shared stay in their library.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Remove", style: "destructive", onPress: async () => {
            try {
              await setConnectionRole(client.id, "trainer");
            } catch (e) {
              Alert.alert("Couldn't remove them", alertMessage(e, "Check your connection and try again."));
              return;
            }
            router.back();
          } },
        ],
      );
      return;
    }
    Alert.alert(
      `Remove ${client.name}?`,
      "This removes your connection. Any programs already shared stay in their library.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: async () => {
          const { severed } = await unaddContact(client.id, accountType);
          if (severed) {
            router.back();
          } else {
            // Unlike block, nothing filters an un-added person out while
            // offline — the connection is genuinely still up, so say so.
            Alert.alert("Couldn't remove connection", "We couldn't reach the server, so the connection wasn't removed. Check your internet and try again.");
          }
        } },
      ],
    );
  };

  const submitReport = async (reason: ReportReason) => {
    setMenuOpen(false);
    if (!client) return;
    await reportUser(client, reason);
    Alert.alert(
      "Report received",
      `Thanks. We review reports within 24 hours. Would you also like to block ${client.name}?`,
      [
        { text: "Not now", style: "cancel" },
        { text: "Block", style: "destructive", onPress: async () => {
          const { severed } = await blockContact(client, accountType);
          router.back();
          if (!severed) Alert.alert(`${client.name} is blocked`, "We couldn't reach the server to sever the connection. It will finish when you're back online.");
        } },
      ],
    );
  };

  if (!loaded || !accountLoaded) {
    return <View style={{ flex: 1, backgroundColor: t.bg }} />;
  }

  // A client page is a trainer's. The only ways here (the hub's client list and
  // a group's "Open client page") are trainer-only already, and the server
  // refuses a gym user's read of anyone's training whatever this screen does.
  // This covers being opened any other way, such as by a link.
  if (accountType !== "pt") {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: "center", alignItems: "center", padding: 32 }}>
        <Text style={{ fontFamily: FontFamily.semibold, fontSize: 16, color: t.tp, textAlign: "center" }}>Only trainers can view client pages</Text>
        <GlassButton brand pill grow style={{ marginTop: 16 }} contentStyle={{ paddingHorizontal: 20 }} onPress={() => router.back()}>
          <Text style={{ color: ON_FILL, fontFamily: FontFamily.bold }}>Back</Text>
        </GlassButton>
      </View>
    );
  }

  const synced = data.backedUpAt ? fmtSynced(data.backedUpAt) : null;
  // Their numbers are shown in the unit THEY log in, so the page reads the way
  // it does on their phone. Said under their name so a kg trainer knows the
  // numbers below are lbs.
  const clientIsKg = data.unit ? data.unit === "kg" : undefined;
  const headerMeta = [synced, data.unit ? `Logs in ${unitLabel(data.unit)}` : null].filter(Boolean).join(" · ");
  const unitsDiffer = !!data.unit && data.unit !== unitOf(ownIsKg);

  if (!client) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg, justifyContent: "center", alignItems: "center", padding: 32 }}>
        <Text style={{ fontFamily: FontFamily.semibold, fontSize: 16, color: t.tp }}>Client not found</Text>
        <GlassButton brand pill grow style={{ marginTop: 16 }} contentStyle={{ paddingHorizontal: 20 }} onPress={() => router.back()}>
          <Text style={{ color: ON_FILL, fontFamily: FontFamily.bold }}>Back</Text>
        </GlassButton>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + BACK_TOP }]}>
        <BackButton inline />

        <View style={styles.headerCenter}>
          <Avatar
            uri={client.photoUri}
            initials={client.initials}
            size={36}
            colorKey={client.id}
            textStyle={styles.avatarText}
          />
          <View style={styles.nameCol}>
            {/* Photo, star, name: the group page header's order. The star
                shares the NAME's row, so it sits level with the name rather
                than centred between it and the Synced line. */}
            <View style={styles.nameRow}>
              {isFavourite && <FavouriteStar size={16} />}
              <Text style={[styles.name, { color: t.tp }]} numberOfLines={1}>{client.name}</Text>
              {clientMuted && <MutedBell size={16} />}
            </View>
            {!!headerMeta && (
              <Text style={[styles.synced, { color: t.ts }]} numberOfLines={1}>{headerMeta}</Text>
            )}
          </View>
        </View>

        <GlassButton onPress={() => setMenuOpen(true)} size={BACK_SIZE} accessibilityLabel="Client options">
          <Ionicons name="ellipsis-horizontal" size={20} color={t.tp} />
        </GlassButton>

        <GlassButton
          onPress={openChat}
          size={BACK_SIZE}
          solidStyle={PILL_SHADOW}
          badge={<UnreadBadge count={unreadFromClient} style={styles.msgBadge} />}
          accessibilityLabel="Chat with client"
        >
          <ChatIcon size={18} color={t.tp} />
        </GlassButton>
      </View>

      {/* Tab segmented control — animated sliding pill, white in both themes
          with dark words on it, like the Progress charts' switches and the
          Settings unit toggle (user request, 2026-10-23: the green didn't sit
          well; not glass). */}
      <View style={styles.tabsWrap}>
        <View
          style={[styles.tabs, { backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)" }]}
          onLayout={e => setTabsWidth(e.nativeEvent.layout.width - styles.tabs.padding * 2)}
        >
          {tabsWidth > 0 && TABS.slice(1).map((_, g) => (
            <TabDivider
              key={g}
              gap={g}
              pillX={pillX}
              segW={tabsWidth / TABS.length}
              color={isDark ? "rgba(255,255,255,0.22)" : "rgba(60,60,67,0.29)"}
            />
          ))}
          {tabsWidth > 0 && (
            <Reanimated.View
              pointerEvents="none"
              style={[
                styles.tabPill,
                { width: tabsWidth / TABS.length, backgroundColor: BUBBLE_LIGHT, shadowOpacity: isDark ? 0.3 : 0.12 },
                pillStyle,
              ]}
            />
          )}
          {TABS.map(k => {
            const active = tab === k;
            return (
              <TouchableOpacity
                key={k}
                style={styles.tab}
                onPress={() => selectTab(k)}
                activeOpacity={0.8}
              >
                <Text style={[styles.tabText, { color: active ? APP_LIGHT.tp : t.tp }]}>
                  {k === "progress" ? "Progress" : k === "journal" ? "Journal" : "Programs"}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Tab content, in the client's unit */}
      <UnitLens isKg={clientIsKg}>
      <View style={{ flex: 1 }}>
        {tab === "progress" && (
          <ProgressView
            history={data.workoutHistory}
            programs={data.programs}
            customExercises={data.customExercises}
            loaded
            title=""
            asScreen={false}
            withTopInset={false}
            bottomPadding={insets.bottom + 140}
            refreshControl={refreshControl}
            clientId={client.id}
            show={show}
          />
        )}
        {tab === "journal" && (
          <ClientJournalView
            clientName={client.name}
            entries={data.journal}
            workoutHistory={data.workoutHistory}
            programs={data.programs}
            bottomPadding={insets.bottom + 140}
            // The user's own workout screen, read-only and reading this
            // client's copy (see workout-detail's `clientId`).
            onOpenWorkout={workoutId => router.navigate({ pathname: "/workout-detail", params: { id: workoutId, clientId: client.id } })}
            // setTab, not selectTab: the card already gave its own haptic.
            onOpenPrograms={() => setTab("programs")}
            refreshControl={refreshControl}
          />
        )}
        {tab === "programs" && (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 34, paddingBottom: scrollEndPadding(insets.bottom + 140, barsReach) }}
            refreshControl={refreshControl}
          >
            <OfflineBanner />
            <GlassButton brand pill grow size={PILL_H} style={{ marginBottom: 16 }} contentStyle={styles.shareContent} onPress={() => setShareOpen(true)} needsConnection>
              {ink => (
                <>
                  <SendIcon size={18} color={ink} />
                  <Text style={[styles.shareBtnText, { color: ink }]}>Share a Program</Text>
                </>
              )}
            </GlassButton>

            {/* The client's programs exactly as their own Journal shows them:
                the active one as a card, the rest behind All Programs, and each
                opening its week-by-week page. Both read the copy this page
                loaded (`clientId`) and open sessions read-only. */}
            <JournalProgramsBlock
              activeProgram={activeClientProgram}
              isDark={isDark}
              onOpenProgram={programId => router.navigate({ pathname: "/program-history-detail", params: { programId, clientId: client.id } })}
              onOpenAllPrograms={() => router.navigate({ pathname: "/program-history", params: { clientId: client.id } })}
            />
            {data.programs.length === 0 && (
              <NeuCard dark={isDark} radius={16}>
                <Text style={[styles.empty, { color: t.ts }]}>This client has no programs yet.</Text>
              </NeuCard>
            )}

            <Text style={[styles.sectionHeading, { color: t.tp }]}>Shared with {client.name.split(" ")[0]}</Text>
            {sharedForClient.length === 0 ? (
              <NeuCard dark={isDark} radius={16}>
                <Text style={[styles.empty, { color: t.ts }]}>No programs shared yet.</Text>
              </NeuCard>
            ) : (
              sharedForClient.map(s => {
                const status = shareStatus(s);
                return (
                  <NeuCard key={s.id} dark={isDark} radius={16} style={{ marginBottom: 10 }}>
                    <View style={styles.itemRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.itemName, { color: t.tp }]}>{s.programName}</Text>
                        <Text style={[styles.itemMeta, { color: t.ts }]}>
                          {s.clientId === "all" ? "Broadcast" : "Direct"} · Sent {fmtAgo(s.sentAtISO)}
                        </Text>
                      </View>
                      {/* Where it stands, as on the Programs page's sent list. */}
                      <StatusPill
                        label={status === "accepted" ? "Accepted" : status === "rejected" ? "Rejected" : "Pending"}
                        done={status === "accepted"}
                        alert={status === "rejected"}
                      />
                      <TouchableOpacity
                        // Taking it back needs the server: dimmed offline, and says why.
                        onPress={offline ? alertOffline : () => handleUnshare(s)}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        activeOpacity={0.7}
                        accessibilityLabel="Remove program"
                        accessibilityRole="button"
                        accessibilityHint={offline ? "Needs a connection" : undefined}
                        style={offline ? styles.offlineDim : undefined}
                      >
                        <TrashIcon size={18} color={DANGER_BRIGHT} />
                      </TouchableOpacity>
                    </View>
                  </NeuCard>
                );
              })
            )}
          </ScrollView>
        )}
      </View>
      </UnitLens>

      <ProgramPickerSheet
        visible={shareOpen}
        title={`Share with ${client.name}`}
        subtitle={unitsDiffer && data.unit
          ? `Pick one of your programs to send. ${client.name.split(" ")[0]} logs in ${unitLabel(data.unit)}, and will see your weights in the unit you entered them in (${unitLabel(unitOf(ownIsKg))}).`
          : "Pick one of your programs to send."}
        programs={myPrograms}
        onPick={handleShare}
        onClose={() => setShareOpen(false)}
      />

      {/* Client options — favourite first, then Report / Block / Remove (the
          same moderation trio as the chat screen). Starring is the everyday one
          and the only one that isn't destructive, so it leads. */}
      <SimpleSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        stepKey={menuStep}
        onStepBack={menuStep === "reasons" ? () => goToStep("menu") : undefined}
      >
        {close => (
          <Reanimated.View key={menuStep} entering={entering}>
            {menuStep === "reasons" ? (
              <ReportReasonList title={`Report ${client.name}`} onSubmit={submitReport} onCancel={close} />
            ) : (
              <>
                <Text style={[styles.menuName, { color: t.tp }]} numberOfLines={1}>{client.name}</Text>
                <View style={styles.menu}>
                  <SheetPill
                    label={isFavourite ? "Remove from favourites" : "Add to favourites"}
                    tint={isFavourite ? favouriteGold : undefined}
                    icon={() => <FavouriteStar size={20} filled={isFavourite} inactiveColor={t.tp} />}
                    onPress={onToggleFavourite}
                    accessibilityState={{ selected: isFavourite }}
                  />
                  {canMute && (
                    <SheetPill
                      label={clientMuted ? "Unmute notifications" : "Mute notifications"}
                      icon={c => <Ionicons name={clientMuted ? "notifications-outline" : "notifications-off-outline"} size={18} color={c} />}
                      onPress={() => { void onToggleMute(); }}
                      accessibilityState={{ selected: clientMuted }}
                      needsConnection
                    />
                  )}
                  {/* A fellow trainer I coach can be my trainer too (lib/connectionRoles.ts). */}
                  {client.isTrainer && (
                    <SheetPill
                      label={role === "both" ? "Remove as my trainer" : "Add as my trainer"}
                      icon={c => role === "both"
                        ? <UserRoundMinusIcon size={18} color={c} />
                        : <UserRoundPlusIcon size={18} color={c} />}
                      onPress={onToggleAlsoTrainer}
                    />
                  )}
                  <SheetPill label="Report" icon={c => <FlagIcon size={18} color={c} />} onPress={() => goToStep("reasons")} />
                  <SheetPill label="Block" variant="danger" icon={c => <Ionicons name="ban-outline" size={18} color={c} />} onPress={onBlock} />
                  <SheetPill
                    label={client.isTrainer && role === "both" ? "Remove as client" : "Remove connection"}
                    icon={c => <UserRoundMinusIcon size={18} color={c} />}
                    onPress={onUnadd}
                  />
                </View>
              </>
            )}
          </Reanimated.View>
        )}
      </SimpleSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  /** BounceButton's offline fade, for the plain touchable bin. */
  offlineDim:    { opacity: 0.4 },
  header:        { flexDirection: "row", alignItems: "center", paddingHorizontal: BACK_LEFT, paddingBottom: 10, gap: 12 },
  headerCenter:  { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  msgBadge:      { position: "absolute", top: -5, right: -5 },
  avatar:        { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  avatarText:    { fontFamily: FontFamily.bold, fontSize: 13 },
  nameCol:       { flex: 1 },
  // 10 between star and name, the group header's spacing.
  nameRow:       { flexDirection: "row", alignItems: "center", gap: 10 },
  name:          { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 18 },
  synced:        { fontFamily: FontFamily.regular, fontSize: 12, marginTop: 1 },
  tabsWrap:      { paddingHorizontal: 20, paddingBottom: 8 },
  tabs:          { flexDirection: "row", borderRadius: 999, padding: 4, position: "relative", overflow: "hidden" },
  tab:           { flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: "center", justifyContent: "center", zIndex: 1 },
  tabText:       { fontFamily: FontFamily.semibold, fontSize: 13 },
  // A soft neutral lift under the white pill (the strength is set inline: more
  // in dark mode, where a drop shadow barely shows).
  tabPill:       { position: "absolute", top: 4, bottom: 4, left: 4, borderRadius: 999, ...PILL_SHADOW, shadowOffset: { width: 0, height: 2 } },
  // Hairline tab separator, positioned on a boundary via translateX and
  // rendered under the green pill so it covers any it slides over. Its box has
  // the pill's own insets (top/bottom 4) and centres the line in them, so it
  // shares the pill's and the labels' middle. It was `top: "50%"` + a negative
  // margin, but an absolute child's percentage resolves against the track's
  // height LESS its padding while the offset starts at the padding edge, which
  // left every line 4pt above centre.
  tabDividerBox: { position: "absolute", top: 4, bottom: 4, left: 4 - 0.5, width: 1, justifyContent: "center" },
  tabDivider:    { width: 1, height: 16, borderRadius: 0.5 },
  section:       { fontFamily: FontFamily.semibold, fontSize: 13, letterSpacing: 1.2, textTransform: "uppercase", marginTop: 16, marginBottom: 12 },
  sectionHeading:{ fontFamily: FontFamily.bold, fontSize: 18, marginTop: 24, marginBottom: 12 },
  empty:         { fontFamily: FontFamily.regular, fontSize: 13, padding: 18, textAlign: "center" },
  itemRow:       { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  itemName:      { fontFamily: FontFamily.semibold, fontSize: 14 },
  itemMeta:      { fontFamily: FontFamily.regular, fontSize: 12, marginTop: 2 },
  shareContent:  { gap: 10 },
  shareBtnText:  { fontFamily: FontFamily.bold, fontSize: 15 },
  // Options sheet — mirrors the chat screen's menu styles.
  menuName:      { fontFamily: FontFamily.bold, fontSize: 18, textAlign: "center", paddingHorizontal: 24, paddingBottom: 6 },
  menu:          { paddingHorizontal: 20, paddingTop: 10, gap: 12 },
});
