// app/trainer/programs.tsx
//
// A trainer's programs, opened from the Programs card at the top of their
// Trainer tab (components/trainer/ProgramsCard.tsx; user decisions, 2026-10-21,
// the Trainer Page canvas): Send a Program, then what's waiting on them (TO
// ACCEPT: programs sent to them, the green Accept; TO REVIEW: the white Review
// button), the programs sent to them they've taken (ADDED), what they've
// reviewed (REVIEWED: sent back, or taken up), and everything they've sent
// (SENT: who's accepted it), with the archive top right. They were sections at
// the foot of the Trainer tab, under every client, so the more clients a
// trainer had the further away they were.
//
// TO ACCEPT and ADDED are a gym user's Programs page's (app/trainer/received.tsx)
// for a trainer (user decision, 2026-10-29): a program sent to a trainer, by
// another trainer or through a group, was only at the foot of My Trainers,
// with nothing anywhere to say it had come, so it seemed never to arrive. An
// added one's Send passes it on (it was My Trainers' "Send to my clients").
//
// Each program is a card of its own (components/trainer/ProgramRow.tsx, shared
// with a gym user's program pages; user request, 2026-12-24, when they were
// rows in one card per section). One sent to me, waiting on me or taken, is
// always open (ProgramCard): its cycle, View Program and the green Accept
// (Send once it's mine) along its foot, and a bin at its top right. The rest
// open in place on a tap (ProgramRow): a review shows its cycle with Review and
// Remove; a send shows its cycle, who it went to and who's accepted, with View
// Program and Remove. Remove is Archive or Delete on what I sent, Remove for
// good on what I was asked to review (there's no archive for a review: it's
// reviewed or removed, user decision, 2026-11-05), and a hide on this phone on
// what was sent to me. The filter beside the archive (components/trainer/ProgramFilter.tsx;
// user request, 2026-12-24) keeps what's with one client, either way, and the
// programs whose names hold what's typed, in every list; a group's Programs
// page and a gym user's have the plain search (components/PageSearch.tsx).
//
// It reads and saves the same page copy as the Trainer tab (utils/trainerHub.ts),
// so it opens at once on what the tab last saw.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert, Keyboard, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, View, type ScrollViewInstance,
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
import ArchiveButton from "../../components/ArchiveButton";
import OfflineBanner from "../../components/OfflineBanner";
import KeyboardDismissButton from "../../components/KeyboardDismissButton";
import { PageSearchButton, cornerRoom } from "../../components/PageSearch";
import Avatar from "../../components/Avatar";
import SendIcon from "../../components/icons/SendIcon";
import ProgramsIcon from "../../components/icons/ProgramsIcon";
import GroupAvatar from "../../components/trainer/GroupAvatar";
import ProgramRow, {
  CycleStrip, ProgramCard, ProgramList, RecipientList, RowActions, StatusPill,
} from "../../components/trainer/ProgramRow";
import RecipientPickerSheet from "../../components/trainer/RecipientPickerSheet";
import RemoveReviewSheet from "../../components/trainer/RemoveReviewSheet";
import { ClientFilterSheet, ProgramFilterPanel, useProgramFilter } from "../../components/trainer/ProgramFilter";
import { SectionHeading, SectionSearchField, useSectionSearch } from "../../components/trainer/SectionSearch";
import ReviewNote from "../../components/trainer/ReviewNote";
import ReviewStatusPill, { reviewStatusLabel } from "../../components/trainer/ReviewStatusPill";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { PILL_H_SM } from "../../constants/buttons";
import { PROGRAMS_KEY, type SavedProgram } from "../../constants/programs";
import { useTheme } from "../../contexts/ThemeContext";
import { useAuth } from "../../contexts/AuthContext";
import { scheduleCloudPush } from "../../lib/syncManager";
import { EMPTY_PT_HUB, fetchPTHub, peekPTHub, savePTHub, type PTHubData } from "../../utils/trainerHub";
import {
  acceptedChangesProgramId,
  acceptSharedProgramBatch,
  appendSharedPrograms,
  removeReceivedShare,
  removeSharedProgramBatch,
  ReviewChangedError,
  setSendBatchArchived,
  ShareUnavailableError,
  type Accepted,
  type AssignedPT,
  type Client,
  type SentProgram,
  type SharedProgram,
} from "../../utils/trainerStore";
import { takeFailedTitle, takeReturnedReview, type TakenReview } from "../../utils/reviewAccept";
import {
  batchKeyOf,
  filterTrainerPage,
  firstName,
  programsWithCount,
  receivedReviews,
  reviewStage,
  sendBatches,
  sentToSummary,
  shareEntriesFor,
  shareRejected,
  textsMatch,
  trainerProgramLists,
  type FromTrainerItem,
  type RecipientChoice,
  type SendBatch,
  type TrainerPageLists,
} from "../../utils/trainerLists";
import { askRemoveReturned, confirmTakeBack, removeReviewForTrainer } from "../../utils/reviewRemoval";
import { getJSON } from "../../utils/storage";
import { acceptedWords, copyFor } from "../../utils/programCopies";
import { archiveShareChoice, removeReceivedWords } from "../../utils/removeShare";
import { askArchiveOrDelete } from "../../utils/archiveChoice";
import { alertMessage } from "../../utils/errors";
import { fmtAgo } from "../../utils/dates";

/** Someone I'm connected with, as a row's face draws them. */
type Person = Pick<Client, "id" | "name" | "initials" | "photoUri">;

const NO_TRAINERS: AssignedPT[] = [];
const NO_REQUESTS: SentProgram[] = [];

/** A program someone sent me, always open (components/trainer/ProgramRow.tsx
 *  ProgramCard): the green Accept and Decline while it waits on me; once it's
 *  mine, Send passes it on and the bin takes it off the list. */
function ReceivedCard({ share, person, groupPhotoUri, meta, onAccept, onView, onSend, onRemove }: {
  share: SharedProgram;
  /** Who sent it, when they're someone I'm connected with. */
  person: Person | null;
  /** The photo of the group it came through, if it has one. */
  groupPhotoUri?: string;
  /** Who it's from (or the group it came through), and when. */
  meta: string;
  onAccept: () => void;
  onView: () => void;
  onSend: () => void;
  onRemove: () => void;
}) {
  const { isDark } = useTheme();
  const accepted = !!share.acceptedAtISO;

  return (
    <ProgramCard
      accessibilityLabel={`${share.programName}, ${meta}${accepted ? ", added to your programs" : ""}`}
      // The face matches the line under the name: the group it came through,
      // or the person it's from (the people mark for someone since gone).
      leading={!share.groupId && person ? (
        <Avatar
          uri={person.photoUri}
          initials={person.initials}
          size={36}
          colorKey={person.id}
          textStyle={styles.avatarText}
        />
      ) : (
        <GroupAvatar uri={groupPhotoUri} size={36} isDark={isDark} colorKey={share.groupId} />
      )}
      title={share.programName}
      meta={meta}
      onRemove={onRemove}
      removeLabel={accepted ? `Remove ${share.programName} from this list` : `Decline ${share.programName}`}
      // Not accepted: it's turned down, which the sender has to hear
      // (removeReceivedShare), so it says Decline. Accepted: a hide on this
      // phone.
      removeNeedsConnection={!accepted}
      decline={!accepted}
    >
      <CycleStrip cycle={share.programSnapshot?.cyclePattern ?? []} />
      <RowActions
        onOpen={onView}
        accessibilityLabel={accepted ? `Open ${share.programName} in your programs` : `View ${share.programName}`}
        accept={accepted
          ? { label: "Send", onPress: onSend, accessibilityLabel: `Send ${share.programName} to your clients` }
          : { onPress: onAccept, accessibilityLabel: `Accept ${share.programName}` }}
      />
    </ProgramCard>
  );
}

/** My own request, back with a trainer's changes, always open: what they
 *  wrote, See Changes and the green Accept, which takes them into my program
 *  (Got it, when it came back with none). A gym user's Programs page's card
 *  (app/trainer/received.tsx). */
function ReturnedCard({ review, meta, onAccept, onView, onRemove }: {
  review: SentProgram;
  meta: string;
  onAccept: () => void;
  onView: () => void;
  onRemove: () => void;
}) {
  return (
    <ProgramCard
      accessibilityLabel={`${review.programName}, your program back reviewed, ${meta}`}
      title={review.programName}
      meta={meta}
      onRemove={onRemove}
      removeLabel={`Remove ${review.programName} from this list`}
      removeNeedsConnection={false}
    >
      {/* What the trainer wrote as they sent it back (Send Back's box). */}
      <ReviewNote review={review} />
      <CycleStrip cycle={review.programSnapshot?.cyclePattern ?? []} />
      <RowActions
        label={review.noChanges ? undefined : "See Changes"}
        onOpen={onView}
        accessibilityLabel={review.noChanges ? `View ${review.programName}` : `See the changes to ${review.programName}`}
        accept={review.noChanges
          ? { label: "Got it", onPress: onAccept, accessibilityLabel: `Got it: ${review.programName} was reviewed with no changes` }
          : { onPress: onAccept, accessibilityLabel: `Accept the changes to ${review.programName}` }}
      />
    </ProgramCard>
  );
}

/** One of my own requests in SENT FOR REVIEW: still waiting, removed without a
 *  review, or taken up (ReviewStatusPill). Remove takes one waiting back from
 *  the trainers, clears one not reviewed, and hides one taken up. */
function RequestRow({ review, meta, open, onToggle, onView, onRemove }: {
  review: SentProgram;
  meta: string;
  open: boolean;
  onToggle: () => void;
  onView: () => void;
  onRemove: () => void;
}) {
  const stage = reviewStage(review);
  const accepted = stage === "accepted";
  return (
    <ProgramRow
      open={open}
      onToggle={onToggle}
      accessibilityLabel={`${review.programName}, ${reviewStatusLabel(review).toLowerCase()}, ${meta}`}
      title={review.programName}
      meta={meta}
      trailing={<ReviewStatusPill review={review} />}
    >
      {/* Why it wasn't reviewed, or, once taken, the comments it came back
          with (kept to re-read: user decision, 2026-11-06). */}
      <ReviewNote review={review} />
      <CycleStrip cycle={review.programSnapshot?.cyclePattern ?? []} />
      <RowActions
        onOpen={onView}
        onRemove={onRemove}
        accessibilityLabel={accepted ? `Open ${review.programName} in your programs` : `View ${review.programName}`}
        removeLabel={stage === "awaiting" ? `Take ${review.programName} back` : `Remove ${review.programName} from this list`}
        // Taking one back, or clearing one not reviewed, deletes it (the
        // server's); one taken up is a hide on this phone.
        removeNeedsConnection={!accepted}
      />
    </ProgramRow>
  );
}

/** One program sent to me for review (components/trainer/ProgramRow.tsx). */
function ReviewRow({ review, sender, groupPhotoUri, from, open, onToggle, onOpen, onRemove }: {
  review: SentProgram;
  /** Who asked, when they're someone I'm connected with. */
  sender: Person | null;
  /** Otherwise the photo of the group it came through, or the people mark. */
  groupPhotoUri?: string;
  /** The line under its name: who it's from, or the group it came through. */
  from: string;
  open: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const { isDark } = useTheme();
  const awaiting = reviewStage(review) === "awaiting";

  return (
    <ProgramRow
      open={open}
      onToggle={onToggle}
      accessibilityLabel={`${review.programName}, ${from}, ${reviewStatusLabel(review).toLowerCase()}`}
      leading={sender ? (
        <Avatar
          uri={sender.photoUri}
          initials={sender.initials}
          size={36}
          colorKey={sender.id}
          textStyle={styles.avatarText}
        />
      ) : (
        <GroupAvatar uri={groupPhotoUri} size={36} isDark={isDark} colorKey={review.groupId} />
      )}
      title={review.programName}
      meta={`${from} · ${fmtAgo(review.sentAtISO)}`}
      // Waiting on me: Review in clear glass, the small twin of the one the
      // open row shows beside Decline, so it shrinks away as the row opens
      // (user decisions, 2026-10-22, when it was orange, and 2026-12-24, when
      // it was a white pill). Done: where it stands, as everywhere else.
      button={awaiting ? { label: "Review", onPress: onOpen, accessibilityLabel: `Review ${review.programName}` } : undefined}
      trailing={awaiting ? undefined : <ReviewStatusPill review={review} />}
    >
      <CycleStrip cycle={review.programSnapshot?.cyclePattern ?? []} />
      <RowActions
        label="Review"
        onOpen={onOpen}
        onRemove={onRemove}
        accessibilityLabel={awaiting ? `Review ${review.programName}` : `Review ${review.programName}, already sent back`}
        // Not sent back yet, taking it off my list turns the request down:
        // Decline, its own word with no bin (user request, 2026-12-24).
        decline={awaiting}
        removeLabel={`${awaiting ? "Decline" : "Remove"} ${review.programName}`}
      />
    </ProgramRow>
  );
}

/** One send: a program sent at one moment, to one person, several, or a group. */
function SentRow({ batch, sentTo, nameFor, open, onToggle, onView, onRemove }: {
  batch: SendBatch;
  /** "Morning Crew · 6 members" or "3 clients": worked out by the caller,
   *  which holds the group list. */
  sentTo: string;
  nameFor: (clientId: string) => string;
  open: boolean;
  onToggle: () => void;
  onView: () => void;
  onRemove: () => void;
}) {
  // One person, who turned it down: Rejected, in red (user request,
  // 2026-11-06). Several: how many have it, and the red circles inside say
  // who turned it down.
  const rejected = batch.total === 1 && batch.rejectedCount === 1;
  const label = batch.allAccepted ? "Accepted" : rejected ? "Rejected" : `${batch.acceptedCount}/${batch.total} accepted`;

  return (
    <ProgramRow
      open={open}
      onToggle={onToggle}
      accessibilityLabel={`${batch.programName}, ${label}`}
      title={batch.programName}
      // Where it went belongs on the closed row: it's the first thing you want
      // to know, and behind a tap you'd open every one to find out.
      meta={`Sent ${fmtAgo(batch.sentAtISO)} · ${sentTo}`}
      trailing={<StatusPill label={label} done={batch.allAccepted} alert={rejected} />}
    >
      <CycleStrip cycle={batch.programSnapshot?.cyclePattern ?? []} />
      <RecipientList entries={batch.entries} nameFor={nameFor} />
      <RowActions
        onOpen={onView}
        onRemove={onRemove}
        accessibilityLabel={`View ${batch.programName}`}
        removeLabel={`Remove ${batch.programName}`}
      />
    </ProgramRow>
  );
}

export default function TrainerProgramsScreen() {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const router = useRouter();
  const { userId } = useAuth();
  const owner = userId ?? "";

  // The Trainer tab's page copy (utils/trainerHub.ts): this page opens on it,
  // refreshes it, and saves what changes here (a removed send, a new one) so
  // the tab shows it too.
  const [hub, setHub] = useState<PTHubData | null>(() => peekPTHub(owner));
  const loaded = hub !== null;
  const { clients, reviews, groupReviews, sharedOut, groups, groupMemberships, groupFaces, coachedGroupIds, myUid } = hub ?? EMPTY_PT_HUB;
  const trainers = hub?.trainers ?? NO_TRAINERS;
  const myRequests = hub?.myRequests ?? NO_REQUESTS;
  const dismissedKeys = hub?.dismissedKeys;
  const dismissed = useMemo(() => new Set(dismissedKeys ?? []), [dismissedKeys]);
  // My own programs, for the send sheet. Local, so not part of the hub.
  const [myPrograms, setMyPrograms] = useState<SavedProgram[]>([]);

  useEffect(() => {
    if (hub) savePTHub(owner, hub);
  }, [hub, owner]);

  useFocusEffect(useCallback(() => {
    let cancelled = false;
    void fetchPTHub(owner).then(next => { if (!cancelled) setHub(next); });
    void getJSON<SavedProgram[]>(PROGRAMS_KEY, []).then(progs => {
      if (!cancelled) setMyPrograms(Array.isArray(progs) ? progs : []);
    });
    return () => { cancelled = true; };
  }, [owner]));

  // Pull down for what the server says now: a review someone just sent, a
  // client who's just accepted. Its own read (`fresh`), never a shared one.
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const [next, progs] = await Promise.all([
      fetchPTHub(owner, { fresh: true }),
      getJSON<SavedProgram[]>(PROGRAMS_KEY, []),
    ]);
    setHub(next);
    setMyPrograms(Array.isArray(progs) ? progs : []);
    setRefreshing(false);
  }, [owner]);

  const allReviews = useMemo(() => receivedReviews(reviews, groupReviews), [reviews, groupReviews]);
  const toReview = useMemo(() => allReviews.filter(r => reviewStage(r) === "awaiting"), [allReviews]);
  const reviewed = useMemo(() => allReviews.filter(r => reviewStage(r) !== "awaiting"), [allReviews]);
  const batches = useMemo(() => sendBatches(sharedOut), [sharedOut]);
  // What's coming TO me: TO ACCEPT (my own requests sent back, then programs
  // sent to me), ADDED, and my own requests in SENT FOR REVIEW.
  const mine = useMemo(() => trainerProgramLists(sharedOut, myRequests, dismissed), [sharedOut, myRequests, dismissed]);

  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const toggleRow = useCallback((key: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setOpenRows(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }, []);

  /** Everyone I'm connected with, for who a program sent to me is from: my
   *  clients and the trainers coaching me. */
  const personById = useMemo(() => {
    const by = new Map<string, Person>();
    for (const p of trainers) by.set(p.id, p);
    for (const c of clients) by.set(c.id, c);
    return by;
  }, [trainers, clients]);

  /** Who asked, when they're on my roster. */
  const senderOf = useCallback(
    (r: SentProgram) => (r.senderId ? personById.get(r.senderId) ?? null : null),
    [personById],
  );

  /** The photo of the group a review came through, if it has one. */
  const groupPhotoOf = useCallback(
    (r: SentProgram) => (r.groupId ? groups.find(g => g.id === r.groupId)?.photoUri : undefined),
    [groups],
  );

  /** The line under a review's name: the group it came through (looked up
   *  live, so a rename carries; a group since left still names itself as one),
   *  or who sent it. */
  const fromOf = useCallback((r: SentProgram) => {
    if (r.groupId) return groups.find(g => g.id === r.groupId)?.name ?? "A group";
    const sender = senderOf(r);
    return sender ? `From ${sender.name}` : "From a client";
  }, [groups, senderOf]);

  /** Open a review. A group one has to carry its groupId: the review screen
   *  looks a direct review up in my own inbox, where a group's row (addressed
   *  to the group's owner) isn't. */
  const openReview = useCallback((r: SentProgram) => {
    router.navigate({
      pathname: "/trainer/review/[id]",
      params: r.groupId ? { id: r.id, groupId: r.groupId } : { id: r.id },
    });
  }, [router]);

  /**
   * Take a program off my reviews for good: RemoveReviewSheet's Remove, with a
   * message to the person who asked while it hasn't been sent back. Where it
   * reaches depends on where it came from, and the sheet says which, because
   * the two reach different people:
   *
   *   a GROUP review — off the group's queue, for every coach of the group
   *     (`set_group_review_completed`, coach-only at the database).
   *   a 1:1 review — off MY list only (dismissReceivedReview).
   *
   * Either way the person who sent it keeps their copy and any feedback, and
   * can still accept what was sent back. The sheet says where it stands
   * (removeReviewNote), and warns when it hasn't been sent back yet, since
   * removing it then leaves them with a review nobody did.
   */
  const [removingReview, setRemovingReview] = useState<SentProgram | null>(null);
  // The keyboard goes first, before any sheet this page opens: a search left
  // it up, and the sheet would open over it with the field behind still
  // taking what's typed (the group page's member menu's way).
  const handleRemoveReview = useCallback((entry: SentProgram) => {
    Keyboard.dismiss();
    setRemovingReview(entry);
  }, []);
  const removingAsker = removingReview ? senderOf(removingReview) : null;
  const removeReview = useCallback(async (entry: SentProgram, note: string | null) => {
    if (!(await removeReviewForTrainer(entry, note))) return;
    setHub(h => h && (entry.groupId
      ? { ...h, groupReviews: h.groupReviews.filter(r => r.id !== entry.id) }
      : { ...h, reviews: h.reviews.filter(r => r.id !== entry.id) }));
  }, []);

  const sentToOf = useCallback((b: SendBatch) => (b.groupId
    ? `${groups.find(g => g.id === b.groupId)?.name ?? "a group"} · ${b.total} member${b.total === 1 ? "" : "s"}`
    : `${b.total} client${b.total === 1 ? "" : "s"}`), [groups]);

  /** Who a send went to, by name. A group's reaches people who aren't my
   *  clients (a fellow trainer, someone I'm not connected to): named when I
   *  know them, otherwise as one of the group. */
  const nameFor = useCallback(
    (clientId: string, groupId?: string) => personById.get(clientId)?.name ?? (groupId ? "Group member" : "Removed client"),
    [personById],
  );

  /** Remove on a send: Archive it (off this list and every recipient's, until
   *  it's restored from the archive) or Delete it for good. Accepted copies are
   *  untouched either way. */
  const handleUnshareBatch = useCallback((batch: SendBatch) => {
    const prompt = archiveShareChoice({
      programName: batch.programName,
      recipients: batch.groupId
        ? `${groups.find(g => g.id === batch.groupId)?.name ?? "this group"}`
        : `${batch.total} client${batch.total === 1 ? "" : "s"}`,
      total: batch.total,
      accepted: batch.acceptedCount,
    });
    const drop = () => setHub(h => h && { ...h, sharedOut: h.sharedOut.filter(s => batchKeyOf(s) !== batch.key) });
    askArchiveOrDelete({
      title: prompt.title,
      body: prompt.body,
      onArchive: async () => {
        try {
          await setSendBatchArchived(batch.key, true);
        } catch (e) {
          Alert.alert("Couldn't archive it", alertMessage(e, "Check your connection and try again."));
          return;
        }
        drop();
      },
      onDelete: async () => {
        try {
          await removeSharedProgramBatch(batch.key);
        } catch (e) {
          Alert.alert("Couldn't remove it", alertMessage(e, "Check your connection and try again."));
          return;
        }
        drop();
      },
    });
  }, [groups]);

  // Sending: pick a program, then who gets it, two steps of one sheet
  // (components/trainer/RecipientPickerSheet.tsx).
  /** Send a Program: opened on which program. Send on a program someone sent
   *  me starts at who gets it, with no step before it. */
  const [sendOpen, setSendOpen] = useState(false);
  const [pendingProgram, setPendingProgram] = useState<SavedProgram | null>(null);
  const closeSend = useCallback(() => { setSendOpen(false); setPendingProgram(null); }, []);

  // The groups the send sheet offers: the ones I may send to (mine, and those
  // I'm a trainer in), each sent to as its own page sends (shareEntriesFor),
  // with its faces, so it shows who's in it as its Trainer tab card does. A
  // copy saved before the hub knew my roles offers the ones I own.
  const recipientGroups = useMemo(() => {
    const coached = new Set(coachedGroupIds ?? groups.filter(g => g.isOwner).map(g => g.id));
    return groups.filter(g => coached.has(g.id)).map(g => ({
      id: g.id,
      name: g.name,
      memberIds: groupMemberships[g.id] ?? [],
      photoUri: g.photoUri,
      faces: groupFaces?.[g.id],
    }));
  }, [groups, coachedGroupIds, groupMemberships, groupFaces]);

  /** On to who gets it, or with no one to send it to, `close` slides the sheet
   *  it was picked in away (Send on a program's row has none up yet). */
  const handleProgramPicked = useCallback((program: SavedProgram, close?: () => void) => {
    if (clients.length === 0 && recipientGroups.length === 0) {
      close?.();
      Alert.alert("No one to send to", "Add a client or a group before sending a program.");
      return;
    }
    setPendingProgram(program);
  }, [clients, recipientGroups]);

  const handleConfirmRecipients = useCallback(async (choice: RecipientChoice) => {
    if (!pendingProgram) return;
    const entries = shareEntriesFor(
      pendingProgram,
      choice,
      { clientIds: clients.map(c => c.id), groupMembers: groupMemberships, myUid },
      Date.now(),
    );
    if (entries.length === 0) {
      Alert.alert("No recipients", "Add a client before sending a program.");
      return;
    }
    let sent: SharedProgram[];
    try {
      sent = await appendSharedPrograms(entries);
    } catch (e) {
      // Real-account sends go through the server and genuinely fail offline:
      // don't pretend it worked.
      Alert.alert("Couldn't send program", alertMessage(e, "Check your connection and try again."));
      return;
    }
    // As saved, with the server's ids: the ones made here are placeholders,
    // and View Program on the new send opened nothing until the page reloaded
    // (user report, 2026-11-12).
    setHub(h => h && { ...h, sharedOut: [...sent, ...h.sharedOut] });
    const groupNames = choice.groupIds
      .filter(id => entries.some(e => e.groupId === id))
      .map(id => groups.find(g => g.id === id)?.name ?? "a group");
    const oneByOne = entries.filter(e => !e.groupId).length;
    Alert.alert("Program Sent", `"${pendingProgram.name}" was sent to ${sentToSummary(groupNames, oneByOne)}.`);
    closeSend();
  }, [pendingProgram, clients, groupMemberships, myUid, groups, closeSend]);

  // ── Programs sent to me ──

  /** The line under a program sent to me: who it's from (or the group it came
   *  through, looked up live, so a renamed group reads correctly on old sends),
   *  and when. */
  const receivedMeta = useCallback((s: SharedProgram) => {
    // Turned down (removed, or taken once and deleted since), on another phone
    // or before a restore: Accept still takes it.
    if (shareRejected(s)) return "You removed it";
    const when = fmtAgo(s.sentAtISO);
    if (s.groupId) return `${groups.find(g => g.id === s.groupId)?.name ?? "A group"} · ${when}`;
    const from = s.receivedFromCoachId ? personById.get(s.receivedFromCoachId)?.name : undefined;
    return from ? `From ${from} · ${when}` : `Sent ${when}`;
  }, [groups, personById]);

  /** Off my lists, on this phone: a removal, or a send that's gone. */
  const dropReceived = useCallback((key: string) => {
    setHub(h => h && { ...h, sharedOut: h.sharedOut.filter(s => !(s.receivedFromCoachId && batchKeyOf(s) === key)) });
  }, []);

  // Accepts in flight, by send: a second tap while the first is still on its
  // way would otherwise say "added" twice (the store adds it once either way).
  const accepting = useRef(new Set<string>());

  const handleAcceptReceived = useCallback(async (share: SharedProgram) => {
    const key = batchKeyOf(share);
    if (share.acceptedAtISO || accepting.current.has(key)) return;
    accepting.current.add(key);
    let accepted: Accepted;
    try {
      accepted = await acceptSharedProgramBatch(key);
    } catch (e) {
      Alert.alert("Couldn't add program", alertMessage(e, "Check your connection and try again."));
      // Deleted or archived since this row was drawn: it's gone, so is its row.
      if (e instanceof ShareUnavailableError) dropReceived(key);
      return;
    } finally {
      accepting.current.delete(key);
    }
    scheduleCloudPush(); // the accept materialised/updated @avenas/programs (a synced key)
    const acceptedAt = new Date().toISOString();
    setHub(h => h && {
      ...h,
      sharedOut: h.sharedOut.map(s => (s.receivedFromCoachId && batchKeyOf(s) === key
        ? { ...s, acceptedAtISO: acceptedAt, acceptedProgramId: accepted.programId ?? undefined, deletedByRecipientAtISO: undefined }
        : s)),
    });
    // One of my programs now, so the send sheet offers it too.
    void getJSON<SavedProgram[]>(PROGRAMS_KEY, []).then(progs => setMyPrograms(Array.isArray(progs) ? progs : []));
    const words = acceptedWords(share.programName, accepted.again);
    Alert.alert(words.title, words.body);
  }, [dropReceived]);

  /**
   * Take a program someone sent me off these lists. One I've accepted only
   * leaves them, on this phone (DISMISSED_SHARES_KEY): my copy stays in My
   * Programs, and the sender still sees I have it. One I haven't, I've turned
   * down, and the sender sees it Rejected (removeReceivedShare; user request,
   * 2026-11-06). The prompt says which, because the two lose different things:
   * nothing once it's accepted, the chance to (until an update) if it isn't.
   */
  const handleRemoveReceived = useCallback((share: SharedProgram) => {
    const from = share.receivedFromCoachId ? personById.get(share.receivedFromCoachId)?.name : undefined;
    const words = removeReceivedWords({
      programName: share.programName,
      accepted: !!share.acceptedAtISO,
      sender: from ? firstName(from) : "The trainer who sent it",
    });
    Alert.alert(words.title, words.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: words.action,
        style: "destructive",
        onPress: async () => {
          try {
            // Hides this version: an update brings it back (dismissKeyOf).
            await removeReceivedShare(share);
          } catch (e) {
            Alert.alert(`Couldn't ${words.action.toLowerCase()} it`, alertMessage(e, "Check your connection and try again."));
            return;
          }
          dropReceived(batchKeyOf(share));
        },
      },
    ]);
  }, [dropReceived, personById]);

  /** View opens the program itself, or once it's accepted my copy in My
   *  Programs, since that's the one I'll be working from. */
  const viewReceived = useCallback((s: SharedProgram) => {
    router.navigate(
      s.acceptedAtISO
        ? (s.acceptedProgramId ? { pathname: "/programs", params: { focus: s.acceptedProgramId } } : "/programs")
        : { pathname: "/program-view", params: { sharedId: s.id } },
    );
  }, [router]);

  /** Send, on one I've taken: my copy as it stands now (I may have changed it
   *  since), the one its View opens, through the same sheet as Send a Program. */
  const handleSendOn = useCallback(async (s: SharedProgram) => {
    const progs = await getJSON<SavedProgram[]>(PROGRAMS_KEY, []);
    const origin = s.senderId ? `${s.senderId}|${s.programId}` : undefined;
    const copy = progs.find(p => p.id === s.acceptedProgramId) ?? copyFor(progs.filter(p => !!origin && p.shareOrigin === origin));
    if (!copy) {
      Alert.alert("Program not found", "The accepted program no longer exists in your library.");
      return;
    }
    Keyboard.dismiss();
    handleProgramPicked(copy);
  }, [handleProgramPicked]);

  const renderReceived = (s: SharedProgram) => (
    <ReceivedCard
      key={`p:${s.id}`}
      share={s}
      person={s.receivedFromCoachId ? personById.get(s.receivedFromCoachId) ?? null : null}
      groupPhotoUri={s.groupId ? groups.find(g => g.id === s.groupId)?.photoUri : undefined}
      meta={receivedMeta(s)}
      onAccept={() => handleAcceptReceived(s)}
      onView={() => viewReceived(s)}
      onSend={() => void handleSendOn(s)}
      onRemove={() => handleRemoveReceived(s)}
    />
  );

  // ── Reviews I've asked for ──

  /** The line under one of my requests: where it went and where it stands. A
   *  group's name is looked up live, so a renamed group reads correctly. */
  const requestMeta = useCallback((r: SentProgram) => {
    const stage = reviewStage(r);
    const group = r.groupId ? groups.find(g => g.id === r.groupId)?.name ?? "a group" : undefined;
    const to = !r.groupId && r.recipientId ? personById.get(r.recipientId)?.name : undefined;
    if (stage === "returned") {
      const when = fmtAgo(r.returnedAtISO ?? r.sentAtISO);
      if (group) return `Back from ${group}${r.noChanges ? ", no changes" : ""} · ${when}`;
      if (r.noChanges) return to ? `Reviewed by ${to}, no changes · ${when}` : `Reviewed, no changes · ${when}`;
      return to ? `Back with ${to}'s changes · ${when}` : `Back with changes · ${when}`;
    }
    if (stage === "accepted") {
      // Seen, for one with no changes: there were none to add.
      return r.noChanges
        ? `Reviewed with no changes · ${fmtAgo(r.returnedAtISO ?? r.sentAtISO)}`
        : `Changes added ${fmtAgo(r.appliedAtISO ?? r.returnedAtISO ?? r.sentAtISO)}`;
    }
    // Taken off their list without a review: who declined it (user decision,
    // 2026-12-24, as a trainer's Remove became Decline).
    if (stage === "removed") {
      const when = fmtAgo(r.removedUnreviewedAtISO ?? r.sentAtISO);
      if (group) return `${group} declined it · ${when}`;
      return to ? `${to} declined it · ${when}` : `Declined · ${when}`;
    }
    const when = fmtAgo(r.sentAtISO);
    if (group) return `Sent to ${group} ${when}`;
    return to ? `Sent to ${to} ${when}` : `Sent ${when}`;
  }, [groups, personById]);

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
    const appliedAt = new Date().toISOString();
    setHub(h => h && { ...h, myRequests: (h.myRequests ?? []).map(r => (r.id === entry.id ? { ...r, appliedAtISO: appliedAt } : r)) });
    if (taken.programsChanged) {
      scheduleCloudPush(); // applyReturnedProgram wrote @avenas/programs (a synced key)
      void getJSON<SavedProgram[]>(PROGRAMS_KEY, []).then(progs => setMyPrograms(Array.isArray(progs) ? progs : []));
    }
    if (taken.words) Alert.alert(taken.words.title, taken.words.body);
  }, [onRefresh]);

  /** Off these lists, on this phone (this version: an update brings it back). */
  const handleRemoveReturned = useCallback((entry: SentProgram) => {
    askRemoveReturned(entry, key => {
      setHub(h => h && ((h.dismissedKeys ?? []).includes(key) ? h : { ...h, dismissedKeys: [...(h.dismissedKeys ?? []), key] }));
    });
  }, []);

  /** Take one still waiting back from the trainers it went to, or clear one
   *  they removed without a review. Either deletes it; my program stays
   *  (utils/reviewRemoval.ts confirmTakeBack, every page's). */
  const handleWithdraw = useCallback((entry: SentProgram) => {
    void confirmTakeBack(entry).then(gone => {
      if (gone) setHub(h => h && { ...h, myRequests: (h.myRequests ?? []).filter(r => r.id !== entry.id) });
    });
  }, []);

  /** View one of my requests: once its changes are in, my own program with
   *  them (the new one, when I saved them apart); before, what I sent or what
   *  came back (the program page finds a group's through the group). */
  const viewRequest = useCallback(async (r: SentProgram) => {
    router.navigate(r.appliedAtISO
      ? { pathname: "/programs", params: { focus: await acceptedChangesProgramId(r) } }
      : { pathname: "/program-view", params: r.groupId ? { sentId: r.id, groupId: r.groupId } : { sentId: r.id } });
  }, [router]);

  const renderToAccept = (item: FromTrainerItem) => {
    if (item.kind === "program") return renderReceived(item.share);
    const r = item.review;
    return (
      <ReturnedCard
        key={`m:${r.id}`}
        review={r}
        meta={requestMeta(r)}
        onAccept={() => handleApplyReturned(r)}
        onView={() => viewRequest(r)}
        onRemove={() => handleRemoveReturned(r)}
      />
    );
  };

  const renderRequest = (r: SentProgram) => (
    <RequestRow
      key={`q:${r.id}`}
      review={r}
      meta={requestMeta(r)}
      open={openRows.has(`q:${r.id}`)}
      onToggle={() => toggleRow(`q:${r.id}`)}
      onView={() => viewRequest(r)}
      onRemove={() => (reviewStage(r) === "accepted" ? handleRemoveReturned(r) : handleWithdraw(r))}
    />
  );

  const renderReview = (r: SentProgram) => (
    <ReviewRow
      key={r.id}
      review={r}
      sender={senderOf(r)}
      groupPhotoUri={groupPhotoOf(r)}
      from={fromOf(r)}
      open={openRows.has(`r:${r.id}`)}
      onToggle={() => toggleRow(`r:${r.id}`)}
      onOpen={() => openReview(r)}
      onRemove={() => handleRemoveReview(r)}
    />
  );

  // The filter at the top right (components/trainer/ProgramFilter.tsx): a
  // client, and words in a program's name, over every list. It goes back to
  // the page's top as it opens.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const filter = useProgramFilter(scrollRef, clients);
  const { query, client: pickedClient } = filter;
  const [clientsOpen, setClientsOpen] = useState(false);
  const lists = useMemo<TrainerPageLists>(() => ({
    toAccept: mine.toAccept,
    toReview,
    added: mine.added,
    reviewed,
    sentForReview: mine.sentForReview,
    batches,
  }), [mine, toReview, reviewed, batches]);
  const shown = useMemo(
    () => filterTrainerPage(lists, { personId: pickedClient?.id ?? null, query }),
    [lists, pickedClient, query],
  );
  const countFor = useCallback((clientId: string) => programsWithCount(lists, clientId), [lists]);

  // TO REVIEW's own search, from its heading (components/trainer/
  // SectionSearch.tsx): who asked, or the group it came through, and the
  // program, within what the filter shows. The section stays while its search
  // is open, so the field isn't taken from under the thumb when nothing
  // matches.
  const reviewSearch = useSectionSearch(scrollRef);
  const reviewTyped = reviewSearch.query.trim();
  const reviewsShown = useMemo(
    () => shown.toReview.filter(r => textsMatch([r.programName, senderOf(r)?.name, r.groupId ? fromOf(r) : null], reviewTyped)),
    [shown.toReview, reviewTyped, senderOf, fromOf],
  );
  const reviewSection = shown.toReview.length > 0 || (reviewSearch.open && toReview.length > 0);
  const reviewNoMatch = reviewTyped !== "" && reviewsShown.length === 0 ? `No programs to review match “${reviewTyped}”.` : null;

  const nothingYet = loaded && allReviews.length === 0 && batches.length === 0
    && mine.toAccept.length === 0 && mine.added.length === 0 && mine.sentForReview.length === 0;
  // A client picked, or something typed, that nothing on the page has.
  const typed = query.trim();
  const noMatch = loaded && !nothingYet && (typed !== "" || pickedClient !== null)
    && Object.values(shown).every(list => list.length === 0);
  const noMatchWords = pickedClient
    ? (typed ? `No programs with ${pickedClient.name} match “${typed}”.` : `No programs with ${pickedClient.name} yet.`)
    : `No programs match “${typed}”.`;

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
      {/* Programs I sent and archived, restored from there (a review is
          never archived: it's reviewed or removed). */}
      <ArchiveButton floating onPress={() => router.navigate({ pathname: "/program-archive", params: { scope: "trainer" } })} />
      <PageSearchButton search={filter} beside filter disabled={!loaded} />

      {/* Typing a name, the page ends at the keyboard, so every card is still
          in reach: a plain ScrollView, as its cards open in place
          (components/PageSearch.tsx). */}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.fill}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        // A tap on a card's button lands while the name field has the keyboard.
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
        {/* Back on the left, the filter and the archive on the right: sides
            as wide as the two, so the title stays centred. */}
        <View style={styles.header}>
          <View style={{ width: cornerRoom(2) }} />
          <Text style={[styles.screenTitle, { color: t.tp }]} numberOfLines={1}>Programs</Text>
          <View style={{ width: cornerRoom(2) }} />
        </View>

        <ProgramFilterPanel
          filter={filter}
          onPickClient={() => {
            // The sheet, not the keyboard, on top.
            Keyboard.dismiss();
            setClientsOpen(true);
          }}
        />

        <OfflineBanner />

        <GlassButton brand pill grow size={PILL_H_SM} contentStyle={styles.sendContent} onPress={() => { Keyboard.dismiss(); setSendOpen(true); }} needsConnection accessibilityLabel="Send a program">
          {ink => (
            <>
              <SendIcon size={18} color={ink} />
              <Text style={[styles.sendText, { color: ink }]}>Send a Program</Text>
            </>
          )}
        </GlassButton>

        {shown.toAccept.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>TO ACCEPT</Text>
            <ProgramList>{shown.toAccept.map(renderToAccept)}</ProgramList>
          </>
        ) : null}

        {reviewSection ? (
          <>
            <SectionHeading label="TO REVIEW" search={reviewSearch} searchLabel="Search programs to review" labelStyle={styles.sectionLabel} />
            <SectionSearchField search={reviewSearch} placeholder="Search by person or program" noMatch={reviewNoMatch} />
            <ProgramList>{reviewsShown.map(renderReview)}</ProgramList>
          </>
        ) : null}

        {shown.added.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>ADDED</Text>
            <ProgramList>{shown.added.map(renderReceived)}</ProgramList>
          </>
        ) : null}

        {shown.reviewed.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>REVIEWED</Text>
            <ProgramList>{shown.reviewed.map(renderReview)}</ProgramList>
          </>
        ) : null}

        {shown.sentForReview.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>SENT FOR REVIEW</Text>
            <ProgramList>{shown.sentForReview.map(renderRequest)}</ProgramList>
          </>
        ) : null}

        {shown.batches.length > 0 ? (
          <>
            <Text style={[styles.sectionLabel, { color: t.ts }]}>SENT</Text>
            <ProgramList>
              {shown.batches.map(b => (
                <SentRow
                  key={b.key}
                  batch={b}
                  sentTo={sentToOf(b)}
                  nameFor={id => nameFor(id, b.groupId)}
                  open={openRows.has(`s:${b.key}`)}
                  onToggle={() => toggleRow(`s:${b.key}`)}
                  onView={() => router.navigate({ pathname: "/program-view", params: { sharedId: b.entries[0].id } })}
                  onRemove={() => handleUnshareBatch(b)}
                />
              ))}
            </ProgramList>
          </>
        ) : null}

        {noMatch ? (
          <Text style={[styles.noMatch, { color: t.ts }]}>{noMatchWords}</Text>
        ) : null}

        {nothingYet ? (
          <NeuCard dark={isDark} radius={20} style={{ marginTop: 24 }}>
            <View style={styles.emptyInner}>
              <View style={[styles.emptyIcon, { backgroundColor: `${ACCT}24` }]}>
                <ProgramsIcon size={30} color={ACCT} />
              </View>
              <Text style={[styles.emptyTitle, { color: t.tp }]}>No programs yet</Text>
              <Text style={[styles.emptyBody, { color: t.ts }]}>
                Programs you send show here with who has accepted them, and so do programs sent to you and the ones clients send you to review.
              </Text>
            </View>
          </NeuCard>
        ) : null}
      </ScrollView>
      </KeyboardAvoidingView>

      {/* Down with nothing typed and no client picked, the filter shuts too;
          in TO REVIEW's field with nothing typed, its search does. */}
      <KeyboardDismissButton
        onPress={() => (reviewSearch.inputRef.current?.isFocused() ? reviewSearch.onKeyboardDown() : filter.onKeyboardDown())}
      />

      <RecipientPickerSheet
        visible={sendOpen || pendingProgram !== null}
        programName={pendingProgram?.name ?? null}
        clients={clients}
        groups={recipientGroups}
        onConfirm={handleConfirmRecipients}
        onClose={closeSend}
        pick={sendOpen ? { programs: myPrograms, onPick: handleProgramPicked, onBack: () => setPendingProgram(null) } : undefined}
      />
      <ClientFilterSheet
        visible={clientsOpen}
        clients={clients}
        picked={pickedClient?.id ?? null}
        countFor={countFor}
        onPick={filter.pickClient}
        onClose={() => setClientsOpen(false)}
      />
      <RemoveReviewSheet
        review={removingReview}
        askerName={removingAsker ? firstName(removingAsker.name) : undefined}
        onRemove={note => { if (removingReview) void removeReview(removingReview, note); }}
        onClose={() => setRemovingReview(null)}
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
  sectionLabel: { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 0.6, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  // My Programs' words for a search that finds nothing, where the lists begin.
  noMatch: { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", marginTop: 32 },
  avatarText: { fontFamily: FontFamily.bold, fontSize: 13 },
  emptyInner: { padding: 28, alignItems: "center", gap: 10 },
  emptyIcon: { width: 64, height: 64, borderRadius: 20, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyTitle: { fontFamily: FontFamily.bold, fontSize: 17 },
  emptyBody: { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", lineHeight: 18 },
});
