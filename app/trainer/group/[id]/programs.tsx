// A group's programs, opened from the Programs tile on its page (user
// decisions, 2026-10-22, the Group Page canvas, option B). They were sections
// down the group's page under its banner, above every member; here they're
// the trainer's Programs page for one group (app/trainer/programs.tsx): the
// send button at the top, then each program on a card of its own
// (components/trainer/ProgramRow.tsx; user request, 2026-12-24, when they were
// rows in one card per section). One sent to me, waiting on me or taken, and
// my own back from a review, are always open, with a bin at the top right and
// View Program and the green Accept along the foot; the rest open in place on
// a tap, on their cycle and what can be done with them.
//
// The sections, from where the reader stands (utils/groupPrograms.ts): a
// coach's To Review, To Accept, Reviewed, Group Programs and Sent for Review;
// a member's To Accept, Added and Sent for Review. The group's archive is top
// right, for its trainers, as the trainer's own archive is on their Programs
// page, with the search beside it (components/PageSearch.tsx; a member's in
// the corner alone); a member's Remove is a hide on their phone, with nothing
// to restore.
//
// It reads and saves the same copy as the group's page (utils/groupPage.ts),
// so it opens at once on what that page last saw, and what's done here shows
// there on the way back.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, View,
  type ScrollViewInstance,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import MaskedView from "../../../../components/MaskedView";
import * as Haptics from "expo-haptics";

import FadeScreen from "../../../../components/FadeScreen";
import NeuCard from "../../../../components/NeuCard";
import BounceButton from "../../../../components/BounceButton";
import GlassButton from "../../../../components/GlassButton";
import BackButton, { BACK_SIZE, BACK_TOP } from "../../../../components/BackButton";
import ArchiveButton from "../../../../components/ArchiveButton";
import OfflineBanner from "../../../../components/OfflineBanner";
import KeyboardDismissButton from "../../../../components/KeyboardDismissButton";
import { PageSearchButton, PageSearchField, cornerRoom, usePageSearch } from "../../../../components/PageSearch";
import Avatar from "../../../../components/Avatar";
import SendIcon from "../../../../components/icons/SendIcon";
import ProgramsIcon from "../../../../components/icons/ProgramsIcon";
import ProgramRow, {
  CycleStrip, ProgramCard, ProgramList, RecipientList, RowActions, StatusPill,
} from "../../../../components/trainer/ProgramRow";
import ReviewStatusPill, { reviewStage, reviewStatusLabel } from "../../../../components/trainer/ReviewStatusPill";
import GroupSendSheet, { type GroupSendMode } from "../../../../components/trainer/GroupSendSheet";
import RemoveReviewSheet from "../../../../components/trainer/RemoveReviewSheet";
import { SectionHeading, SectionSearchField, useSectionSearch } from "../../../../components/trainer/SectionSearch";
import ReviewNote from "../../../../components/trainer/ReviewNote";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily } from "../../../../constants/theme";
import { pill, PILL_H_SM, PILL_SHADOW } from "../../../../constants/buttons";
import { scrollEndPadding } from "../../../../constants/floatingBars";
import { useFloatingBarsReach } from "../../../../hooks/useFloatingBars";
import { useOffersSeen } from "../../../../hooks/useOffersSeen";
import { useTheme } from "../../../../contexts/ThemeContext";
import { useAuth } from "../../../../contexts/AuthContext";
import { canCoachGroup, type GroupMember, type GroupRole } from "../../../../constants/groups";
import { PROGRAMS_KEY, type SavedProgram } from "../../../../constants/programs";
import {
  EMPTY_GROUP_PAGE,
  hydrateGroupPage,
  loadGroupPage,
  peekGroupPage,
  saveGroupPage,
  type GroupPageData,
  type GroupPageLoad,
} from "../../../../utils/groupPage";
import { groupProgramLists, myEntry, type GroupBatch } from "../../../../utils/groupPrograms";
import {
  acceptedChangesProgramId,
  acceptSharedProgramBatch,
  dismissSharedBatch,
  loadGroupReviewPrograms,
  loadGroupSharedPrograms,
  removeGroupSharedProgramBatch,
  removeReceivedShare,
  returnedKeyOf,
  ReviewChangedError,
  setSendBatchArchived,
  type Accepted,
  type SentProgram,
} from "../../../../utils/trainerStore";
import { takeFailedTitle, takeReturnedReview, type TakenReview } from "../../../../utils/reviewAccept";
import { firstName, nameMatches, textsMatch } from "../../../../utils/trainerLists";
import { confirmTakeBack, removeReviewForTrainer } from "../../../../utils/reviewRemoval";
import { scheduleCloudPush } from "../../../../lib/syncManager";
import { getJSON } from "../../../../utils/storage";
import { fmtAgo } from "../../../../utils/dates";
import { acceptedWords } from "../../../../utils/programCopies";
import { archiveShareChoice, removeReceivedWords, removeShareConfirm } from "../../../../utils/removeShare";
import { askArchiveOrDelete } from "../../../../utils/archiveChoice";
import { alertMessage } from "../../../../utils/errors";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A member's face, for a review row: who asked. */
function MemberFace({ member }: { member: GroupMember | undefined }) {
  return (
    <Avatar
      uri={member?.photoUri}
      initials={member?.initials || "?"}
      size={36}
      colorKey={member?.id}
      textStyle={styles.avatarText}
    />
  );
}

/** Someone's request for a review, to a coach: the trainer's Programs page's
 *  row. Still waiting, its glass Review (shrunk away once open, where the
 *  bigger one shows beside Decline); otherwise where it stands. */
function ReviewRequestRow({ review, sender, from, open, onToggle, onOpen, onRemove }: {
  review: SentProgram;
  sender: GroupMember | undefined;
  from: string;
  open: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const awaiting = reviewStage(review) === "awaiting";
  return (
    <ProgramRow
      open={open}
      onToggle={onToggle}
      accessibilityLabel={`${review.programName}, ${from}, ${reviewStatusLabel(review).toLowerCase()}`}
      leading={<MemberFace member={sender} />}
      title={review.programName}
      meta={`${from} · ${fmtAgo(review.sentAtISO)}`}
      button={awaiting ? { label: "Review", onPress: onOpen, accessibilityLabel: `Review ${review.programName}` } : undefined}
      trailing={awaiting ? undefined : <ReviewStatusPill review={review} />}
    >
      <CycleStrip cycle={review.programSnapshot?.cyclePattern ?? []} />
      <RowActions
        label="Review"
        onOpen={onOpen}
        onRemove={onRemove}
        accessibilityLabel={awaiting ? `Review ${review.programName}` : `Review ${review.programName}, already sent back`}
        // As on the trainer's own page: Decline while it waits (user request,
        // 2026-12-24).
        decline={awaiting}
        removeLabel={`${awaiting ? "Decline" : "Remove"} ${review.programName}`}
      />
    </ProgramRow>
  );
}

/** Whether my Remove on a send takes it out of the group for everyone, and
 *  what it says. The sender can always take their own send back out of the
 *  group, trainer role or not; anyone else who isn't a coach takes it off their
 *  own list. */
function batchRemoval(batch: GroupBatch, myUid: string | null, iCoachGroup: boolean) {
  const iSent = !!myUid && batch.entries.some(e => e.senderId === myUid);
  const forAll = iCoachGroup || iSent;
  return {
    forAll,
    label: forAll ? `Remove ${batch.programName} from the group` : `Remove ${batch.programName} from your list`,
    // Taking one I haven't accepted off my list turns it down, which the
    // server has to hear (removeReceivedShare); one I have is a hide here.
    needsConnection: forAll || !myEntry(batch, myUid)?.acceptedAtISO,
  };
}

/** A send to the group waiting on me (the green Accept, and Decline) or one a
 *  member has taken (ADDED, the bin), always open
 *  (components/trainer/ProgramRow.tsx ProgramCard). Decline turns down my own
 *  copy alone, a trainer's of the group too (user request, 2026-12-24): their
 *  bin here took the send out of the group for everyone, where the same card
 *  on their own Programs page turned it down. */
function BatchCard({ batch, kind, myUid, iCoachGroup, from, onView, onAccept, onRemove, onDismiss }: {
  batch: GroupBatch;
  kind: "accept" | "added";
  myUid: string | null;
  iCoachGroup: boolean;
  /** Who sent it ("From Jordan"). */
  from: string;
  onView: (sharedId: string) => void;
  onAccept: () => void;
  /** Takes the send out of the group, for everyone (members who accepted
   *  keep their copy). */
  onRemove: () => void;
  /** Off MY list only: never My Programs, the group, or anyone else's view. */
  onDismiss: () => void;
}) {
  const mine = myEntry(batch, myUid);
  const removal = batchRemoval(batch, myUid, iCoachGroup);
  const waiting = kind === "accept";
  const meta = `${from} · ${fmtAgo(batch.sentAtISO)}`;
  return (
    <ProgramCard
      accessibilityLabel={`${batch.programName}, ${waiting ? "to accept" : "accepted"}, ${meta}`}
      title={batch.programName}
      meta={meta}
      onRemove={waiting || !removal.forAll ? onDismiss : onRemove}
      removeLabel={waiting ? `Decline ${batch.programName}` : removal.label}
      // Turning it down is the server's to hear (removeReceivedShare).
      removeNeedsConnection={waiting || removal.needsConnection}
      decline={waiting}
    >
      <CycleStrip cycle={batch.entries[0]?.programSnapshot?.cyclePattern ?? []} />
      <RowActions
        onOpen={() => onView((mine ?? batch.entries[0]).id)}
        accessibilityLabel={`View ${batch.programName}`}
        accept={kind === "accept" ? { onPress: onAccept, accessibilityLabel: `Accept ${batch.programName}` } : undefined}
      />
    </ProgramCard>
  );
}

/** One send in a coach's Group Programs: who's accepted it, opening on who has
 *  it, who turned it down and who hasn't answered (a coach is served the whole
 *  send). One sent to me that I've taken reads Accepted. */
function BatchRow({ batch, myUid, iCoachGroup, from, nameFor, open, onToggle, onView, onRemove, onDismiss }: {
  batch: GroupBatch;
  myUid: string | null;
  iCoachGroup: boolean;
  /** Who sent it ("From Jordan"). */
  from: string;
  nameFor: (userId: string) => string;
  open: boolean;
  onToggle: () => void;
  onView: (sharedId: string) => void;
  /** Takes the send out of the group, for everyone (members who accepted
   *  keep their copy). */
  onRemove: () => void;
  /** Off MY list only: never My Programs, the group, or anyone else's view. */
  onDismiss: () => void;
}) {
  const mine = myEntry(batch, myUid);
  const removal = batchRemoval(batch, myUid, iCoachGroup);
  const allAccepted = batch.acceptedCount === batch.entries.length;
  // A coach's one member who turned it down: Rejected, in red (user request,
  // 2026-11-06); with more, the red circles inside say who.
  const rejected = iCoachGroup && !mine?.acceptedAtISO && batch.entries.length === 1 && batch.rejectedCount === 1;
  // The count is only the truth for a coach, who's served the whole send; a
  // member sees their own row alone.
  const status = mine?.acceptedAtISO
    ? "Accepted"
    : iCoachGroup
      ? (allAccepted ? "Accepted" : rejected ? "Rejected" : `${batch.acceptedCount}/${batch.entries.length} accepted`)
      : "Shared";
  const done = !!mine?.acceptedAtISO || (iCoachGroup && allAccepted);

  return (
    <ProgramRow
      open={open}
      onToggle={onToggle}
      accessibilityLabel={`${batch.programName}, ${status.toLowerCase()}`}
      title={batch.programName}
      meta={`${from} · Sent ${fmtAgo(batch.sentAtISO)} · ${plural(batch.entries.length, "member")}`}
      trailing={<StatusPill label={status} done={done} alert={rejected} />}
    >
      <CycleStrip cycle={batch.entries[0]?.programSnapshot?.cyclePattern ?? []} />
      <RecipientList entries={batch.entries} nameFor={nameFor} />
      <RowActions
        onOpen={() => onView((mine ?? batch.entries[0]).id)}
        onRemove={removal.forAll ? onRemove : onDismiss}
        removeNeedsConnection={removal.needsConnection}
        accessibilityLabel={`View ${batch.programName}`}
        removeLabel={removal.label}
      />
    </ProgramRow>
  );
}

/** My own request back from a coach, always open: the comments it came back
 *  with, See Changes and the green Accept, which takes them (Got it, sent back
 *  with none). Remove takes it off this list. */
function ReturnedCard({ review, onAccept, onView, onRemove }: {
  review: SentProgram;
  onAccept: () => void;
  onView: () => void;
  onRemove: () => void;
}) {
  // Back with no changes, only reviewed (and maybe commented): Got it.
  const asIs = !!review.noChanges;
  const meta = `Back from review${asIs ? ", no changes" : ""} · ${fmtAgo(review.returnedAtISO ?? review.sentAtISO)}`;
  return (
    <ProgramCard
      accessibilityLabel={`${review.programName}, ${asIs ? "reviewed with no changes" : "back from review, to accept"}, ${meta}`}
      title={review.programName}
      meta={meta}
      onRemove={onRemove}
      removeLabel={`Remove ${review.programName} from your list`}
      // A hide on this phone.
      removeNeedsConnection={false}
    >
      <ReviewNote review={review} />
      <CycleStrip cycle={review.programSnapshot?.cyclePattern ?? []} />
      <RowActions
        label={asIs ? undefined : "See Changes"}
        onOpen={onView}
        accessibilityLabel={asIs ? `View ${review.programName}` : `See the changes to ${review.programName}`}
        accept={asIs
          ? { label: "Got it", onPress: onAccept, accessibilityLabel: `Got it: ${review.programName} was reviewed with no changes` }
          : { onPress: onAccept, accessibilityLabel: `Accept the trainer's changes to ${review.programName}` }}
      />
    </ProgramCard>
  );
}

/** My own request in Sent for Review: still waiting, taken up, or removed by a
 *  coach without being sent back (Not reviewed, in red, with when; user
 *  request, 2026-10-29: it used to vanish from here). One back with changes is
 *  in To Accept instead (ReturnedCard). One still waiting has View and Remove,
 *  which takes it back (user request, 2026-11-22: there was no undoing one
 *  sent; utils/reviewRemoval.ts confirmTakeBack); Remove on one not reviewed
 *  clears it. */
function MyRequestRow({ review, open, onToggle, onView, onRemove }: {
  review: SentProgram;
  open: boolean;
  onToggle: () => void;
  onView: () => void;
  onRemove: () => void;
}) {
  const stage = reviewStage(review);
  const removed = stage === "removed";
  return (
    <ProgramRow
      open={open}
      onToggle={onToggle}
      accessibilityLabel={`${review.programName}, ${reviewStatusLabel(review).toLowerCase()}`}
      title={review.programName}
      meta={removed ? `Declined · ${fmtAgo(review.removedUnreviewedAtISO ?? review.sentAtISO)}`
        : `Sent ${fmtAgo(review.sentAtISO)}`}
      trailing={<ReviewStatusPill review={review} />}
    >
      {/* The comments it came back with once taken, or why it wasn't
          reviewed. */}
      <ReviewNote review={review} />
      <CycleStrip cycle={review.programSnapshot?.cyclePattern ?? []} />
      <RowActions
        onOpen={onView}
        onRemove={onRemove}
        // Taking one back, or clearing one not reviewed, deletes it (the
        // server's); one taken up is a hide on this phone.
        removeNeedsConnection={removed || stage === "awaiting"}
        accessibilityLabel={`View ${review.programName}`}
        removeLabel={stage === "awaiting" ? `Take ${review.programName} back` : `Remove ${review.programName} from your list`}
      />
    </ProgramRow>
  );
}

export default function GroupProgramsScreen() {
  const router = useRouter();
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const groupId = id ?? "";
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const barsReach = useFloatingBarsReach();
  const { userId } = useAuth();
  const owner = userId ?? "";

  // The group page's copy (utils/groupPage.ts), so this opens whole and what's
  // done here is what that page shows on the way back.
  const [page, setPage] = useState<GroupPageData | null>(() => peekGroupPage(owner, groupId));
  const [settled, setSettled] = useState(false);
  const { group, members, groupShares, groupReviews, myUid } = page ?? EMPTY_GROUP_PAGE;
  // What's sent to me here has been seen: it stops badging the group on the
  // Trainer tab (utils/groupAlerts.ts), as on the group's page.
  useOffersSeen(owner, groupId, groupShares, myUid);
  useEffect(() => {
    if (page) saveGroupPage(owner, groupId, page);
  }, [page, owner, groupId]);
  useEffect(() => {
    let live = true;
    void hydrateGroupPage(owner, groupId).then(() => {
      const saved = peekGroupPage(owner, groupId);
      if (live && saved) setPage(p => p ?? saved);
    });
    return () => { live = false; };
  }, [owner, groupId]);

  const [myPrograms, setMyPrograms] = useState<SavedProgram[]>([]);
  const [picker, setPicker] = useState<GroupSendMode | null>(null);
  const [openRows, setOpenRows] = useState<Set<string>>(new Set());
  const toggleRow = useCallback((key: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setOpenRows(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }, []);

  const displayName = group?.name || name || "Group";
  const myRole: GroupRole = members.find(m => m.id === myUid)?.role ?? "member";
  /** Owner or trainer here: sends to the group, reviews, removes for everyone. */
  const iCoachGroup = canCoachGroup(myRole);
  const lists = useMemo(
    () => groupProgramLists({ groupShares, groupReviews, iCoachGroup, myUid }),
    [groupShares, groupReviews, iCoachGroup, myUid],
  );
  // Everyone a send reaches: never me.
  const recipientIds = useMemo(() => members.filter(m => m.id !== myUid).map(m => m.id), [members, myUid]);

  const applyLoad = useCallback((result: GroupPageLoad) => {
    setSettled(true);
    if (result.status === "loaded") setPage(result.data);
    else if (result.status === "gone") {
      Alert.alert("Group unavailable", "This group no longer exists, or you're no longer a member.");
      router.back();
    }
  }, [router]);
  const loadMyPrograms = useCallback(
    () => getJSON<SavedProgram[]>(PROGRAMS_KEY, []).then(progs => (Array.isArray(progs) ? progs : [])),
    [],
  );
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    void loadGroupPage(owner, groupId).then(result => { if (!cancelled) applyLoad(result); });
    void loadMyPrograms().then(progs => { if (!cancelled) setMyPrograms(progs); });
    return () => { cancelled = true; };
  }, [owner, groupId, applyLoad, loadMyPrograms]));

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const [result, progs] = await Promise.all([loadGroupPage(owner, groupId), loadMyPrograms()]);
    applyLoad(result);
    setMyPrograms(progs);
    setRefreshing(false);
  }, [owner, groupId, applyLoad, loadMyPrograms]);

  /** Re-read the group's programs, after anything here changes them. */
  const refreshPrograms = useCallback(async () => {
    try {
      const [shares, reviews] = await Promise.all([loadGroupSharedPrograms(groupId), loadGroupReviewPrograms(groupId)]);
      setPage(p => p && { ...p, groupShares: shares, groupReviews: reviews });
    } catch (err) {
      if (__DEV__) console.warn("[avenas] refresh group programs", err);
    }
  }, [groupId]);

  const memberNameFor = useCallback((uid: string): string => {
    if (uid === myUid) return "You";
    return members.find(m => m.id === uid)?.name ?? "A member";
  }, [members, myUid]);
  /** Who sent a send: every row in it shares a sender. */
  const fromFor = (batch: GroupBatch): string => {
    const senderId = batch.entries[0]?.senderId;
    return senderId ? `From ${memberNameFor(senderId)}` : "From a coach";
  };
  const reviewFrom = (r: SentProgram): string =>
    members.find(m => m.id === r.senderId)?.name ?? "A member";

  const openReview = useCallback((r: SentProgram) => {
    router.navigate({ pathname: "/trainer/review/[id]", params: { id: r.id, groupId } });
  }, [router, groupId]);
  const viewShared = useCallback((sharedId: string) => {
    router.navigate({ pathname: "/program-view", params: { sharedId } });
  }, [router]);
  /** What came back on my own request: my program with the changes once
   *  they're in (the new one, when I saved them apart); the returned version
   *  until then, through this group (a trainer's own sent list doesn't hold
   *  it). */
  const viewReturned = useCallback(async (r: SentProgram) => {
    router.navigate(r.appliedAtISO
      ? { pathname: "/programs", params: { focus: await acceptedChangesProgramId(r) } }
      : { pathname: "/program-view", params: { sentId: r.id, groupId } });
  }, [router, groupId]);

  /** Take a review out of the group's queue for good, for every coach:
   *  RemoveReviewSheet's Remove (what Mark Done was; a review has no archive,
   *  user decision, 2026-11-05), with a message to the member who asked while
   *  it hasn't been sent back. */
  const [removingReview, setRemovingReview] = useState<SentProgram | null>(null);
  // The keyboard goes first, before any sheet this page opens: a search left
  // it up, and the sheet would open over it with the field behind still
  // taking what's typed (the group page's member menu's way).
  const handleCompleteReview = useCallback((entry: SentProgram) => {
    Keyboard.dismiss();
    setRemovingReview(entry);
  }, []);
  const openPicker = useCallback((mode: "send" | "review") => {
    Keyboard.dismiss();
    setPicker(mode);
  }, []);
  const removeReview = useCallback(async (entry: SentProgram, note: string | null) => {
    if (!(await removeReviewForTrainer(entry, note))) return;
    setPage(p => p && { ...p, groupReviews: p.groupReviews.filter(r => r.id !== entry.id) });
  }, []);
  const removingAsker = removingReview ? members.find(m => m.id === removingReview.senderId) : undefined;

  /** A member taking a send off THEIR list. Accepted, a hide on this phone:
   *  their copy stays in My Programs, and the coach still sees they have it.
   *  Not accepted, they've turned it down, and its sender sees that, Rejected
   *  (removeReceivedShare; user request, 2026-11-06). */
  const handleDismissBatch = useCallback((batch: GroupBatch) => {
    const mine = myEntry(batch, myUid) ?? batch.entries[0];
    const senderId = mine?.senderId;
    const words = removeReceivedWords({
      programName: batch.programName,
      accepted: !!mine?.acceptedAtISO,
      sender: senderId ? firstName(members.find(m => m.id === senderId)?.name ?? "") || "The trainer who sent it" : "The trainer who sent it",
    });
    Alert.alert(words.title, words.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: words.action,
        style: "destructive",
        onPress: async () => {
          try {
            // Hides this version: a Send Update brings it back (dismissKeyOf).
            await removeReceivedShare(mine);
          } catch (e) {
            Alert.alert(`Couldn't ${words.action.toLowerCase()} it`, alertMessage(e, "Check your connection and try again."));
            return;
          }
          await refreshPrograms();
        },
      },
    ]);
  }, [myUid, members, refreshPrograms]);

  /** Take a send out of the group, for everyone. A coach gets Archive beside
   *  Delete; a sender who has since lost the trainer role has no archive here
   *  to restore from, so they get the plain confirm. */
  const handleRemoveBatch = useCallback((batch: GroupBatch) => {
    const removeForGood = async () => {
      try {
        await removeGroupSharedProgramBatch(groupId, batch.key);
      } catch (e) {
        Alert.alert("Couldn't remove program", alertMessage(e, "Check your connection and try again."));
      }
      await refreshPrograms();
    };
    if (iCoachGroup) {
      const choice = archiveShareChoice({
        programName: batch.programName,
        recipients: "this group",
        total: batch.entries.length,
        accepted: batch.acceptedCount,
      });
      askArchiveOrDelete({
        title: choice.title,
        body: choice.body,
        onArchive: async () => {
          try {
            await setSendBatchArchived(batch.key, true, groupId);
          } catch (e) {
            Alert.alert("Couldn't archive it", alertMessage(e, "Check your connection and try again."));
          }
          await refreshPrograms();
        },
        onDelete: removeForGood,
      });
      return;
    }
    const prompt = removeShareConfirm({
      programName: batch.programName,
      recipients: "this group",
      total: batch.entries.length,
      accepted: batch.acceptedCount,
    });
    Alert.alert(prompt.title, prompt.body, [
      { text: prompt.cancel, style: "cancel" },
      { text: prompt.confirm, style: "destructive", onPress: removeForGood },
    ]);
  }, [groupId, iCoachGroup, refreshPrograms]);

  // Accepts in flight: a second tap while the first is on its way would say
  // "added" twice (the store adds it once either way).
  const accepting = useRef(new Set<string>());

  const handleAcceptBatch = useCallback(async (batch: GroupBatch) => {
    if (accepting.current.has(batch.key)) return;
    accepting.current.add(batch.key);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    let accepted: Accepted;
    try {
      accepted = await acceptSharedProgramBatch(batch.key);
    } catch (e) {
      // Deleted or archived since the row was drawn: the refresh takes it away.
      Alert.alert("Couldn't add program", alertMessage(e, "Check your connection and try again."));
      await refreshPrograms();
      return;
    } finally {
      accepting.current.delete(batch.key);
    }
    scheduleCloudPush(); // the accept materialised a local program
    await refreshPrograms();
    const words = acceptedWords(batch.programName, accepted.again);
    Alert.alert(words.title, words.body);
  }, [refreshPrograms]);

  /** Take what came back on my own request: a trainer's changes, into my
   *  original program or saved as a new one, or Got it on one sent back with
   *  none (utils/reviewAccept.ts), as from a gym user's Programs page. */
  const handleAcceptReturned = useCallback(async (entry: SentProgram) => {
    if (entry.appliedAtISO || accepting.current.has(entry.id)) return;
    accepting.current.add(entry.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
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
    setPage(p => p && { ...p, groupReviews: p.groupReviews.map(r => (r.id === entry.id ? { ...r, appliedAtISO: appliedAt } : r)) });
    if (taken.programsChanged) {
      scheduleCloudPush(); // applyReturnedProgram wrote @avenas/programs (a synced key)
      setMyPrograms(await loadMyPrograms());
    }
    if (taken.words) Alert.alert(taken.words.title, taken.words.body);
  }, [loadMyPrograms, onRefresh]);

  /** Take my own returned request off this list (this version only: an
   *  update from the trainer brings it back). The coaches' queue is theirs. */
  const handleRemoveReturned = useCallback((entry: SentProgram) => {
    Alert.alert(
      "Remove Program",
      entry.appliedAtISO
        ? `Remove "${entry.programName}" from this list? The changes stay in your programs.`
        : `Remove "${entry.programName}" without accepting the changes? Your program stays as it was.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            await dismissSharedBatch(returnedKeyOf(entry));
            setPage(p => p && { ...p, groupReviews: p.groupReviews.filter(r => r.id !== entry.id) });
          },
        },
      ],
    );
  }, []);

  /** Take back my request while it waits (the group's trainers stop seeing
   *  it), or clear one a coach removed without a review: both delete it, my
   *  own program staying (utils/reviewRemoval.ts confirmTakeBack, the same
   *  words as every page that lists my requests). */
  const handleTakeBack = useCallback((entry: SentProgram) => {
    void confirmTakeBack(entry).then(gone => {
      if (gone) setPage(p => p && { ...p, groupReviews: p.groupReviews.filter(r => r.id !== entry.id) });
    });
  }, []);

  const batchCard = (b: GroupBatch, kind: "accept" | "added") => (
    <BatchCard
      key={b.key}
      batch={b}
      kind={kind}
      myUid={myUid}
      iCoachGroup={iCoachGroup}
      from={fromFor(b)}
      onView={viewShared}
      onAccept={() => handleAcceptBatch(b)}
      onRemove={() => handleRemoveBatch(b)}
      onDismiss={() => handleDismissBatch(b)}
    />
  );
  const batchRow = (b: GroupBatch) => (
    <BatchRow
      key={b.key}
      batch={b}
      myUid={myUid}
      iCoachGroup={iCoachGroup}
      from={fromFor(b)}
      nameFor={memberNameFor}
      open={openRows.has(`b:${b.key}`)}
      onToggle={() => toggleRow(`b:${b.key}`)}
      onView={viewShared}
      onRemove={() => handleRemoveBatch(b)}
      onDismiss={() => handleDismissBatch(b)}
    />
  );
  const returnedCard = (r: SentProgram) => (
    <ReturnedCard
      key={r.id}
      review={r}
      onAccept={() => handleAcceptReturned(r)}
      onView={() => viewReturned(r)}
      onRemove={() => handleRemoveReturned(r)}
    />
  );
  const myRequestRow = (r: SentProgram) => (
    <MyRequestRow
      key={r.id}
      review={r}
      open={openRows.has(`m:${r.id}`)}
      onToggle={() => toggleRow(`m:${r.id}`)}
      onView={() => viewReturned(r)}
      onRemove={() => (reviewStage(r) === "removed" || reviewStage(r) === "awaiting" ? handleTakeBack(r) : handleRemoveReturned(r))}
    />
  );
  const reviewRow = (r: SentProgram) => (
    <ReviewRequestRow
      key={r.id}
      review={r}
      sender={members.find(m => m.id === r.senderId)}
      from={reviewFrom(r)}
      open={openRows.has(`r:${r.id}`)}
      onToggle={() => toggleRow(`r:${r.id}`)}
      onOpen={() => openReview(r)}
      onRemove={() => handleCompleteReview(r)}
    />
  );

  // The search at the top right: every list, by the program's name
  // (components/PageSearch.tsx). It goes back to the page's top as it opens.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const search = usePageSearch(scrollRef);
  const { query } = search;
  const shown = useMemo(() => {
    const named = (name: string) => nameMatches(name, query);
    return {
      toReview: lists.toReview.filter(r => named(r.programName)),
      toAccept: lists.toAccept.filter(item => named(item.kind === "returned" ? item.review.programName : item.batch.programName)),
      reviewed: lists.reviewed.filter(r => named(r.programName)),
      sent: lists.sent.filter(b => named(b.programName)),
      added: lists.added.filter(b => named(b.programName)),
      sentForReview: lists.sentForReview.filter(r => named(r.programName)),
    };
  }, [lists, query]);

  // TO REVIEW's own search, from its heading, for the group's trainers
  // (components/trainer/SectionSearch.tsx): who asked and the program, within
  // what the page's search shows. The section stays while it's open.
  const reviewSearch = useSectionSearch(scrollRef);
  const reviewTyped = reviewSearch.query.trim();
  const reviewsShown = useMemo(
    () => shown.toReview.filter(r => textsMatch([r.programName, members.find(m => m.id === r.senderId)?.name], reviewTyped)),
    [shown.toReview, reviewTyped, members],
  );
  const reviewSection = shown.toReview.length > 0 || (reviewSearch.open && lists.toReview.length > 0);
  const reviewNoMatch = reviewTyped !== "" && reviewsShown.length === 0 ? `No programs to review match “${reviewTyped}”.` : null;

  /** A section: its heading, then a card for each program in it. */
  const section = (label: string, rows: ReactNode[]) => rows.length === 0 ? null : (
    <>
      <Text style={[styles.sectionLabel, { color: t.ts }]}>{label}</Text>
      <ProgramList>{rows}</ProgramList>
    </>
  );

  const nothingYet = lists.toReview.length + lists.toAccept.length + lists.reviewed.length
    + lists.sent.length + lists.added.length + lists.sentForReview.length === 0;
  // Something typed that no program's name has.
  const noMatch = !nothingYet && query.trim() !== "" && Object.values(shown).every(list => list.length === 0);
  // Back on the left; the search on the right, and the archive beside it for
  // the group's trainers.
  const corner = cornerRoom(iCoachGroup ? 2 : 1);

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
      {/* The group's archive, for the people who can archive here: its
          trainers. A member's Remove is a hide on their phone. */}
      {iCoachGroup ? (
        <ArchiveButton
          floating
          onPress={() => router.navigate({ pathname: "/program-archive", params: { scope: "group", groupId, groupName: displayName } })}
        />
      ) : null}
      <PageSearchButton search={search} beside={iCoachGroup} disabled={page === null && !settled} />

      {page === null && !settled ? (
        <View style={styles.loading}><ActivityIndicator color={ACCT} /></View>
      ) : (
        // Searching, the page ends at the keyboard, so every card is still in
        // reach: a plain ScrollView, as its cards open in place
        // (components/PageSearch.tsx).
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.fill}>
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          // A tap on a card's button lands while the search has the keyboard.
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 40, barsReach) }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ACCT} colors={[ACCT]} progressViewOffset={insets.top} />
          }
        >
          {/* "Programs", and which group's, centred on the back button's line,
              clear of the buttons either side. */}
          <View style={[styles.header, { paddingHorizontal: corner + 8 }]}>
            <Text style={[styles.screenTitle, { color: t.tp }]} numberOfLines={1}>Programs</Text>
            <Text style={[styles.groupName, { color: t.ts }]} numberOfLines={1}>{displayName}</Text>
          </View>

          <PageSearchField search={search} />

          <OfflineBanner />

          {/* A coach sends out; anyone the owner made a trainer can still ask
              for a review of their own, under it (the owner has no one above
              them here). A member asks for one. */}
          {iCoachGroup ? (
            <>
              <GlassButton brand pill grow size={PILL_H_SM} contentStyle={styles.sendContent} onPress={() => openPicker("send")} needsConnection accessibilityLabel="Send a program to this group">
                {ink => (
                  <>
                    <SendIcon size={18} color={ink} />
                    <Text style={[styles.sendText, { color: ink }]}>Send a Program</Text>
                  </>
                )}
              </GlassButton>
              {myRole !== "owner" ? (
                <BounceButton style={styles.secondBtn} onPress={() => openPicker("review")} needsConnection accessibilityLabel="Send a program to this group for review">
                  <View style={[styles.reviewBtn, { backgroundColor: t.ctrl }]}>
                    <SendIcon size={17} color={t.tp} />
                    <Text style={[styles.reviewText, { color: t.tp }]}>Send a Program for Review</Text>
                  </View>
                </BounceButton>
              ) : null}
            </>
          ) : (
            <GlassButton brand pill grow size={PILL_H_SM} contentStyle={styles.sendContent} onPress={() => openPicker("review")} needsConnection accessibilityLabel="Send a program to this group for review">
              {ink => (
                <>
                  <SendIcon size={18} color={ink} />
                  <Text style={[styles.sendText, { color: ink }]}>Send a Program for Review</Text>
                </>
              )}
            </GlassButton>
          )}

          {reviewSection ? (
            <>
              <SectionHeading label="TO REVIEW" search={reviewSearch} searchLabel="Search programs to review" labelStyle={styles.sectionLabel} />
              <SectionSearchField search={reviewSearch} placeholder="Search by person or program" noMatch={reviewNoMatch} />
              <ProgramList>{reviewsShown.map(reviewRow)}</ProgramList>
            </>
          ) : null}
          {section("TO ACCEPT", shown.toAccept.map(item => (
            item.kind === "returned" ? returnedCard(item.review) : batchCard(item.batch, "accept")
          )))}
          {section("REVIEWED", shown.reviewed.map(reviewRow))}
          {section("GROUP PROGRAMS", shown.sent.map(batchRow))}
          {section("ADDED", shown.added.map(b => batchCard(b, "added")))}
          {section("SENT FOR REVIEW", shown.sentForReview.map(myRequestRow))}

          {noMatch ? (
            <Text style={[styles.noMatch, { color: t.ts }]}>{`No programs match “${query.trim()}”.`}</Text>
          ) : null}

          {nothingYet ? (
            <NeuCard dark={isDark} radius={20} style={{ marginTop: 24 }}>
              <View style={styles.emptyInner}>
                <View style={[styles.emptyIcon, { backgroundColor: `${ACCT}24` }]}>
                  <ProgramsIcon size={30} color={ACCT} />
                </View>
                <Text style={[styles.emptyTitle, { color: t.tp }]}>No programs yet</Text>
                <Text style={[styles.emptyBody, { color: t.ts }]}>
                  {iCoachGroup
                    ? "Programs sent to this group show here with who has accepted them, and so do the ones members send for review."
                    : "Programs the group's trainers send you show here, and so do the ones you send them for review."}
                </Text>
              </View>
            </NeuCard>
          ) : null}
        </ScrollView>
        </KeyboardAvoidingView>
      )}

      {/* Down with nothing typed, the search shuts too, the page's or TO
          REVIEW's, whichever has the keyboard. */}
      <KeyboardDismissButton
        onPress={() => (reviewSearch.inputRef.current?.isFocused() ? reviewSearch.onKeyboardDown() : search.onKeyboardDown())}
      />

      <GroupSendSheet
        mode={picker}
        onClose={() => setPicker(null)}
        groupId={groupId}
        groupName={displayName}
        ownerId={group?.ownerId}
        recipientIds={recipientIds}
        programs={myPrograms}
        onSent={refreshPrograms}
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
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  fill: { flex: 1 },
  // As tall as the back button and centred on it, the name a line under; its
  // sides are the corner buttons' (cornerRoom).
  header: { minHeight: BACK_SIZE, alignItems: "center", justifyContent: "center", marginBottom: 18 },
  screenTitle: { fontFamily: FontFamily.bold, fontSize: 22, lineHeight: 26, textAlign: "center" },
  groupName: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 17, textAlign: "center" },
  sendContent: { gap: 10 },
  sendText: { fontFamily: FontFamily.bold, fontSize: 15, letterSpacing: 0.2 },
  secondBtn: { marginTop: 12 },
  reviewBtn: { ...pill(PILL_H_SM), gap: 9, ...PILL_SHADOW },
  reviewText: { fontFamily: FontFamily.bold, fontSize: 15 },
  // The Programs page's section labels, value for value.
  sectionLabel: { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 0.6, marginTop: 24, marginBottom: 8, marginLeft: 4 },
  // My Programs' words for a search that finds nothing, where the lists begin.
  noMatch: { fontFamily: FontFamily.regular, fontSize: 14, textAlign: "center", marginTop: 32 },
  avatarText: { fontFamily: FontFamily.bold, fontSize: 13 },
  emptyInner: { padding: 28, alignItems: "center", gap: 10 },
  emptyIcon: { width: 64, height: 64, borderRadius: 20, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  emptyTitle: { fontFamily: FontFamily.bold, fontSize: 17 },
  emptyBody: { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", lineHeight: 18 },
});
