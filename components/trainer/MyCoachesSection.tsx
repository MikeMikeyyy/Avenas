// "My Trainers" (trainer side) — rendered inside the /trainer/coaches route.
// Lets a trainer also be coached by other trainers: the trainers they're
// connected with, each card's menu sending one a program, asking them to review
// one, messaging them, or taking them on as a client too. Which program is the
// menu's next step, the one sheet gliding on to it (components/SheetSteps.tsx).
//
// The programs those trainers send are on the Programs page now
// (app/trainer/programs.tsx, TO ACCEPT and ADDED), where an added one's Send
// passes it on to clients (user decision, 2026-10-29). They were listed here,
// under "From Your Trainers", the only place a trainer could see a program
// sent to them, with nothing on the Trainer tab to say one had come.
//
// The list is DERIVED from real accepted connections whose counterpart holds a
// trainer account (utils/roster.ts), merged with any local/mock entries — the
// connect handshake writes no local roster, so reading a local key here is what
// used to leave this page permanently empty.
//
// The search field over the list (SearchField, the faded one) finds a trainer
// by name. It narrows the trainers only; the programs below stay as they are.

import { useCallback, useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
import Reanimated from "react-native-reanimated";

import NeuCard from "../NeuCard";
import GlassButton from "../GlassButton";
import Avatar from "../Avatar";
import SearchField from "../SearchField";
import PeopleIcon from "../icons/PeopleIcon";
import SendIcon from "../icons/SendIcon";
import UserRoundMinusIcon from "../icons/UserRoundMinusIcon";
import UserRoundPlusIcon from "../icons/UserRoundPlusIcon";
import { ProgramPickerList } from "./ProgramPickerSheet";
import { useSendForReview } from "./SendForReviewSheet";
import SimpleSheet from "./SimpleSheet";
import SheetPill from "../SheetPill";
import { useSheetStep } from "../SheetSteps";
import { RemoveCircleButton, RemoveModeBar, RemoveModeButton } from "./RemoveMode";
import { APP_DARK, APP_LIGHT, FontFamily, ACCT, ON_FILL } from "../../constants/theme";
import { PILL_H_SM } from "../../constants/buttons";
import { useTheme } from "../../contexts/ThemeContext";
import {
  appendSharedPrograms,
  type AssignedPT,
  type SharedProgram,
} from "../../utils/trainerStore";
import { resolveTrainerRoster } from "../../utils/roster";
import { setConnectionRole } from "../../lib/connectionRoles";
import { unaddContact } from "../../utils/moderation";
import { getJSON } from "../../utils/storage";
import { isActiveNow, presenceLabel } from "../../utils/presence";
import { PROGRAMS_KEY, type SavedProgram } from "../../constants/programs";
import { alertMessage } from "../../utils/errors";

interface Props {
  /** Live "last active" for connected trainers (the page's useConnectionPresence).
   *  Trainers without a real connection (legacy/mock) aren't in it and show no
   *  presence row. */
  presenceById: Map<string, string | null>;
}

export default function MyCoachesSection({ presenceById }: Props) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const router = useRouter();

  const [trainers, setTrainers] = useState<AssignedPT[]>([]);
  /** Which trainers are also my clients — drives the toggle's wording. */
  const [trainerClientIds, setTrainerClientIds] = useState<Set<string>>(new Set());
  /** The trainer whose action sheet is open (null = closed). */
  const [menuFor, setMenuFor] = useState<AssignedPT | null>(null);
  /** Its step: what to do, then, to send them a program or ask them to review
   *  one, which of mine. */
  const { step, goTo, entering } = useSheetStep<"menu" | "send" | "review">(menuFor, "menu");
  /** "Remove a Trainer" was picked: each card shows a red minus (RemoveMode.tsx). */
  const [removing, setRemoving] = useState(false);
  const [myPrograms, setMyPrograms] = useState<SavedProgram[]>([]);

  // "None" is only true once we've looked. The list drew its empty state ("No
  // trainers yet") during the load, to people who have trainers.
  const [trainersLoaded, setTrainersLoaded] = useState(false);
  const [search, setSearch] = useState("");

  const reload = useCallback(async () => {
    const trainersTask = resolveTrainerRoster()
      .then(roster => {
        setTrainers(roster.trainers);
        setTrainerClientIds(roster.trainerClientIds);
        // Nobody left to remove: out of remove mode.
        if (roster.trainers.length === 0) setRemoving(false);
      })
      .catch(err => { if (__DEV__) console.warn("[avenas] resolve trainer roster", err); })
      .finally(() => setTrainersLoaded(true));

    // My programs, for a card's "Send a program".
    const programsTask = getJSON<SavedProgram[]>(PROGRAMS_KEY, [])
      .then(progs => setMyPrograms(Array.isArray(progs) ? progs : []));

    await Promise.all([trainersTask, programsTask]);
  }, []);

  // useFocusEffect (not useEffect) — this route stays mounted while the user
  // steps out to /connect, so a trainer added there only appears if we refresh
  // on the way back.
  useFocusEffect(useCallback(() => {
    void reload();
    // Leaving the page ends remove mode, so it never greets you on the way back.
    return () => setRemoving(false);
  }, [reload]));

  // The ordinary Connect screen. Connecting is role-blind (utils/roster.ts
  // files a person by their account type), so this was never "add a trainer":
  // a trainer account lands here, anyone else in My Clients. The labels below
  // say so instead of promising a trainer.
  const handleConnect = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.navigate("/connect");
  }, [router]);

  // Take a fellow trainer on as a client too, or stop (trainer ↔ both). Only
  // the filing changes (lib/connectionRoles.ts, saved on the server so a new
  // phone keeps it): the connection stays, so they remain on this page either
  // way and programs keep flowing in both directions.
  const toggleAsClient = useCallback(async (trainer: AssignedPT) => {
    setMenuFor(null);
    const isClient = trainerClientIds.has(trainer.id);
    try {
      await setConnectionRole(trainer.id, isClient ? "trainer" : "both");
    } catch (e) {
      Alert.alert("Couldn't save that", alertMessage(e, "Check your connection and try again."));
      return;
    }
    await reload();
    Alert.alert(
      isClient ? "Removed from clients" : "Added to clients",
      isClient
        ? `${trainer.name} is no longer one of your clients. You're still connected.`
        : `${trainer.name} now appears in My Clients, and you can add them to groups.`,
    );
  }, [trainerClientIds, reload]);

  /** On to which of my programs, with one to pick. */
  const pickProgram = (to: "send" | "review") => {
    if (myPrograms.length > 0) {
      goTo(to);
      return;
    }
    setMenuFor(null);
    Alert.alert("No programs", to === "send" ? "Build a program before sending one." : "Build a program before sending one for review.");
  };

  /** Ask this trainer to review one of my programs, as a gym user asks theirs
   *  (SendForReviewSheet, the same sending). It comes back on my Programs page,
   *  which re-reads on its way in, so nothing here needs the new list. */
  const sendForReview = useSendForReview(menuFor);

  // Send one program to one trainer. Same cloud path PTHome's send uses, so it
  // lands in their library exactly like any other share.
  const sendProgram = async (target: AssignedPT, program: SavedProgram) => {
    const entry: SharedProgram = {
      id: `share_${Date.now()}_0`,
      clientId: target.id,
      programId: program.id,
      programName: program.name,
      sentAtISO: new Date().toISOString(),
      programSnapshot: program,
    };
    try {
      await appendSharedPrograms([entry]);
    } catch (e) {
      Alert.alert("Couldn't send program", alertMessage(e, "Check your connection and try again."));
      return;
    }
    Alert.alert("Program Sent", `"${program.name}" was sent to ${target.name}.`);
  };

  const onPickProgram = (program: SavedProgram) => {
    const trainer = menuFor;
    setMenuFor(null);
    if (!trainer) return;
    if (step === "review") void sendForReview(program);
    else void sendProgram(trainer, program);
  };

  const handleRemoveTrainer = useCallback((trainer: AssignedPT) => {
    // Also my client: removing them as a trainer keeps them as a client and
    // the connection with it. Only someone who's nothing else is disconnected.
    if (trainerClientIds.has(trainer.id)) {
      Alert.alert(
        "Remove Trainer",
        `Stop being coached by ${trainer.name}? They stay one of your clients, and programs you've already accepted stay in your library.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Remove",
            style: "destructive",
            onPress: async () => {
              try {
                await setConnectionRole(trainer.id, "client");
              } catch (e) {
                Alert.alert("Couldn't remove them", alertMessage(e, "Check your connection and try again."));
                return;
              }
              await reload();
            },
          },
        ],
      );
      return;
    }
    Alert.alert(
      "Remove Trainer",
      `Stop being coached by ${trainer.name}? Programs you've already accepted will stay in your library.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            // unaddContact (not a local-only delete): this list is derived from
            // live connections, so without the server-side sever they'd simply
            // reappear on the next focus.
            const { severed } = await unaddContact(trainer.id, "pt");
            await reload();
            if (!severed) {
              Alert.alert(
                "Couldn't remove them",
                `We couldn't reach the server to disconnect from ${trainer.name}. Check your connection and try again.`,
              );
            }
          },
        },
      ]
    );
  }, [reload, trainerClientIds]);

  // "Remove a trainer", from the quiet button under the list: a red minus on
  // each card rather than an alert listing every trainer, which didn't scale
  // past a few (components/trainer/RemoveMode.tsx). The button plays the tap.
  const startRemoving = useCallback(() => {
    setMenuFor(null);
    setRemoving(true);
  }, []);

  const q = search.trim().toLowerCase();
  const shownTrainers = q ? trainers.filter(c => c.name.toLowerCase().includes(q)) : trainers;

  return (
    <View style={styles.wrap}>
      <Text style={[styles.sub, { color: t.ts }]}>
        {"Trainers you're connected with. Programs they send you are on your Programs page, where you can pass them on to your clients."}
      </Text>

      {!trainersLoaded ? null : trainers.length === 0 ? (
        <NeuCard dark={isDark} radius={20} style={{ marginTop: 12 }}>
          <View style={styles.emptyInner}>
            <View style={[styles.emptyIcon, { backgroundColor: isDark ? "rgba(29,236,160,0.1)" : "rgba(29,236,160,0.14)" }]}>
              <PeopleIcon size={28} color={ACCT} />
            </View>
            <Text style={[styles.emptyTitle, { color: t.tp }]}>No trainers yet</Text>
            <Text style={[styles.emptyBody, { color: t.ts }]}>
              Anyone you connect with who has a trainer account shows up here, so you can receive programs to adapt and pass on to your own clients.
            </Text>
            <GlassButton brand pill grow size={PILL_H_SM} style={{ marginTop: 8 }} contentStyle={styles.ctaContent} onPress={handleConnect}>
              <Text style={styles.ctaText}>Connect</Text>
            </GlassButton>
          </View>
        </NeuCard>
      ) : (
        <>
        <SearchField value={search} onChangeText={setSearch} placeholder="Search by name" style={styles.search} />
        {removing && <RemoveModeBar isDark={isDark} onDone={() => setRemoving(false)} />}
        {shownTrainers.length === 0 ? (
          <Text style={[styles.noMatch, { color: t.ts }]}>No trainers match “{search.trim()}”.</Text>
        ) : null}
        <View style={{ marginTop: shownTrainers.length > 0 ? 12 : 0, gap: 10 }}>
          {shownTrainers.map(coach => {
            const alsoClient = trainerClientIds.has(coach.id);
            return (
              <TouchableOpacity
                key={coach.id}
                activeOpacity={0.85}
                // While removing, only the minus does anything.
                disabled={removing}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setMenuFor(coach); }}
                accessibilityRole="button"
                accessibilityLabel={`Options for ${coach.name}`}
              >
                <NeuCard dark={isDark} radius={16}>
                  <View style={styles.coachCard}>
                    <Avatar
                      uri={coach.photoUri}
                      initials={coach.initials}
                      size={48}
                      colorKey={coach.id}
                      textStyle={styles.avatarText}
                    />
                    <View style={{ flex: 1 }}>
                      <View style={styles.labelRow}>
                        <Text style={[styles.coachLabel, { color: t.ts }]}>TRAINER</Text>
                        {alsoClient && (
                          <View style={[styles.clientTag, { backgroundColor: `${ACCT}22` }]}>
                            <Text style={[styles.clientTagText, { color: ACCT }]}>ALSO YOUR CLIENT</Text>
                          </View>
                        )}
                      </View>
                      <Text style={[styles.coachName, { color: t.tp }]}>{coach.name}</Text>
                      {(() => {
                        const lastActive = presenceById.get(coach.id);
                        if (!lastActive) return null; // not connected, never active, or sharing off
                        return (
                          <View style={styles.presenceRow}>
                            <View style={[styles.presenceDot, { backgroundColor: isActiveNow(lastActive) ? ACCT : t.ts }]} />
                            <Text style={[styles.presenceText, { color: t.ts }]}>{presenceLabel(lastActive)}</Text>
                          </View>
                        );
                      })()}
                    </View>
                    {removing
                      ? <RemoveCircleButton onPress={() => handleRemoveTrainer(coach)} accessibilityLabel={`Remove ${coach.name}`} />
                      : <Ionicons name="ellipsis-horizontal" size={18} color={t.ts} />}
                  </View>
                </NeuCard>
              </TouchableOpacity>
            );
          })}
        </View>
        {/* Quiet, at the foot: removing someone is rare, and the page's one
            button is for connecting. Each card's own menu has it too. Grey,
            as on a gym user's My Trainers (RemoveModeButton). */}
        {!removing && shownTrainers.length > 0 ? <RemoveModeButton onPress={startRemoving} /> : null}
        </>
      )}

      {/* Tapping a trainer's card. Sending a program works whether or not they
          are also your client — the connection is what allows it, not the
          filing. */}
      <SimpleSheet
        visible={menuFor !== null}
        onClose={() => setMenuFor(null)}
        stepKey={step}
        onStepBack={step === "menu" ? undefined : () => goTo("menu")}
        footer={step === "menu" ? undefined : close => (
          <View style={styles.menuFoot}>
            <SheetPill label="Cancel" variant="cancel" onPress={close} />
          </View>
        )}
      >
        <Reanimated.View key={step} entering={entering}>
          {step === "menu" ? (
            <>
              <Text style={[styles.menuName, { color: t.tp }]} numberOfLines={1}>{menuFor?.name || "Trainer"}</Text>
              <View style={styles.menu}>
                <SheetPill
                  label="Send a program"
                  icon={c => <SendIcon size={18} color={c} />}
                  onPress={() => pickProgram("send")}
                />
                <SheetPill
                  label="Send for review"
                  icon={c => <Ionicons name="clipboard-outline" size={18} color={c} />}
                  onPress={() => pickProgram("review")}
                />
                <SheetPill
                  label="Message"
                  icon={c => <Ionicons name="chatbubble-outline" size={18} color={c} />}
                  // Close before navigating: the sheet is a Modal, so leaving it open
                  // parks it on top of the chat screen you just pushed.
                  onPress={() => {
                    const c = menuFor;
                    setMenuFor(null);
                    if (c) router.navigate({ pathname: "/trainer/chat/[id]", params: { id: c.id, name: c.name, initials: c.initials, photo: c.photoUri ?? "" } });
                  }}
                />
                <SheetPill
                  label={menuFor && trainerClientIds.has(menuFor.id) ? "Remove from my clients" : "Add as my client"}
                  icon={c => menuFor && trainerClientIds.has(menuFor.id)
                    ? <UserRoundMinusIcon size={18} color={c} />
                    : <UserRoundPlusIcon size={18} color={c} />}
                  onPress={() => menuFor && toggleAsClient(menuFor)}
                />
                <SheetPill
                  label="Remove trainer"
                  variant="danger"
                  icon={c => <UserRoundMinusIcon size={18} color={c} />}
                  onPress={() => { const c = menuFor; setMenuFor(null); if (c) handleRemoveTrainer(c); }}
                />
              </View>
            </>
          ) : (
            <ProgramPickerList
              title={step === "review" ? "Send for Review" : `Send to ${menuFor?.name ?? ""}`}
              subtitle={step === "review" ? `Pick a program to send to ${menuFor?.name ?? ""} for review.` : "Pick a program to send."}
              programs={myPrograms}
              onPick={onPickProgram}
            />
          )}
        </Reanimated.View>
      </SimpleSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap:         { marginBottom: 8 },
  sub:          { fontFamily: FontFamily.regular, fontSize: 13 },
  search:       { marginTop: 12 },
  // Messages' "No people match", value for value.
  noMatch:      { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", paddingVertical: 24 },

  emptyInner:   { padding: 24, alignItems: "center", gap: 10 },
  emptyIcon:    { width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  emptyTitle:   { fontFamily: FontFamily.bold, fontSize: 16, textAlign: "center" },
  emptyBody:    { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", lineHeight: 19 },
  ctaContent:   { paddingHorizontal: 22 },
  ctaText:      { fontFamily: FontFamily.bold, fontSize: 14, color: ON_FILL },

  coachCard:    { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  avatarText:   { fontFamily: FontFamily.bold, fontSize: 16 },
  coachLabel:   { fontFamily: FontFamily.semibold, fontSize: 10, letterSpacing: 1 },
  labelRow:     { flexDirection: "row", alignItems: "center", gap: 6 },
  clientTag:    { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  clientTagText:{ fontFamily: FontFamily.bold, fontSize: 9, letterSpacing: 0.5 },

  menuName:     { fontFamily: FontFamily.bold, fontSize: 18, textAlign: "center", paddingHorizontal: 24, paddingBottom: 6 },
  menu:         { paddingHorizontal: 20, paddingTop: 10, gap: 12 },
  menuFoot:     { paddingHorizontal: 20, paddingTop: 8 },
  coachName:    { fontFamily: FontFamily.bold, fontSize: 16, marginTop: 2 },
  presenceRow:  { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  presenceDot:  { width: 6, height: 6, borderRadius: 3 },
  presenceText: { fontFamily: FontFamily.regular, fontSize: 12 },
});
