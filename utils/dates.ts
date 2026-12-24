// Date helpers shared across pages.
// Centralises:
//   - parseStoredDate: parse the "DD Mon YYYY" startDate used by SavedProgram
//   - toYMD: format a Date as "YYYY-MM-DD" (the format used by workout_dates,
//            CompletedWorkout.date, and today_workout_override.date)
//   - fmtDuration: format seconds as "Hh Mm" / "Mm" / "Ss"
//   - todayYMD: current local date in "YYYY-MM-DD"
//
// Strict-parse rule: parseStoredDate returns null on invalid input rather than
// silently falling back to January-year-0 / NaN-laden Date objects. Callers
// must treat null the same as "no active program / no workout today".

export const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export const MONTH_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * Parse a SavedProgram.startDate string like "09 Apr 2026".
 * Returns null when any of day/month/year are missing or unparseable.
 */
export function parseStoredDate(dateStr: string | undefined | null): Date | null {
  if (!dateStr || typeof dateStr !== "string") return null;
  const parts = dateStr.trim().split(/\s+/);
  if (parts.length < 3) return null;
  const day = parseInt(parts[0], 10);
  const month = MONTH_NAMES.indexOf(parts[1]);
  const year = parseInt(parts[2], 10);
  if (!Number.isFinite(day) || day < 1 || day > 31) return null;
  if (month < 0) return null;
  if (!Number.isFinite(year) || year < 1900) return null;
  return new Date(year, month, day);
}

/**
 * Format a Date as a SavedProgram.startDate string ("DD Mon YYYY", e.g.
 * "09 Apr 2026") — the inverse of parseStoredDate. Use whenever code needs to
 * write a program start/completed date so the stored format stays consistent.
 */
export function formatStoredDate(d: Date): string {
  const day = String(d.getDate()).padStart(2, "0");
  return `${day} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * Format a Date as "YYYY-MM-DD" using local components (no UTC shift).
 */
export function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Current local date as "YYYY-MM-DD".
 */
export function todayYMD(): string {
  return toYMD(new Date());
}

/**
 * Inverse of `toYMD`: "YYYY-MM-DD" to a Date at LOCAL midnight, or null when the
 * string isn't that shape. Strict like `parseStoredDate` — callers must treat
 * null as "no date", never as a fallback epoch.
 *
 * Deliberately not `new Date(ymd)`, which parses a bare date string as UTC and
 * so lands on the previous local day in any positive-UTC timezone.
 */
export function fromYMD(ymd: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * `days` calendar days after "YYYY-MM-DD" (negative goes back), as "YYYY-MM-DD".
 * Returns the input unchanged when it isn't that shape.
 *
 * Steps by CALENDAR DAY through the Date constructor rather than adding
 * milliseconds, so a daylight-saving transition inside the span can't land it on
 * the wrong day. Shared because three walks need it (the week strip, the rest-day
 * search, and the session track).
 */
export function addDaysYMD(ymd: string, days: number): string {
  const d = fromYMD(ymd);
  if (!d) return ymd;
  d.setDate(d.getDate() + days);
  return toYMD(d);
}

/** Local calendar days from `a` to `b`, both "YYYY-MM-DD". Null if either is
 *  malformed. Positive when `b` is later. DST-safe (both sides are local
 *  midnights, so the rounding absorbs the 23/25-hour days). */
export function daysBetweenYMD(a: string, b: string): number | null {
  const from = fromYMD(a);
  const to = fromYMD(b);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24));
}

/**
 * Calendar-day label for chat date separators and similar groupings:
 *   - today    -> "Today"
 *   - yesterday-> "Yesterday"
 *   - this year-> "June 10"
 *   - older    -> "June 10, 2024"
 * Compares on local calendar day (via toYMD), so time-of-day never matters.
 */
export function relativeDayLabel(d: Date): string {
  const today = new Date();
  const ymd = toYMD(d);
  if (ymd === toYMD(today)) return "Today";
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (ymd === toYMD(yesterday)) return "Yesterday";
  const base = `${MONTH_FULL[d.getMonth()]} ${d.getDate()}`;
  return d.getFullYear() === today.getFullYear() ? base : `${base}, ${d.getFullYear()}`;
}

const DAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * A "YYYY-MM-DD" day in full: "Tuesday 20 October", with its year when it
 * isn't this one ("Thursday 20 November 2025"). Null when it isn't that shape.
 *
 * The day you're logging a workout for: under the Journal's Log a Workout, so
 * you can see it's the day you meant to tap (user request, 2026-11-06), and on
 * the Log Workout page it leads to, so the two read the same. Always the date,
 * never "Today", since the point is to check it. `now` is for tests.
 */
export function fmtDayDate(ymd: string, now: Date = new Date()): string | null {
  const d = fromYMD(ymd);
  if (!d) return null;
  const base = `${DAY_FULL[d.getDay()]} ${d.getDate()} ${MONTH_FULL[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/**
 * When an earlier day (`then`) was, seen from a later one (`on`), both
 * "YYYY-MM-DD": under a rep PR, when the best it beat was last done ("Up from
 * 8 reps last week", user request, 2026-12-23). In words for the four weeks
 * before, the date after that ("on 3 Nov", with its year when it isn't `on`'s).
 * Seen from today (`on` is `today`): "earlier today", "yesterday", "on
 * Monday", "last week", "2 weeks ago". From a day gone by, so a session's page
 * in the Journal reads right whenever it's opened: "earlier that day", "the
 * day before", "3 days before", "the week before", "2 weeks before". Weeks
 * are whole weeks gone (7 to 13 days is last week). Null when either isn't
 * that shape; the date when `then` is after `on`.
 */
export function fmtDayBefore(then: string, on: string, today: string): string | null {
  const days = daysBetweenYMD(then, on);
  const d = fromYMD(then);
  const o = fromYMD(on);
  if (days === null || !d || !o) return null;
  if (days < 0 || days >= 28) {
    const year = d.getFullYear() === o.getFullYear() ? "" : ` ${d.getFullYear()}`;
    return `on ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}${year}`;
  }
  const weeks = Math.floor(days / 7);
  if (on === today) {
    if (days === 0) return "earlier today";
    if (days === 1) return "yesterday";
    if (days < 7) return `on ${DAY_FULL[d.getDay()]}`;
    return weeks === 1 ? "last week" : `${weeks} weeks ago`;
  }
  if (days === 0) return "earlier that day";
  if (days === 1) return "the day before";
  if (days < 7) return `${days} days before`;
  return weeks === 1 ? "the week before" : `${weeks} weeks before`;
}

/**
 * Format an elapsed duration in seconds.
 * Matches the shipped semantics shared by home / workout / journal / workout-detail:
 *   45    -> "45s"
 *   125   -> "2m"        (sub-hour: minutes only, no seconds)
 *   3725  -> "1h 2m"
 *   3600  -> "1h"        (no trailing " 0m")
 * Negative / NaN inputs are clamped to 0.
 */
/**
 * How long ago an ISO timestamp was, by the time gone since (user request,
 * 2026-11-06): "just now", "5 minutes ago", "3 hours ago" for the first day,
 * then "1 day ago" once 24 hours have passed, "2 weeks ago", "3 months ago",
 * "1 year ago". When a program was sent, sent back, taken or removed, on every
 * trainer page and a client's page; the line it's in starts its own sentence
 * ("Sent 3 hours ago", "Accepted · 2 days ago").
 *
 * It said "today" for anything under 24 hours: a program sent at 8pm still
 * read "Sent today" at 10am the next morning. The hours say how long it's
 * really been, so it never claims a day it can't be sure of. The trainer
 * screens each had their own copy of the old one; they all use this now.
 * `now` is for the verify scripts.
 */
export function fmtAgo(iso: string, now: number = Date.now()): string {
  const then = new Date(iso).getTime();
  const ms = now - then;
  if (!Number.isFinite(ms)) return "";
  const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  // A moment from now (another phone's clock a little ahead) is just now.
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return ago(mins, "minute");
  const hours = Math.floor(mins / 60);
  if (hours < 24) return ago(hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 7) return ago(days, "day");
  if (days < 30) return ago(Math.floor(days / 7), "week");
  // Months by the calendar, so the 31st to the 1st two months on is one month,
  // never fewer than one once 30 days have gone.
  const a = new Date(then);
  const b = new Date(now);
  const months = Math.max(1, (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() - (b.getDate() < a.getDate() ? 1 : 0));
  if (months < 12) return ago(months, "month");
  return ago(Math.floor(months / 12), "year");
}

export function fmtDuration(secs: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(secs) ? secs : 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (s < 3600) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

/**
 * When a logged session ran, "6:02 pm – 7:15 pm". A session stores its finish
 * (`completedAt`) and how long it ran (`durationSeconds`), so the start is the
 * finish less that. Both always show: one that ended in the minute it began
 * (no duration) reads that minute twice rather than losing its times. Null
 * when the finish can't be read, or no time was given (hasNoTime).
 *
 * The Workout tab's Logged and Home's Today's Workout card use this; the
 * Journal's card, the workout's own page and the program page say how long it
 * took as well (sessionTimes, sessionWhen).
 */
export function sessionTimeRange(completedAt: string, durationSeconds: number): string | null {
  const end = new Date(completedAt);
  if (Number.isNaN(end.getTime()) || hasNoTime(completedAt, durationSeconds)) return null;
  const secs = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
  const start = new Date(end.getTime() - secs * 1000);
  return `${fmtClock(start)} – ${fmtClock(end)}`;
}

/** When a logged session ran, and how long it took. */
export type SessionTimes = {
  /** "6:02 pm – 7:15 pm", or its finish alone ("7:15 pm") when it took no time. */
  times: string;
  /** "1h 13m", or null when it took none. */
  length: string | null;
};

/**
 * When a logged session ran and how long it took, as the top of its page has
 * them, read and while it's being logged (components/SessionHeader.tsx). Null
 * when no time was given (hasNoTime) or the finish can't be read.
 */
export function sessionTimes(completedAt: string, durationSeconds: number): SessionTimes | null {
  const times = sessionTimeRange(completedAt, durationSeconds);
  if (times === null) return null;
  return durationSeconds > 0
    ? { times, length: fmtDuration(durationSeconds) }
    : { times: fmtClock(new Date(completedAt)), length: null };
}

/**
 * The two in one line, "6:02 pm – 7:15 pm  ·  1h 13m": the Journal's card and
 * the program page. Those, the workout's own page and Log Workout each had a
 * copy of this, and Log Workout's read "6:02 PM" where theirs read "6:02 pm".
 */
export function sessionWhen(completedAt: string, durationSeconds: number): string | null {
  const s = sessionTimes(completedAt, durationSeconds);
  return s && (s.length ? `${s.times}  ·  ${s.length}` : s.times);
}

/**
 * Whether a session was logged with no time. It's saved at midday on its day
 * having taken none (Log Workout's doSave, and a session left unfinished with
 * no clock to go on, utils/unfinishedSession.ts), so it read "12:00 pm" on
 * every page that shows a session's times, a time nobody gave. Told by the
 * minute, since one put back after its delete finishes 1ms on
 * (utils/importStore.ts broughtBack).
 */
export function hasNoTime(completedAt: string, durationSeconds: number): boolean {
  const end = new Date(completedAt);
  return !(durationSeconds > 0) && end.getHours() === 12 && end.getMinutes() === 0;
}

/** A time of day the way sessions show one: "6:02 pm". */
export function fmtClock(d: Date): string {
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toLowerCase();
}
