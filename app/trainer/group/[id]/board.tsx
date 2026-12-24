// A group's board, all of it (user request and picks, 2026-12-13, "Group Board"
// canvas; migration 0081; utils/groupBoard.ts): what's pinned, the polls still
// open, then every message, program and poll before them, newest first, each
// in full with who put it up. The group page's Board section shows the pinned
// post, the polls and the newest message, and opens this with See all
// (components/trainer/BoardSection.tsx).
//
// + puts something up, for the group's owner and its trainers. It reads and
// saves the group page's copy (utils/groupPage.ts), so it opens whole and a
// vote or a join made here shows there; the posts before the newest 30 are
// read as they're asked for, and only held here.

import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import BackButton, { BACK_LEFT, BACK_SIZE, BACK_TOP } from "../../../../components/BackButton";
import GlassButton from "../../../../components/GlassButton";
import NeuCard from "../../../../components/NeuCard";
import OfflineBanner from "../../../../components/OfflineBanner";
import SheetPill from "../../../../components/SheetPill";
import BoardJoinSheet from "../../../../components/trainer/BoardJoinSheet";
import BoardPostCard from "../../../../components/trainer/BoardCards";
import { EMPTY_BOARD_COACH, EMPTY_BOARD_TITLE } from "../../../../components/trainer/BoardSection";
import BoardSheet from "../../../../components/trainer/BoardSheet";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily } from "../../../../constants/theme";
import { scrollEndPadding } from "../../../../constants/floatingBars";
import { canCoachGroup } from "../../../../constants/groups";
import { useAuth } from "../../../../contexts/AuthContext";
import { useTheme } from "../../../../contexts/ThemeContext";
import { useFloatingBarsReach } from "../../../../hooks/useFloatingBars";
import { useGroupBoard } from "../../../../hooks/useGroupBoard";
import { fetchOlderPosts } from "../../../../lib/groupBoard";
import {
  boardOrder, boardSays, pollsFull, withOlder, withPost, withoutBlocked, withoutPost, type BoardMe, type BoardPost, type GroupBoard,
} from "../../../../utils/groupBoard";
import { hydrateGroupPage, loadGroupPage, peekGroupPage, saveGroupPage, type GroupPageData } from "../../../../utils/groupPage";

export default function GroupBoardScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const groupId = id ?? "";
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const barsReach = useFloatingBarsReach();
  const { userId } = useAuth();
  const owner = userId ?? "";

  // The group page's copy, so this opens on what that page showed.
  const [page, setPage] = useState<GroupPageData | null>(() => peekGroupPage(owner, groupId));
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

  /** The posts before the page's own, once they've been asked for. */
  const [older, setOlder] = useState<GroupBoard | null>(null);
  const board = useMemo(() => {
    if (!page?.board) return null;
    return withoutBlocked(older ? withOlder(page.board, older) : page.board, new Set(page.blockedMemberIds ?? []));
  }, [page, older]);

  /** A load has answered, even with a failure: the spinner stops either way. */
  const [settled, setSettled] = useState(false);
  /** The newest 30 are about to be read again: with older ones showing, what
   *  has moved off the 30 since stays between them. */
  const keepShown = useCallback(() => {
    const shown = peekGroupPage(owner, groupId)?.board;
    if (shown) setOlder(o => o && { posts: [...shown.posts, ...o.posts], next: o.next });
  }, [owner, groupId]);
  const load = useCallback(async () => {
    keepShown();
    const result = await loadGroupPage(owner, groupId);
    if (result.status === "loaded") setPage(result.data);
    setSettled(true);
  }, [owner, groupId, keepShown]);
  // The saved copy first: a join made on the program's page is in it.
  useFocusEffect(useCallback(() => {
    const saved = peekGroupPage(owner, groupId);
    if (saved) setPage(saved);
    void load();
  }, [owner, groupId, load]));
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setOlder(null);
    void load().finally(() => setRefreshing(false));
  }, [load]);

  // A change goes where the page's own posts are, which win over an older
  // page's of the same post (withOlder); one deleted goes from both.
  const change = useCallback((to: (b: GroupBoard) => GroupBoard) => {
    setPage(p => (p?.board ? { ...p, board: to(p.board) } : p));
  }, []);
  const onPost = useCallback((post: BoardPost) => change(b => ({ ...b, posts: withPost(b.posts, post) })), [change]);
  const onGone = useCallback((postId: string) => {
    change(b => ({ ...b, posts: withoutPost(b.posts, postId) }));
    setOlder(o => o && { ...o, posts: withoutPost(o.posts, postId) });
  }, [change]);
  const onRead = useCallback((read: GroupBoard) => {
    keepShown();
    change(() => read);
  }, [change, keepShown]);

  const me = useMemo<BoardMe>(() => {
    const role = page?.members.find(m => m.id === page.myUid)?.role ?? "member";
    return { uid: page?.myUid ?? null, owns: !!page?.group?.isOwner, coaches: canCoachGroup(role) };
  }, [page]);
  const members = useMemo(() => new Map((page?.members ?? []).map(m => [m.id, m])), [page]);
  const on = useGroupBoard({ groupId, uid: me.uid, posts: board?.posts ?? [], onPost, onGone, onBoard: onRead });

  const [reading, setReading] = useState(false);
  const readOlder = async () => {
    if (!board?.next || reading) return;
    setReading(true);
    try {
      const more = await fetchOlderPosts(groupId, board.next);
      setOlder(o => (o ? withOlder(o, more) : more));
    } catch (e) {
      Alert.alert("Couldn't load older posts", boardSays(e, "Check your connection and try again."));
    }
    setReading(false);
  };

  const displayName = page?.group?.name || name || "Group";
  const ordered = board ? boardOrder(board.posts, on.now) : [];

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <BackButton />
      {board && me.coaches ? (
        <GlassButton
          onPress={on.openNew}
          size={BACK_SIZE}
          style={[styles.add, { top: insets.top + BACK_TOP }]}
          accessibilityLabel="Add to the board"
        >
          <Ionicons name="add" size={24} color={t.tp} />
        </GlassButton>
      ) : null}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: insets.top + BACK_TOP + BACK_SIZE + 14,
          paddingBottom: scrollEndPadding(insets.bottom + 40, barsReach),
        }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ACCT} colors={[ACCT]} progressViewOffset={insets.top} />
        }
      >
        <OfflineBanner />
        <Text style={[styles.title, { color: t.tp }]}>Board</Text>
        <Text style={[styles.subtitle, { color: t.ts }]}>{displayName}</Text>

        {!board ? (
          settled
            ? <Text style={[styles.note, { color: t.ts }]}>The board couldn't be loaded. Pull down to try again.</Text>
            : <ActivityIndicator color={ACCT} style={styles.loading} />
        ) : ordered.length === 0 ? (
          <NeuCard dark={isDark} radius={16} style={styles.first}>
            <View style={styles.empty}>
              <Text style={[styles.emptyTitle, { color: t.tp }]}>{EMPTY_BOARD_TITLE}</Text>
              <Text style={[styles.emptyBody, { color: t.ts }]}>
                {me.coaches ? EMPTY_BOARD_COACH : "When the group's owner or one of its trainers posts something, it shows here."}
              </Text>
            </View>
          </NeuCard>
        ) : (
          <View style={styles.posts}>
            {ordered.map(post => (
              <BoardPostCard
                key={post.id}
                post={post} me={me} now={on.now} today={on.today} members={members} of={members.size} isDark={isDark} full
                joining={on.join.joining === post.id}
                onView={on.view} onJoin={p => void on.join.press(p)} onKeep={on.keep} onDecline={on.decline} onMore={on.openPost} onPeople={on.openPeople} onVote={on.vote}
                onViewAnswer={on.viewAnswer}
              />
            ))}
          </View>
        )}

        {board?.next ? (
          reading
            ? <ActivityIndicator color={ACCT} style={styles.older} />
            : <SheetPill label="Show Older Posts" onPress={() => void readOlder()} needsConnection style={styles.older} />
        ) : null}
      </ScrollView>

      <BoardSheet
        open={on.sheet} onClose={on.closeSheet} groupId={groupId} groupName={displayName} me={me} members={members} now={on.now}
        pinned={ordered.find(p => p.pinned) ?? null} pollsFull={pollsFull(ordered, on.now)} onPost={on.changed} onGone={onGone} onNext={on.openNewPost}
      />
      <BoardJoinSheet board={on.join} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  // Facing the back button, as the group page's ⋯ does.
  add: { position: "absolute", right: BACK_LEFT, zIndex: 10 },
  title: { fontFamily: FontFamily.bold, fontSize: 28 },
  subtitle: { fontFamily: FontFamily.semibold, fontSize: 14, marginTop: 2 },
  note: { fontFamily: FontFamily.regular, fontSize: 14, marginTop: 20, textAlign: "center" },
  loading: { marginTop: 40 },
  first: { marginTop: 18 },
  posts: { marginTop: 18, gap: 12 },
  older: { marginTop: 20 },
  empty: { paddingHorizontal: 20, paddingVertical: 18, gap: 4 },
  emptyTitle: { fontFamily: FontFamily.semibold, fontSize: 15, textAlign: "center" },
  emptyBody: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, textAlign: "center" },
});
