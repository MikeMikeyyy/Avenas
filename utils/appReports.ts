// utils/appReports.ts
//
// What a crash report says, shaped here so scripts/verify-app-reports.ts can
// check it; lib/appReports.ts sends it (migration 0065, app_reports).
//
// A report is the error's message, where it came from and its trace, and the
// screen it happened on as a route pattern (`trainer/group/[id]/chat`), never
// the ids in it. Nothing the person wrote or logged goes in, only what the
// error itself says.

/** How the error reached us. */
export type CrashSource =
  | "screen"   // a page failed to draw; "Something went wrong" took its place
  | "app"      // the app itself failed to draw (the root layout, its providers)
  | "quiet"    // something drawn over every page (the workout bar) failed and was hidden
  | "error"    // an error outside drawing that didn't close the app
  | "fatal"    // an error that closed the app, sent on the next launch
  | "promise"; // a failed promise nothing handled (a save that threw)

export type CrashPayload = {
  message: string;
  detail: string | null;
  screen: string | null;
};

/** A crash kept on the phone when it closed the app, for the next launch. */
export type PendingCrash = CrashPayload & {
  /** Whose session it was, so it's never sent as someone who signed in since. */
  userId: string;
  /** When, by the phone's clock (ms). */
  at: number;
};

/** The longest a crash's message is sent, and its trace (the server caps both too). */
export const CRASH_MESSAGE_MAX = 1000;
export const CRASH_DETAIL_MAX = 16000;
/** A crash kept for the next launch older than this is dropped unsent. */
export const PENDING_CRASH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** The most crash reports one launch sends, whatever happens. */
export const CRASHES_PER_LAUNCH = 10;

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** The error's own words: "TypeError: x is not a function". */
export function crashMessage(error: unknown): string {
  if (error instanceof Error) {
    const words = error.message.trim();
    const name = error.name && error.name !== "Error" ? error.name : "";
    const text = name && words ? `${name}: ${words}` : name || words || "Error";
    return clip(text, CRASH_MESSAGE_MAX);
  }
  if (typeof error === "string") return clip(error.trim() || "Error", CRASH_MESSAGE_MAX);
  try {
    return clip(JSON.stringify(error) ?? String(error), CRASH_MESSAGE_MAX);
  } catch {
    return clip(String(error), CRASH_MESSAGE_MAX);
  }
}

/** The report for `error`: what it says, how it came, its trace and the
 *  components it was drawing in, and the screen. */
export function crashReportFrom(
  error: unknown,
  source: CrashSource,
  screen: string | null,
  componentStack?: string | null,
): CrashPayload {
  const parts = [`source: ${source}`];
  const stack = error instanceof Error ? error.stack?.trim() : undefined;
  if (stack) parts.push(stack);
  const components = componentStack?.trim();
  if (components) parts.push(`components:\n${components}`);
  return {
    message: crashMessage(error),
    detail: clip(parts.join("\n\n"), CRASH_DETAIL_MAX),
    screen: screen?.trim() || null,
  };
}

/** One report per error and screen a launch: an error thrown on every render
 *  or every tick is told once. */
export function crashKey(report: CrashPayload): string {
  return `${report.screen ?? ""}|${report.message}`;
}

/** The route a screen is, from expo-router's segments: `(tabs)/workout`,
 *  `trainer/group/[id]/chat`, with no ids in it. */
export function screenOf(segments: readonly string[]): string {
  return segments.length > 0 ? segments.join("/") : "index";
}

/** Whether a crash kept for the next launch is still to be sent, and as whom:
 *  only as the account it happened under, and not once it's a week old. */
export function pendingCrashToSend(raw: unknown, userId: string, now: number): CrashPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<PendingCrash>;
  if (typeof p.message !== "string" || !p.message) return null;
  if (p.userId !== userId) return null;
  if (typeof p.at !== "number" || !(now - p.at < PENDING_CRASH_MAX_AGE_MS) || p.at > now + 60_000) return null;
  return {
    message: p.message,
    detail: typeof p.detail === "string" ? p.detail : null,
    screen: typeof p.screen === "string" ? p.screen : null,
  };
}
