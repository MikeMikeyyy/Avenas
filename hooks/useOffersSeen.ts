// hooks/useOffersSeen.ts
//
// A group's page, or its Programs page, has shown the programs sent to me
// there: while it's on screen, each one waiting on me is marked seen as it was
// offered (utils/groupAlerts.ts offersSeenIn), so it no longer badges the
// group on the Trainer tab (user request, 2026-12-24). One that comes, or is
// updated, while the page is up is marked as the page takes it in.

import { useCallback } from "react";
import { useFocusEffect } from "expo-router";

import { offersSeenIn } from "../utils/groupAlerts";
import { noteAllSeen } from "../utils/readMarkStore";
import type { SharedProgram } from "../utils/trainerStore";

export function useOffersSeen(owner: string, groupId: string, shares: SharedProgram[], myUid: string | null): void {
  useFocusEffect(useCallback(() => {
    const seen = offersSeenIn(shares, groupId, myUid);
    if (Object.keys(seen).length > 0) void noteAllSeen(owner, seen);
  }, [owner, groupId, shares, myUid]));
}
