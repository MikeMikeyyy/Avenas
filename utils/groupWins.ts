// utils/groupWins.ts
//
// Group Activity on a group's page (Recent Wins until 2026-12-10; user request
// and canvas pick, 2026-11-26, "Group Wins Feed" canvas, option A): each
// member's PRs, rep PRs, workout and streak milestones and finished programs,
// and the workouts they shared there (0079, "Workout Complete Redesign"
// canvas), the last 30 days, newest first. A feed, never a notification.
//
// A shared workout (kind "session") is shared on purpose, from its summary's
// Share to Group, to the groups picked there and only those, as its story
// (utils/workoutStory.ts), which a member opens from its row. Share My Wins
// doesn't hide one (user decision): that switch is for what's shared without
// asking. The card's THIS WEEK is the one thing here that isn't from what's
// shared: every workout its members logged, added up by the server
// (GroupWeek, 0080).
//
// A session's own PRs, rep PRs, milestone and finished program are in its
// story, so in a group it's shared to they're folded into its row and never
// shown again as rows of their own (user request: "if we set a pr on an
// exercise it doesnt show twice"; foldedWins).
//
// A win is one of Home's achievement cards (constants/achievements.ts), shared
// by the phone that earned it (utils/winsStore.ts, into shared_wins, 0070) and
// read back by a group's members (get_group_activity), so it's earned by the same
// rules and said the same way: the same lines, the same numbers, in each
// viewer's unit. What's here is pure (scripts/verify-group-wins.ts): a card as
// the row it's shared as, which to share and which to take back, a row read
// back (checked, since anyone writes their own), and its words.
//
// Copy rule: no em dashes.

import type { Achievement, PRDetail, RepPRDetail } from "../constants/achievements";
import { formatPRLine, formatRepPRLine, formatRepSet, formatWeight } from "./achievements";
import { MONTH_NAMES, toYMD } from "./dates";
import type { Tombstone } from "./syncMerge";
import { toDisplayWeight, trimNumber } from "./units";
import { ordinal } from "./workoutSummary";
import { isMilestone, storyOf, storyPayload, type WorkoutStory } from "./workoutStory";

/** How far back a group's wins go. */
export const WIN_DAYS = 30;
/** The most deleted sessions taken back in one go, the newest: one call's worth. */
export const MAX_TAKEN_BACK = 100;

export type WinKind = Achievement["category"] | "session";

export type WinPayload =
  | { kind: "pr"; prs: PRDetail[] }
  | { kind: "reps"; repPrs: RepPRDetail[] }
  | { kind: "workouts"; count: number }
  | { kind: "program"; programName: string; totalWeeks: number }
  | { kind: "streak"; days: number }
  | { kind: "session"; story: WorkoutStory };

/** One win as a group reads it. `workoutId`: the session it came from (a
 *  server from before 0079 doesn't say: null). */
export type SharedWin = { userId: string; id: string; earnedAt: string; workoutId: string | null } & WinPayload;

/** A card as it's shared (a shared_wins row, its owner the server's).
 *  `group_id`: a shared workout's group, null for a card (every group). */
export type WinRow = {
  id: string; kind: WinKind; payload: Record<string, unknown>; workout_id: string | null; earned_at: string; group_id?: string | null;
};

const DAY_MS = 86400000;

/** `a` as the row it's shared as: what its card holds, nothing more. */
export function winRowOf(a: Achievement): WinRow {
  const base = { id: a.id, kind: a.category, earned_at: a.earnedAt };
  switch (a.category) {
    case "pr":
      return { ...base, workout_id: a.workoutId, payload: { prs: a.prs.map(p => ({ exerciseName: p.exerciseName, valueKg: p.valueKg, prevKg: p.prevKg })) } };
    case "reps":
      return { ...base, workout_id: a.workoutId, payload: { repPrs: a.repPrs.map(r => ({ ...r })) } };
    case "workouts":
      return { ...base, workout_id: a.workoutId, payload: { count: a.count } };
    case "program":
      return { ...base, workout_id: null, payload: { programName: a.programName, totalWeeks: a.totalWeeks } };
    case "streak":
      return { ...base, workout_id: null, payload: { days: a.days } };
  }
}

/** A shared workout's id in a group: one row a group, so Undo and Remove
 *  take it back from the one group alone. */
export const sessionWinId = (workoutId: string, groupId: string) => `session:${workoutId}:${groupId}`;

/** `story` shared to `groupId`: the row Share to Group writes. */
export function sessionRowOf(workout: { id: string; completedAt: string }, story: WorkoutStory, groupId: string): WinRow {
  return {
    id: sessionWinId(workout.id, groupId),
    kind: "session",
    group_id: groupId,
    workout_id: workout.id,
    earned_at: workout.completedAt,
    payload: storyPayload(story) as unknown as Record<string, unknown>,
  };
}

/** The sessions deleted in the last WIN_DAYS (the backup's tombstones, this
 *  phone's and the other's): their wins are taken back. By the tombstone and
 *  never by the session being missing: one the other phone logged and this
 *  one hasn't merged yet isn't gone. */
export function deletedSessionIds(tombstones: readonly Tombstone[], now: Date): string[] {
  const since = now.getTime() - WIN_DAYS * DAY_MS;
  return tombstones
    .filter(t => t.k === "workouts" && new Date(t.at).getTime() >= since)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, MAX_TAKEN_BACK)
    .map(t => t.id);
}

/** The cards to share: earned in the last WIN_DAYS, and not from a session
 *  since deleted. Sharing one twice changes nothing (by its id). */
export function winsToShare(cards: readonly Achievement[], deleted: readonly string[], now: Date): WinRow[] {
  const since = now.getTime() - WIN_DAYS * DAY_MS;
  const gone = new Set(deleted);
  return cards
    .filter(c => new Date(c.earnedAt).getTime() >= since)
    .map(winRowOf)
    .filter(r => r.workout_id === null || !gone.has(r.workout_id));
}

// ─── Read back ───────────────────────────────────────────────────────────────

const text = (v: unknown, max = 80): string | null =>
  typeof v === "string" && v.trim() !== "" ? v.trim().slice(0, max) : null;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 100000 ? v : null);

/** A row get_group_activity returned, or null when it isn't a win this app can
 *  say: anyone writes their own rows, so nothing is taken on trust. */
export function winOf(row: { user_id: unknown; id: unknown; kind: unknown; payload: unknown; earned_at: unknown; workout_id?: unknown }): SharedWin | null {
  const userId = text(row.user_id, 64);
  const id = text(row.id, 200);
  const earnedAt = typeof row.earned_at === "string" && Number.isFinite(new Date(row.earned_at).getTime()) ? row.earned_at : null;
  const p = (row.payload && typeof row.payload === "object" ? row.payload : {}) as Record<string, unknown>;
  if (!userId || !id || !earnedAt) return null;
  const base = { userId, id, earnedAt, workoutId: text(row.workout_id, 200) };
  switch (row.kind) {
    case "pr": {
      const prs = (Array.isArray(p.prs) ? p.prs : []).slice(0, 20).flatMap((x: Record<string, unknown>) => {
        const exerciseName = text(x?.exerciseName);
        const valueKg = num(x?.valueKg);
        const prevKg = num(x?.prevKg);
        return exerciseName && valueKg !== null && prevKg !== null ? [{ exerciseName, valueKg, prevKg }] : [];
      });
      return prs.length > 0 ? { ...base, kind: "pr", prs } : null;
    }
    case "reps": {
      const repPrs = (Array.isArray(p.repPrs) ? p.repPrs : []).slice(0, 20).flatMap((x: Record<string, unknown>) => {
        const exerciseName = text(x?.exerciseName);
        const weightKg = num(x?.weightKg);
        const reps = num(x?.reps);
        const prevReps = num(x?.prevReps);
        if (!exerciseName || weightKg === null || reps === null || prevReps === null) return [];
        return [{ exerciseName, weightKg, reps, prevReps, ...(x?.hold === true ? { hold: true as const } : {}), ...(x?.assisted === true ? { assisted: true as const } : {}) }];
      });
      return repPrs.length > 0 ? { ...base, kind: "reps", repPrs } : null;
    }
    case "workouts": {
      const count = num(p.count);
      return count !== null && count > 0 ? { ...base, kind: "workouts", count: Math.round(count) } : null;
    }
    case "program": {
      const programName = text(p.programName);
      const totalWeeks = num(p.totalWeeks);
      return programName && totalWeeks !== null && totalWeeks > 0 ? { ...base, kind: "program", programName, totalWeeks: Math.round(totalWeeks) } : null;
    }
    case "streak": {
      const days = num(p.days);
      return days !== null && days > 0 ? { ...base, kind: "streak", days: Math.round(days) } : null;
    }
    case "session": {
      // A shared workout always names its session: it's what takes it back
      // when the session is deleted, and what its PRs fold into.
      const story = storyOf(row.payload);
      return story && base.workoutId ? { ...base, kind: "session", story } : null;
    }
    default:
      return null;
  }
}

// ─── In words: key words (user request, 2026-12-10: "less info and more of
// the key words"; the badges and the shared workout's tick gone) ──────────────

/** Who did it, as the row says: "You", or their first name. */
export function winnerName(name: string, isMe: boolean): string {
  if (isMe) return "You";
  return name.trim().split(/\s+/)[0] || "Someone";
}

/** A stretch of a line's words; the `key` ones stand out. */
export type HeadlinePart = { text: string; key?: true };

/** A win as one line: who, what they did ("hit a", "finished"), and what it
 *  was in its key words ("Bench Press PR" standing out, " · 100 kg" after);
 *  for a session that set several PRs, each of them, for the row opened. */
export type WinHeadline = {
  who: string;
  verb: string;
  what: HeadlinePart[];
  lines: { name: string; line: string }[];
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "a" or "an" before `words`, by how they're said: an Incline Bench Press, an
 *  EZ-Bar Curl, an L-Sit, an RDL, an 800-day streak; a T-Bar Row, a JM Press,
 *  a 90/90 Hip Stretch, a One-Arm Row, a HIIT Circuit. Up to three capitals
 *  on their own are said letter by letter; a number by how it starts. */
export function aOrAn(words: string): "a" | "an" {
  const w = words.trim();
  const digits = /^\d[\d,]*/.exec(w)?.[0].replace(/,/g, "");
  if (digits) return digits.startsWith("8") || (digits.length % 3 === 2 && /^1[18]/.test(digits)) ? "an" : "a";
  const letters = /^[A-Z]{1,3}(?![A-Za-z])/.exec(w)?.[0];
  if (letters) return "AEFHILMNORSX".includes(letters[0]) ? "an" : "a";
  if (/^(one|once|uni|us[eu]|uti|eu|ewe)/i.test(w)) return "a";
  return /^([aeiou]|hour|honest|honou?r|heir)/i.test(w) ? "an" : "a";
}

/** A PR's new best, short: "100 kg"; an assisted lift's "20 kg assistance",
 *  "no assistance" at none (less help is its record: utils/assisted.ts). */
function prBest(pr: { valueKg: number; prevKg: number }, isKg: boolean): string {
  if (pr.valueKg >= pr.prevKg) return formatWeight(pr.valueKg, isKg);
  return pr.valueKg > 0 ? `${formatWeight(pr.valueKg, isKg)} assistance` : "no assistance";
}

/** A shared workout's one tail, its biggest news: the program it finished,
 *  else its milestone, else its PRs. */
function sessionTail(story: WorkoutStory): string | null {
  if (story.program) return `${story.program.name} done`;
  if (isMilestone(story)) return `${ordinal(story.number)} workout`;
  return story.prs.length > 0 ? plural(story.prs.length, "PR") : null;
}

export function winHeadline(win: SharedWin, who: { name: string; isMe: boolean }, isKg: boolean): WinHeadline {
  const base = { who: winnerName(who.name, who.isMe), lines: [] as { name: string; line: string }[] };
  switch (win.kind) {
    case "pr": {
      if (win.prs.length === 1) {
        const p = win.prs[0];
        return { ...base, verb: `hit ${aOrAn(p.exerciseName)}`, what: [{ text: `${p.exerciseName} PR`, key: true }, { text: ` · ${prBest(p, isKg)}` }] };
      }
      return {
        ...base, verb: "hit", what: [{ text: plural(win.prs.length, "PR"), key: true }],
        lines: win.prs.map(p => ({ name: p.exerciseName, line: formatPRLine(p, isKg) })),
      };
    }
    case "reps": {
      const kind = win.repPrs.every(r => r.hold) ? "hold" : "rep";
      if (win.repPrs.length === 1) {
        const r = win.repPrs[0];
        return { ...base, verb: `hit ${aOrAn(r.exerciseName)}`, what: [{ text: `${r.exerciseName} ${kind} PR`, key: true }, { text: ` · ${formatRepSet(r, isKg)}` }] };
      }
      return {
        ...base, verb: "hit", what: [{ text: plural(win.repPrs.length, `${kind} PR`), key: true }],
        lines: win.repPrs.map(r => ({ name: r.exerciseName, line: formatRepPRLine(r, isKg) })),
      };
    }
    case "workouts":
      return { ...base, verb: `logged ${who.isMe ? "your" : "their"}`, what: [{ text: `${ordinal(win.count)} workout`, key: true }] };
    case "program":
      return { ...base, verb: "finished", what: [{ text: win.programName, key: true }, { text: ` · ${plural(win.totalWeeks, "week")}` }] };
    case "streak":
      return { ...base, verb: `hit ${aOrAn(String(win.days))}`, what: [{ text: `${win.days}-day streak`, key: true }] };
    case "session": {
      const tail = sessionTail(win.story);
      return { ...base, verb: "finished", what: [{ text: win.story.name, key: true }, ...(tail ? [{ text: ` · ${tail}` }] : [])] };
    }
  }
}

/** A headline as plain words, for VoiceOver. */
export const headlineText = (h: WinHeadline): string => `${h.who} ${h.verb} ${h.what.map(p => p.text).join("")}`;

// ─── The week (WeekRecap, over Group Activity's latest rows; user pick C,
// 2026-12-10) ─────────────────────────────────────────────────────────────────

/** How far back a group's week goes. */
export const WEEK_DAYS = 7;

/** The wins of the last WEEK_DAYS. */
export function weekWins(wins: readonly SharedWin[], now: Date): SharedWin[] {
  const since = now.getTime() - WEEK_DAYS * DAY_MS;
  return wins.filter(w => new Date(w.earnedAt).getTime() >= since);
}

/** The PRs a win counts: a card's, or a shared workout's own. */
export function prsIn(win: SharedWin): number {
  if (win.kind === "pr") return win.prs.length;
  if (win.kind === "reps") return win.repPrs.length;
  return win.kind === "session" ? win.story.prs.length : 0;
}

/** The PRs of the last WEEK_DAYS, from what's shown to the group. */
export const weekPrs = (wins: readonly SharedWin[], now: Date): number =>
  weekWins(wins, now).reduce((n, w) => n + prsIn(w), 0);

/** The group's last WEEK_DAYS as the server adds them up (get_group_week,
 *  0080): every workout its members logged and the weight they moved, shared
 *  to the group or not (user report and decision, 2026-12-11: worked out from
 *  what was shared alone, a group that logged without sharing read 0 kg).
 *  Totals alone, never whose. */
export type GroupWeek = {
  workouts: number;
  /** Weight moved, kg. */
  volumeKg: number;
};

/** get_group_week's row, or null when it isn't one (no row: not a member). */
export function groupWeekOf(row: unknown): GroupWeek | null {
  const r = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
  const total = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
  const workouts = total(r.workouts);
  const volumeKg = total(r.volume_kg);
  return workouts === null || volumeKg === null ? null : { workouts: Math.round(workouts), volumeKg };
}

/** A big number short enough for a third of a card: "780", "6,780",
 *  "12.5k", "1.2M". */
export function compactNumber(n: number): string {
  const r = Math.round(n);
  if (r < 10000) return r.toLocaleString("en-US");
  const k = Math.round(r / 100) / 10;
  return k < 1000 ? `${trimNumber(k, 1)}k` : `${trimNumber(r / 1000000, 1)}M`;
}

export type RecapStat = { value: string; label: string };

/** The week's numbers as WeekRecap shows them, the weight in the viewer's
 *  unit. */
export function weekRecapStats(week: GroupWeek, prs: number, isKg: boolean): RecapStat[] {
  return [
    { value: compactNumber(week.workouts), label: week.workouts === 1 ? "Workout" : "Workouts" },
    { value: String(prs), label: prs === 1 ? "PR" : "PRs" },
    { value: compactNumber(toDisplayWeight(week.volumeKg, isKg)), label: isKg ? "kg lifted" : "lbs lifted" },
  ];
}

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const dayDiff = (iso: string, now: Date) => {
  const d = new Date(iso);
  const a = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((b.getTime() - a.getTime()) / DAY_MS);
};

/** When, beside a row: "now", "25m", "2h", then "Yesterday", a weekday this
 *  past week, else "12 Nov". */
export function winWhen(iso: string, now: Date): string {
  const t = new Date(iso);
  const mins = Math.floor((now.getTime() - t.getTime()) / 60000);
  const days = dayDiff(iso, now);
  if (days <= 0) return mins < 1 ? "now" : mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h`;
  if (days === 1) return "Yesterday";
  if (days < 7) return SHORT_DAYS[t.getDay()];
  return `${t.getDate()} ${MONTH_NAMES[t.getMonth()]}`;
}

/** See all's filters. */
export type WinFilter = "all" | "workouts" | "prs" | "milestones" | "programs";

/** A filter's wins. A shared workout is under Workouts, and also under PRs,
 *  Milestones or Programs for what's folded into it. */
export function winsOf(wins: readonly SharedWin[], filter: WinFilter): SharedWin[] {
  if (filter === "all") return [...wins];
  const kinds: Record<Exclude<WinFilter, "all">, WinKind[]> = {
    workouts: ["session"], prs: ["pr", "reps"], milestones: ["workouts", "streak"], programs: ["program"],
  };
  return wins.filter(w => {
    if (kinds[filter].includes(w.kind)) return true;
    if (w.kind !== "session") return false;
    if (filter === "prs") return w.story.prs.length > 0;
    if (filter === "milestones") return isMilestone(w.story);
    if (filter === "programs") return !!w.story.program;
    return false;
  });
}

/** `wins` with what a shared workout tells folded into it: the PRs, rep PRs
 *  and milestone of its session (by its workout id), and the program it
 *  finished (by that win's id), each its sharer's own. Their rows stay in a
 *  group the workout wasn't shared to. */
export function foldedWins(wins: readonly SharedWin[]): SharedWin[] {
  const folded = new Set<string>();
  for (const w of wins) {
    if (w.kind !== "session") continue;
    if (w.workoutId) folded.add(`${w.userId}|w|${w.workoutId}`);
    if (w.story.program) folded.add(`${w.userId}|id|${w.story.program.winId}`);
  }
  if (folded.size === 0) return [...wins];
  return wins.filter(w => {
    if (w.kind === "session") return true;
    if (folded.has(`${w.userId}|id|${w.id}`)) return false;
    const fromSession = w.kind === "pr" || w.kind === "reps" || w.kind === "workouts";
    return !(fromSession && w.workoutId && folded.has(`${w.userId}|w|${w.workoutId}`));
  });
}

/** See all's days: TODAY, YESTERDAY, a weekday this past week, else the
 *  date, newest first, each newest first. */
export function winDays(wins: readonly SharedWin[], now: Date): { key: string; label: string; wins: SharedWin[] }[] {
  const sorted = [...wins].sort((a, b) => b.earnedAt.localeCompare(a.earnedAt));
  const out: { key: string; label: string; wins: SharedWin[] }[] = [];
  for (const w of sorted) {
    const key = toYMD(new Date(w.earnedAt));
    let day = out.find(d => d.key === key);
    if (!day) {
      const days = dayDiff(w.earnedAt, now);
      const t = new Date(w.earnedAt);
      const label = days <= 0 ? "TODAY" : days === 1 ? "YESTERDAY" : days < 7 ? FULL_DAYS[t.getDay()].toUpperCase()
        : `${t.getDate()} ${MONTH_NAMES[t.getMonth()].toUpperCase()}`;
      day = { key, label, wins: [] };
      out.push(day);
    }
    day.wins.push(w);
  }
  return out;
}

/** The wins to show, newest first: only people still in the group (who the
 *  page lists, for their face and name), never anyone I've blocked, and a
 *  shared workout's own PRs and milestones only in its row (foldedWins). */
export function shownWins(wins: readonly SharedWin[], memberIds: ReadonlySet<string>, blocked: ReadonlySet<string>): SharedWin[] {
  return foldedWins(wins.filter(w => memberIds.has(w.userId) && !blocked.has(w.userId)))
    .sort((a, b) => b.earnedAt.localeCompare(a.earnedAt));
}

/** A shared workout's win, by its sharer and id, among a group's. */
export function sessionWin(wins: readonly SharedWin[] | undefined, userId: string, id: string): Extract<SharedWin, { kind: "session" }> | null {
  const w = (wins ?? []).find(x => x.userId === userId && x.id === id);
  return w && w.kind === "session" ? w : null;
}
