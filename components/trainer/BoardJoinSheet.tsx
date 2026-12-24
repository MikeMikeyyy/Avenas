// components/trainer/BoardJoinSheet.tsx
//
// Join, on a program on a group's board (hooks/useBoardJoin.ts; user picks,
// 2026-12-13, "Group Board" canvas): it says what joining does (a copy of your
// own in My Programs, and the group sees you're doing it) and starts it on the
// day the group does, on another, or leaves it in My Programs. A copy you've
// changed is asked about first: the group's version, or yours kept. One you've
// finished is never the one it starts: it stays as it is, and a new copy goes
// beside it (user report, 2026-12-17; utils/programCopies.ts). Switch is the
// same, for someone still on the program the group stopped for this one.
//
// Joined opens it too, on what's left to do: start it (again, once it's
// finished), open it, or say you're not doing it. One sheet, its steps in it.
// Start It is there only while my copy hasn't started: one set to start later
// is active, so it has. Open in My Programs is there whenever there's a copy,
// an archived one coming back for it (user request, 2026-12-24: "open in my
// programs will always show"). Not doing it is stopping it, as making another
// program active is: the group stops seeing me on it, and making my copy
// active again puts me back (0086).

import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Reanimated, { FadeIn } from "react-native-reanimated";

import SimpleSheet from "./SimpleSheet";
import ProgramStartStep from "../ProgramStartStep";
import SheetPill from "../SheetPill";
import ProgramsIcon from "../icons/ProgramsIcon";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { useTheme } from "../../contexts/ThemeContext";
import { isRunning, onlyFinished, type BoardJoin, type JoinSheet } from "../../hooks/useBoardJoin";
import { todayYMD } from "../../utils/dates";
import { finishedLine, joinStart, startButton } from "../../utils/groupBoard";
import { earliestStart, startDay, startsLater } from "../../utils/programStart";

type Step = "copy" | "join" | "start" | "joined";

const firstStep = (s: JoinSheet): Step => (s.joined ? "joined" : s.look.differs ? "copy" : "join");

export default function BoardJoinSheet({ board }: { board: BoardJoin }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { sheet } = board;

  const [step, setStep] = useState<Step>("join");
  /** My copy kept as I have it, not brought back to the group's. */
  const [keep, setKeep] = useState(true);
  // Each opening starts on its own first step, set as it opens rather than in
  // an effect after.
  const [openOn, setOpenOn] = useState<JoinSheet | null>(sheet);
  if (sheet !== openOn) {
    setOpenOn(sheet);
    if (sheet) {
      setStep(firstStep(sheet));
      setKeep(true);
    }
  }

  // What runs once the sheet has slid away: joining asks before it replaces
  // anything, and an alert comes up over the page, not the sheet.
  const after = useRef<(() => void) | null>(null);
  const onClose = () => {
    const next = after.current;
    after.current = null;
    board.close();
    next?.();
  };

  const program = sheet?.post.program;
  if (!sheet || !program) return <SimpleSheet visible={false} onClose={onClose}>{null}</SimpleSheet>;

  const { post, look } = sheet;
  const today = todayYMD();
  const own = look.mine !== null && look.mine.id === program.id;
  const running = isRunning(look);
  /** Starting it is doing it again, on a new copy. */
  const finished = onlyFinished(look);
  const replaces = look.programs.find(p => p.status === "active" && p.id !== look.mine?.id);
  const { ymd, late } = joinStart(program, today, earliestStart(today, look.history));
  const back = step === "start" ? () => setStep(sheet.joined ? "joined" : "join")
    : step === "join" && look.differs ? () => setStep("copy") : undefined;

  return (
    <SimpleSheet visible onClose={onClose} onStepBack={back} stepKey={step}>
      {close => {
        const leaveThen = (then: () => void) => { after.current = then; close(); };
        const join = (startOn: string | null, keepMine = keep) => leaveThen(() => void board.join(post, look, keepMine, startOn));

        if (step === "start") {
          return (
            <ProgramStartStep
              programName={program.name}
              today={today}
              history={look.history}
              onPick={day => join(day)}
              onCancel={() => setStep(sheet.joined ? "joined" : "join")}
            />
          );
        }

        // ── A copy of mine that isn't the group's any more ──
        if (step === "copy") {
          // Running already, there's no start to pick: this is the one question.
          const pick = (keepMine: boolean) => {
            if (running) { join(null, keepMine); return; }
            setKeep(keepMine);
            setStep("join");
          };
          return (
            <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
              <View style={styles.head}>
                <Text style={[styles.title, { color: t.tp }]}>You Have This Program</Text>
                <Text style={[styles.message, { color: t.ts }]}>
                  {`Your copy of "${program.name}" isn't the same as the group's. Which one do you want to do?`}
                </Text>
              </View>
              <SheetPill
                label="Use the Group's" sub="Your copy is changed to match it" variant="primary"
                onPress={() => pick(false)}
              />
              <SheetPill label="Keep Mine" sub="Join with your copy as it is" onPress={() => pick(true)} />
            </Reanimated.View>
          );
        }

        // ── On it already ──
        if (step === "joined") {
          const startsOn = startsLater(look.mine, today);
          const here = look.mine ?? finished;
          const says = finished ? `${finishedLine(finished, today)}. Starting again puts a new copy in My Programs, and the finished one stays as it is.`
            : !look.mine ? "The group sees that you're doing it, but it isn't in My Programs any more."
            : look.mine.archivedAt ? "The group sees that you're doing it. It's in your archived programs."
            : startsOn ? `You're doing it with the group. It starts ${startDay(startsOn, today)}.`
            : running ? "You're doing it with the group. It's your active program."
            : "The group sees that you're doing it. It's in My Programs, and it isn't your active program.";
          return (
            <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
              <View style={styles.head}>
                <Text style={[styles.title, { color: t.tp }]}>{program.name}</Text>
                <Text style={[styles.message, { color: t.ts }]}>{says}</Text>
              </View>
              {here && !running ? (
                <SheetPill
                  label={finished ? "Start It Again" : "Start It"} variant="primary"
                  icon={c => <Ionicons name="play" size={16} color={c} />}
                  onPress={() => setStep("start")}
                  needsConnection
                />
              ) : null}
              {!here ? (
                <SheetPill
                  label="Add It to My Programs" variant="primary"
                  icon={c => <Ionicons name="add" size={20} color={c} />}
                  onPress={() => join(null)}
                  needsConnection
                />
              ) : null}
              {here ? (
                <SheetPill
                  label="Open in My Programs"
                  sub={here.archivedAt ? "It comes back from your archived programs" : undefined}
                  icon={c => <ProgramsIcon size={18} color={c} />}
                  onPress={() => leaveThen(() => void board.open(here.id))}
                />
              ) : null}
              <SheetPill
                label="I'm Not Doing This"
                sub={!here ? undefined : here.archivedAt ? "It stays in your archived programs" : "It stays in My Programs"}
                icon={c => <Ionicons name="exit-outline" size={18} color={c} />}
                onPress={() => leaveThen(() => void board.leave(post))}
                needsConnection
              />
            </Reanimated.View>
          );
        }

        // ── Joining ──
        const gets = finished ? `${finishedLine(finished, today)}, and that one stays as it is. A new copy goes into My Programs to start again.`
          : look.mine?.archivedAt ? "It comes back from your archived programs."
          : own ? "It's your own program, so nothing is copied."
          : look.mine ? (keep ? "It's in My Programs already." : "Your copy in My Programs is changed to match the group's.")
          : "It goes into My Programs as your own copy, so you can change the weights or swap an exercise.";
        return (
          <Reanimated.View entering={FadeIn.duration(160)} style={styles.body}>
            <View style={styles.head}>
              <Text style={[styles.title, { color: t.tp }]}>{`${program.stillOn ? "Switch to" : "Join"} ${program.name}`}</Text>
              <Text style={[styles.message, { color: t.ts }]}>{`${gets} The group sees that you're doing it.`}</Text>
              {late ? (
                <Text style={[styles.message, { color: t.ts }]}>
                  {`The group is in week ${late} of ${program.weeks}. You start at week 1.`}
                </Text>
              ) : null}
            </View>
            <SheetPill
              label={ymd ? startButton(ymd, today) : "Pick When to Start"} variant="primary"
              icon={c => <Ionicons name="calendar-outline" size={18} color={c} />}
              onPress={ymd ? () => join(ymd) : () => setStep("start")}
              needsConnection
            />
            {ymd ? (
              <SheetPill
                label="Pick Another Date"
                icon={c => <Ionicons name="calendar-number-outline" size={18} color={c} />}
                onPress={() => setStep("start")}
              />
            ) : null}
            <SheetPill
              label={look.mine ? "Just Join" : "Just Add It"}
              sub="Start it later from My Programs"
              onPress={() => join(null)}
              needsConnection
            />
            {/* A program's name wraps, never cut short. */}
            {replaces ? (
              <Text style={[styles.foot, { color: t.ts }]}>
                {`"${replaces.name}" is your active program. It stops when you start this one.`}
              </Text>
            ) : null}
          </Reanimated.View>
        );
      }}
    </SimpleSheet>
  );
}

const styles = StyleSheet.create({
  // As ProgramStartStep's, which is one of its steps.
  body: { paddingHorizontal: 20, paddingTop: 4, gap: 12 },
  head: { alignItems: "center", gap: 6, paddingHorizontal: 4, paddingBottom: 4 },
  title: { fontFamily: FontFamily.bold, fontSize: 20, textAlign: "center" },
  message: { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21, textAlign: "center", paddingHorizontal: 8 },
  foot: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, textAlign: "center", paddingHorizontal: 12 },
});
