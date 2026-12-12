// The app tour's place over the app (app/_layout.tsx): draws it while it's
// been asked for, and asks for it itself the first time an account is on Home
// (utils/appTourStore.ts).

import { useEffect, useState, useSyncExternalStore } from "react";
import { useSegments } from "expo-router";

import AppTour from "./AppTour";
import { useAccountType } from "../../contexts/AccountTypeContext";
import { useAuth } from "../../contexts/AuthContext";
import { useWorkoutTimer } from "../../contexts/WorkoutTimerContext";
import { askForTour, currentTour, endTour, subscribeTour, tourIsDue, type TourRequest } from "../../utils/appTourStore";

/** Home's been up this long before the first one is offered: drawn, and not
 *  on its way somewhere else. */
const FIRST_AFTER_MS = 1000;
/** From Settings: Home slid in and settled. */
const SETTLE_MS = 450;
/** And if it never comes, the tour isn't started. */
const GIVE_UP_MS = 2000;

function useOnHome(): boolean {
  const segments: readonly string[] = useSegments();
  return segments[0] === "(tabs)" && segments[1] === "home";
}

/** Offers the tour once to everybody, the first time they're on Home. Never
 *  mid-workout: it's offered the next time they're there without one. Draws
 *  nothing, and is a component of its own since the workout's clock draws it
 *  again every second. */
function FirstTour() {
  const onHome = useOnHome();
  const { loaded: signedInRead, userId } = useAuth();
  const { loaded: typeRead } = useAccountType();
  const { isRunning, isPaused } = useWorkoutTimer();
  const ready = onHome && signedInRead && typeRead && !isRunning && !isPaused;
  useEffect(() => {
    if (!ready || !userId) return;
    let live = true;
    const id = setTimeout(() => {
      void tourIsDue(userId).then(due => {
        if (live && due && currentTour() === null) askForTour("start");
      });
    }, FIRST_AFTER_MS);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [ready, userId]);
  return null;
}

/** The tour asked for, once Home's on screen to begin it over. */
function TourOverHome({ request }: { request: TourRequest }) {
  const onHome = useOnHome();
  const [ready, setReady] = useState(request.from === "start");
  useEffect(() => {
    if (ready) return;
    const id = setTimeout(() => {
      if (onHome) setReady(true);
      else endTour();
    }, onHome ? SETTLE_MS : GIVE_UP_MS);
    return () => clearTimeout(id);
  }, [ready, onHome]);
  return ready ? <AppTour request={request} /> : null;
}

export default function AppTourHost() {
  const request = useSyncExternalStore(subscribeTour, currentTour, currentTour);
  return (
    <>
      <FirstTour />
      {request ? <TourOverHome key={request.id} request={request} /> : null}
    </>
  );
}
