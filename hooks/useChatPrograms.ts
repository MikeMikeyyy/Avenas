// hooks/useChatPrograms.ts
//
// The programs sent in one chat (user request, 2026-12-02; migration 0073),
// for their cards (components/trainer/ProgramMessageCard.tsx): where each
// stands for me (utils/trainerStore.ts loadChatPrograms), read as the chat's
// program messages change and each time it comes into view; and what each
// card does, the same as on the Programs pages: Accept
// (acceptSharedProgramBatch), Decline (removeReceivedShare, which the sender
// sees as turned down), Review (the review screen), and a tap opening the
// program. Shared by the chat with one person and a group's.

import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import {
  acceptSharedProgramBatch, acceptedChangesProgramId, loadChatPrograms, removeReceivedShare,
  type ChatProgramState, type SharedProgram,
} from "../utils/trainerStore";
import { batchKeyOf, firstName } from "../utils/trainerLists";
import { chatProgramKey, declineWords } from "../utils/chatPrograms";
import { scheduleCloudPush } from "../lib/syncManager";
import { alertMessage } from "../utils/errors";
import type { MessageAttachment } from "../constants/chat";
import type { ProgramCardStatus } from "../components/trainer/ProgramMessageCard";

type ProgramMessage = { id: string; mine: boolean; senderId?: string; attachment?: MessageAttachment };

export function useChatPrograms<T extends ProgramMessage>({ scope, messages, myId, otherName }: {
  /** The chat: one person's, or a group's. Null until it's known. */
  scope: { peerId: string } | { groupId: string } | null;
  messages: T[];
  /** The signed-in account: the sender of my own messages. */
  myId: string | null;
  /** Whoever's on the other end of a message's program, for its words: the
   *  person, in a chat with one; its sender, or "the group", in a group's. */
  otherName: (m: T) => string;
}) {
  const router = useRouter();
  /** The states, and the sends they were read for: a card whose send isn't
   *  among them yet is still loading, never gone. */
  const [loaded, setLoaded] = useState<{ keys: Set<string>; map: Map<string, ChatProgramState> } | null>(null);
  /** The message whose accept or decline is on its way. */
  const [busy, setBusy] = useState<string | null>(null);
  const readSeq = useRef(0);

  const scopeKey = scope ? ("peerId" in scope ? `p:${scope.peerId}` : `g:${scope.groupId}`) : "";
  const keysKey = messages
    .flatMap(m => (m.attachment?.kind === "program" ? [m.attachment.sentKey] : []))
    .join("\n");

  /** Read them again. Offline, what's shown stays. */
  const reload = useCallback(async () => {
    if (!scopeKey) return;
    const keys = keysKey ? keysKey.split("\n") : [];
    const sc = scopeKey.startsWith("p:") ? { peerId: scopeKey.slice(2) } : { groupId: scopeKey.slice(2) };
    const seq = ++readSeq.current;
    const map = await loadChatPrograms(sc, keys);
    if (seq !== readSeq.current || !map) return;
    setLoaded({ keys: new Set(keys), map });
  }, [scopeKey, keysKey]);

  // On coming into view, and again whenever the chat's program messages
  // change while it's in view (a new callback re-runs a focus effect).
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  const peerId = scope && "peerId" in scope ? scope.peerId : null;
  const stateOf = (m: T): ChatProgramState | undefined => {
    const a = m.attachment;
    if (a?.kind !== "program" || !loaded || !loaded.keys.has(a.sentKey)) return undefined;
    const sender = m.mine ? myId : m.senderId ?? peerId;
    if (!sender) return undefined;
    return loaded.map.get(chatProgramKey(sender, a.programId, a.sentKey)) ?? { side: "gone" };
  };

  const accept = async (m: T, share: SharedProgram) => {
    if (busy) return;
    setBusy(m.id);
    try {
      await acceptSharedProgramBatch(batchKeyOf(share));
      // The accept wrote My Programs, a synced key.
      scheduleCloudPush();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      Alert.alert("Couldn't add program", alertMessage(e, "Check your connection and try again."));
    } finally {
      setBusy(null);
      void reload();
    }
  };

  const decline = (m: T, share: SharedProgram) => {
    const words = declineWords(share.programName, firstName(otherName(m)) || "They");
    Alert.alert(words.title, words.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Decline",
        style: "destructive",
        onPress: async () => {
          setBusy(m.id);
          try {
            await removeReceivedShare(share);
          } catch (e) {
            Alert.alert("Couldn't decline it", alertMessage(e, "Check your connection and try again."));
          } finally {
            setBusy(null);
            void reload();
          }
        },
      },
    ]);
  };

  /** What a program message's card shows and does. */
  const statusFor = (m: T): ProgramCardStatus => {
    const state = stateOf(m);
    return {
      state,
      otherName: otherName(m),
      busy: busy === m.id,
      onAccept: state?.side === "received" ? () => { void accept(m, state.share); } : undefined,
      onDecline: state?.side === "received" ? () => decline(m, state.share) : undefined,
      onReview: state?.side === "toReview"
        ? () => router.navigate({ pathname: "/trainer/review/[id]", params: { id: state.review.id } })
        : undefined,
    };
  };

  /** A tap on a program's card: the program, where its list would open it. */
  const open = async (m: T) => {
    const state = stateOf(m);
    if (!state) {
      Alert.alert("Couldn't open it", "Check your connection and try again.");
      return;
    }
    switch (state.side) {
      case "received":
        // Once accepted, my copy in My Programs: the one I'll train from.
        if (state.share.acceptedAtISO) {
          router.navigate(state.share.acceptedProgramId
            ? { pathname: "/programs", params: { focus: state.share.acceptedProgramId } }
            : "/programs");
        } else {
          router.navigate({ pathname: "/program-view", params: { sharedId: state.share.id } });
        }
        return;
      case "sent":
        router.navigate({ pathname: "/program-view", params: { sharedId: state.shareId } });
        return;
      case "asked":
        router.navigate(state.request.appliedAtISO
          ? { pathname: "/programs", params: { focus: await acceptedChangesProgramId(state.request) } }
          : { pathname: "/program-view", params: { sentId: state.request.id } });
        return;
      case "toReview":
        router.navigate({ pathname: "/trainer/review/[id]", params: { id: state.review.id } });
        return;
      case "gone":
        Alert.alert("No longer available", "Whoever sent this program has taken it back.");
        return;
    }
  };

  return { statusFor, open, reload };
}
