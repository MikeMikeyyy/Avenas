// The program a post on a group's board carries, to look through before joining
// (View on its card; utils/groupBoard.ts, migration 0081): the page a program
// someone sent opens on (app/program-view.tsx), day by day, and
// Join at its foot, the same Join as on the card
// (hooks/useBoardJoin.ts). Once the group has finished it, or stopped it,
// there's nothing to join any more, and what's at the foot puts a copy in My
// Programs for someone who'd like to do it on their own.
//
// With `choice`, the program one of a poll's answers is (0082; user request,
// 2026-12-16): at its foot is a vote for it, as a tap on it in the poll is, and
// nothing once the poll's over.
//
// The board sends a program's name and length alone, so the program itself is
// read here. Who's on it goes back to the group page's copy
// (utils/groupPage.ts), which the board is drawn from.

import { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import Reanimated from "react-native-reanimated";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import BackButton, { BACK_SIZE, BACK_TOP } from "../../../../components/BackButton";
import FadeScreen from "../../../../components/FadeScreen";
import GlassButton from "../../../../components/GlassButton";
import MaskedView from "../../../../components/MaskedView";
import NeuCard from "../../../../components/NeuCard";
import OfflineBanner from "../../../../components/OfflineBanner";
import ProgramHeaderCard from "../../../../components/ProgramHeaderCard";
import ProgramSnapshotView from "../../../../components/ProgramSnapshotView";
import BoardJoinSheet from "../../../../components/trainer/BoardJoinSheet";
import { ACCT, APP_DARK, APP_LIGHT, BTN_SLATE, BTN_SLATE_DARK, FontFamily, accentTextColor } from "../../../../constants/theme";
import { PILL_H_SM, PILL_SHADOW } from "../../../../constants/buttons";
import { scrollEndPadding } from "../../../../constants/floatingBars";
import { PROGRAMS_KEY, type SavedProgram } from "../../../../constants/programs";
import { useAuth } from "../../../../contexts/AuthContext";
import { useTheme } from "../../../../contexts/ThemeContext";
import { useBoardJoin } from "../../../../hooks/useBoardJoin";
import { useFloatingBarsReach, usePinnedLift } from "../../../../hooks/useFloatingBars";
import { castVote, useBoardClock } from "../../../../hooks/useGroupBoard";
import { fetchBoardPost, fetchPollProgram, type BoardPostWithProgram } from "../../../../lib/groupBoard";
import { todayYMD } from "../../../../utils/dates";
import { boardSays, isOver, myCopyOf, myFinishedOf, pollOpen, withPost, withoutPost, type BoardPost } from "../../../../utils/groupBoard";
import { UNREADABLE_PROGRAM, addBoardProgram } from "../../../../utils/groupBoardStore";
import { peekGroupPage, saveGroupPage } from "../../../../utils/groupPage";
import { getJSON } from "../../../../utils/storage";

const CHECK_CONNECTION = "Check your connection and try again.";

export default function GroupProgramScreen() {
  const { id, post: postId, choice: answer } = useLocalSearchParams<{ id: string; post: string; choice?: string }>();
  const groupId = id ?? "";
  /** Which of a poll's answers it is, null for a post's own program. */
  const choice = answer !== undefined && /^[0-5]$/.test(answer) ? Number(answer) : null;
  const router = useRouter();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const barsReach = useFloatingBarsReach();
  const { userId } = useAuth();
  const uid = userId ?? null;

  const [shown, setShown] = useState<BoardPostWithProgram | null>(null);
  /** Why there's nothing to show, once it's known. */
  const [missing, setMissing] = useState<string | null>(null);
  /** The program it already is on My Programs' list, for one the group's
   *  finished: the one to do, else the one I finished. */
  const [mine, setMine] = useState<SavedProgram | null>(null);

  // Read on arriving, and again on the way back from My Programs, where the
  // copy may have gone.
  useFocusEffect(useCallback(() => {
    if (!postId) return;
    let live = true;
    const read = choice === null ? fetchBoardPost(postId) : fetchPollProgram(postId, choice);
    void Promise.all([read, getJSON<SavedProgram[]>(PROGRAMS_KEY, [])]).then(
      ([found, programs]) => {
        if (!live) return;
        if (!found?.program) {
          setMissing(found ? UNREADABLE_PROGRAM : `This ${choice === null ? "program" : "poll"} isn't on the board any more.`);
          setShown(null);
          return;
        }
        setMissing(null);
        setShown(found);
        const all = Array.isArray(programs) ? programs : [];
        setMine([myCopyOf(found.post, all, uid), myFinishedOf(found.post, all, uid)].find(p => p && !p.archivedAt) ?? null);
      },
      (e: unknown) => {
        // With it showing already, a read that fails changes nothing.
        if (live) setMissing(`This program couldn't be loaded. ${boardSays(e, CHECK_CONNECTION)}`);
      },
    );
    return () => { live = false; };
  }, [postId, choice, uid]));

  // The board's own copy of the post, for the pages this goes back to.
  const onPost = (post: BoardPost) => {
    setShown(s => s && { ...s, post });
    const page = peekGroupPage(uid ?? "", groupId);
    if (page?.board) saveGroupPage(uid ?? "", groupId, { ...page, board: { ...page.board, posts: withPost(page.board.posts, post) } });
  };
  const onGone = (gone: string) => {
    const page = peekGroupPage(uid ?? "", groupId);
    if (page?.board) saveGroupPage(uid ?? "", groupId, { ...page, board: { ...page.board, posts: withoutPost(page.board.posts, gone) } });
    router.back();
  };
  const join = useBoardJoin({ uid, onPost, onGone });

  const post = shown?.post ?? null;
  const program = shown?.program ?? null;
  const now = useBoardClock(post ? [post] : []);
  const over = !!post?.program && isOver(post.program, todayYMD());
  const joined = !!post?.program && uid !== null && post.program.joined.includes(uid);

  /** A copy of one the group's been through, for doing alone. */
  const [adding, setAdding] = useState(false);
  const addCopy = async () => {
    if (!post || !program || !uid || adding) return;
    setAdding(true);
    try {
      const copy = await addBoardProgram(post, program, uid);
      setMine(copy);
      Alert.alert("Program Added", `"${copy.name}" was added to your programs.`);
    } catch (e) {
      Alert.alert("Couldn't add program", boardSays(e, "Try again."));
    }
    setAdding(false);
  };

  // Slate is for the one thing to do here, as Accept is on app/program-view.tsx;
  // what's done already is clear too.
  const slate = isDark ? BTN_SLATE_DARK : BTN_SLATE;
  const voted = choice !== null && post?.poll?.mine === choice;
  /** The server wouldn't have a vote: how its poll stands is read again. */
  const readPoll = (picked: number) => void fetchPollProgram(postId, picked).then(
    found => { if (found) onPost(found.post); },
    (e: unknown) => { if (__DEV__) console.warn("[avenas] read a poll again", e); },
  );
  const foot = post?.poll ? (choice === null || !pollOpen(post.poll, now) ? null : {
        label: voted ? "Your Vote" : "Vote for This", todo: !voted, tick: voted, online: true, busy: false,
        onPress: () => castVote(post, voted ? null : choice, uid, { onPost, onGone, readAgain: () => readPoll(choice) }),
      })
    : !post?.program ? null
    : over ? {
        label: mine ? "Open in My Programs" : "Add to My Programs",
        onPress: () => (mine ? join.open(mine.id) : void addCopy()), todo: !mine, tick: false, online: false, busy: adding,
      }
    : {
        label: joined ? "Joined" : post.program.stillOn ? "Switch" : "Join", onPress: () => void join.press(post), todo: !joined, tick: joined, online: !joined,
        busy: join.joining !== null,
      };
  const { lift: pinnedLift, liftStyle } = usePinnedLift(insets.bottom + 16);

  return (
    <FadeScreen style={{ backgroundColor: t.bg }}>
      <View pointerEvents="none" style={[styles.topGradient, { height: insets.top + 10 }]}>
        <MaskedView
          style={StyleSheet.absoluteFill}
          maskElement={
            <LinearGradient
              colors={["black", "rgba(0,0,0,0.8)", "rgba(0,0,0,0.6)", "rgba(0,0,0,0.4)", "rgba(0,0,0,0.2)", "transparent"]}
              locations={[0, 0.45, 0.65, 0.8, 0.9, 1]}
              style={StyleSheet.absoluteFill}
            />
          }
        >
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>
      <BackButton />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: insets.top + BACK_TOP,
          // Clear of Join, when there's one.
          paddingBottom: scrollEndPadding(insets.bottom + (program && foot ? 100 : 40) + pinnedLift, barsReach),
        }}
      >
        <View style={styles.header}>
          <Text style={[styles.screenTitle, { color: t.tp }]} numberOfLines={1}>View Program</Text>
        </View>
        <OfflineBanner />
        {program ? (
          <>
            <ProgramHeaderCard name={program.name} snapshot={program} isDark={isDark} />
            <View style={styles.program}>
              <ProgramSnapshotView snapshot={program} isDark={isDark} />
            </View>
          </>
        ) : missing ? (
          <NeuCard dark={isDark} radius={16}>
            <Text style={[styles.missing, { color: t.ts }]}>{missing}</Text>
          </NeuCard>
        ) : (
          <ActivityIndicator color={ACCT} style={styles.loading} />
        )}
      </ScrollView>

      {program && foot ? (
        <Reanimated.View pointerEvents="box-none" style={[styles.foot, { bottom: insets.bottom + 16 }, liftStyle]}>
          <GlassButton
            pill
            size={PILL_H_SM}
            tint={foot.todo ? slate : undefined}
            onPress={foot.onPress}
            disabled={foot.busy}
            needsConnection={foot.online}
            contentStyle={styles.footFace}
            // As wide as the page, so without glass it's solid, as the tab bar
            // is: the words going under it would show through t.ctrl on dark.
            solidStyle={foot.todo ? styles.slateLift : [PILL_SHADOW, { backgroundColor: t.nav }]}
            accessibilityLabel={foot.label}
          >
            {ink => (foot.busy ? <ActivityIndicator color={foot.todo ? ink : t.ts} /> : (
              <>
                {foot.tick ? <Ionicons name="checkmark" size={18} color={accentTextColor(isDark)} /> : null}
                <Text style={[styles.footText, { color: foot.tick ? accentTextColor(isDark) : ink }]}>{foot.label}</Text>
              </>
            ))}
          </GlassButton>
        </Reanimated.View>
      ) : null}
      <BoardJoinSheet board={join} />
    </FadeScreen>
  );
}

const styles = StyleSheet.create({
  topGradient: { position: "absolute", left: 0, right: 0, top: 0, zIndex: 5 },
  // As app/program-view.tsx's, the back button's height so the title centres
  // on it.
  header: { height: BACK_SIZE, justifyContent: "center", marginBottom: 24, marginHorizontal: BACK_SIZE + 4 },
  screenTitle: { fontFamily: FontFamily.bold, fontSize: 17, letterSpacing: 1.5, textTransform: "uppercase", textAlign: "center" },
  program: { marginTop: 18 },
  missing: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, padding: 18, textAlign: "center" },
  loading: { marginTop: 40 },
  foot: { position: "absolute", left: 20, right: 20, zIndex: 20 },
  footFace: { gap: 6 },
  // Accept's (app/program-view.tsx), where the button's solid.
  slateLift: { shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 10 },
  footText: { fontFamily: FontFamily.bold, fontSize: 16, letterSpacing: 0.3 },
});
