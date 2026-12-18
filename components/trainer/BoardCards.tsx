// components/trainer/BoardCards.tsx
//
// What's on a group's board, drawn (utils/groupBoard.ts has its rules and its
// words; migrations 0081 and 0082; user picks, 2026-12-13, "Group Board" canvas,
// layout A, and 2026-12-16, "Polls with programs" canvas, look A). The same cards on the group's page (components/trainer/BoardSection.tsx)
// and on the Board page behind its See all (app/trainer/group/[id]/board.tsx):
//
//   a program    its name, its weeks and days and the words that came with it,
//                when the group starts it or the weeks of it gone, who's doing
//                it, then View and Join (Joined, once you have). Someone still
//                on the program the group stopped for it has Keep Going and
//                Switch instead. One the group has finished is a line or two,
//                opening the program; one it stopped says who's still doing it.
//   a message    who said it, when, and what
//   a poll       its question and answers, each filled by its share of the
//                votes with the faces of who picked it, yours ringed and
//                ticked; how many have voted and when it ends, or how it ended.
//                One that's a program says its weeks and days, with View to look
//                through it: a tap anywhere else on it is a vote, as on the rest
//
// What's pinned wears the pin, in the board's sky. ··· holds what you may do to
// a post (Report at the least), never drawn when there's nothing. A program's
// name wraps, never cut short, and a message shows whole: the one line that
// stops is BoardMessageRow's, the newest message on the group's page, which
// opens the board.

import { useEffect, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import Avatar from "../Avatar";
import BounceButton from "../BounceButton";
import GlassButton from "../GlassButton";
import NeuCard from "../NeuCard";
import MemberStack from "./MemberStack";
import PinIcon from "../icons/PinIcon";
import PollIcon from "../icons/PollIcon";
import ProgramsIcon from "../icons/ProgramsIcon";
import {
  APP_DARK, APP_LIGHT, BOARD_SKY, FontFamily, NEU_BG, NEU_BG_DARK, accentTextColor, boardSkyText,
} from "../../constants/theme";
import { cardButton } from "../../constants/buttons";
import { CARD_PAD, SUMMARY_ROW } from "../../constants/cards";
import type { GroupMember } from "../../constants/groups";
import { alertOffline, useOffline } from "../../contexts/ConnectivityContext";
import { scheduleLine } from "../../utils/programSchedule";
import { makeInitials } from "../../utils/trainerStore";
import { winWhen } from "../../utils/groupWins";
import {
  answerWords, bylineOf, facesOf, joinedLine, lineOf, pollEndLine, pollOpen, pollTotal, pollWinners, postActions, postedBy,
  programStage, runDates, stageLabel, stoppedLine, votesLine, type BoardMe, type BoardPoll, type BoardPost,
  type BoardProgram, type ProgramLine, type ProgramStage,
} from "../../utils/groupBoard";

/** A face beside who said something, and the ones doing a program. */
const FACE = 24;
const FACE_OVERLAP = 8;
/** The faces on a poll's answer: a group card's size on the Trainer tab, tucked
 *  less, as each one is read for who it is: none covers the initials before it. */
const VOTER_FACE = 20;
const VOTER_OVERLAP = 5;
/** The newest message's face, as Group Activity's rows have. */
const ROW_FACE = 32;

/** The most weeks drawn one by one: past this each is a sliver, and the
 *  program is one bar. */
const WEEKS_APART = 16;

export type BoardCardProps = {
  post: BoardPost;
  me: BoardMe;
  /** In ms; moves on while the board's on screen, so a poll counts down and
   *  closes by itself. */
  now: number;
  /** "YYYY-MM-DD". */
  today: string;
  members: ReadonlyMap<string, GroupMember>;
  /** The "of 8": everyone the group's page lists, as its title counts them,
   *  someone still to answer their invite too. */
  of: number;
  isDark: boolean;
  /** The Board page: every post says who put it up. On the group's page only
   *  what someone said does. */
  full?: boolean;
  /** Its Join (or Joined) is being looked at, or joined. */
  joining?: boolean;
  onView: (post: BoardPost) => void;
  onJoin: (post: BoardPost) => void;
  /** I'm keeping going with the program the group stopped for this one. */
  onKeep: (post: BoardPost) => void;
  onMore: (post: BoardPost) => void;
  /** Lists who's doing its program. */
  onPeople: (post: BoardPost) => void;
  /** My answer, null to take it back. */
  onVote: (post: BoardPost, choice: number | null) => void;
  /** Looks through the program one of a poll's answers is. */
  onViewAnswer: (post: BoardPost, choice: number) => void;
};

const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

/** "8 weeks · 4 days a week", for a program as the board says it. */
const lengthOf = (p: ProgramLine) => scheduleLine({ totalWeeks: p.weeks, trainingDays: p.days, cycleDays: p.cycleDays });

// ─── Shared parts ────────────────────────────────────────────────────────────

/** What a post is, over it: PROGRAM, POLL. */
function Tag({ icon, words, color }: { icon: ReactNode; words: string; color: string }) {
  return (
    <View style={styles.tag}>
      {icon}
      <Text style={[styles.tagText, { color }]}>{words}</Text>
    </View>
  );
}

/** Who's doing a program, and how many that is: a tap lists them. */
function Doing({ faces, words, isDark, onPress }: { faces: GroupMember[]; words: string | null; isDark: boolean; onPress: () => void }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const some = faces.length > 0;
  return (
    <TouchableOpacity
      onPress={() => { void tap(); onPress(); }} disabled={!some} activeOpacity={0.7} hitSlop={8} style={styles.doing}
      accessibilityRole={some ? "button" : "text"} accessibilityLabel={words ?? undefined}
      accessibilityHint={some ? "Shows who" : undefined}
    >
      {faces.length > 0 ? (
        <MemberStack
          members={faces} size={FACE} overlap={FACE_OVERLAP} isDark={isDark}
          ringColor={isDark ? NEU_BG_DARK : NEU_BG} countColor={t.ts}
        />
      ) : null}
      {words ? <Text style={[styles.count, { color: t.ts }]}>{words}</Text> : null}
      {some ? <Ionicons name="chevron-forward" size={14} color={t.ts} /> : null}
    </TouchableOpacity>
  );
}

/** ··· on a post, when there's anything I may do to it. */
function MoreButton({ post, me, now, color, onMore }: {
  post: BoardPost; me: BoardMe; now: number; color: string; onMore: (post: BoardPost) => void;
}) {
  if (postActions(post, me, now).length === 0) return null;
  return (
    <TouchableOpacity
      onPress={() => { void tap(); onMore(post); }}
      activeOpacity={0.6}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={post.poll ? "Poll options" : "Post options"}
    >
      <Ionicons name="ellipsis-horizontal" size={20} color={color} />
    </TouchableOpacity>
  );
}

// ─── A program ───────────────────────────────────────────────────────────────

/** The weeks of it gone: a bar each, this week's filled as far as today, or
 *  one bar for a long program. */
function WeeksBar({ weeks, week, day, empty }: { weeks: number; week: number; day: number; empty: string }) {
  // Laid out by flex, never a percentage (CLAUDE.md).
  const bar = (done: number, of: number, key: number) => (
    <View key={key} style={[styles.weekBar, { backgroundColor: empty }]}>
      {done > 0 ? <View style={[styles.weekDone, { flex: done }]} /> : null}
      {done < of ? <View style={{ flex: of - done }} /> : null}
    </View>
  );
  return (
    <View style={styles.weeks}>
      {weeks > WEEKS_APART
        ? bar((week - 1) * 7 + day, weeks * 7, 0)
        : Array.from({ length: weeks }, (_, i) => bar(i < week - 1 ? 7 : i === week - 1 ? day : 0, 7, i))}
    </View>
  );
}

/** One the group's done with: it has been through it, or it was cancelled. Then
 *  who's still doing it stays on it, as they may be for weeks, and someone who
 *  is is told their copy's still theirs. */
function ProgramOver({ post, program, stage, me, now, today, members, of, isDark, onView, onMore, onPeople }: BoardCardProps & {
  program: BoardProgram; stage: ProgramStage;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const stopped = stage.at === "cancelled";
  const word = stopped ? "Cancelled" : "Finished";
  const count = joinedLine(program.joined.length, of, stage);
  const line = stopped ? stoppedLine(program, now) : [count, runDates(program, today)].filter(Boolean).join(" · ");
  const onIt = me.uid !== null && program.joined.includes(me.uid);
  return (
    <View style={styles.inner}>
      <View style={styles.top}>
        <Tag
          icon={post.pinned ? <PinIcon size={15} color={t.ts} /> : <ProgramsIcon size={15} color={t.ts} />}
          words="PROGRAM"
          color={t.ts}
        />
        <Text style={[styles.finished, { color: t.ts }]}>{word}</Text>
        <MoreButton post={post} me={me} now={now} color={t.ts} onMore={onMore} />
      </View>
      <TouchableOpacity
        onPress={() => { void tap(); onView(post); }}
        activeOpacity={0.7}
        style={styles.finishedRow}
        accessibilityRole="button"
        accessibilityLabel={`${program.name}, ${word.toLowerCase()}. ${line}. Opens the program`}
      >
        <View style={styles.grow}>
          <Text style={[styles.finishedName, { color: t.tp }]}>{program.name}</Text>
          <Text style={[styles.meta, { color: t.ts }]}>{line}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={t.ts} />
      </TouchableOpacity>
      {stopped && count ? (
        <View style={styles.still}><Doing faces={facesOf(program.joined, members)} words={count} isDark={isDark} onPress={() => onPeople(post)} /></View>
      ) : null}
      {stopped && onIt ? (
        <Text style={[styles.words, styles.wordsUnder, { color: t.tp }]}>You can keep going with your copy.</Text>
      ) : null}
    </View>
  );
}

/** One of a card's plain buttons at its foot, beside the green one. */
function FootButton({ words, label, isDark, onPress }: { words: string; label: string; isDark: boolean; onPress: () => void }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <BounceButton onPress={onPress} needsConnection style={styles.button} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[styles.buttonFace, cardButton(t)]}>
        <Text style={[styles.buttonText, { color: t.tp }]}>{words}</Text>
      </View>
    </BounceButton>
  );
}

function ProgramPost(props: BoardCardProps & { program: BoardProgram }) {
  const { post, program, me, now, today, members, of, isDark, full, joining, onView, onJoin, onKeep, onMore, onPeople } = props;
  const t = isDark ? APP_DARK : APP_LIGHT;
  const stage = programStage(program, today);
  if (stage.at === "finished" || stage.at === "cancelled") return <ProgramOver {...props} stage={stage} />;

  const sky = boardSkyText(isDark);
  const label = stageLabel(program, stage);
  const joined = me.uid !== null && program.joined.includes(me.uid);
  /** The one the group stopped for this, that I'm still doing. */
  const old = joined ? undefined : program.stillOn;

  return (
    <View style={styles.inner}>
      <View style={styles.top}>
        <Tag
          icon={post.pinned ? <PinIcon size={15} color={sky} /> : <ProgramsIcon size={15} color={sky} />}
          words="PROGRAM"
          color={sky}
        />
        {stage.at === "running" ? <Text style={[styles.stage, { color: sky }]}>{label}</Text> : null}
        <MoreButton post={post} me={me} now={now} color={t.ts} onMore={onMore} />
      </View>

      {/* A program's name wraps, never cut short (CLAUDE.md). */}
      <Text style={[styles.programName, { color: t.tp }]}>{program.name}</Text>
      <Text style={[styles.meta, { color: t.ts }]}>{lengthOf(program)}</Text>

      {stage.at === "running" ? <WeeksBar weeks={program.weeks} week={stage.week} day={stage.day} empty={t.div} /> : null}

      {post.body ? <Text style={[styles.words, styles.wordsUnder, { color: t.tp }]}>{post.body}</Text> : null}
      {post.body || full ? (
        <Text style={[styles.byline, { color: t.ts }]}>{bylineOf(post, me.uid, now)}</Text>
      ) : null}

      {stage.at === "ahead" && label ? (
        <View style={styles.starts}>
          <Ionicons name="calendar-outline" size={15} color={sky} />
          <Text style={[styles.stage, { color: sky }]}>{label}</Text>
        </View>
      ) : null}

      <View style={[styles.foot, { borderTopColor: t.div }]}>
        <Doing faces={facesOf(program.joined, members)} words={joinedLine(program.joined.length, of, stage)} isDark={isDark} onPress={() => onPeople(post)} />
        {old ? (
          <Text style={[styles.words, { color: t.tp }]}>
            {"You're doing "}<Text style={styles.strong}>{old}</Text>{", which the group has stopped. Keep going with it or switch."}
          </Text>
        ) : null}
        <View style={styles.buttons}>
          <FootButton words="View" label={`View ${program.name}`} isDark={isDark} onPress={() => onView(post)} />
          {old ? <FootButton words="Keep Going" label={`Keep going with ${old}`} isDark={isDark} onPress={() => onKeep(post)} /> : null}
          {joined ? (
            <BounceButton
              onPress={joining ? undefined : () => onJoin(post)} style={styles.button}
              accessibilityRole="button" accessibilityLabel={`Joined ${program.name}`} accessibilityState={{ busy: !!joining }}
            >
              <View style={[styles.buttonFace, cardButton(t)]}>
                {joining ? <ActivityIndicator color={t.ts} /> : (
                  <>
                    <Ionicons name="checkmark" size={16} color={accentTextColor(isDark)} />
                    <Text style={[styles.buttonText, { color: accentTextColor(isDark) }]}>Joined</Text>
                  </>
                )}
              </View>
            </BounceButton>
          ) : (
            <GlassButton
              brand
              pill
              size={BUTTON_H}
              radius={BUTTON_RADIUS}
              style={styles.button}
              contentStyle={styles.joinContent}
              onPress={() => onJoin(post)}
              inert={!!joining}
              needsConnection
              accessibilityLabel={`${old ? "Switch to" : "Join"} ${program.name}`}
              accessibilityState={{ busy: !!joining }}
            >
              {ink => (joining ? <ActivityIndicator color={ink} /> : <Text style={[styles.buttonText, { color: ink }]}>{old ? "Switch" : "Join"}</Text>)}
            </GlassButton>
          )}
        </View>
      </View>
    </View>
  );
}

// ─── A message ───────────────────────────────────────────────────────────────

function MessagePost({ post, me, now, isDark, onMore }: BoardCardProps) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  return (
    <View style={styles.inner}>
      <View style={styles.top}>
        <Avatar
          uri={post.author.photoUri} initials={makeInitials(post.author.name)} size={FACE} colorKey={post.author.id}
          textStyle={styles.faceText}
        />
        <Text style={[styles.byline, styles.grow, { color: t.ts }]}>{bylineOf(post, me.uid, now)}</Text>
        {post.pinned ? (
          <View accessible accessibilityLabel="Pinned"><PinIcon size={15} color={boardSkyText(isDark)} /></View>
        ) : null}
        <MoreButton post={post} me={me} now={now} color={t.ts} onMore={onMore} />
      </View>
      <Text style={[styles.words, { color: t.tp }]}>{post.body}</Text>
    </View>
  );
}

// ─── A poll ──────────────────────────────────────────────────────────────────

/** One answer: what it says over its share of the votes, who picked it and how
 *  many at its right. Mine is ringed and ticked; once the poll's over, the one
 *  that won keeps the colour. One that's a program has its weeks and days under
 *  it, and View, there once the poll's over too. */
function Answer({ words, program, votes, voters, uid, total, mine, won, open, isDark, onPress, onView }: {
  words: string;
  program: ProgramLine | null;
  votes: number;
  voters: GroupMember[];
  uid: string | null;
  total: number;
  mine: boolean;
  won: boolean;
  open: boolean;
  isDark: boolean;
  onPress: () => void;
  onView: () => void;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const offline = useOffline();
  const view = () => { void tap(); if (offline) alertOffline(); else onView(); };
  const part = total > 0 ? Math.min(1, votes / total) : 0;
  // Scaled from its left edge, never a width in percent (CLAUDE.md).
  const share = useSharedValue(part);
  useEffect(() => {
    share.set(withTiming(part, { duration: 260 }));
  }, [part, share]);
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: share.get() }] }));

  const named = program ? `${words}, ${lengthOf(program)}` : words;
  const said = `${named}, ${votes} ${votes === 1 ? "vote" : "votes"}${mine ? ", your answer" : ""}${won ? ", the most" : ""}`;
  const who = voters.map(m => (m.id === uid ? "You" : m.name)).join(", ");
  const strong = open || won;
  const line = (
    <>
      <Text style={[styles.answerText, { color: strong ? t.tp : t.ts }]}>{words}</Text>
      {mine ? <Ionicons name="checkmark-circle" size={17} color={boardSkyText(isDark)} /> : null}
      {voters.length > 0 ? (
        <MemberStack
          members={voters} size={VOTER_FACE} overlap={VOTER_OVERLAP} isDark={isDark}
          ringColor={isDark ? NEU_BG_DARK : NEU_BG} countColor={t.ts}
        />
      ) : null}
      <Text style={[styles.votes, { color: strong ? t.tp : t.ts }]}>{votes}</Text>
    </>
  );
  return (
    <TouchableOpacity
      // The result stays readable offline: nothing fades, a tap says why.
      onPress={open ? () => { void tap(); if (offline) alertOffline(); else onPress(); } : undefined}
      disabled={!open}
      activeOpacity={0.7}
      style={[
        styles.answer, program ? styles.programAnswer : styles.answerLine,
        { backgroundColor: open ? t.cardCtrl : "transparent", borderColor: mine ? BOARD_SKY : t.div },
      ]}
      accessibilityRole={open ? "button" : "text"}
      accessibilityLabel={who ? `${said}. ${who}` : said}
      accessibilityState={open ? { selected: mine } : undefined}
      accessibilityHint={!open ? undefined : mine ? "Takes your vote back" : "Votes for this"}
      // The row reads as one thing, so View is an action of it.
      accessibilityActions={program ? [{ name: "view", label: "View the program" }] : undefined}
      onAccessibilityAction={program ? e => { if (e.nativeEvent.actionName === "view") view(); } : undefined}
    >
      <Reanimated.View
        pointerEvents="none"
        style={[styles.share, { backgroundColor: strong ? `${BOARD_SKY}2E` : t.div }, fill]}
      />
      {program ? (
        <>
          <View style={styles.answerLine}>{line}</View>
          <View style={styles.answerLine}>
            <Text style={[styles.answerMeta, { color: t.ts }]}>{lengthOf(program)}</Text>
            <TouchableOpacity
              onPress={view} activeOpacity={0.6} hitSlop={10}
              style={[styles.answerView, { backgroundColor: isDark ? NEU_BG_DARK : NEU_BG, borderColor: t.div }]}
              accessibilityRole="button" accessibilityLabel={`View ${words}`}
            >
              <Text style={[styles.answerViewText, { color: t.tp }]}>View</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : line}
    </TouchableOpacity>
  );
}

function PollPost({ post, poll, me, now, members, of, isDark, full, onMore, onVote, onViewAnswer }: BoardCardProps & { poll: BoardPoll }) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const open = pollOpen(poll, now);
  const tag = open ? boardSkyText(isDark) : t.ts;
  const total = pollTotal(poll);
  const winners = open ? [] : pollWinners(poll);
  return (
    <View style={styles.inner}>
      <View style={styles.top}>
        <Tag icon={<PollIcon size={15} color={tag} />} words="POLL" color={tag} />
        <MoreButton post={post} me={me} now={now} color={t.ts} onMore={onMore} />
      </View>
      <Text style={[styles.question, { color: t.tp }]}>{post.body}</Text>
      {full ? <Text style={[styles.byline, { color: t.ts }]}>{bylineOf(post, me.uid, now)}</Text> : null}
      <View style={styles.answers}>
        {poll.options.map((_, i) => (
          <Answer
            key={i}
            words={answerWords(poll, i)} program={poll.programs?.[i] ?? null}
            votes={poll.votes[i]} voters={facesOf(poll.voters?.[i] ?? [], members)} uid={me.uid} total={total}
            mine={poll.mine === i} won={winners.includes(i)} open={open} isDark={isDark}
            onPress={() => onVote(post, poll.mine === i ? null : i)} onView={() => onViewAnswer(post, i)}
          />
        ))}
      </View>
      <Text style={[styles.count, { color: t.ts }]}>{`${votesLine(poll, of, now)} · ${pollEndLine(poll, now)}`}</Text>
    </View>
  );
}

// ─── The cards ───────────────────────────────────────────────────────────────

/** A post in a card of its own, in full. */
export default function BoardPostCard(props: BoardCardProps) {
  const { post, isDark } = props;
  return (
    <NeuCard dark={isDark} radius={16}>
      {post.poll ? <PollPost {...props} poll={post.poll} />
        : post.program ? <ProgramPost {...props} program={post.program} />
        : <MessagePost {...props} />}
    </NeuCard>
  );
}

/** The newest message on the group's page, in a line or three: who, and what
 *  they said (or the program they put up). Opens the board, where it's whole. */
export function BoardMessageRow({ post, me, now, isDark, onOpen }: {
  post: BoardPost; me: BoardMe; now: number; isDark: boolean; onOpen: () => void;
}) {
  const t = isDark ? APP_DARK : APP_LIGHT;
  const who = postedBy(post, me.uid);
  const when = winWhen(post.createdAt, new Date(now));
  return (
    <NeuCard dark={isDark} radius={16}>
      <TouchableOpacity
        onPress={() => { void tap(); onOpen(); }}
        activeOpacity={0.7}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={`${who}, ${when}: ${lineOf(post)}`}
        accessibilityHint="Opens the board"
      >
        <Avatar
          uri={post.author.photoUri} initials={makeInitials(post.author.name)} size={ROW_FACE} colorKey={post.author.id}
          textStyle={styles.rowFaceText}
        />
        {/* Only words are cut off: a program's name never is. */}
        <Text style={[styles.rowText, { color: t.ts }]} numberOfLines={post.program ? undefined : 3}>
          <Text style={[styles.rowWho, { color: t.tp }]}>{who}</Text>
          {` ${lineOf(post)}`}
        </Text>
        <Text style={[styles.when, { color: t.ts }]}>{when}</Text>
        <Ionicons name="chevron-forward" size={14} color={t.ts} />
      </TouchableOpacity>
    </NeuCard>
  );
}

/** A card's buttons at its foot. */
const BUTTON_H = 40;
const BUTTON_RADIUS = 12;

const styles = StyleSheet.create({
  inner: { paddingTop: CARD_PAD, paddingHorizontal: 16, paddingBottom: 16 },
  grow: { flex: 1, minWidth: 0 },

  top: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  tag: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
  tagText: { fontFamily: FontFamily.bold, fontSize: 11, letterSpacing: 0.6 },
  stage: { fontFamily: FontFamily.bold, fontSize: 13 },
  faceText: { fontFamily: FontFamily.bold, fontSize: 9 },

  programName: { fontFamily: FontFamily.bold, fontSize: 20, lineHeight: 26 },
  meta: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, marginTop: 2 },
  weeks: { flexDirection: "row", gap: 4, marginTop: 12 },
  weekBar: { flex: 1, flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden" },
  weekDone: { backgroundColor: BOARD_SKY },
  words: { fontFamily: FontFamily.regular, fontSize: 15, lineHeight: 21 },
  wordsUnder: { marginTop: 12 },
  strong: { fontFamily: FontFamily.bold },
  byline: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, marginTop: 4 },
  starts: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12 },

  foot: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, gap: 12 },
  doing: { flexDirection: "row", alignItems: "center", gap: 8 },
  count: { flexShrink: 1, fontFamily: FontFamily.semibold, fontSize: 13, lineHeight: 18 },
  buttons: { flexDirection: "row", gap: 8 },
  button: { flex: 1 },
  buttonFace: {
    // 8 at the sides, so Keep Going fits between two others on the narrowest phone.
    height: BUTTON_H, borderRadius: BUTTON_RADIUS, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 8,
  },
  joinContent: { paddingHorizontal: 8 },
  buttonText: { fontFamily: FontFamily.bold, fontSize: 14 },

  finished: { fontFamily: FontFamily.bold, fontSize: 12 },
  finishedRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  finishedName: { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 21 },
  still: { marginTop: 10 },

  question: { fontFamily: FontFamily.bold, fontSize: 16, lineHeight: 21 },
  answers: { gap: 8, marginTop: 12, marginBottom: 10 },
  answer: {
    minHeight: 44, borderRadius: 12, borderWidth: 1, overflow: "hidden",
    // 9, so a row with faces on it is the height of one without.
    paddingHorizontal: 12, paddingVertical: 9,
  },
  answerLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  programAnswer: { gap: 6 },
  answerMeta: { flex: 1, minWidth: 0, fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18 },
  answerView: { height: 28, borderRadius: 9, borderWidth: 1, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  answerViewText: { fontFamily: FontFamily.bold, fontSize: 13 },
  share: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, transformOrigin: "left" },
  answerText: { flex: 1, minWidth: 0, fontFamily: FontFamily.semibold, fontSize: 15, lineHeight: 20 },
  votes: { fontFamily: FontFamily.bold, fontSize: 14 },

  row: { ...SUMMARY_ROW, paddingVertical: 12 },
  rowFaceText: { fontFamily: FontFamily.bold, fontSize: 12 },
  rowText: { flex: 1, minWidth: 0, fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20 },
  rowWho: { fontFamily: FontFamily.semibold },
  when: { fontFamily: FontFamily.semibold, fontSize: 12 },
});
