// components/GroupWinsWatcher.tsx
//
// Keeps this phone's wins in its groups' Group Activity (utils/winsStore.ts): as
// an achievement is earned, as the app opens, and as it comes back and is
// left, so one earned offline goes once there's a connection and a deleted
// session's win goes too. In the background; draws nothing.

import { useEffect } from "react";
import { AppState } from "react-native";

import { onAchievementsEarned } from "../utils/achievementStore";
import { syncMyWins } from "../utils/winsStore";

export default function GroupWinsWatcher() {
  useEffect(() => {
    void syncMyWins();
    const off = onAchievementsEarned(() => { void syncMyWins(); });
    const sub = AppState.addEventListener("change", s => {
      if (s === "active" || s === "background") void syncMyWins();
    });
    return () => {
      off();
      sub.remove();
    };
  }, []);
  return null;
}
