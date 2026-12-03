// hooks/useReadMarks.ts
//
// This account's read marks (utils/readMarks.ts), live: a page keeping an
// unread count from before re-renders the moment a chat is read, and clears
// that count through `unreadNow`, without waiting for its own reload.

import { useEffect, useSyncExternalStore } from "react";

import { hydrateReadMarks, peekReadMarks, subscribeReadMarks } from "../utils/readMarkStore";
import type { ReadMarks } from "../utils/readMarks";

export function useReadMarks(owner: string): ReadMarks {
  useEffect(() => { void hydrateReadMarks(); }, []);
  return useSyncExternalStore(subscribeReadMarks, () => peekReadMarks(owner));
}
