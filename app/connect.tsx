// Connect screen — the entry point for linking two real accounts.
//   • My Code: a QR + short text code other people scan/enter to connect with you.
//   • Add: scan someone's QR (expo-camera) or type their code → sends a request.
//   • Requests: incoming requests to accept/decline + your outgoing pending ones.
//   • People: a search field (SearchField, the faded one) over the requests,
//     pending and connected lists, finding anyone in them by name.
//
// Connecting is a request → accept handshake (lib/connections.ts → migration 0006
// RPCs). Once accepted, both sides see each other's real name + photo in the
// trainer hub, and a connected TRAINER can read the other side's training
// (migration 0032, the client page's Progress / Journal / Programs tabs).

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, Share, View, Text, StyleSheet } from "react-native";
import { TouchableOpacity, TextInput } from "../components/Touchables";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFloatingBarsReach } from "../hooks/useFloatingBars";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import * as Clipboard from "expo-clipboard";
import QRCode from "react-native-qrcode-svg";
import Reanimated from "react-native-reanimated";

import { useTheme } from "../contexts/ThemeContext";
import { useAccountType } from "../contexts/AccountTypeContext";
import { initialsFromName } from "../contexts/UserProfileContext";
import NeuCard from "../components/NeuCard";
import GlassButton from "../components/GlassButton";
import Avatar from "../components/Avatar";
import Scanner from "../components/connect/Scanner";
import SimpleSheet from "../components/trainer/SimpleSheet";
import { ReportReasonList } from "../components/trainer/ReportReasonSheet";
import { useSheetStep } from "../components/SheetSteps";
import KeyboardDismissButton from "../components/KeyboardDismissButton";
import SearchField from "../components/SearchField";
import { ABOVE_KEYBOARD_TOOLS, scrollEndPadding } from "../constants/floatingBars";
import SheetPill from "../components/SheetPill";
import UserRoundMinusIcon from "../components/icons/UserRoundMinusIcon";
import FlagIcon from "../components/icons/FlagIcon";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily, ON_FILL } from "../constants/theme";
import { PILL_H, PILL_H_SM, PILL_H_XS } from "../constants/buttons";
import { blockContact, reportPerson, loadBlockedIds, unblockUser } from "../utils/moderation";
import { askConnectionRole, promptUndecidedConnectionRoles } from "../utils/connectionRolePrompt";
import { noteConnections } from "../utils/connectionSummary";
import type { ReportReason } from "../constants/chat";
import {
  getMyCode,
  getMyConnections,
  requestConnection,
  respondConnection,
  disconnect,
  type Connection,
  type RequestResult,
} from "../lib/connections";
import { alertMessage } from "../utils/errors";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";

/** Build the deep link encoded in the QR (also works from the system camera). */
const linkForCode = (code: string) => `avenas://connect?code=${code}`;

/** Pull a connect code out of a scanned string (a deep link or a bare code). */
function extractCode(raw: string): string {
  const s = raw.trim();
  const m = /[?&]code=([^&\s]+)/i.exec(s);
  return (m ? decodeURIComponent(m[1]) : s).toUpperCase();
}

export default function ConnectScreen() {
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { accountType } = useAccountType();
  const params = useLocalSearchParams<{ code?: string }>();

  const [myCode, setMyCode] = useState<string | null>(null);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [manual, setManual] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  // The connection whose 3-dot menu is open (null = closed), and Report's
  // reasons, its next step.
  const [menuFor, setMenuFor] = useState<Connection | null>(null);
  const { step: menuStep, goTo: goToStep, entering } = useSheetStep<"menu" | "reasons">(menuFor, "menu");
  // Raw (unfiltered) connections from the last refresh — used to tell which row a
  // connect request just touched, so re-adding a blocked person can be caught.
  const rawConnections = useRef<Connection[]>([]);

  const refresh = useCallback(async () => {
    try {
      const list = await getMyConnections();
      rawConnections.current = list;
      const blocked = await loadBlockedIds();
      // Hide blocked people entirely — their lingering connections and any new
      // requests they send never surface, so we can't be re-connected to them.
      setConnections(list.filter(c => !blocked.has(c.otherId)));
      // Home's Connect card goes once there's someone, before Home is back
      // (utils/connectionSummary.ts).
      void noteConnections(list, blocked);
    } catch {
      /* leave the last good list in place */
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const code = await getMyCode();
        if (!cancelled) setMyCode(code);
      } catch { /* code stays null → show a dash */ }
    })();
    return () => { cancelled = true; };
  }, []);

  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));

  // Pull to refresh: requests and connections made from the other phone show
  // up without leaving the screen. It also retries your code if the first
  // fetch failed (offline on arrival leaves the dash).
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refresh(),
        myCode ? Promise.resolve() : getMyCode().then(setMyCode).catch(() => {}),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [refresh, myCode]);

  const describe = (res: RequestResult): { title: string; body: string } => {
    switch (res) {
      case "connected": return { title: "Connected", body: "You're now connected." };
      case "requested": return { title: "Request sent", body: "They'll see your request and can accept it." };
      case "already":   return { title: "Already connected", body: "You're already connected with this person." };
      case "self":      return { title: "That's your code", body: "You can't connect with yourself." };
      default:          return { title: "No match", body: "No account found for that code. Double-check it and try again." };
    }
  };

  /**
   * Just connected with a fellow TRAINER: ask whether they're my trainer, my
   * client, or both, while the decision is in mind (utils/connectionRolePrompt.ts).
   * The answer is saved on the server and can be changed from their card.
   *
   * Trainer-to-trainer only. A gym user has no clients of their own, and a
   * trainer connecting with a gym user already gets them as a client
   * automatically (utils/roster.ts buckets by account type).
   *
   * Declared above submitCode because that callback lists it as a dependency.
   */
  const offerToCoach = useCallback((c: Connection) => {
    if (accountType !== "pt" || c.accountType !== "pt") return;
    void askConnectionRole(c.otherId, c.name);
  }, [accountType]);

  // A request I sent, accepted while I was elsewhere (its push opens this
  // screen), or one accepted on another phone: ask about any trainer not yet
  // filed. Queued behind anything already being asked, so never twice.
  useFocusEffect(useCallback(() => {
    void promptUndecidedConnectionRoles(accountType);
  }, [accountType]));

  // Itself, for Unblock to try again with: a callback can't name itself.
  const submitAgain = useRef<(rawCode: string) => Promise<void>>(async () => {});
  const submitCode = useCallback(async (rawCode: string) => {
    const code = extractCode(rawCode);
    if (!code || busy) return;
    setBusy(true);
    try {
      const before = rawConnections.current;
      const res = await requestConnection(code);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      // Did this request just (re)connect us to someone we've blocked? Find the
      // connection it created or changed (vs the pre-request snapshot) and, if its
      // account is blocked, undo it and offer to unblock instead of silently linking.
      if (res === "requested" || res === "connected" || res === "already") {
        const after = await getMyConnections();
        rawConnections.current = after;
        const blockedIds = await loadBlockedIds();
        const beforeStatus = new Map(before.map(c => [c.connectionId, c.status]));
        const touched = after.find(c =>
          blockedIds.has(c.otherId) &&
          (!beforeStatus.has(c.connectionId) || beforeStatus.get(c.connectionId) !== c.status),
        );
        if (touched) {
          try { await disconnect(touched.connectionId); } catch { /* still blocked locally */ }
          const who = touched.name || "This person";
          Alert.alert(
            `${who} is blocked`,
            `You blocked ${who}. Unblock them to connect again.`,
            [
              { text: "Cancel", style: "cancel" },
              { text: "Unblock", onPress: async () => {
                try {
                  await unblockUser(touched.otherId);
                } catch (e) {
                  Alert.alert("Couldn't unblock", alertMessage(e, "Check your connection and try again."));
                  return;
                }
                await submitAgain.current(code);
              } },
            ],
          );
          await refresh();
          return;
        }
      }

      const { title, body } = describe(res);
      Alert.alert(title, body);
      if (res === "connected" || res === "requested") setManual("");
      await refresh();

      // "connected" means they had already requested me, so entering their code
      // accepted it outright — the one path here that produces a live connection.
      // ("requested" is still pending; the offer comes when they accept.)
      if (res === "connected") {
        const nowAccepted = rawConnections.current.find(
          c => c.status === "accepted" && before.every(b => b.connectionId !== c.connectionId || b.status !== "accepted"),
        );
        if (nowAccepted) offerToCoach(nowAccepted);
      }
    } catch (e) {
      Alert.alert("Couldn't connect", alertMessage(e, "Please try again."));
    } finally {
      setBusy(false);
    }
  }, [busy, refresh, offerToCoach]);
  useLayoutEffect(() => { submitAgain.current = submitCode; });

  // Opened via a QR deep link → confirm, then send the request (once).
  const deepLinkHandled = useRef(false);
  useEffect(() => {
    const code = typeof params.code === "string" ? params.code : undefined;
    if (!code || deepLinkHandled.current) return;
    deepLinkHandled.current = true;
    Alert.alert("Connect", `Send a connection request to code ${extractCode(code)}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Connect", onPress: () => void submitCode(code) },
    ]);
  }, [params.code, submitCode]);

  const onScanned = (raw: string) => {
    setScannerOpen(false);
    void submitCode(raw);
  };

  const respond = async (c: Connection, accept: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await respondConnection(c.connectionId, accept);
      await refresh();
      if (accept) offerToCoach(c);
    } catch (e) {
      Alert.alert("Something went wrong", alertMessage(e, "Please try again."));
    }
  };

  const cancelOutgoing = (c: Connection) => {
    Alert.alert("Cancel request", `Withdraw your connection request to ${c.name || "this person"}?`, [
      { text: "Keep", style: "cancel" },
      {
        text: "Withdraw", style: "destructive",
        onPress: async () => {
          try { await disconnect(c.connectionId); await refresh(); }
          catch (e) { Alert.alert("Something went wrong", alertMessage(e, "Please try again.")); }
        },
      },
    ]);
  };

  const onCopy = async () => {
    if (!myCode) return;
    await Clipboard.setStringAsync(myCode);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Alert.alert("Copied", "Your connect code is on the clipboard.");
  };

  const onShare = async () => {
    if (!myCode) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await Share.share({ message: `Connect with me on Avenas. Use code ${myCode} or open ${linkForCode(myCode)}` });
  };

  const removeAccepted = (c: Connection) => {
    Alert.alert("Remove Connection", `Remove ${c.name || "this person"} from your connections?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove", style: "destructive",
        onPress: async () => {
          try { await disconnect(c.connectionId); await refresh(); }
          catch (e) { Alert.alert("Something went wrong", alertMessage(e, "Please try again.")); }
        },
      },
    ]);
  };

  // Moderation menu (Report / Block / Remove) for an accepted connection — the
  // same actions as the chat thread's 3-dot menu.
  const contactOf = (c: Connection) => ({ id: c.otherId, name: c.name || "User", initials: renderInitials(c.name) });

  const onBlockConn = () => {
    const c = menuFor;
    setMenuFor(null);
    if (!c) return;
    const who = c.name || "this person";
    Alert.alert(
      `Block ${who}?`,
      "They'll be removed from your connections and from any group you created, and can no longer connect with you. You can unblock them later in Settings.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Block", style: "destructive", onPress: async () => {
          const { severed } = await blockContact(contactOf(c), accountType);
          await refresh();
          if (!severed) Alert.alert(`${c.name || "This person"} is blocked`, "We couldn't reach the server to sever the connection. It will finish when you're back online.");
        } },
      ],
    );
  };

  const onRemoveConn = () => {
    const c = menuFor;
    setMenuFor(null);
    if (c) removeAccepted(c);
  };

  const submitConnReport = async (reason: ReportReason) => {
    const c = menuFor;
    setMenuFor(null);
    if (!c) return;
    // reportPerson, not reportUser: an "inappropriate name or photo" report has
    // to snapshot what's on screen right now, because the account can change
    // both the moment they're reported.
    await reportPerson({ id: c.otherId, name: c.name || "User", photoUri: c.photoUri }, reason);
    const who = c.name || "this person";
    Alert.alert(
      "Report received",
      `Thanks, we review reports within 24 hours. Would you also like to block ${who}?`,
      [
        { text: "Not now", style: "cancel" },
        { text: "Block", style: "destructive", onPress: async () => {
          const { severed } = await blockContact(contactOf(c), accountType);
          await refresh();
          if (!severed) Alert.alert(`${who} is blocked`, "We couldn't reach the server to sever the connection. It will finish when you're back online.");
        } },
      ],
    );
  };

  const q = search.trim().toLowerCase();
  const found = q ? connections.filter(c => (c.name || "").toLowerCase().includes(q)) : connections;
  const incoming = found.filter(c => c.status === "pending" && c.direction === "incoming");
  const outgoing = found.filter(c => c.status === "pending" && c.direction === "outgoing");
  const accepted = found.filter(c => c.status === "accepted");

  const renderInitials = (name: string) => initialsFromName(name) || "?";

  if (scannerOpen) {
    return <Scanner onScanned={onScanned} onClose={() => setScannerOpen(false)} />;
  }

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <BackButton />

      <KeyboardAwareScrollView
        bottomOffset={ABOVE_KEYBOARD_TOOLS}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 32, barsReach) }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ACCT} colors={[ACCT]} />}
      >
        <View style={styles.header}>
          <View style={{ width: 40 }} />
          <Text style={[styles.title, { color: t.tp }]}>Connect</Text>
          <View style={{ width: 40 }} />
        </View>
        <Text style={[styles.subtitle, { color: t.ts }]}>
          Share your code or scan someone else's to connect. They confirm the request before you're linked.
        </Text>

        {/* My code */}
        <Text style={[styles.label, { color: t.ts }]}>YOUR CODE</Text>
        <NeuCard dark={isDark} radius={20} style={styles.card}>
          <View style={styles.codeInner}>
            <View style={styles.qrWrap}>
              {myCode
                ? <QRCode value={linkForCode(myCode)} size={168} color={isDark ? "#0b0f14" : "#0b0f14"} backgroundColor="#ffffff" />
                : <ActivityIndicator color={ACCT} />}
            </View>
            <Text style={[styles.codeText, { color: t.tp }]}>{myCode ?? "—"}</Text>
            <View style={styles.codeActions}>
              {/* Clear glass (user request, 2026-12-23; they were the card's
                  pale cardButton ones). */}
              <GlassButton clear pill size={PILL_H_XS} style={{ flex: 1 }} contentStyle={styles.smallBtn} onPress={onCopy} accessibilityLabel="Copy code">
                <Ionicons name="copy-outline" size={16} color={t.tp} />
                <Text style={[styles.smallBtnText, { color: t.tp }]}>Copy</Text>
              </GlassButton>
              <GlassButton clear pill size={PILL_H_XS} style={{ flex: 1 }} contentStyle={styles.smallBtn} onPress={onShare} accessibilityLabel="Share code">
                <Ionicons name="share-outline" size={16} color={t.tp} />
                <Text style={[styles.smallBtnText, { color: t.tp }]}>Share</Text>
              </GlassButton>
            </View>
          </View>
        </NeuCard>

        {/* Add a connection */}
        <Text style={[styles.label, { color: t.ts }]}>ADD A CONNECTION</Text>
        <GlassButton brand pill grow size={PILL_H} onPress={() => setScannerOpen(true)} contentStyle={styles.scanContent} accessibilityLabel="Scan a QR code">
          <Ionicons name="qr-code-outline" size={20} color={ON_FILL} />
          <Text style={styles.scanText}>Scan QR Code</Text>
        </GlassButton>

        <View style={styles.manualRow}>
          {/* A raised card, so it reads as the place to type and not as the
              faint search under PEOPLE (user, 2026-12-23: the field look was
              too alike and too pale), in a capsule the Connect pill's height,
              so the row is two pills (a 14-corner box, taller than the pill,
              read as off beside the app's round shapes). */}
          <NeuCard dark={isDark} radius={PILL_H_SM / 2} style={styles.manualField}>
            <TextInput
              style={[styles.input, { color: t.tp }]}
              placeholder="Enter a code"
              placeholderTextColor={t.ts}
              value={manual}
              onChangeText={(v) => setManual(v.toUpperCase())}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={() => void submitCode(manual)}
            />
          </NeuCard>
          <GlassButton
            brand
            pill
            grow
            size={PILL_H_SM}
            onPress={() => void submitCode(manual)}
            disabled={busy || !manual.trim()}
            contentStyle={styles.connectContent}
            accessibilityLabel="Send connection request"
          >
            {ink => (busy ? <ActivityIndicator color={ink} /> : <Text style={[styles.connectBtnText, { color: ink }]}>Connect</Text>)}
          </GlassButton>
        </View>

        {/* Search the people below, once there's anyone (Messages' field). Under
            its own label, so it doesn't read as a second code field. */}
        {connections.length > 0 && (
          <>
            <Text style={[styles.label, { color: t.ts }]}>PEOPLE</Text>
            <SearchField value={search} onChangeText={setSearch} placeholder="Search by name" />
          </>
        )}
        {q && found.length === 0 ? (
          <Text style={[styles.noMatch, { color: t.ts }]}>No people match “{search.trim()}”.</Text>
        ) : null}

        {/* Incoming requests */}
        {incoming.length > 0 && (
          <>
            <Text style={[styles.label, { color: t.ts }]}>REQUESTS</Text>
            {incoming.map((c) => (
              <NeuCard key={c.connectionId} dark={isDark} radius={16} style={styles.reqCard}>
                <View style={styles.reqInner}>
                  <Avatar uri={c.photoUri} initials={renderInitials(c.name)} size={44} colorKey={c.otherId} textStyle={styles.avatarText} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.reqName, { color: t.tp }]} numberOfLines={1}>{c.name || "New user"}</Text>
                    <Text style={[styles.reqSub, { color: t.ts }]}>{c.accountType === "pt" ? "Trainer" : "Member"} wants to connect</Text>
                  </View>
                  <GlassButton clear size={ICON_BTN} onPress={() => void respond(c, false)} accessibilityLabel={`Decline ${c.name}`}>
                    <Ionicons name="close" size={18} color={t.ts} />
                  </GlassButton>
                  <GlassButton brand size={ICON_BTN} onPress={() => void respond(c, true)} accessibilityLabel={`Accept ${c.name}`}>
                    <Ionicons name="checkmark" size={18} color={ON_FILL} />
                  </GlassButton>
                </View>
              </NeuCard>
            ))}
          </>
        )}

        {/* Outgoing pending */}
        {outgoing.length > 0 && (
          <>
            <Text style={[styles.label, { color: t.ts }]}>PENDING</Text>
            {outgoing.map((c) => (
              <NeuCard key={c.connectionId} dark={isDark} radius={16} style={styles.reqCard}>
                <View style={styles.reqInner}>
                  <Avatar uri={c.photoUri} initials={renderInitials(c.name)} size={44} colorKey={c.otherId} textStyle={styles.avatarText} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.reqName, { color: t.tp }]} numberOfLines={1}>{c.name || "New user"}</Text>
                    <Text style={[styles.reqSub, { color: t.ts }]}>Request sent</Text>
                  </View>
                  <GlassButton clear size={ICON_BTN} onPress={() => cancelOutgoing(c)} accessibilityLabel={`Withdraw request to ${c.name}`}>
                    <Ionicons name="close" size={18} color={t.ts} />
                  </GlassButton>
                </View>
              </NeuCard>
            ))}
          </>
        )}

        {/* Connected */}
        {accepted.length > 0 && (
          <>
            <Text style={[styles.label, { color: t.ts }]}>CONNECTED</Text>
            {accepted.map((c) => (
              <TouchableOpacity
                key={c.connectionId}
                style={styles.connRow}
                activeOpacity={0.85}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setMenuFor(c); }}
                accessibilityRole="button"
                accessibilityLabel={`Options for ${c.name || "this person"}`}
              >
                <NeuCard dark={isDark} radius={16}>
                  <View style={styles.reqInner}>
                    <Avatar uri={c.photoUri} initials={renderInitials(c.name)} size={44} colorKey={c.otherId} textStyle={styles.avatarText} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.reqName, { color: t.tp }]} numberOfLines={1}>{c.name || "User"}</Text>
                      <Text style={[styles.reqSub, { color: t.ts }]}>{c.accountType === "pt" ? "Trainer" : "Member"}</Text>
                    </View>
                    <Ionicons name="ellipsis-horizontal" size={18} color={t.ts} />
                  </View>
                </NeuCard>
              </TouchableOpacity>
            ))}
          </>
        )}
      </KeyboardAwareScrollView>

      <KeyboardDismissButton />

      {/* Connection options — Report / Block / Remove (mirrors the chat 3-dot menu) */}
      <SimpleSheet
        visible={menuFor !== null}
        onClose={() => setMenuFor(null)}
        stepKey={menuStep}
        onStepBack={menuStep === "reasons" ? () => goToStep("menu") : undefined}
      >
        {close => (
          <Reanimated.View key={menuStep} entering={entering}>
            {menuStep === "reasons" ? (
              <ReportReasonList title={`Report ${menuFor?.name || "user"}`} onSubmit={submitConnReport} onCancel={close} />
            ) : (
              <>
                <Text style={[styles.menuName, { color: t.tp }]} numberOfLines={1}>{menuFor?.name || "User"}</Text>
                <View style={styles.menu}>
                  <SheetPill label="Report" icon={c => <FlagIcon size={18} color={c} />} onPress={() => goToStep("reasons")} />
                  <SheetPill label="Block" variant="danger" icon={c => <Ionicons name="ban-outline" size={18} color={c} />} onPress={onBlockConn} />
                  <SheetPill label="Remove connection" icon={c => <UserRoundMinusIcon size={18} color={c} />} onPress={onRemoveConn} />
                </View>
              </>
            )}
          </Reanimated.View>
        )}
      </SimpleSheet>
    </View>
  );
}

/** A request's round answers: accept it, decline it. */
const ICON_BTN = 38;

const styles = StyleSheet.create({
  root:        { flex: 1 },
  scroll:      { paddingHorizontal: 24 },
  header:      { flexDirection: "row", alignItems: "center", height: BACK_SIZE },
  title:       { flex: 1, fontFamily: FontFamily.bold, fontSize: 26, textAlign: "center" },
  subtitle:    { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", marginTop: 24, lineHeight: 20, paddingHorizontal: 8 },
  label:       { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1.2, marginBottom: 8, marginLeft: 4, marginTop: 24 },
  card:        { borderRadius: 20 },
  codeInner:   { alignItems: "center", paddingVertical: 22, paddingHorizontal: 18, gap: 14 },
  qrWrap:      { width: 200, height: 200, borderRadius: 16, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" },
  codeText:    { fontFamily: FontFamily.bold, fontSize: 24, letterSpacing: 4 },
  codeActions: { flexDirection: "row", gap: 12, alignSelf: "stretch" },
  smallBtn:    { gap: 7 },
  smallBtnText:{ fontFamily: FontFamily.semibold, fontSize: 14 },
  scanContent: { gap: 9 },
  scanText:    { fontFamily: FontFamily.bold, fontSize: 16, color: ON_FILL },
  manualRow:   { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  manualField: { flex: 1, borderRadius: PILL_H_SM / 2 },
  // Its height sets the card's (a NeuCard sizes to what's in it).
  input:       { fontFamily: FontFamily.regular, fontSize: 16, height: PILL_H_SM, paddingVertical: 0, paddingHorizontal: 18, letterSpacing: 2 },
  connectContent: { paddingHorizontal: 22, minWidth: 110 },
  connectBtnText: { fontFamily: FontFamily.bold, fontSize: 15 },
  // Messages' "No people match", value for value.
  noMatch:     { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", paddingVertical: 24 },
  reqCard:     { borderRadius: 16, marginBottom: 10 },
  // A connection card is tappable as a whole, so its gap sits outside the
  // touchable rather than on the card (where it would be tappable too).
  connRow:     { marginBottom: 10 },
  reqInner:    { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 },
  avatarText:  { fontFamily: FontFamily.bold, fontSize: 16 },
  reqName:     { fontFamily: FontFamily.bold, fontSize: 16 },
  reqSub:      { fontFamily: FontFamily.regular, fontSize: 13, marginTop: 1 },
  menuName:    { fontFamily: FontFamily.bold, fontSize: 18, textAlign: "center", paddingHorizontal: 24, paddingBottom: 6 },
  menu:        { paddingHorizontal: 20, paddingTop: 10, gap: 12 },
});
