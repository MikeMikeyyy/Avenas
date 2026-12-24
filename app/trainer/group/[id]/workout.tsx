// A workout shared to a group, as its members open it from Group Activity
// (user request, 2026-12-10: "I want other group members to be able to click
// on it and be taken to that slideshow page"): the story its sharer swiped
// through after Finish (components/story/WorkoutStoryView.tsx), told from
// what they shared (utils/workoutStory.ts storyOf), who it was at the top. The
// sharer's own has Remove from Group, which takes it out of this group alone.
// Its buttons are glass, as the pages after Finish have theirs, and the app's
// dark ones on this page dark in both themes (components/story/
// StoryButtons.tsx; user request, 2026-12-23), the back button's too.
//
// It reads the group page's copy (utils/groupPage.ts), as See all does, so it
// opens at once; a workout not in it (opened before the page had it) is read
// from the server.

import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";

import Avatar from "../../../../components/Avatar";
import BackButton, { BACK_LEFT, BACK_SIZE, BACK_TOP } from "../../../../components/BackButton";
import TrashIcon from "../../../../components/TrashIcon";
import WorkoutStoryView from "../../../../components/story/WorkoutStoryView";
import { StoryButtonRow, StoryPill } from "../../../../components/story/StoryButtons";
import { FontFamily, STORY } from "../../../../constants/theme";
import { useAuth } from "../../../../contexts/AuthContext";
import { DarkHere } from "../../../../contexts/ThemeContext";
import { useUnit } from "../../../../contexts/UnitContext";
import { usePageStatusBar } from "../../../../hooks/usePageStatusBar";
import { fetchGroupWins, unshareWorkout } from "../../../../lib/groupWins";
import { hydrateGroupPage, peekGroupPage, saveGroupPage } from "../../../../utils/groupPage";
import { sessionWin, winWhen, winnerName, type SharedWin } from "../../../../utils/groupWins";

type Shown = Extract<SharedWin, { kind: "session" }>;

/** Whose it is, without a photo, on the story's dark page: frosted, as the
 *  story's pale pills, white initials and a hairline round it (user request,
 *  2026-12-10: the person's pastel circle was very hard to see there, "a slate
 *  white/grey to match our other style"; their pick of Frosted, White and
 *  Slate tried on the phone). */
const FACE = { bg: STORY.pill, ink: STORY.ink, edge: STORY.pillEdge };

export default function GroupWorkoutScreen() {
  const { id, user, win } = useLocalSearchParams<{ id: string; user: string; win: string }>();
  const groupId = id ?? "";
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { userId } = useAuth();
  const owner = userId ?? "";
  const { isKg } = useUnit();
  // The story is dark in both themes.
  usePageStatusBar(true);

  const [shown, setShown] = useState<Shown | null>(() => sessionWin(peekGroupPage(owner, groupId)?.wins, user ?? "", win ?? ""));
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (shown) return;
    let live = true;
    (async () => {
      await hydrateGroupPage(owner, groupId);
      let found = sessionWin(peekGroupPage(owner, groupId)?.wins, user ?? "", win ?? "");
      if (!found) found = sessionWin((await fetchGroupWins(groupId)) ?? [], user ?? "", win ?? "");
      if (!live) return;
      if (found) setShown(found);
      else setMissing(true);
    })();
    return () => { live = false; };
  }, [shown, owner, groupId, user, win]);

  const page = peekGroupPage(owner, groupId);
  const member = page?.members.find(m => m.id === user);
  const isMe = !!user && user === (page?.myUid ?? owner);
  const who = member ? winnerName(member.name, isMe) : isMe ? "You" : "A member";
  const groupName = page?.group?.name ?? "the group";

  const [removing, setRemoving] = useState(false);
  const remove = () => {
    if (!shown || removing) return;
    Alert.alert(`Remove from ${groupName}?`, `This workout won't show in ${groupName}'s Group Activity any more.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove", style: "destructive",
        onPress: () => {
          setRemoving(true);
          unshareWorkout(owner, [shown.id])
            .then(() => {
              const now = peekGroupPage(owner, groupId);
              if (now?.wins) saveGroupPage(owner, groupId, { ...now, wins: now.wins.filter(w => !(w.userId === shown.userId && w.id === shown.id)) });
              router.back();
            })
            .catch(e => {
              if (__DEV__) console.warn("[avenas]", "remove shared workout", e);
              setRemoving(false);
              Alert.alert("Couldn't Remove", "It's still shared. Check your connection and try again.");
            });
        },
      },
    ]);
  };

  const footer = (
    <StoryButtonRow>
      {isMe ? (
        <StoryPill
          label="Remove from Group"
          danger
          icon={ink => <TrashIcon size={18} color={ink} />}
          onPress={remove}
          needsConnection
          disabled={removing}
        />
      ) : null}
      <StoryPill label="Done" done fit={isMe} onPress={() => router.back()} />
    </StoryButtonRow>
  );

  const headTop = insets.top + BACK_TOP;
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      {shown ? (
        <WorkoutStoryView
          story={shown.story}
          isMe={isMe}
          isKg={isKg}
          barsTop={insets.top + 6}
          contentTop={headTop + BACK_SIZE + 18}
          footer={footer}
        />
      ) : (
        <View style={styles.waiting}>
          {missing ? (
            <Text style={styles.gone}>{"This workout isn't shared here any more."}</Text>
          ) : (
            <ActivityIndicator color={STORY.ink} />
          )}
        </View>
      )}
      {/* Whose it is, beside the way back, as a story's top says. */}
      {shown ? (
        <View pointerEvents="none" style={[styles.who, { top: headTop }]}>
          {member ? (
            <Avatar uri={member.photoUri} initials={member.initials} size={32} colors={FACE} textStyle={styles.avatarText} />
          ) : null}
          <Text style={styles.whoName}>{who}</Text>
          <Text style={styles.whoWhen}>{winWhen(shown.earnedAt, new Date())}</Text>
        </View>
      ) : null}
      <DarkHere>
        <BackButton />
      </DarkHere>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STORY.base },
  waiting: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32 },
  gone: { fontFamily: FontFamily.semibold, fontSize: 16, lineHeight: 22, color: STORY.soft, textAlign: "center" },
  who: {
    position: "absolute", left: BACK_LEFT + BACK_SIZE + 12, right: BACK_LEFT, height: BACK_SIZE,
    flexDirection: "row", alignItems: "center", gap: 10,
  },
  avatarText: { fontFamily: FontFamily.bold, fontSize: 12 },
  whoName: { flexShrink: 1, fontFamily: FontFamily.bold, fontSize: 15, color: STORY.ink },
  whoWhen: { fontFamily: FontFamily.semibold, fontSize: 13, color: STORY.soft },
});
