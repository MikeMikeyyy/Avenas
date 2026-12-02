// components/NotificationTapWatcher.tsx
//
// Tapping a notification (push or local) opens the screen it's about: the
// screen in its data.url, which the database triggers set, through
// utils/notificationRoute.ts (a message opens its chat, a program notification
// its program). A tap that launched the app counts too: the hook replays the
// response that started it. Draws nothing.
//
// It's drawn beside the root Stack, inside the update gate, and routes only
// once the app has left "/" for its first screen (app/index.tsx sends it to
// Home or the sign-in). The router drops a navigation sent before its
// navigator is mounted, silently in a release build, and this used to run in
// the root layout: a tap that launched the app routed while the gate was still
// reading its saved minimum, was marked done, and the app opened on Home (user
// report, 2026-12-02). Waiting for the first screen also puts index's
// replace("/home") before the tap's screen, never on top of it.
//
// It waits for the account type, which decides where a message goes. Each
// response is handled once, kept outside the component so a remount (its error
// boundary, the gate) doesn't open it again. A tap while signed out opens the
// sign-in and is forgotten, not opened over it or after the next sign-in.

import { useEffect } from "react";
import { usePathname, useRouter } from "expo-router";
import * as Notifications from "expo-notifications";

import { useAccountType } from "../contexts/AccountTypeContext";
import { useAuth } from "../contexts/AuthContext";
import { notificationSteps } from "../utils/notificationRoute";

/** The last response routed, by its notification's identifier. */
let handled: string | null = null;

export default function NotificationTapWatcher() {
  const response = Notifications.useLastNotificationResponse();
  const { accountType, loaded: accountTypeLoaded } = useAccountType();
  const { loaded: authLoaded, userId } = useAuth();
  const router = useRouter();
  const landed = usePathname() !== "/";

  useEffect(() => {
    if (!response || !landed || !accountTypeLoaded || !authLoaded) return;
    const data = response.notification.request.content.data;
    const url = data?.url;
    // An in-app path only: "//host/…" starts with "/" too, and the router opens
    // that as a link out of the app.
    if (typeof url !== "string" || !url.startsWith("/") || url.startsWith("//")) return;
    const id = response.notification.request.identifier || url;
    if (handled === id) return;
    handled = id;
    if (!userId) return;
    // The whole data, for a program notification's own program (0056).
    void notificationSteps(url, accountType, userId, data).then(steps => {
      steps.forEach((step, i) => (i === 0 ? router.navigate(step) : router.push(step)));
    });
  }, [response, landed, accountType, accountTypeLoaded, authLoaded, userId, router]);

  return null;
}
