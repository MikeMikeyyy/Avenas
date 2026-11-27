// utils/groupWins.ts
//
// Recent Wins on a group's page (user request and canvas pick, 2026-11-26,
// "Group Wins Feed" canvas, option A): each member's PRs, rep PRs, workout and
// streak milestones and finished programs, the last 30 days, newest first. A
// feed, never a notification.
//
// A win is one of Home's achievement cards (constants/achievements.ts), shared
// by the phone that earned it (utils/winsStore.ts, into shared_wins, 0070) and
// read back by a group's members (get_group_wins), so it's earned by the same
// rules and said the same way: the same lines, the same numbers, in each
// viewer's unit. What's here is pure (scripts/verify-group-wins.ts): a card as
// the row it's shared as, which to share and which to take back, a row read
// back (checked, since anyone writes their own), and its words.
//
// Copy rule: no em dashes.

import type { Achievement, PRDetail, RepPRDetail } from "../constants/achievements";
import { formatPRLine, formatRepPRLine } from "./achievements";
import { MONTH_NAMES, toYMD } from "./dates";
import type { Tombstone } from "./syncMerge";
import { ordinal } from "./workoutSummary";

/** How far back a group's wins go. */
export const WIN_DAYS = 30;
/** The card on the group page shows this many, then See all. */
export const WINS_ON_CARD = 4;
/** The most deleted sessions taken back in one go, the newest: one call's worth. */
export const MAX_TAKEN_BACK = 100;

export type WinKind = Achievement["category"];

export type WinPayload =
  | { kind: "pr"; prs: PRDetail[] }
  | { kind: "reps"; repPrs: RepPRDetail[] }
  | { kind: "workouts"; count: number }
  | { kind: "program"; programName: string; totalWeeks: number }
  | { kind: "streak"; days: number };

/** One win as a group reads it. */
export type SharedWin = { userId: string; id: string; earnedAt: string } & WinPayload;

/** A card as it's shared (a shared_wins row, its owner the server's). */
export type WinRow = { id: string; kind: WinKind; payload: Record<string, unknown>; workout_id: string | null; earned_at: string };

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

/** A row get_group_wins returned, or null when it isn't a win this app can
 *  say: anyone writes their own rows, so nothing is taken on trust. */
export function winOf(row: { user_id: unknown; id: unknown; kind: unknown; payload: unknown; earned_at: unknown }): SharedWin | null {
  const userId = text(row.user_id, 64);
  const id = text(row.id, 200);
  const earnedAt = typeof row.earned_at === "string" && Number.isFinite(new Date(row.earned_at).getTime()) ? row.earned_at : null;
  const p = (row.payload && typeof row.payload === "object" ? row.payload : {}) as Record<string, unknown>;
  if (!userId || !id || !earnedAt) return null;
  const base = { userId, id, earnedAt };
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
    default:
      return null;
  }
}

// ─── In words ────────────────────────────────────────────────────────────────

export type WinWords = {
  title: string;
  detail: string;
  /** Each PR of a session that set several, its line, for the row opened. */
  lines: { name: string; line: string }[];
};

/** Who did it, as the row says: "You", or their first name. */
export function winnerName(name: string, isMe: boolean): string {
  if (isMe) return "You";
  return name.trim().split(/\s+/)[0] || "Someone";
}

export function winWords(win: SharedWin, who: { name: string; isMe: boolean }, isKg: boolean): WinWords {
  const by = winnerName(who.name, who.isMe);
  switch (win.kind) {
    case "pr": {
      const lines = win.prs.map(p => ({ name: p.exerciseName, line: formatPRLine(p, isKg) }));
      if (win.prs.length === 1) return { title: `${by} set a PR`, detail: `${lines[0].name} · ${lines[0].line}`, lines: [] };
      return { title: `${by} set ${win.prs.length} PRs`, detail: lines.map(l => l.name).join(", "), lines };
    }
    case "reps": {
      const kind = win.repPrs.every(r => r.hold) ? "hold" : "rep";
      const lines = win.repPrs.map(r => ({ name: r.exerciseName, line: formatRepPRLine(r, isKg) }));
      if (win.repPrs.length === 1) return { title: `${by} set a ${kind} PR`, detail: `${lines[0].name} · ${lines[0].line}`, lines: [] };
      return { title: `${by} set ${win.repPrs.length} ${kind} PRs`, detail: lines.map(l => l.name).join(", "), lines };
    }
    case "workouts":
      return { title: `${by} logged ${who.isMe ? "your" : "their"} ${ordinal(win.count)} workout`, detail: "A milestone", lines: [] };
    case "program":
      return {
        title: `${by} finished a program`,
        detail: `${win.programName} · ${win.totalWeeks === 1 ? "its whole week" : `all ${win.totalWeeks} weeks`}`,
        lines: [],
      };
    case "streak":
      return { title: `${by} hit a ${win.days}-day streak`, detail: "A streak milestone", lines: [] };
  }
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
export type WinFilter = "all" | "prs" | "milestones" | "programs";

export function winsOf(wins: readonly SharedWin[], filter: WinFilter): SharedWin[] {
  if (filter === "all") return [...wins];
  const kinds: Record<Exclude<WinFilter, "all">, WinKind[]> = { prs: ["pr", "reps"], milestones: ["workouts", "streak"], programs: ["program"] };
  return wins.filter(w => kinds[filter].includes(w.kind));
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
 *  page lists, for their face and name), never anyone I've blocked. */
export function shownWins(wins: readonly SharedWin[], memberIds: ReadonlySet<string>, blocked: ReadonlySet<string>): SharedWin[] {
  return wins
    .filter(w => memberIds.has(w.userId) && !blocked.has(w.userId))
    .sort((a, b) => b.earnedAt.localeCompare(a.earnedAt));
}
