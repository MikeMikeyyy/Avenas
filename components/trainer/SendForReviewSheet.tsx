// components/trainer/SendForReviewSheet.tsx
//
// Sending one of your programs to one of your trainers for review: pick it, a
// look at it with its View if you like, then Send Program for Review
// (components/trainer/ProgramPickerSheet.tsx; user request, 2026-12-24: a
// pick sent it, with no way to check it was the right one). One way of
// sending (`useSendForReview`) for the places that do,
// so they can't send differently: this sheet, from a gym user's trainer card on
// the Trainer tab and their Sent for Review page, and a trainer's card menu on
// their own My Trainers page (user decision, 2026-10-29: a trainer could send
// their trainer a program but not ask them to review one), where the programs
// are a step of the menu's own sheet (components/trainer/MyCoachesSection.tsx).
// The request itself is utils/reviewRequest.ts, which My Programs' Send for
// Review makes too. The sheet reads the person's own programs itself each time
// its screen comes into view, so a program made a moment ago is there to pick.

import { useCallback, useRef, useState } from "react";
import { Alert } from "react-native";
import { useFocusEffect } from "expo-router";

import ProgramPickerSheet, { SEND_FOR_REVIEW } from "./ProgramPickerSheet";
import { PROGRAMS_KEY, type SavedProgram } from "../../constants/programs";
import { getJSON } from "../../utils/storage";
import { loadSentPrograms, sentKeyOf, type AssignedPT, type SentProgram } from "../../utils/trainerStore";
import { requestReview, reviewSentWords, type ReviewTo } from "../../utils/reviewRequest";
import { alertMessage } from "../../utils/errors";

/**
 * Asks `trainer` to review `program`, and says how it went. `onSent` is for a
 * page that shows what's been sent: my sent list as it stands now the program's
 * gone.
 */
export function useSendForReview(trainer: AssignedPT | null, onSent?: (sent: SentProgram[]) => void) {
  // A second pick while the first is on its way would send it twice.
  const sending = useRef(false);

  return useCallback(async (program: SavedProgram) => {
    if (!trainer) {
      Alert.alert("No trainer", "Connect a trainer before sending a program.");
      return;
    }
    if (sending.current) return;
    sending.current = true;
    const to: ReviewTo = { kind: "trainer", trainer };
    let entry: SentProgram;
    try {
      // The one request every place that asks makes (utils/reviewRequest.ts).
      entry = await requestReview(program, to);
    } catch (e) {
      Alert.alert("Couldn't send program", alertMessage(e, "Check your connection and try again."));
      return;
    } finally {
      sending.current = false;
    }
    // Re-read rather than prepend `entry`: its `sent_…` id is only a local
    // placeholder, and the cloud row it became has a uuid of its own. A row
    // holding the placeholder can't be removed, because removeSentProgram
    // treats a non-uuid id as a local entry, clears nothing in the cloud, and
    // the program came back on the next load. The prepend is kept only as a
    // fallback for a reload that fails, so a send that worked never looks lost.
    if (onSent) {
      const fresh = await loadSentPrograms();
      const landed = fresh.some(s => sentKeyOf(s) === sentKeyOf(entry));
      onSent(landed ? fresh : [entry, ...fresh]);
    }
    const done = reviewSentWords(program, to);
    Alert.alert(done.title, done.body);
  }, [trainer, onSent]);
}

export default function SendForReviewSheet({ visible, trainer, onClose, onSent }: {
  visible: boolean;
  /** Who it goes to: the trainer on the Trainer tab. */
  trainer: AssignedPT | null;
  onClose: () => void;
  /** My sent list as it stands now the program's gone, for the page to show. */
  onSent: (sent: SentProgram[]) => void;
}) {
  const [programs, setPrograms] = useState<SavedProgram[]>([]);
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    void getJSON<SavedProgram[]>(PROGRAMS_KEY, []).then(progs => {
      if (!cancelled) setPrograms(Array.isArray(progs) ? progs : []);
    });
    return () => { cancelled = true; };
  }, []));
  const send = useSendForReview(trainer, onSent);

  return (
    <ProgramPickerSheet
      visible={visible}
      title="Send for Review"
      subtitle={trainer ? `Pick a program to send to ${trainer.name} for review.` : "Connect a trainer first."}
      programs={programs}
      sendLabel={SEND_FOR_REVIEW}
      onPick={send}
      onClose={onClose}
    />
  );
}
