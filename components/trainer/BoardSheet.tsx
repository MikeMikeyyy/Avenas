// components/trainer/BoardSheet.tsx
//
// Everything that puts something on a group's board or changes what's there
// (migrations 0081 and 0082; utils/groupBoard.ts; user requests and picks,
// 2026-12-13 and 2026-12-16), the steps of one sheet:
//
//   +      New Post (words, a program, or both: when the group starts it,
//          pinned or not, with a notification or without) or New Poll (a
//          question, two answers, + Answer for each one more and + Program for
//          programs to vote on, six at the most, when it ends or that it
//          doesn't; three running at a time, so with three New Poll says so
//          instead of opening)
//   ···    what I may do to a post (postActions): a poll under the pinned one,
//          its words and start changed, pinned or unpinned, its program
//          cancelled (then the next one posted straight after, or not), when a
//          poll ends or ending it now, Report, Delete; on a cancelled program,
//          I'm Not Doing This for someone on it, and Take off the board
//   faces  who's doing a program, a line each, as the group lists its members,
//          and who has declined it, to whoever put it up and the group's owner
//          and trainers (0085)
//
// What's being written outlives a close: swiped away by accident, a long
// message is still there when the sheet's next opened, until it's posted.
// Everything here needs the server; one that fails says so and keeps the sheet
// as it was.

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator, Alert, StyleSheet, Text, View, type TextInputInstance, type TextInputProps,
} from "react-native";
import { TouchableOpacity, Pressable, TextInput } from "../Touchables";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated, { FadeIn } from "react-native-reanimated";

import SimpleSheet, { useSheetField } from "./SimpleSheet";
import BoardDateStep from "./BoardDateStep";
import { ProgramPickerList } from "./ProgramPickerSheet";
import PersonRow from "./PersonRow";
import { ReportReasonList } from "./ReportReasonSheet";
import AppSwitch from "../AppSwitch";
import GlassButton from "../GlassButton";
import CollapsibleCard from "../CollapsibleCard";
import DeleteCircleButton from "../DeleteCircleButton";
import SheetPill from "../SheetPill";
import SquarePenIcon from "../SquarePenIcon";
import TrashIcon from "../TrashIcon";
import FlagIcon from "../icons/FlagIcon";
import PinIcon from "../icons/PinIcon";
import PollIcon from "../icons/PollIcon";
import ProgramsIcon from "../icons/ProgramsIcon";
import {
  ACCT, APP_DARK, APP_LIGHT, FontFamily, accentTextColor, dangerTextColor, roleColor, roleTextColor,
} from "../../constants/theme";
import { PILL_H_SM } from "../../constants/buttons";
import type { ReportReason } from "../../constants/chat";
import { ROLE_LABEL, type GroupMember } from "../../constants/groups";
import { PROGRAMS_KEY, type SavedProgram } from "../../constants/programs";
import { useTheme } from "../../contexts/ThemeContext";
import {
  cancelBoardProgram, closeBoardPoll, createBoardPoll, createBoardPost, deleteBoardPost, editBoardPost, leaveBoardPost,
  pinBoardPost, setBoardPollEnd,
} from "../../lib/groupBoard";
import { addDaysYMD, toYMD, todayYMD } from "../../utils/dates";
import {
  BOARD_BODY_MAX, FIRST_ANSWERS, POLL_ANSWER_MAX, POLL_ANSWERS_MAX, POLL_ANSWERS_MIN, POLL_DAYS, POLL_LENGTHS, POLL_QUESTION_MAX,
  POLL_WITHIN_DAYS, POLLS_FULL_MESSAGE, POLLS_FULL_TITLE, PROGRAM_QUESTION, answersIn, answersOf, boardSays, bylineOf, earliestGroupStart, endsOnLabel, facesOf, goesLine,
  declinedLine, groupStartFor, isPostGone, peopleTitle, pinFree, pinRowSub, pinsByItself, pollEndLine, pollEndOf, pollReady, postActions, programRoom, programStage, programsIn,
  startButton, withAnswer, withPrograms, withoutAnswer, withoutBox,
  type AnswerBox, type BoardMe, type BoardPost, type PostAction,
} from "../../utils/groupBoard";
import { reportPost } from "../../utils/moderation";
import { scheduleLine } from "../../utils/programSchedule";
import { latestStart, startDay, startOptions } from "../../utils/programStart";
import { firstRows, nextRows, rowsChanged } from "../../utils/setRows";
import { getJSON } from "../../utils/storage";
import { programToPost } from "../../utils/trainerStore";

const CHECK_CONNECTION = "Check your connection and try again.";

/** What it's open on: + (`at` New Post itself), ··· on a post, or the faces of
 *  who's doing a post's program. */
export type BoardSheetOpen = { on: "new"; at?: "post" } | { on: "post" | "people"; post: BoardPost };

type Step = "new" | "post" | "program" | "start" | "poll" | "pollPrograms" | "end" | "menu" | "edit" | "editStart" | "pollEnd" | "report" | "people";

type PostDraft = {
  body: string;
  program: SavedProgram | null;
  /** The day the group starts it, null for none. */
  startsOn: string | null;
  /** Null until it's touched: pinsByItself decides. */
  pin: boolean | null;
  notify: boolean;
};
const EMPTY_POST: PostDraft = { body: "", program: null, startsOn: null, pin: null, notify: true };

type PollDraft = {
  question: string;
  answers: readonly AnswerBox[];
  /** Its last day, null for no end; undefined until it's touched: a week on. */
  endsOn: string | null | undefined;
  notify: boolean;
};
const EMPTY_POLL: PollDraft = { question: "", answers: FIRST_ANSWERS, endsOn: undefined, notify: true };

/** One of my programs as the board takes it, ready to leave the phone. */
const asPosted = async (program: SavedProgram | null) =>
  (program ? { id: program.id, snapshot: await programToPost(program) } : null);

/** A draft as it goes up, its program as it is now. */
async function postFrom(draft: PostDraft, pin: boolean) {
  return {
    body: draft.body.trim(),
    program: await asPosted(draft.program),
    startsOn: draft.startsOn,
    pin,
    notify: draft.notify,
  };
}

/** A poll's answers as they go up, each program as it is now. */
async function pollAnswersFrom(poll: PollDraft) {
  return Promise.all(answersOf(poll.answers).map(async a => ({ text: a.text, program: await asPosted(a.program) })));
}

const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

/** Between a form's boxes. */
const FORM_GAP = 10;
/** + Answer and + Program under the last answer, in sight while that's typed in. */
const ADD_ROOM = FORM_GAP + PILL_H_SM;

// ─── Parts ───────────────────────────────────────────────────────────────────

function Header({ title, sub }: { title: string; sub?: string }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={styles.header}>
      <Text style={[styles.title, { color: t.tp }]}>{title}</Text>
      {sub ? <Text style={[styles.sub, { color: t.ts }]}>{sub}</Text> : null}
    </View>
  );
}

/** A box to type in, scrolled clear of the keyboard (useSheetField). */
function Field({ inputRef, style, under, end, ...input }: TextInputProps & {
  inputRef?: (box: TextInputInstance | null) => void;
  /** How far below it the keyboard leaves in sight too. */
  under?: number;
  /** In the box, at its right (an answer's −), or null for none just now. */
  end?: ReactNode;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const { ref, onFocus } = useSheetField(under);
  return (
    <View ref={ref} style={[styles.field, end !== undefined && styles.fieldRow, { backgroundColor: t.field, borderColor: t.div }]}>
      <TextInput
        {...input}
        ref={inputRef}
        onFocus={onFocus}
        placeholderTextColor={t.ts}
        style={[styles.input, { color: t.tp }, style]}
      />
      {end}
    </View>
  );
}

/** A line of a form: what it is, how it's set, and a way to change it. */
function Row({ icon, title, sub, end, onPress, label }: {
  icon: (color: string) => ReactNode;
  title: string;
  sub: string;
  /** "Change", or a chevron without it. */
  end?: string;
  onPress: () => void;
  label: string;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <TouchableOpacity
      onPress={() => { void tap(); onPress(); }}
      activeOpacity={0.6}
      style={[styles.row, { borderTopColor: t.sheetLine }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.rowIcon}>{icon(t.icon)}</View>
      <View style={styles.rowText}>
        {/* A program's name wraps, never cut short. */}
        <Text style={[styles.rowTitle, { color: t.tp }]}>{title}</Text>
        <Text style={[styles.rowSub, { color: t.ts }]}>{sub}</Text>
      </View>
      {end ? <Text style={[styles.change, { color: accentTextColor(isDark) }]}>{end}</Text>
        : <Ionicons name="chevron-forward" size={16} color={t.ts} />}
    </TouchableOpacity>
  );
}

/** A line of a form that's on or off; a tap anywhere on it turns it. */
function SwitchRow({ icon, title, sub, value, disabled = false, onChange }: {
  icon: (color: string) => ReactNode;
  title: string;
  sub: string;
  value: boolean;
  /** Off, and staying so: `sub` says why. */
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const turn = (next: boolean) => { void tap(); onChange(next); };
  return (
    <Pressable
      onPress={() => turn(!value)}
      disabled={disabled}
      style={[styles.row, { borderTopColor: t.sheetLine }]}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={`${title}. ${sub}`}
    >
      <View style={styles.rowIcon}>{icon(disabled ? t.ts : t.icon)}</View>
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color: disabled ? t.ts : t.tp }]}>{title}</Text>
        <Text style={[styles.rowSub, { color: t.ts }]}>{sub}</Text>
      </View>
      <AppSwitch value={value} onValueChange={turn} disabled={disabled} />
    </Pressable>
  );
}

/** A form's one button, at the sheet's foot. `wrong` is why it won't go up,
 *  over the button it dims: under the keyboard, what it's about may be out of
 *  sight. `note` is worth knowing there, and nothing's the matter. */
function Submit({ label, ready, busy = false, wrong, note, sends = true, onPress }: {
  label: string; ready: boolean; busy?: boolean; wrong?: string | null; note?: string | null;
  /** It goes to the server, so it waits for a connection. */
  sends?: boolean;
  onPress: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const says = wrong ?? note;
  return (
    <View style={styles.footer}>
      {says ? <Text style={[styles.says, { color: wrong ? dangerTextColor(isDark) : t.ts }]}>{says}</Text> : null}
      <GlassButton
        brand
        pill
        grow
        size={PILL_H_SM}
        onPress={onPress}
        disabled={!ready}
        inert={busy}
        needsConnection={sends}
        accessibilityLabel={label}
        accessibilityState={{ busy }}
      >
        {ink => (busy ? <ActivityIndicator color={ink} /> : <Text style={[styles.submitText, { color: ink }]}>{label}</Text>)}
      </GlassButton>
    </View>
  );
}

/** An answer's −, in its box's round end. */
function Minus({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Reanimated.View entering={FadeIn.duration(160)} style={styles.minus}>
      <DeleteCircleButton minus onPress={onPress} accessibilityLabel={label} />
    </Reanimated.View>
  );
}

/** An answer that's a program: its name and its length, in an answer's box. */
function ProgramAnswer({ program, onRemove }: { program: SavedProgram; onRemove: () => void }) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={[styles.field, styles.fieldRow, { backgroundColor: t.field, borderColor: t.div }]}>
      <ProgramsIcon size={20} color={t.icon} />
      <View style={styles.rowText}>
        {/* A program's name wraps, never cut short. */}
        <Text style={[styles.programName, { color: t.tp }]}>{program.name}</Text>
        <Text style={[styles.programLine, { color: t.ts }]}>{scheduleLine(program)}</Text>
      </View>
      <Minus label={`Remove ${program.name}`} onPress={onRemove} />
    </View>
  );
}

/** New Poll: its question, its answers, when it ends and who's told.
 *
 *  Two boxes to answer in, + Answer for each one more and + Program to put my
 *  programs up to be voted on (user requests, 2026-12-16: "a plus button to add
 *  more", a third box having come up by itself once the second was filled with
 *  nothing to say it would; and "select two or more programs"). Each has a −
 *  while there are more than two, a program always. A box opens as it's added
 *  and shuts before it's taken out, as an exercise's sets do, and the one just
 *  added is typed in straight away. */
function PollForm({ groupName, poll, onChange, endsOn, onEnds, onPrograms }: {
  groupName: string;
  poll: PollDraft;
  onChange: (change: (poll: PollDraft) => PollDraft) => void;
  endsOn: string | null;
  /** Changes when it ends. */
  onEnds: () => void;
  /** Picks the programs among its answers. */
  onPrograms: () => void;
}) {
  const { answers } = poll;
  const there = answersIn(answers);
  /** The boxes that are typed in, for the keyboard's Next. */
  const typed = there.filter(a => !a.program);
  const boxes = useRef<Record<number, TextInputInstance | null>>({});
  const typeIn = (answer: AnswerBox | undefined) => { if (answer) boxes.current[answer.id]?.focus(); };

  const keys = answers.map(a => String(a.id));
  const [drawn, setDrawn] = useState(() => firstRows(keys));
  if (rowsChanged(drawn, keys)) setDrawn(nextRows(drawn, keys));
  /** A typed answer's row, which + Answer opens another of. */
  const [rowHeight, setRowHeight] = useState(0);

  const adding = useRef(false);
  const add = () => {
    adding.current = true;
    onChange(p => ({ ...p, answers: withAnswer(p.answers) }));
  };
  useEffect(() => {
    if (!adding.current) return;
    adding.current = false;
    boxes.current[answers[answers.length - 1].id]?.focus();
  }, [answers]);

  return (
    <>
      <Header title="New Poll" sub={`Everyone in ${groupName} can vote, and sees who picked each answer.`} />
      <View style={styles.form}>
        <Field
          value={poll.question}
          onChangeText={text => onChange(p => ({ ...p, question: text }))}
          placeholder="Ask a question"
          maxLength={POLL_QUESTION_MAX}
          multiline
          submitBehavior="submit"
          returnKeyType="next"
          onSubmitEditing={() => typeIn(typed[0])}
          style={styles.question}
          accessibilityLabel="Question"
        />
        <View>
          {answers.map(answer => {
            const shutting = !!answer.going;
            // One shutting keeps the number it had.
            const n = answers.filter(a => !a.going || a === answer).indexOf(answer) + 1;
            const last = answer === typed[typed.length - 1];
            const opening = rowHeight > 0 && !!drawn.added?.has(String(answer.id));
            const remove = () => onChange(p => ({ ...p, answers: withoutAnswer(p.answers, answer.id) }));
            return (
              <CollapsibleCard
                key={answer.id}
                isCollapsing={shutting}
                onCollapsed={() => onChange(p => ({ ...p, answers: withoutBox(p.answers, answer.id) }))}
                expanding={opening}
                naturalHeight={opening ? rowHeight : undefined}
              >
                {answer.program ? (
                  <View style={styles.answerRow}><ProgramAnswer program={answer.program} onRemove={remove} /></View>
                ) : (
                // Never shorter than a whole row, or the box is squeezed into
                // as much of its row as has opened.
                <View
                  style={[styles.answerRow, { minHeight: rowHeight }]}
                  onLayout={!opening && !shutting ? e => { const h = e.nativeEvent.layout.height; if (h > 0) setRowHeight(h); } : undefined}
                >
                  <Field
                    inputRef={box => { boxes.current[answer.id] = box; }}
                    value={answer.text}
                    onChangeText={text => onChange(p => ({ ...p, answers: p.answers.map(a => (a.id === answer.id ? { ...a, text } : a)) }))}
                    placeholder={`Answer ${n}`}
                    maxLength={POLL_ANSWER_MAX}
                    submitBehavior={last ? "blurAndSubmit" : "submit"}
                    returnKeyType={last ? "done" : "next"}
                    onSubmitEditing={() => typeIn(typed[typed.indexOf(answer) + 1])}
                    style={styles.answer}
                    under={answer === there[there.length - 1] ? ADD_ROOM : undefined}
                    end={there.length > POLL_ANSWERS_MIN ? <Minus label={`Remove answer ${n}`} onPress={remove} /> : null}
                    accessibilityLabel={`Answer ${n}`}
                  />
                </View>
                )}
              </CollapsibleCard>
            );
          })}
          <View style={styles.adds}>
            <SheetPill
              label="Answer" accessibilityLabel="Add an answer" style={styles.add}
              icon={() => <Ionicons name="add" size={20} color={ACCT} />}
              onPress={add}
              disabled={there.length >= POLL_ANSWERS_MAX}
            />
            {/* An empty box is room for one, so it's open with six there. */}
            <SheetPill
              label="Program" accessibilityLabel="Add programs to vote on" style={styles.add}
              icon={() => <Ionicons name="add" size={20} color={ACCT} />}
              onPress={onPrograms}
              disabled={programRoom(answers) === 0}
            />
          </View>
        </View>
        <View style={styles.rows}>
          <Row
            icon={c => <Ionicons name="time-outline" size={20} color={c} />}
            title={endsOn ? endsOnLabel(endsOn) : "No End Date"}
            sub={endsOn ? "At the end of that day. You can close it sooner" : "Stays open until you close it"}
            end="Change"
            onPress={onEnds}
            label={`${endsOn ? endsOnLabel(endsOn) : "No end date"}. Change when the poll ends`}
          />
          <SwitchRow
            icon={c => <Ionicons name="notifications-outline" size={20} color={c} />}
            title="Notify the Group"
            sub="One notification to everyone in it"
            value={poll.notify}
            onChange={next => onChange(p => ({ ...p, notify: next }))}
          />
        </View>
      </View>
    </>
  );
}

const startIcon = (c: string) => <Ionicons name="calendar-outline" size={20} color={c} />;
const startSub = (day: string | null) => (day ? startDay(day) : "No date. Everyone starts when they like");

// ─── The sheet ───────────────────────────────────────────────────────────────

export default function BoardSheet({ open, onClose, groupId, groupName, me, members, now, pinned, pollsFull, onPost, onGone, onNext }: {
  open: BoardSheetOpen | null;
  onClose: () => void;
  groupId: string;
  groupName: string;
  me: BoardMe;
  members: ReadonlyMap<string, GroupMember>;
  now: number;
  /** What's at the top of the board now. */
  pinned: BoardPost | null;
  /** The group has as many polls running as it can. */
  pollsFull: boolean;
  /** A post that's new, or as it now is. */
  onPost: (post: BoardPost) => void;
  /** One that's off the board. */
  onGone: (postId: string) => void;
  /** Opens this on New Post: the next program, once one's been cancelled. */
  onNext: () => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const today = todayYMD();

  const [steps, setSteps] = useState<Step[]>([]);
  const step = steps.length > 0 ? steps[steps.length - 1] : null;
  const go = (next: Step) => setSteps(s => [...s, next]);
  const back = () => setSteps(s => s.slice(0, -1));

  /** New Poll, from + or ···: said before anything's written, not as it's sent. */
  const goPoll = () => (pollsFull ? Alert.alert(POLLS_FULL_TITLE, POLLS_FULL_MESSAGE) : go("poll"));

  const [draft, setDraft] = useState<PostDraft>(EMPTY_POST);
  const [poll, setPoll] = useState<PollDraft>(EMPTY_POLL);
  /** The programs ticked on Pick Programs, the poll's own till it's done. */
  const [picks, setPicks] = useState<readonly SavedProgram[]>([]);
  /** A post's words and start being changed. */
  const [edit, setEdit] = useState<{ body: string; startsOn: string | null }>({ body: "", startsOn: null });
  /** One on its way, which a close and another opening don't forget: it can't
   *  be sent twice. */
  const [busy, setBusy] = useState(false);

  // Each opening starts on its own first step, set as it opens rather than in
  // an effect after. What was being written is kept.
  const [openOn, setOpenOn] = useState<BoardSheetOpen | null>(open);
  if (open !== openOn) {
    setOpenOn(open);
    if (open) setSteps([open.on === "new" ? open.at ?? "new" : open.on === "people" ? "people" : "menu"]);
  }

  // My programs, for the one a post puts up and those on a poll, which ··· on
  // the pinned post starts too.
  const [programs, setPrograms] = useState<SavedProgram[]>([]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void getJSON<SavedProgram[]>(PROGRAMS_KEY, []).then(list => { if (live) setPrograms(Array.isArray(list) ? list : []); });
    return () => { live = false; };
  }, [open]);

  // What runs once the sheet has slid away: a question or a result comes up
  // over the page, not the sheet.
  const after = useRef<(() => void) | null>(null);
  const handleClose = () => {
    const next = after.current;
    after.current = null;
    onClose();
    next?.();
  };

  const done = (post: BoardPost, close: () => void) => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onPost(post);
    close();
  };
  const refuse = (title: string, e: unknown, post?: BoardPost) => {
    Alert.alert(title, boardSays(e, CHECK_CONNECTION));
    if (post && isPostGone(e)) onGone(post.id);
  };

  /** Over someone else's pinned post, only the group's owner pins (0085). */
  const canPin = pinFree(me, pinned);
  const pin = canPin && (draft.pin ?? pinsByItself(draft.program !== null, pinned, today));
  const endsOn = poll.endsOn === undefined ? addDaysYMD(today, POLL_DAYS) : poll.endsOn;
  const pollSays = pollReady(poll.question, poll.answers);
  const room = programRoom(poll.answers);

  const sendPost = async (close: () => void) => {
    setBusy(true);
    try {
      const post = await createBoardPost(groupId, await postFrom(draft, pin));
      setDraft(EMPTY_POST);
      done(post, close);
    } catch (e) {
      refuse("Couldn't post it", e);
    }
    setBusy(false);
  };

  const sendPoll = async (close: () => void) => {
    const closesAt = endsOn ? pollEndOf(endsOn) : null;
    setBusy(true);
    try {
      const post = await createBoardPoll(groupId, {
        question: poll.question.trim(), answers: await pollAnswersFrom(poll), closesAt, notify: poll.notify,
      });
      setPoll(EMPTY_POLL);
      done(post, close);
    } catch (e) {
      refuse("Couldn't start the poll", e);
    }
    setBusy(false);
  };

  const saveEdit = async (post: BoardPost, close: () => void) => {
    setBusy(true);
    try {
      done(await editBoardPost(post.id, edit.body.trim(), edit.startsOn), close);
    } catch (e) {
      refuse("Couldn't save it", e, post);
    }
    setBusy(false);
  };

  /** Something done to a post once the sheet's away. */
  const act = async (post: BoardPost, call: () => Promise<BoardPost>, title: string) => {
    try {
      onPost(await call());
    } catch (e) {
      refuse(title, e, post);
    }
  };

  const askClose = (post: BoardPost) => Alert.alert(
    "Close this poll?",
    "Nobody can vote after that. Its result stays on the board.",
    [
      { text: "Cancel", style: "cancel" },
      { text: "Close Poll", onPress: () => void act(post, () => closeBoardPoll(post.id), "Couldn't close the poll") },
    ],
  );

  /** Cancel program: the one before this stays everyone's to finish, so it's
   *  the next one that's asked about, there and then. Keep It, as Cancel would
   *  read as the thing it's asking. */
  const askCancel = (post: BoardPost, name: string) => {
    const cancel = async (then?: () => void) => {
      try {
        onPost(await cancelBoardProgram(post.id));
        then?.();
      } catch (e) {
        refuse("Couldn't cancel it", e, post);
      }
    };
    Alert.alert(
      `Cancel "${name}"?`,
      "The group stops doing it. Everyone keeps their copy, and once you post the next program they can switch to it or keep going.",
      [
        { text: "Cancel and Post the Next One", onPress: () => void cancel(onNext) },
        { text: "Cancel Program", onPress: () => void cancel() },
        { text: "Keep It", style: "cancel" },
      ],
    );
  };

  const askDelete = (post: BoardPost) => {
    const stopped = !!post.program?.cancelledAt;
    Alert.alert(
      stopped ? "Take it off the board?" : post.poll ? "Delete this poll?" : "Delete this post?",
      stopped ? "It goes for everyone. Anyone still doing it keeps their copy, and can still switch or keep going when you post the next program."
        : post.poll ? "It goes from the board for everyone, with its votes."
        : post.program ? "It goes from the board for everyone. Anyone who joined the program keeps their copy."
        : "It goes from the board for everyone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: stopped ? "Take It Off" : "Delete", style: "destructive", onPress: async () => {
          try {
            await deleteBoardPost(post.id);
            onGone(post.id);
          } catch (e) {
            refuse(stopped ? "Couldn't take it off" : "Couldn't delete it", e, post);
          }
        } },
      ],
    );
  };

  const report = async (post: BoardPost, reason: ReportReason) => {
    await reportPost(post, reason);
    Alert.alert(
      "Report received",
      "Thanks, we review reports within 24 hours and remove content, and the people who post it, that breaks our guidelines.",
    );
  };

  const fade = FadeIn.duration(160);
  const post = open && open.on !== "new" ? open.post : null;

  /** A step's own content. */
  const body = (close: () => void): ReactNode => {
    const leaveThen = (then: () => void) => { after.current = then; close(); };

    switch (step) {
      case "new":
        return (
          <Reanimated.View entering={fade}>
            <Header title="Add to the Board" sub={`Everyone in ${groupName} sees it.`} />
            <View style={styles.pills}>
              <SheetPill
                label="New Post" sub="A message, a program, or both"
                icon={c => <SquarePenIcon size={18} color={c} />} onPress={() => go("post")}
              />
              <SheetPill
                label="New Poll" sub="Ask the group something"
                icon={c => <PollIcon size={18} color={c} />} onPress={goPoll}
              />
            </View>
          </Reanimated.View>
        );

      case "post":
        return (
          <Reanimated.View entering={fade}>
            <Header title="New Post" sub={`Everyone in ${groupName} sees it on the group's page.`} />
            <View style={styles.form}>
              <Field
                value={draft.body}
                onChangeText={text => setDraft(d => ({ ...d, body: text }))}
                placeholder="Say something to the group"
                maxLength={BOARD_BODY_MAX}
                multiline
                style={styles.message}
                accessibilityLabel="Message"
              />
              <View style={styles.rows}>
                <Row
                  icon={c => <ProgramsIcon size={20} color={c} />}
                  title={draft.program?.name ?? "Add a Program"}
                  sub={draft.program ? scheduleLine(draft.program) : "Anyone can join it, with a copy of their own"}
                  end={draft.program ? "Change" : undefined}
                  onPress={() => go("program")}
                  label={draft.program ? `Change the program, ${draft.program.name}` : "Add a program"}
                />
                {draft.program ? (
                  <Row
                    icon={startIcon} title="Start Together" sub={startSub(draft.startsOn)} end="Change"
                    onPress={() => go("start")} label={`Start together, ${startSub(draft.startsOn)}`}
                  />
                ) : null}
                <SwitchRow
                  icon={c => <PinIcon size={19} color={c} />}
                  title="Pin to the Top"
                  sub={pinRowSub(me, pinned, pin)}
                  value={pin}
                  disabled={!canPin}
                  onChange={next => setDraft(d => ({ ...d, pin: next }))}
                />
                <SwitchRow
                  icon={c => <Ionicons name="notifications-outline" size={20} color={c} />}
                  title="Notify the Group"
                  sub="One notification to everyone in it"
                  value={draft.notify}
                  onChange={next => setDraft(d => ({ ...d, notify: next }))}
                />
              </View>
            </View>
          </Reanimated.View>
        );

      case "program":
        return (
          <Reanimated.View entering={fade}>
            <ProgramPickerList
              title="Pick a Program"
              subtitle="It goes up as it is now. Changes you make to yours later stay yours."
              programs={programs}
              onPick={p => {
                setDraft(d => {
                  // Another program keeps the day already picked (or none), while
                  // the group could still be doing this one from it.
                  const kept = d.program !== null && (d.startsOn === null || d.startsOn >= earliestGroupStart(p.totalWeeks, today));
                  return { ...d, program: p, startsOn: kept ? d.startsOn : groupStartFor(p, today) };
                });
                back();
              }}
            />
          </Reanimated.View>
        );

      case "start":
      case "editStart": {
        const weeks = step === "start" ? draft.program?.totalWeeks ?? 1 : post?.program?.weeks ?? 1;
        const at = step === "start" ? draft.startsOn : edit.startsOn;
        return (
          <BoardDateStep
            title="When Does the Group Start?"
            message="It shows on the post, then the week the group's in. Anyone can still pick a day of their own."
            choices={startOptions(today, [])}
            picked={at}
            earliest={earliestGroupStart(weeks, today)}
            latest={latestStart(today)}
            opensOn={today}
            none={{ label: "No Start Date", sub: "Everyone starts when they like" }}
            pickLabel={ymd => (ymd < today ? `Started ${startDay(ymd)}` : startButton(ymd, today))}
            onPick={ymd => {
              if (step === "start") setDraft(d => ({ ...d, startsOn: ymd }));
              else setEdit(e => ({ ...e, startsOn: ymd }));
              back();
            }}
          />
        );
      }

      case "poll":
        return (
          <Reanimated.View entering={fade}>
            <PollForm
              groupName={groupName} poll={poll} onChange={setPoll} endsOn={endsOn} onEnds={() => go("end")}
              onPrograms={() => { setPicks(programsIn(poll.answers)); go("pollPrograms"); }}
            />
          </Reanimated.View>
        );

      case "pollPrograms":
        return (
          <Reanimated.View entering={fade}>
            <ProgramPickerList
              title="Pick Programs"
              subtitle="The group can look through each one and vote. They go up as they are now."
              programs={programs}
              picked={new Set(picks.map(p => p.id))}
              full={picks.length >= room}
              onPick={p => setPicks(on => (on.some(x => x.id === p.id) ? on.filter(x => x.id !== p.id) : [...on, p]))}
            />
          </Reanimated.View>
        );

      case "end":
      case "pollEnd": {
        const at = step === "end" ? endsOn : post?.poll?.closesAt ? toYMD(new Date(post.poll.closesAt)) : null;
        return (
          <BoardDateStep
            title="When Does It End?"
            message="At the end of that day. The poll says how long is left, and you can close it at any time."
            choices={POLL_LENGTHS.map(l => ({ label: l.label, ymd: addDaysYMD(today, l.days) }))}
            picked={at}
            earliest={today}
            latest={addDaysYMD(today, POLL_WITHIN_DAYS)}
            opensOn={addDaysYMD(today, POLL_DAYS)}
            none={{ label: "No End Date", sub: "Stays open until you close it" }}
            pickLabel={endsOnLabel}
            onPick={ymd => {
              if (step === "end") {
                setPoll(p => ({ ...p, endsOn: ymd }));
                back();
              } else if (post) {
                leaveThen(() => void act(post, () => setBoardPollEnd(post.id, ymd ? pollEndOf(ymd) : null), "Couldn't change when it ends"));
              }
            }}
          />
        );
      }

      case "menu": {
        if (!post) return null;
        const cancelledAt = post.program?.cancelledAt;
        const pills: Record<PostAction, () => ReactNode> = {
          poll: () => (
            <SheetPill key="poll" label="Add a poll" sub="It shows under this post" icon={c => <PollIcon size={18} color={c} />} onPress={goPoll} />
          ),
          edit: () => (
            <SheetPill
              key="edit" label="Edit" icon={c => <SquarePenIcon size={18} color={c} />}
              onPress={() => { setEdit({ body: post.body, startsOn: post.program?.startsOn ?? null }); go("edit"); }}
            />
          ),
          pin: () => (
            <SheetPill
              key="pin" label="Pin to the top" sub={pinned ? "In place of what's pinned now" : undefined}
              icon={c => <PinIcon size={18} color={c} />} needsConnection
              onPress={() => leaveThen(() => void act(post, () => pinBoardPost(post.id, true), "Couldn't pin it"))}
            />
          ),
          unpin: () => (
            <SheetPill
              key="unpin" label="Unpin" icon={c => <PinIcon size={18} color={c} />} needsConnection
              onPress={() => leaveThen(() => void act(post, () => pinBoardPost(post.id, false), "Couldn't unpin it"))}
            />
          ),
          cancel: () => (
            <SheetPill
              key="cancel" label="Cancel program" sub="Everyone on it keeps their copy"
              icon={c => <Ionicons name="close-circle-outline" size={20} color={c} />} needsConnection
              onPress={() => leaveThen(() => askCancel(post, post.program?.name ?? ""))}
            />
          ),
          end: () => (
            <SheetPill
              key="end" label="Change when it ends" sub={post.poll ? pollEndLine(post.poll, now) : undefined}
              icon={c => <Ionicons name="time-outline" size={18} color={c} />} onPress={() => go("pollEnd")}
            />
          ),
          close: () => (
            <SheetPill
              key="close" label="Close poll" icon={c => <Ionicons name="lock-closed-outline" size={18} color={c} />} needsConnection
              onPress={() => leaveThen(() => askClose(post))}
            />
          ),
          leave: () => (
            <SheetPill
              key="leave" label="I'm Not Doing This" sub="Your copy stays in My Programs"
              icon={c => <Ionicons name="exit-outline" size={18} color={c} />} needsConnection
              onPress={() => leaveThen(() => void act(post, () => leaveBoardPost(post.id), "Couldn't leave it"))}
            />
          ),
          report: () => <SheetPill key="report" label="Report" icon={c => <FlagIcon size={18} color={c} />} onPress={() => go("report")} />,
          delete: () => (
            <SheetPill
              key="delete" label={cancelledAt ? "Take off the board" : "Delete"} sub={cancelledAt ? goesLine(cancelledAt, now) : undefined}
              variant="danger" icon={c => <TrashIcon size={17} color={c} />} needsConnection
              onPress={() => leaveThen(() => askDelete(post))}
            />
          ),
        };
        return (
          <Reanimated.View entering={fade}>
            <View style={styles.menuHead}>
              <Text style={[styles.menuTitle, { color: t.tp }]}>{post.poll ? "Poll" : post.program?.name ?? "Message"}</Text>
              <Text style={[styles.sub, { color: t.ts }]}>{bylineOf(post, me.uid, now)}</Text>
            </View>
            <View style={styles.pills}>{postActions(post, me, now, pinned).map(a => pills[a]())}</View>
          </Reanimated.View>
        );
      }

      case "people": {
        if (!post?.program) return null;
        const person = (m: GroupMember, i: number) => {
          const badge = m.id === me.uid ? `YOU · ${ROLE_LABEL[m.role]}` : ROLE_LABEL[m.role];
          return (
            <PersonRow
              key={m.id} person={m} first={i === 0} onSheet accessibilityLabel={`${m.name}, ${badge.toLowerCase()}`}
              tags={[{ label: badge, fill: `${roleColor(m.role)}22`, ink: roleTextColor(m.role, isDark) }]}
            />
          );
        };
        const joined = facesOf(post.program.joined, members);
        // Everyone's to whoever may see them (declinedLine), my own alone
        // to anyone else, which the card's Declined says already.
        const declined = declinedLine(post, me) ? facesOf(post.program.declined ?? [], members) : [];
        return (
          <Reanimated.View entering={fade}>
            <Header title={peopleTitle(programStage(post.program, today))} sub={post.program.name} />
            <View style={styles.people}>
              {joined.length > 0 ? joined.map(person) : (
                <Text style={[styles.nobody, { color: t.ts }]}>{"Nobody's joined it yet."}</Text>
              )}
            </View>
            {declined.length > 0 ? (
              <>
                <Text style={[styles.section, { color: t.ts }]}>DECLINED</Text>
                <View style={styles.people}>{declined.map(person)}</View>
              </>
            ) : null}
          </Reanimated.View>
        );
      }

      case "edit":
        if (!post) return null;
        return (
          <Reanimated.View entering={fade}>
            <Header title="Edit Post" sub={post.program ? "The program stays as it was posted." : undefined} />
            <View style={styles.form}>
              <Field
                value={edit.body}
                onChangeText={text => setEdit(e => ({ ...e, body: text }))}
                placeholder="Say something to the group"
                maxLength={BOARD_BODY_MAX}
                multiline
                style={styles.message}
                accessibilityLabel="Message"
              />
              {post.program ? (
                <View style={styles.rows}>
                  <Row
                    icon={startIcon} title="Start Together" sub={startSub(edit.startsOn)} end="Change"
                    onPress={() => go("editStart")} label={`Start together, ${startSub(edit.startsOn)}`}
                  />
                </View>
              ) : null}
            </View>
          </Reanimated.View>
        );

      case "report":
        if (!post) return null;
        return (
          <ReportReasonList
            title={post.poll ? "Report this poll" : "Report this post"}
            onSubmit={reason => leaveThen(() => void report(post, reason))}
            onCancel={back}
          />
        );

      default:
        return null;
    }
  };

  /** The step's button, in reach however long what's above it gets. */
  const foot = (close: () => void): ReactNode => {
    switch (step) {
      case "post":
        return <Submit label="Post" ready={draft.body.trim() !== "" || draft.program !== null} busy={busy} onPress={() => void sendPost(close)} />;
      case "poll":
        return <Submit label="Start Poll" ready={pollSays.ok} busy={busy} wrong={pollSays.say} onPress={() => void sendPoll(close)} />;
      case "pollPrograms": {
        // With programs on the poll already, none ticked takes them off it.
        const had = programsIn(poll.answers).length > 0;
        const n = picks.length;
        return (
          <Submit
            label={had ? "Done" : n === 0 ? "Add Programs" : n === 1 ? "Add 1 Program" : `Add ${n} Programs`}
            ready={had || n > 0}
            note={n >= room ? `A poll has ${POLL_ANSWERS_MAX} answers at the most.` : null}
            sends={false}
            onPress={() => {
              setPoll(p => ({
                ...p,
                answers: withPrograms(p.answers, picks),
                question: p.question.trim() === "" && n > 0 ? PROGRAM_QUESTION : p.question,
              }));
              back();
            }}
          />
        );
      }
      case "edit": {
        if (!post) return null;
        const changed = edit.body.trim() !== post.body || (post.program !== null && edit.startsOn !== post.program.startsOn);
        const says = edit.body.trim() !== "" || post.program !== null;
        return <Submit label="Save" ready={changed && says} busy={busy} onPress={() => void saveEdit(post, close)} />;
      }
      case "program":
        return (
          <View style={styles.footer}>
            <SheetPill label="No Program" variant="cancel" onPress={() => { setDraft(d => ({ ...d, program: null, startsOn: null })); back(); }} />
          </View>
        );
      default:
        return null;
    }
  };
  const hasFoot = step === "post" || step === "poll" || step === "pollPrograms" || step === "edit" || (step === "program" && draft.program !== null);

  return (
    <SimpleSheet
      visible={open !== null}
      onClose={handleClose}
      onStepBack={steps.length > 1 ? back : undefined}
      stepKey={step}
      footer={hasFoot ? foot : undefined}
    >
      {body}
    </SimpleSheet>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 24, paddingBottom: 14, gap: 4 },
  title: { fontFamily: FontFamily.bold, fontSize: 20 },
  sub: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  // As the group page's ⋯ menu.
  menuHead: { paddingHorizontal: 24, paddingBottom: 6, alignItems: "center", gap: 2 },
  menuTitle: { fontFamily: FontFamily.bold, fontSize: 18, textAlign: "center" },
  // A line's own 12 with it: the faces line up with the title.
  people: { paddingHorizontal: 12 },
  nobody: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20, paddingHorizontal: 12, paddingVertical: 8 },
  // As the send sheets' (RecipientPickerSheet).
  section: { fontFamily: FontFamily.semibold, fontSize: 12, letterSpacing: 1.2, paddingHorizontal: 24, marginTop: 18, marginBottom: 8 },
  pills: { paddingHorizontal: 20, paddingTop: 10, gap: 12 },

  form: { paddingHorizontal: 20, gap: FORM_GAP },
  // The app's faded field, as a send's note has (ProgramSendStep).
  field: { borderRadius: 22, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 11 },
  fieldRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  input: { fontFamily: FontFamily.regular, fontSize: 15, padding: 0 },
  message: { minHeight: 84, maxHeight: 180, textAlignVertical: "top" },
  question: { fontFamily: FontFamily.semibold, maxHeight: 84 },
  // Its gap is its own, so a box opening or shutting takes it along.
  answerRow: { paddingBottom: FORM_GAP },
  answer: { flex: 1, minWidth: 0 },
  // In the box's round end, as far from its right as from its top and foot.
  // It's taller than a line of words, and the box is no taller for it.
  minus: { marginVertical: -4, marginRight: -6 },
  programName: { fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 20 },
  programLine: { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 16 },
  adds: { flexDirection: "row", gap: 12 },
  add: { flex: 1 },
  says: { fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 18, textAlign: "center", paddingBottom: 8 },

  rows: { marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 4, borderTopWidth: 1 },
  rowIcon: { width: 22, alignItems: "center" },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: FontFamily.bold, fontSize: 15, lineHeight: 20 },
  rowSub: { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 16, marginTop: 1 },
  change: { fontFamily: FontFamily.bold, fontSize: 14 },

  footer: { paddingHorizontal: 20, paddingTop: 10 },
  submitText: { fontFamily: FontFamily.bold, fontSize: 16 },
});
