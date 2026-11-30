// utils/takeBackGroupInvite.ts
//
// Cancel invite on the sheet of someone a trainer of the group invited, while
// they haven't answered (migration 0071; whether it's offered is
// utils/groupInvites.ts:canTakeBackInvite). The question, the call, and what
// came of it in words. Shared by the group's page and its member list, which
// each put the answer on their own roster. The owner's Cancel invite is the
// group page's removeMember, through set_group_members, as before.

import { Alert } from "react-native";

import { cancelGroupInvite } from "../lib/groups";
import { alertMessage } from "./errors";
import type { GroupMember } from "../constants/groups";

/** Ask, then take back their invite. Resolves "gone" once it's taken back,
 *  "stale" when there was nothing of mine to take (they've answered, or the
 *  owner has changed my role; the roster wants reading again), and null when
 *  it was kept or couldn't be reached (the alert has said why). */
export function takeBackGroupInvite(groupId: string, groupName: string, them: GroupMember): Promise<"gone" | "stale" | null> {
  return new Promise(resolve => {
    Alert.alert(
      `Cancel ${them.name}'s invite?`,
      `They won't be able to join ${groupName}. You can invite them again later.`,
      [
        { text: "Keep", style: "cancel", onPress: () => resolve(null) },
        { text: "Cancel Invite", style: "destructive", onPress: async () => {
          try {
            if (await cancelGroupInvite(groupId, them.id)) {
              resolve("gone");
              return;
            }
            Alert.alert("Couldn't cancel the invite", `${them.name} may have answered it already.`);
            resolve("stale");
          } catch (e) {
            Alert.alert("Couldn't cancel the invite", alertMessage(e, "Check your connection and try again."));
            resolve(null);
          }
        } },
      ],
      { onDismiss: () => resolve(null) },
    );
  });
}
