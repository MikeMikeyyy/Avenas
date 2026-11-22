// The people and groups this account has muted (utils/notificationMutes.ts),
// re-rendering when a mute changes: mute someone from a chat's menu and the
// bell is on their client page, the group's member list and the Trainer tab
// as you go back. Reads the server again each time a screen using it is
// focused (no more than once every 30 seconds), the copy on the phone until
// then.

import { useCallback, useSyncExternalStore } from "react";
import { useFocusEffect } from "expo-router";

import type { Mutes } from "../utils/mutes";
import { hydrateMutes, peekMutes, refreshMutes, subscribeMutes } from "../utils/notificationMutes";

/** What `owner` has muted; nothing until known. */
export function useNotificationMutes(owner: string): Mutes {
  const read = useCallback(() => peekMutes(owner), [owner]);
  const mutes = useSyncExternalStore(subscribeMutes, read, read);
  useFocusEffect(useCallback(() => {
    if (!owner) return;
    void hydrateMutes(owner).then(() => refreshMutes(owner));
  }, [owner]));
  return mutes;
}
