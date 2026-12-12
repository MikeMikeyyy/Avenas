// What's in a step's pop-up under its words: a picture of what it's about, or
// something to try. Nothing, for a step that lights the thing itself and needs
// no more.

import * as Haptics from "expo-haptics";

import {
  AiDemo, CalendarDemo, ChatDemo, ClientDemo, CompareDemo, ExtrasDemo, GroupDemo, PlusMenuDemo, ProgressDemo, ReviewDemo,
  TrainerDemo,
} from "./TourDemos";
import {
  DaysPractice, ExercisePractice, ExercisesAdded, KindsPractice, ProgramDone, SendDone, SendPractice, SupersetPractice,
  WorkoutDone, WorkoutPractice,
} from "./TourPractice";
import type { TourStepId } from "../../constants/appTour";
import { useUnit } from "../../contexts/UnitContext";
import { flipped, pickedAfter, practicePair, setTapped, setsTried, type TourPractice } from "../../utils/appTour";

/** Something tried, done. */
const cheer = () => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); };
/** A tap on what has no haptic of its own. */
const tap = () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); };

export default function TourPicture({ step, practice, setPractice, onPage, begun, cramped }: {
  step: TourStepId;
  practice: TourPractice;
  setPractice: (change: (was: TourPractice) => TourPractice) => void;
  /** What the step's about is there on the page, lit. */
  onPage: boolean;
  /** A trainer with a client already (a gym user, a program). */
  begun: boolean;
  /** A small phone: there's no room for the whole of the tallest. */
  cramped: boolean;
}) {
  const { isKg } = useUnit();
  const set = (change: (was: TourPractice) => Partial<TourPractice>) => setPractice(was => ({ ...was, ...change(was) }));

  switch (step) {
    case "ai": return <AiDemo />;
    case "journal": return <CalendarDemo />;
    case "progress": return <ProgressDemo isKg={isKg} />;
    case "compare": return <CompareDemo short={cramped} />;
    case "trainer": return <TrainerDemo />;
    case "review": return <ReviewDemo />;
    // With no clients yet the whole section's lit, where they'll be and the
    // button that adds one, and there's no room clear of it for this too.
    case "clients": return onPage && !begun ? null : <ClientDemo />;
    case "chat": return <ChatDemo />;
    // A page with nobody on it is too short to bring the section up for it.
    case "groups": return <GroupDemo isKg={isKg} short={cramped || !begun} />;
    case "extras": return <ExtrasDemo />;
    // The menu is drawn over the page's own +, when it has one.
    case "plus": return onPage ? null : <PlusMenuDemo />;

    case "log":
      if (practice.finished) return <WorkoutDone isKg={isKg} />;
      return (
        <WorkoutPractice
          isKg={isKg}
          ticks={practice.ticks}
          onTick={i => set(was => ({ ticks: flipped(was.ticks, i) }))}
          onFinish={() => { cheer(); set(() => ({ finished: true })); }}
        />
      );

    case "days":
      return <DaysPractice days={practice.days} onFlip={i => set(was => ({ days: flipped(was.days, i) }))} />;

    case "exercises":
      return practice.added
        ? <ExercisesAdded picked={practice.picked} />
        : (
          <ExercisePractice
            picked={practice.picked}
            onPick={i => { tap(); set(was => ({ picked: pickedAfter(was.picked, i) })); }}
            onAdd={() => { cheer(); set(() => ({ added: true })); }}
          />
        );

    case "kinds":
      return (
        <KindsPractice
          exercise={practicePair(practice.picked)[0]}
          sets={practice.sets}
          tried={setsTried(practice)}
          onTap={i => set(was => ({ sets: setTapped(was.sets, i) }))}
        />
      );

    case "superset":
      return practice.made
        ? <ProgramDone days={practice.days} />
        : (
          <SupersetPractice
            pair={practicePair(practice.picked)}
            pairing={practice.pairing}
            onAsk={() => set(was => ({ pairing: was.pairing === "none" ? "asked" : was.pairing }))}
            onPair={() => { cheer(); set(() => ({ pairing: "paired" })); }}
            onCreate={() => { cheer(); set(() => ({ made: true })); }}
          />
        );

    case "send":
      return practice.sent
        ? <SendDone picks={practice.picks} />
        : (
          <SendPractice
            picks={practice.picks}
            onFlip={i => { tap(); set(was => ({ picks: flipped(was.picks, i) })); }}
            onSend={() => { cheer(); set(() => ({ sent: true })); }}
          />
        );

    default: return null;
  }
}
