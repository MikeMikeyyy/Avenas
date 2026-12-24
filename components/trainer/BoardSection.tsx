// components/trainer/BoardSection.tsx
//
// A group's board on the group's page, above Group Activity (user request and
// picks, 2026-12-13, "Group Board" canvas, layout A; migration 0081): the
// pinned post in full, the polls under it, then the newest message in a line.
// See all opens the Board page with everything on it
// (app/trainer/group/[id]/board.tsx); + puts something up, for the group's
// owner and its trainers. With nothing on it yet, they're told what it's for,
// and nobody else sees a board at all.
//
// The posts are the group page's, in its saved copy (utils/groupPage.ts), so
// the section opens on what it showed last and is told of every change here.

import { useCallback, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";

import BoardJoinSheet from "./BoardJoinSheet";
import BoardPostCard, { BoardMessageRow, type BoardCardProps } from "./BoardCards";
import BoardSheet from "./BoardSheet";
import GlassButton from "../GlassButton";
import NeuCard from "../NeuCard";
import { APP_DARK, APP_LIGHT, FontFamily } from "../../constants/theme";
import { PILL_SHADOW } from "../../constants/buttons";
import type { GroupMember } from "../../constants/groups";
import { useTheme } from "../../contexts/ThemeContext";
import { useGroupBoard } from "../../hooks/useGroupBoard";
import { boardOnGroupPage, pollsFull, withPost, withoutBlocked, withoutPost, type BoardMe, type BoardPost, type GroupBoard } from "../../utils/groupBoard";

/** The page's section buttons (app/trainer/group/[id]/index.tsx). */
const SECTION_BTN = 36;

/** What the board's for, where there's nothing on it yet. */
export const EMPTY_BOARD_TITLE = "Nothing on the board yet";
export const EMPTY_BOARD_COACH = "Put up the program most of the group is doing, a message or a poll. Everyone in the group sees it.";

export default function BoardSection({ groupId, groupName, me, board: read, members, blocked, onBoard }: {
  groupId: string;
  groupName: string;
  me: BoardMe;
  board: GroupBoard;
  members: GroupMember[];
  /** Members I've blocked: nothing of theirs shows. */
  blocked: ReadonlySet<string>;
  /** Changes the board the page holds. */
  onBoard: (change: (board: GroupBoard) => GroupBoard) => void;
}) {
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const router = useRouter();

  const board = useMemo(() => withoutBlocked(read, blocked), [read, blocked]);
  const onPost = useCallback((post: BoardPost) => onBoard(b => ({ ...b, posts: withPost(b.posts, post) })), [onBoard]);
  const onGone = useCallback((id: string) => onBoard(b => ({ ...b, posts: withoutPost(b.posts, id) })), [onBoard]);
  const onRead = useCallback((next: GroupBoard) => onBoard(() => next), [onBoard]);
  const on = useGroupBoard({ groupId, uid: me.uid, posts: board.posts, onPost, onGone, onBoard: onRead });

  const { pinned, polls, latest, more } = boardOnGroupPage(board, on.now);
  const empty = !pinned && polls.length === 0 && !latest;
  if (empty && !me.coaches) return null;

  const openBoard = () => router.navigate({ pathname: "/trainer/group/[id]/board", params: { id: groupId, name: groupName } });
  const byId = new Map(members.map(m => [m.id, m]));
  const card: Omit<BoardCardProps, "post" | "joining"> = {
    me,
    now: on.now,
    today: on.today,
    members: byId,
    of: members.length,
    isDark,
    onView: on.view,
    onJoin: post => void on.join.press(post),
    onKeep: on.keep,
    onDecline: on.decline,
    onMore: on.openPost,
    onPeople: on.openPeople,
    onVote: on.vote,
    onViewAnswer: on.viewAnswer,
  };

  return (
    <>
      <View style={styles.head}>
        <Text style={[styles.heading, { color: t.tp }]}>Board</Text>
        {more ? (
          <GlassButton
            onPress={openBoard} pill size={SECTION_BTN} solidStyle={PILL_SHADOW}
            accessibilityLabel="See everything on the board"
          >
            <Text style={[styles.seeAll, { color: t.tp }]}>See all</Text>
          </GlassButton>
        ) : null}
        {me.coaches ? (
          <GlassButton onPress={on.openNew} size={SECTION_BTN} solidStyle={PILL_SHADOW} accessibilityLabel="Add to the board">
            <Ionicons name="add" size={22} color={t.tp} />
          </GlassButton>
        ) : null}
      </View>

      {empty ? (
        <NeuCard dark={isDark} radius={16}>
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: t.tp }]}>{EMPTY_BOARD_TITLE}</Text>
            <Text style={[styles.emptyBody, { color: t.ts }]}>{EMPTY_BOARD_COACH}</Text>
          </View>
        </NeuCard>
      ) : (
        <View style={styles.posts}>
          {pinned ? <BoardPostCard {...card} post={pinned} joining={on.join.joining === pinned.id} /> : null}
          {polls.map(p => <BoardPostCard key={p.id} {...card} post={p} />)}
          {latest ? <BoardMessageRow post={latest} me={me} now={on.now} isDark={isDark} onOpen={openBoard} /> : null}
        </View>
      )}

      <BoardSheet
        open={on.sheet} onClose={on.closeSheet} groupId={groupId} groupName={groupName} me={me} members={byId} now={on.now}
        pinned={pinned} pollsFull={pollsFull(board.posts, on.now)} onPost={on.changed} onGone={onGone} onNext={on.openNewPost}
      />
      <BoardJoinSheet board={on.join} />
    </>
  );
}

const styles = StyleSheet.create({
  // The page's section row, value for value (its sectionRow and what's in it).
  head: { flexDirection: "row", alignItems: "center", gap: 8, height: 44, marginTop: 18, marginBottom: 4 },
  heading: { flex: 1, fontFamily: FontFamily.bold, fontSize: 18 },
  seeAll: { fontFamily: FontFamily.bold, fontSize: 14 },
  posts: { gap: 12 },
  empty: { paddingHorizontal: 20, paddingVertical: 18, gap: 4 },
  emptyTitle: { fontFamily: FontFamily.semibold, fontSize: 15, textAlign: "center" },
  emptyBody: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, textAlign: "center" },
});
