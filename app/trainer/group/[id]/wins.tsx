// A group's Group Activity, all of it (Recent Wins until 2026-12-10; user
// request and canvas pick, 2026-11-26, "Group Wins Feed" canvas): the last 30
// days, by day, newest first, with All / Workouts / PRs / Milestones /
// Programs to pick from. A shared workout opens its story
// (app/trainer/group/[id]/workout.tsx). The group page's card shows the newest
// four (utils/groupWins.ts). It reads and saves the group page's copy
// (utils/groupPage.ts), so it opens whole and refreshes in place.

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import BackButton, { BACK_SIZE, BACK_TOP } from "../../../../components/BackButton";
import FilterChip from "../../../../components/FilterChip";
import NeuCard from "../../../../components/NeuCard";
import OfflineBanner from "../../../../components/OfflineBanner";
import WinRow from "../../../../components/trainer/WinRow";
import { ACCT, APP_DARK, APP_LIGHT, FontFamily } from "../../../../constants/theme";
import { scrollEndPadding } from "../../../../constants/floatingBars";
import { useFloatingBarsReach } from "../../../../hooks/useFloatingBars";
import { useTheme } from "../../../../contexts/ThemeContext";
import { useAuth } from "../../../../contexts/AuthContext";
import { useUnit } from "../../../../contexts/UnitContext";
import {
  hydrateGroupPage, loadGroupPage, peekGroupPage, saveGroupPage, type GroupPageData,
} from "../../../../utils/groupPage";
import { WIN_DAYS, shownWins, winDays, winsOf, type SharedWin, type WinFilter } from "../../../../utils/groupWins";

const FILTERS: { key: WinFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "workouts", label: "Workouts" },
  { key: "prs", label: "PRs" },
  { key: "milestones", label: "Milestones" },
  { key: "programs", label: "Programs" },
];

export default function GroupWinsScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const groupId = id ?? "";
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;
  const insets = useSafeAreaInsets();
  const barsReach = useFloatingBarsReach();
  const { userId } = useAuth();
  const owner = userId ?? "";
  const { isKg } = useUnit();
  const router = useRouter();
  const openWorkout = useCallback((w: SharedWin) => {
    router.navigate({ pathname: "/trainer/group/[id]/workout", params: { id: groupId, user: w.userId, win: w.id } });
  }, [router, groupId]);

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

  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const result = await loadGroupPage(owner, groupId);
    if (result.status === "loaded") setPage(result.data);
  }, [owner, groupId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load().finally(() => setRefreshing(false));
  }, [load]);

  const [filter, setFilter] = useState<WinFilter>("all");
  const members = useMemo(() => page?.members ?? [], [page]);
  const membersById = useMemo(() => new Map(members.map(m => [m.id, m])), [members]);
  const wins = useMemo(() => {
    if (!page?.wins) return null;
    return shownWins(page.wins, new Set(members.filter(m => m.accepted).map(m => m.id)), new Set(page.blockedMemberIds ?? []));
  }, [page, members]);
  const now = new Date();
  const days = wins ? winDays(winsOf(wins, filter), now) : [];
  const displayName = page?.group?.name || name || "Group";

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <BackButton />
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
        <Text style={[styles.title, { color: t.tp }]}>Group Activity</Text>
        <Text style={[styles.subtitle, { color: t.ts }]}>{`${displayName} · the last ${WIN_DAYS} days`}</Text>

        <View style={styles.filters}>
          {FILTERS.map(f => (
            <FilterChip repeat key={f.key} label={f.label} picked={filter === f.key} onPress={() => setFilter(f.key)} />
          ))}
        </View>

        {wins === null ? (
          <Text style={[styles.note, { color: t.ts }]}>The group's activity couldn't be loaded. Pull down to try again.</Text>
        ) : days.length === 0 ? (
          <NeuCard dark={isDark} radius={16} style={styles.emptyCard}>
            <View style={styles.empty}>
              <Text style={[styles.emptyTitle, { color: t.tp }]}>{filter === "all" ? "Nothing yet" : "None of these yet"}</Text>
              <Text style={[styles.emptyBody, { color: t.ts }]}>
                When someone here sets a PR, finishes a program, hits a milestone or shares a workout, it shows here.
              </Text>
            </View>
          </NeuCard>
        ) : (
          days.map(day => (
            <View key={day.key}>
              <Text style={[styles.dayLabel, { color: t.ts }]}>{day.label}</Text>
              <NeuCard dark={isDark} radius={16}>
                {day.wins.map((w, i) => {
                  const member = membersById.get(w.userId);
                  return member ? (
                    <WinRow
                      key={`${w.userId}:${w.id}`}
                      win={w} member={member} isMe={w.userId === page?.myUid} isKg={isKg} isDark={isDark} now={now} first={i === 0}
                      onOpen={openWorkout}
                    />
                  ) : null;
                })}
              </NeuCard>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  title: { fontFamily: FontFamily.bold, fontSize: 28 },
  subtitle: { fontFamily: FontFamily.semibold, fontSize: 14, marginTop: 2 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16, marginBottom: 4 },
  dayLabel: { fontFamily: FontFamily.bold, fontSize: 11, letterSpacing: 0.6, marginTop: 20, marginBottom: 8, marginLeft: 4 },
  note: { fontFamily: FontFamily.regular, fontSize: 14, marginTop: 20, textAlign: "center" },
  // Where the first day's heading would start: the filter row leaves only 4
  // below it, the days' headings bringing their own 20, so the empty card sat
  // on the chips (user report, 2026-11-27).
  emptyCard: { marginTop: 20 },
  empty: { paddingHorizontal: 20, paddingVertical: 18, gap: 4 },
  emptyTitle: { fontFamily: FontFamily.semibold, fontSize: 15, textAlign: "center" },
  emptyBody: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, textAlign: "center" },
});
