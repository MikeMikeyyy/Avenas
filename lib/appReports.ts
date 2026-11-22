// lib/appReports.ts
//
// What the app tells us about itself (migration 0065, app_reports): the errors
// it hits, and Report a Bug / Request a Feature, which said "We've got your
// report" and sent nothing until 2026-11-21.
//
// Errors reach it three ways:
// - A page that fails to draw is caught by components/ErrorBoundary.tsx (every
//   screen in the root Stack through its screenLayout, each tab page through
//   tabScreen, the root layout through its ErrorBoundary export, the bars over
//   every page quietly), which shows "Something went wrong" in its place and
//   reports it here.
// - Any other error reaches the global handler (installCrashReporting). One
//   the app carries on after is sent there and then. One that closes the app
//   can't be (it's gone before a request could leave), so it's kept on the
//   phone, the latest only, and sent on the next launch (flushPendingCrash):
//   the one thing besides "deleted my copy" kept to send later (CLAUDE.md).
// - A promise that failed with nothing to catch it (a save that threw in an
//   async tap), through Hermes's rejection tracker, in a release build only:
//   in development React Native's own tracker shows them on screen. Never a
//   lost connection, which is the signal's doing, not a fault in the app.
//
// Sent as the signed-in account (the user's pick), so a report can be looked
// into and goes with the account; signed out, none is sent. A development
// build's are marked "dev" in their version, so testing in Expo Go can be told
// apart. Nothing here throws: reporting an error mustn't make another.

import { Platform } from "react-native";
import Constants from "expo-constants";
import { supabase } from "./supabase";
import { getJSON, removeKey, setJSON } from "../utils/storage";
import { isNetworkFailure } from "../utils/errors";
import {
  CRASHES_PER_LAUNCH, crashKey, crashReportFrom, pendingCrashToSend,
  type CrashSource, type PendingCrash,
} from "../utils/appReports";

/** In AsyncStorage: an error that closed the app, to send on the next launch. */
export const PENDING_CRASH_KEY = "@avenas/pending_crash";

export type ReportKind = "crash" | "bug" | "feature";

/** The day's 10 bug reports and feature requests are used up (0065). */
export const isReportLimitError = (e: unknown): boolean =>
  e instanceof Error && e.message.includes("report_limit");

/** "2.13.7 (61)", and " dev" in a development build. */
function appVersion(): string {
  const version = Constants.expoConfig?.version ?? "?";
  const build = Platform.OS === "ios" ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode;
  return `${version}${build != null ? ` (${build})` : ""}${__DEV__ ? " dev" : ""}`;
}

/** "ios 26.1". */
function device(): string {
  return `${Platform.OS} ${Platform.Version}`;
}

// The screen the person is on and who's signed in, kept up to date by
// components/ErrorBoundary.tsx's ReportContext, for an error that comes from
// nowhere in particular (a timer, a promise).
let screenNow: string | null = null;
let userNow: string | null = null;

export function setReportScreen(screen: string): void {
  screenNow = screen;
}
export function setReportUser(userId: string | null): void {
  userNow = userId;
}

/** Send a report as the signed-in account: true when it's kept (false is a
 *  crash over the day's limit). Throws when it can't be sent, for Report a
 *  Bug and Request a Feature to say so (CLAUDE.md: fail honestly). */
export async function sendAppReport(
  kind: ReportKind,
  message: string,
  detail?: string | null,
  screen?: string | null,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("send_app_report", {
    p_kind: kind,
    p_message: message,
    p_detail: detail ?? null,
    p_screen: screen ?? screenNow,
    p_app_version: appVersion(),
    p_device: device(),
  });
  if (error) throw new Error(`send report: ${error.message}`);
  return data === true;
}

// What this launch has already told: an error thrown on every render or every
// tick is sent once, and no launch sends more than CRASHES_PER_LAUNCH.
const told = new Set<string>();

/** Report an error the app caught, in the background. */
export function reportCrash(error: unknown, source: CrashSource, componentStack?: string | null, screen?: string | null): void {
  try {
    if (!userNow) return;
    const report = crashReportFrom(error, source, screen ?? screenNow, componentStack);
    const key = crashKey(report);
    if (told.has(key) || told.size >= CRASHES_PER_LAUNCH) return;
    told.add(key);
    sendAppReport("crash", report.message, report.detail, report.screen).catch(() => {
      // No signal, or signed out meanwhile: this one isn't told.
    });
  } catch {
    // Never an error of its own.
  }
}

/** Keep an error that's closing the app, the latest only, for the next launch. */
async function keepForNextLaunch(error: unknown): Promise<void> {
  if (!userNow) return;
  const pending: PendingCrash = { ...crashReportFrom(error, "fatal", screenNow), userId: userNow, at: Date.now() };
  await setJSON(PENDING_CRASH_KEY, pending);
}

/** Send the error that closed the app last time, as the account it happened
 *  under (dropped for anyone else, or once a week old). Kept for the launch
 *  after when there's no signal. In the background, at launch. */
export async function flushPendingCrash(userId: string): Promise<void> {
  try {
    const raw = await getJSON<unknown>(PENDING_CRASH_KEY, null);
    if (!raw) return;
    const report = pendingCrashToSend(raw, userId, Date.now());
    if (report) {
      try {
        await sendAppReport("crash", report.message, report.detail, report.screen);
      } catch (e) {
        if (isNetworkFailure(e)) return;
      }
    }
    await removeKey(PENDING_CRASH_KEY);
  } catch {
    // Never an error of its own.
  }
}

type RejectionTracker = {
  allRejections: boolean;
  onUnhandled: (id: number, rejection: unknown) => void;
  onHandled: (id: number) => void;
};

let installed = false;

/** Report errors from outside drawing (see the header). Once, at launch. */
export function installCrashReporting(): void {
  if (installed) return;
  installed = true;

  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error: unknown, isFatal?: boolean) => {
    if (!isFatal) {
      reportCrash(error, "error");
      previous(error, isFatal);
      return;
    }
    // The app is about to close: kept on the phone first, a second at most,
    // then React Native's own handling.
    let handed = false;
    const handOn = () => {
      if (handed) return;
      handed = true;
      previous(error, isFatal);
    };
    keepForNextLaunch(error).catch(() => {}).finally(handOn);
    setTimeout(handOn, 1000);
  });

  // React Native tracks these itself only in development (polyfillPromise).
  if (!__DEV__) {
    const hermes = (globalThis as {
      HermesInternal?: { enablePromiseRejectionTracker?: (options: RejectionTracker) => void };
    }).HermesInternal;
    hermes?.enablePromiseRejectionTracker?.({
      allRejections: true,
      onUnhandled: (_id, rejection) => {
        if (!isNetworkFailure(rejection)) reportCrash(rejection, "promise");
      },
      onHandled: () => {},
    });
  }
}
