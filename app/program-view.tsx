// Read-only viewer for a SharedProgram's snapshot — walks each non-rest day
// in the cycle and lists its exercises + sets. Reached by tapping a shared-
// program card on a Programs page (what a trainer sent, or what was sent to
// them or to a gym user) or a group's. Action buttons (Edit / Delete / Accept /
// Send to clients) are surfaced contextually based on whether the share is the
// trainer's own outgoing share or one sent to them.
//
// Also a trainer's window onto one of a CLIENT's own programs, from the client
// page's Programs tab (?clientId=&programId=): the same header card, day
// breakdown, and nothing else. It's the client's program, so there
// is nothing here to edit, remove or accept.
//
// And one of my own programs, picked to send (?programId= alone, from a send
// picker's View: components/trainer/ProgramPickerSheet.tsx, My Trainers'
// menu; user request, 2026-12-24: "take us to the proper view program page
// and if i click back take us back to the pop up"). The same page, with the
// picker's Send pinned at its foot (?send= says its words): Back goes back to
// the picker, up again with it picked, and Send goes back and sends it from
// there, the picker staying shut (utils/sheetReturn.ts).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import Reanimated from "react-native-reanimated";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scrollEndPadding } from "../constants/floatingBars";
import { useFloatingBarsReach, usePinnedLift } from "../hooks/useFloatingBars";
import { useRouter, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { scheduleCloudPush } from "../lib/syncManager";

import FadeScreen from "../components/FadeScreen";
import NeuCard from "../components/NeuCard";
import GlassButton from "../components/GlassButton";
import OfflineBanner from "../components/OfflineBanner";
import ProgramHeaderCard from "../components/ProgramHeaderCard";
import ProgramSnapshotView from "../components/ProgramSnapshotView";
import OpenInBuilderFab from "../components/ProgramActionFabs";
import SquarePenIcon from "../components/SquarePenIcon";
import TrashIcon from "../components/TrashIcon";
import SendIcon from "../components/icons/SendIcon";
import RecipientPickerSheet from "../components/trainer/RecipientPickerSheet";
import { NOTE_LABEL } from "../components/trainer/ReviewNote";
import { APP_DARK, APP_LIGHT, FontFamily, DANGER, DANGER_BRIGHT, dangerTextColor, ON_FILL } from "../constants/theme";
import { PILL_H_SM } from "../constants/buttons";
import { useTheme } from "../contexts/ThemeContext";
import { alertOffline, useOffline } from "../contexts/ConnectivityContext";
import { useAccountType } from "../contexts/AccountTypeContext";
import { getMyUid } from "../lib/chat";
import { fetchGroupMembers } from "../lib/groups";
import { canCoachGroup, type GroupRole } from "../constants/groups";
import {
  acceptedChangesProgramId,
  acceptSharedProgram,
  appendSharedPrograms,
  batchKeyOf,
  loadGroupReviewPrograms,
  loadGroupSharedPrograms,
  loadMyReviewRequests,
  loadCachedClientData,
  loadSentPrograms,
  loadSharedPrograms,
  removeGroupSharedProgramBatch,
  removeReceivedShare,
  removeSharedProgram,
  ReviewChangedError,
  setSendBatchArchived,
  type Accepted,
  type Client,
  type SentProgram,
  type SharedProgram,
} from "../utils/trainerStore";
import { takeFailedTitle, takeReturnedReview, type TakenReview } from "../utils/reviewAccept";
import { getJSON } from "../utils/storage";
import { resolveTrainerRoster } from "../utils/roster";
import { firstName, reviewNoteOf, sentToSummary, shareEntriesFor, type RecipientChoice } from "../utils/trainerLists";
import { acceptedWords } from "../utils/programCopies";
import { declineWords } from "../utils/chatPrograms";
import { archiveShareChoice, removeShareConfirm } from "../utils/removeShare";
import { askArchiveOrDelete } from "../utils/archiveChoice";
import { PROGRAMS_KEY, type SavedProgram } from "../constants/programs";
import { alertMessage } from "../utils/errors";
import { SHEET_RETURN_PARAM, answerSheetReturn, armSheetReturn } from "../utils/sheetReturn";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";
import { UnitLens } from "../contexts/UnitContext";
import { useClientUnit } from "../hooks/useClientUnit";

export default function ProgramViewScreen() {
  const router = useRouter();
  const { sharedId, sentId, groupId, clientId, programId, from, send, [SHEET_RETURN_PARAM]: sheetReturn } = useLocalSearchParams<{
    sharedId?: string; sentId?: string; groupId?: string; clientId?: string; programId?: string;
    /** Who sent a program waiting on me, for its Decline's words (a chat's
     *  View hands it over); "They" without it. */
    from?: string;
    /** One of mine from a send picker's View: its Send's words, for the one
     *  pinned at the foot here. */
    send?: string;
    /** That picker's way back (utils/sheetReturn.ts). */
    [SHEET_RETURN_PARAM]?: string;
  }>();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const offline = useOffline();
  const { accountType } = useAccountType();
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const clientIsKg = useClientUnit(clientId);

  // The viewer supports two record types:
  //  - `share`: a SharedProgram (sent by a trainer/coach to this user, or sent
  //    by this trainer to a client). Reached via ?sharedId=...
  //  - `sent`:  a SentProgram (sent by THIS gym user to their trainer for
  //    review; may have been returned with edits). Reached via ?sentId=...,
  //    plus &groupId=... for one asked of a group from that group's page: a
  //    TRAINER's own sent list doesn't hold their requests, so it's found
  //    through the group's reviews instead, as the review screen does.
  //  - `client`: one of a client's own programs, read-only. Reached via
  //    ?clientId=...&programId=... and read from the copy the client page just
  //    loaded (loadCachedClientData), because every backup the client makes
  //    re-mints their program ids.
  //  - `own`: one of my own programs, picked to send. Reached via
  //    ?programId=... alone, from a send picker's View.
  const [share, setShare] = useState<SharedProgram | null>(null);
  const [sent, setSent] = useState<SentProgram | null>(null);
  const [clientProgram, setClientProgram] = useState<SavedProgram | null>(null);
  const [ownProgram, setOwnProgram] = useState<SavedProgram | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [myUid, setMyUid] = useState<string | null>(null);
  const [passDownTarget, setPassDownTarget] = useState<SavedProgram | null>(null);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (clientId) {
      const data = await loadCachedClientData(clientId);
      setClientProgram(data.programs.find(p => p.id === programId) ?? null);
      setLoaded(true);
      return;
    }
    if (programId && !sharedId && !sentId) {
      const mine = await getJSON<SavedProgram[]>(PROGRAMS_KEY, []);
      setOwnProgram((Array.isArray(mine) ? mine : []).find(p => p.id === programId) ?? null);
      setLoaded(true);
      return;
    }
    if (!sharedId && !sentId) {
      setLoaded(true);
      return;
    }
    const [shares, sents, cs, uid] = await Promise.all([
      loadSharedPrograms(),
      sentId && groupId
        ? loadGroupReviewPrograms(groupId)
        // A trainer's loadSentPrograms is their inbox: a review they asked for
        // themselves (of one of their trainers) is among their requests.
        : Promise.all([loadSentPrograms(), sentId && accountType === "pt" ? loadMyReviewRequests() : Promise.resolve(null)])
          .then(([inbox, mine]) => [...inbox, ...(mine ?? [])]),
      // A trainer's clients, for Send to my clients: the live roster the
      // Trainer tab shows. It was the phone's own list (loadClients), which
      // holds only local entries, so no real client could be sent to from here.
      accountType === "pt" ? resolveTrainerRoster().then(r => r.clients) : Promise.resolve<Client[]>([]),
      // Who I am, so "did I send this" is a comparison rather than a guess.
      getMyUid().catch(() => null),
    ]);
    setMyUid(uid);
    setShare(sharedId ? shares.find(s => s.id === sharedId) ?? null : null);
    setSent(sentId ? sents.find(s => s.id === sentId) ?? null : null);
    setClients(cs);
    setLoaded(true);
  }, [sharedId, sentId, groupId, clientId, programId, accountType]);

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    (async () => {
      await reload();
      if (cancelled) {/* no-op */}
    })();
    return () => { cancelled = true; };
  }, [reload]));

  // Opened from a send picker's View: back from here opens it again, armed
  // while this page is in view (utils/sheetReturn.ts).
  useFocusEffect(useCallback(() => { armSheetReturn(sheetReturn); }, [sheetReturn]));

  // A share is "outgoing" (this trainer sent it to one of their clients) when
  // the share's clientId is "all" or matches a Client in this trainer's roster.
  // Gym users never have outgoing shares — any program reaching them was sent
  // BY a trainer, even if that trainer broadcast it with clientId === "all".
  const isOutgoing = useMemo(() => {
    if (!share) return false;
    // Authoritative when the row carries it: I sent this. Checked before
    // anything else, and before the account-type gate, because the roster
    // heuristic below is wrong for a group send — a group member need not be
    // one of my clients, so my own send read as incoming and offered me an
    // Accept button for a program I had just sent.
    if (share.senderId && myUid) return share.senderId === myUid;
    if (accountType !== "pt") return false;
    // A program a coach sent ME is incoming, even though that coach now also
    // lives in my client roster (so clientId could match a Client).
    if (share.receivedFromCoachId) return false;
    if (share.clientId === "all") return true;
    return clients.some(c => c.id === share.clientId);
  }, [share, clients, accountType, myUid]);

  /**
   * Whether I coach the group this program was shared into — owner or trainer,
   * the same test the database enforces for sending to it.
   *
   * Decides who may DELETE a group share. A coach can pull a program out of a
   * group they run even if someone else sent it; a plain member can only view
   * and accept. Null for a non-group share, or while the role is still loading.
   */
  const [groupRole, setGroupRole] = useState<GroupRole | null>(null);
  const shareGroupId = share?.groupId;
  useEffect(() => {
    if (!shareGroupId) return;
    let cancelled = false;
    (async () => {
      try {
        const uid = await getMyUid();
        if (!uid) return;
        const members = await fetchGroupMembers(shareGroupId);
        if (!cancelled) setGroupRole(members.find(m => m.id === uid)?.role ?? null);
      } catch (e) {
        if (__DEV__) console.warn("[avenas] group role", e);
      }
    })();
    return () => { cancelled = true; };
  }, [shareGroupId]);

  /**
   * Sender always; otherwise only a coach of the group it went to.
   *
   * Gated on `shareGroupId` as well as the role, so a role left over from a
   * previously-viewed group share can't grant delete on a direct one — the
   * effect deliberately doesn't clear it, since clearing state synchronously in
   * an effect body is what triggers cascading renders.
   */
  const canDelete = isOutgoing || (!!shareGroupId && !!groupRole && canCoachGroup(groupRole));
  /** The widest of the round buttons pinned across the top: the back button
   *  alone (40 + gap), or Edit and Remove side by side on the right. */
  const topChromeW = isOutgoing ? 88 : 44;

  // Snapshot + title come from whichever record was loaded.
  const snapshot = share?.programSnapshot ?? sent?.programSnapshot ?? clientProgram ?? ownProgram ?? null;
  const headerName = share?.programName ?? sent?.programName ?? clientProgram?.name ?? ownProgram?.name ?? "Program";
  const accepted = !!share?.acceptedAtISO;

  // Sent-program-specific flags. `returned` = trainer has reviewed and sent
  // edits back; `applied` = the gym user has already merged those edits into
  // their local program.
  const isSent = !!sent;
  const sentReturned = !!sent && sent.status === "returned";
  const sentApplied = !!sent?.appliedAtISO;
  const sentNote = sent ? reviewNoteOf(sent) : null;

  // Two states surface a floating bottom Accept button instead of inline
  // header/footer ones: (1) trainer-shared program the user hasn't accepted
  // yet, (2) a returned SentProgram with unapplied trainer edits.
  // Never offered to the sender — accepting your own send is meaningless, and
  // it was the thing appearing on group sends. Everyone else in the group, coach
  // or member, can accept a copy for themselves.
  const showFloatingAcceptProgram = !isOutgoing && !isSent && !!share && !accepted;
  const showFloatingAcceptChanges = sentReturned && !sentApplied;
  const showFloatingAccept = showFloatingAcceptProgram || showFloatingAcceptChanges;
  // A program sent to me that I haven't taken: declined from here, the bin at
  // the top right, as a chat's card's View brings you here to choose (user
  // request, 2026-12-23: the card had Decline). Not one I've declined already,
  // nor where the bin is the sender's or a group trainer's Remove.
  const canDecline = showFloatingAcceptProgram && !canDelete && !share?.deletedByRecipientAtISO;
  // Got it, on my program back reviewed with no changes: nothing to accept.
  const floatingAcceptLabel = !showFloatingAcceptChanges ? "Accept program" : sent?.noChanges ? "Got it" : "Accept changes";
  // Only the sender edits: a program sent TO you becomes yours to change once
  // you accept it, and until then the builder would be editing someone else's
  // copy. Nor on See Changes (my program back from a review), which isn't mine
  // to edit until I take the changes. So it's never there with Accept.
  const showBuilder = !!snapshot && isOutgoing && !sentReturned;
  // One of mine picked to send: the picker's Send, at the foot as Accept is
  // on a program sent to me.
  const sendWords = ownProgram && send && sheetReturn ? send : null;
  // Whichever of them is there stands on the workout bar while it shows.
  const { lift: pinnedLift, liftStyle: pinnedStyle } = usePinnedLift(insets.bottom + (showFloatingAccept || sendWords ? 16 : 24));

  /** Back to the picker, which sends it, the picker staying shut. */
  const handleSendPicked = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    answerSheetReturn(sheetReturn, "send");
    router.back();
  }, [sheetReturn, router]);

  // A second tap on Accept while the first is on its way would otherwise say
  // "added" twice (the store adds it once either way).
  const accepting = useRef(false);

  const handleAccept = useCallback(async () => {
    if (!share || accepted || accepting.current) return;
    accepting.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    let taken: Accepted;
    try {
      taken = await acceptSharedProgram(share.id);
    } catch (e) {
      // Deleted or archived since this page was opened: the reload shows that.
      Alert.alert("Couldn't add program", alertMessage(e, "Check your connection and try again."));
      await reload();
      return;
    } finally {
      accepting.current = false;
    }
    scheduleCloudPush(); // the accept materialised/updated @avenas/programs (a synced key)
    await reload();
    const words = acceptedWords(share.programName, taken.again);
    Alert.alert(words.title, words.body);
  }, [share, accepted, reload]);

  const handleApplyReturned = useCallback(async () => {
    if (!sent || sentApplied || accepting.current) return;
    accepting.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // The trainer's changes, into the program I sent or saved as a new one;
    // or, sent back with none, Got it (utils/reviewAccept.ts).
    let taken: TakenReview | null = null;
    try {
      taken = await takeReturnedReview(sent);
    } catch (e) {
      Alert.alert(takeFailedTitle(sent), alertMessage(e, "Check your connection and try again."));
      // Changes sent while this said Got it: show them.
      if (e instanceof ReviewChangedError) await reload();
      return;
    } finally {
      accepting.current = false;
    }
    if (!taken) return;
    if (taken.programsChanged) scheduleCloudPush(); // applyReturnedProgram wrote @avenas/programs (a synced key)
    await reload();
    if (taken.words) Alert.alert(taken.words.title, taken.words.body);
  }, [sent, sentApplied, reload]);

  const handleEdit = useCallback(() => {
    if (!share) return;
    router.navigate({ pathname: "/new-program", params: { sharedId: share.id } });
  }, [router, share]);

  /** Turn it down: the sender sees it declined (removeReceivedShare), and it
   *  comes back if they send an update. The chat's card says so on the way
   *  back (it reads again as it comes into view). */
  const handleDecline = useCallback(() => {
    if (!share) return;
    const words = declineWords(share.programName, (from && firstName(from)) || "They");
    Alert.alert(words.title, words.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Decline",
        style: "destructive",
        onPress: async () => {
          try {
            await removeReceivedShare(share);
          } catch (e) {
            Alert.alert("Couldn't decline it", alertMessage(e, "Check your connection and try again."));
            return;
          }
          router.back();
        },
      },
    ]);
  }, [share, from, router]);

  const handleDelete = useCallback(async () => {
    if (!share) return;

    // A GROUP send is one program in the group, however it was opened here:
    // the bin takes it out of the group for everyone, exactly like the group
    // page's Remove. It used to go through removeSharedProgram, which only
    // knows "I sent it" vs "I received it": the group's OWNER removing another
    // trainer's send was treated as a recipient and only hid their own copy (so
    // nothing visibly happened), and the sender removed one member's copy out of
    // many. canDelete already limits the bin to the sender or a group coach.
    // Archive sits beside Delete for whoever has an archive to restore it
    // from: a trainer of the group (the group page's), or the sender of a
    // direct send (the Trainer tab's). Archiving is of the whole send, as on
    // those pages' cards.
    const archiveThenBack = async (groupId?: string) => {
      try {
        await setSendBatchArchived(batchKeyOf(share), true, groupId);
      } catch (e) {
        Alert.alert("Couldn't archive it", alertMessage(e, "Check your connection and try again."));
        return;
      }
      router.back();
    };

    if (share.groupId) {
      const groupId = share.groupId;
      const key = batchKeyOf(share);
      const batch = (await loadGroupSharedPrograms(groupId).catch(() => [] as SharedProgram[]))
        .filter(s => batchKeyOf(s) === key);
      const counts = {
        programName: share.programName,
        recipients: "this group",
        total: batch.length || 1,
        accepted: batch.length ? batch.filter(s => s.acceptedAtISO).length : (share.acceptedAtISO ? 1 : 0),
      };
      const removeForGood = async () => {
        try {
          await removeGroupSharedProgramBatch(groupId, key);
        } catch (e) {
          Alert.alert("Couldn't remove program", alertMessage(e, "Check your connection and try again."));
          return;
        }
        router.back();
      };
      if (groupRole && canCoachGroup(groupRole)) {
        const choice = archiveShareChoice(counts);
        askArchiveOrDelete({ title: choice.title, body: choice.body, onArchive: () => void archiveThenBack(groupId), onDelete: removeForGood });
        return;
      }
      // The sender without the trainer role any more: no archive here for
      // them to restore from, so it's the plain confirm.
      const prompt = removeShareConfirm(counts);
      Alert.alert(prompt.title, prompt.body, [
        { text: prompt.cancel, style: "cancel" },
        { text: prompt.confirm, style: "destructive", onPress: removeForGood },
      ]);
      return;
    }

    // A direct send: this screen shows ONE row, so Delete is one recipient's
    // copy; Archive is the whole send, as the Trainer tab's card does it.
    const choice = archiveShareChoice({
      programName: share.programName,
      recipients: "them",
      total: 1,
      accepted: share.acceptedAtISO ? 1 : 0,
    });
    askArchiveOrDelete({
      title: choice.title,
      body: choice.body,
      onArchive: () => void archiveThenBack(),
      onDelete: async () => {
        try {
          await removeSharedProgram(share.id);
        } catch (e) {
          Alert.alert("Couldn't remove program", alertMessage(e, "Check your connection and try again."));
          return;
        }
        router.back();
      },
    });
  }, [share, router, groupRole]);

  const handleOpenPassDown = useCallback(async () => {
    if (!share?.acceptedProgramId) return;
    if (clients.length === 0) {
      Alert.alert("No clients", "Add a client before passing a program down.");
      return;
    }
    const programs = await getJSON<SavedProgram[]>(PROGRAMS_KEY, []);
    const local = programs.find(p => p.id === share.acceptedProgramId);
    if (!local) {
      Alert.alert("Program not found", "The accepted program no longer exists in your library.");
      return;
    }
    setPassDownTarget(local);
  }, [share, clients]);

  // One row per client, "all" included: a single "all" entry only ever lived on
  // this phone (appendSharedPrograms sends only real accounts' rows), so Send
  // to all clients from here said "Program Sent" and reached nobody. And a
  // send that fails says so, as every other send does.
  const handleConfirmPassDown = useCallback(async (choice: RecipientChoice) => {
    if (!passDownTarget) return;
    const entries = shareEntriesFor(
      passDownTarget,
      choice,
      { clientIds: clients.map(c => c.id), groupMembers: {}, myUid },
      Date.now(),
    );
    if (entries.length === 0) {
      Alert.alert("No recipients", "Add a client before sending a program.");
      return;
    }
    try {
      await appendSharedPrograms(entries);
    } catch (e) {
      Alert.alert("Couldn't send program", alertMessage(e, "Check your connection and try again."));
      return;
    }
    Alert.alert("Program Sent", `"${passDownTarget.name}" was sent to ${sentToSummary([], entries.length)}.`);
    setPassDownTarget(null);
  }, [passDownTarget, clients, myUid]);

  return (
    <FadeScreen style={{ backgroundColor: t.bg }}>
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

      <BackButton />

      {/* Edit + Delete pinned top-right so they stay visible through a long
          program. EDIT is the sender's alone — editing a shared snapshot
          re-sends it, which isn't a group coach's call. DELETE is wider: the
          sender, plus anyone who coaches the group it went to, so a program can
          be pulled out of a group by whoever runs it. Members get neither. */}
      {canDelete && (
        <View style={[styles.topActions, { top: insets.top + BACK_TOP }]}>
          {/* Both need the server (an edit re-sends it), so with no signal
              they dim and say why. */}
          {isOutgoing && (
            <GlassButton onPress={handleEdit} needsConnection size={BACK_SIZE} accessibilityLabel="Edit program">
              <SquarePenIcon size={20} color={t.tp} />
            </GlassButton>
          )}
          <GlassButton onPress={handleDelete} needsConnection size={BACK_SIZE} accessibilityLabel="Remove program">
            <TrashIcon size={20} color={DANGER_BRIGHT} />
          </GlassButton>
        </View>
      )}
      {canDecline && (
        <View style={[styles.topActions, { top: insets.top + BACK_TOP }]}>
          <GlassButton onPress={handleDecline} needsConnection size={BACK_SIZE} accessibilityLabel="Decline program">
            <TrashIcon size={20} color={DANGER_BRIGHT} />
          </GlassButton>
        </View>
      )}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: insets.top + BACK_TOP,
          // Clears whichever floats over its foot: Open in Builder, Accept,
          // Send, or nothing at all.
          paddingBottom: scrollEndPadding(
            insets.bottom + (showBuilder || showFloatingAccept || sendWords ? 100 : 40) + pinnedLift,
            barsReach,
          ),
        }}
      >
        {/* A screen title in the review screen's style, with the program's name
            on the card below rather than up here: the two screens show the
            same program from the two ends of one flow, so they open the same
            way. The spacers match the widest chrome either side (the back
            button, or Edit + Remove on the right) so the title stays centred
            and clear of both. */}
        <View style={styles.header}>
          <View style={{ width: topChromeW }} />
          <Text style={[styles.screenTitle, { color: t.tp }]} numberOfLines={1}>View Program</Text>
          <View style={{ width: topChromeW }} />
        </View>
        <OfflineBanner />

        {!loaded ? null : (!share && !sent && !clientProgram && !ownProgram) ? (
          <NeuCard dark={isDark} radius={16}>
            <Text style={[styles.bodyText, { color: t.ts, padding: 18, textAlign: "center" }]}>
              This program is no longer available.
            </Text>
          </NeuCard>
        ) : (
          <>
            {/* Name, weeks, training days and cycle length: the same card the
                review screen opens with (components/ProgramHeaderCard.tsx). It
                also says so when a legacy row has no details to show. */}
            <ProgramHeaderCard name={snapshot?.name ?? headerName} snapshot={snapshot} isDark={isDark} />

            {snapshot && (
              <View style={styles.programBody}>
                {/* The program itself, drawn by the same component the trainer's
                    review screen uses — the two are the same program seen from the
                    two ends of one flow, and must read identically. A client's
                    own program reads in their unit, as on their phone. */}
                <UnitLens isKg={clientIsKg}>
                <ProgramSnapshotView
                  snapshot={snapshot}
                  isDark={isDark}
                  afterCycle={
                    /* What the trainer wrote: the comments it came back with
                       (Send Back's box, 0054), surfaced near the top because
                       this is where the changes are weighed up, and kept once
                       they're taken; or why it was removed without a review
                       (0053). As on the request's card (reviewNoteOf). */
                    sentNote ? (
                      <NeuCard dark={isDark} radius={14} style={{ marginBottom: 18 }}>
                        <View style={styles.commentBox}>
                          <Text style={[styles.commentLabel, { color: t.ts }]}>{NOTE_LABEL[sentNote.kind]}</Text>
                          <Text style={[styles.commentBody, { color: t.tp }]}>{sentNote.note}</Text>
                        </View>
                      </NeuCard>
                    ) : null
                  }
                />
                </UnitLens>

                {/* Action row — contextual to which record (shared vs sent) and
                    its current state. Skipped for outgoing shares (Edit + Delete
                    live in the top-right header), for any state with a floating
                    bottom Accept CTA (handled below), for a client's own
                    program, which has no action at all, and for one of mine
                    picked to send, whose Send floats at the foot. */}
                {!isOutgoing && !showFloatingAccept && !clientProgram && !ownProgram && (
                <View style={styles.actionsWrap}>
                  {isSent ? (
                    sentReturned ? (
                      <GlassButton
                        brand
                        pill
                        grow
                        size={PILL_H_SM}
                        style={{ flex: 1 }}
                        contentStyle={styles.primaryContent}
                        // The program with the changes: the new one, when I
                        // saved them apart.
                        onPress={async () => router.navigate({ pathname: "/programs", params: { focus: await acceptedChangesProgramId(sent!) } })}
                      >
                        <Text style={styles.primaryBtnText}>Open in My Programs</Text>
                      </GlassButton>
                    ) : sent?.removedUnreviewedAtISO ? (
                      // A trainer took it off their list without sending it
                      // back: said here as on Sent for Review (user request,
                      // 2026-10-29), rather than "Awaiting" for good, as
                      // declined (2026-12-24, as their Remove became Decline).
                      <View style={[styles.statusInfo, { backgroundColor: `${DANGER}1A` }]}>
                        <Ionicons name="close-circle-outline" size={16} color={dangerTextColor(isDark)} />
                        <Text style={[styles.statusInfoText, { color: dangerTextColor(isDark) }]}>{sent.groupId ? "Declined by the group" : "Declined by the trainer"}</Text>
                      </View>
                    ) : (
                      <View style={[styles.statusInfo, { backgroundColor: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)" }]}>
                        <Ionicons name="time-outline" size={16} color={t.ts} />
                        <Text style={[styles.statusInfoText, { color: t.ts }]}>Awaiting trainer review</Text>
                      </View>
                    )
                  ) : accepted ? (
                    accountType === "pt" ? (
                      <GlassButton brand pill grow size={PILL_H_SM} style={{ flex: 1 }} contentStyle={styles.primaryContent} onPress={handleOpenPassDown} needsConnection>
                        {ink => (
                          <>
                            <Ionicons name="paper-plane-outline" size={16} color={ink} />
                            <Text style={[styles.primaryBtnText, { color: ink }]}>Send to my clients</Text>
                          </>
                        )}
                      </GlassButton>
                    ) : (
                      <GlassButton
                        brand
                        pill
                        grow
                        size={PILL_H_SM}
                        style={{ flex: 1 }}
                        contentStyle={styles.primaryContent}
                        onPress={() => router.navigate(
                          share?.acceptedProgramId
                            ? { pathname: "/programs", params: { focus: share.acceptedProgramId } }
                            : "/programs"
                        )}
                      >
                        <Ionicons name="folder-open-outline" size={16} color={ON_FILL} />
                        <Text style={styles.primaryBtnText}>Open in My Programs</Text>
                      </GlassButton>
                    )
                  ) : null}
                </View>
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {showFloatingAccept && (
        <Reanimated.View
          pointerEvents="box-none"
          style={[styles.floatingBtnWrap, { bottom: insets.bottom + 16 }, pinnedStyle]}
        >
          {/* The app's green button, as Join and Vote for This on a group's
              Board and the rows' Accept (user request, 2026-12-23: it was the
              slate): Accept program, Accept changes, and Got it. */}
          <GlassButton
            pill
            size={PILL_H_SM}
            brand
            onPress={showFloatingAcceptChanges ? handleApplyReturned : handleAccept}
            needsConnection
            accessibilityLabel={floatingAcceptLabel}
          >
            {ink => <Text style={[styles.primaryBtnText, { color: ink }]}>{floatingAcceptLabel}</Text>}
          </GlassButton>
        </Reanimated.View>
      )}

      {sendWords !== null && (
        <Reanimated.View
          pointerEvents="box-none"
          style={[styles.floatingBtnWrap, { bottom: insets.bottom + 16 }, pinnedStyle]}
        >
          {/* The picker's own Send (Send Program for Review, or Send Program),
              the green as Accept is here. */}
          <GlassButton
            pill
            size={PILL_H_SM}
            brand
            contentStyle={styles.primaryContent}
            onPress={handleSendPicked}
            needsConnection
            accessibilityLabel={sendWords}
          >
            {ink => (
              <>
                <SendIcon size={16} color={ink} />
                <Text style={[styles.primaryBtnText, { color: ink }]}>{sendWords}</Text>
              </>
            )}
          </GlassButton>
        </Reanimated.View>
      )}

      {showBuilder && (
        <OpenInBuilderFab bottom={insets.bottom + 24} liftStyle={pinnedStyle} isDark={isDark} onPress={offline ? alertOffline : handleEdit} />
      )}

      <RecipientPickerSheet
        visible={!!passDownTarget}
        programName={passDownTarget?.name ?? ""}
        clients={clients}
        onConfirm={handleConfirmPassDown}
        onClose={() => setPassDownTarget(null)}
      />
    </FadeScreen>
  );
}

const styles = StyleSheet.create({
  topGradient: { position: "absolute", left: 0, right: 0, zIndex: 5 },
  topActions: {
    position: "absolute",
    right: 20,
    zIndex: 10,
    flexDirection: "row",
    gap: 8,
  },
  // Same as the review screen's title row: 40 tall so the title centres on the
  // round buttons pinned beside it.
  header: {
    flexDirection: "row",
    alignItems: "center",
    height: BACK_SIZE,
    marginBottom: 24,
  },
  screenTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    textAlign: "center",
    flex: 1,
  },
  programBody: { marginTop: 18 },

  // The name card is components/ProgramHeaderCard.tsx; the cycle strip, day
  // cards, exercise rows and set rows live in components/ProgramSnapshotView.tsx,
  // along with the styles that drew them.
  bodyText: { fontFamily: FontFamily.regular, fontSize: 13 },

  actionsWrap: { flexDirection: "row", gap: 10, marginTop: 18 },
  statusInfo: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 14 },
  statusInfoText: { fontFamily: FontFamily.semibold, fontSize: 13 },
  commentBox: { padding: 14, gap: 6 },
  commentLabel: { fontFamily: FontFamily.semibold, fontSize: 10, letterSpacing: 0.8 },
  commentBody: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 19 },
  primaryContent: { gap: 8 },
  primaryBtnText: { fontFamily: FontFamily.bold, fontSize: 16, color: ON_FILL, letterSpacing: 0.3 },
  floatingBtnWrap: { position: "absolute", left: 20, right: 20, zIndex: 20 },
});
