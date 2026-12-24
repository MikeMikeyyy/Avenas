// utils/groupPushes.ts
//
// Which of the phone's notifications a group's page answers, so opening it
// takes them off the lock screen and out of Notification Center (user request,
// 2026-12-24: a group's notifications stayed there after it had been opened).
// Its Board's posts and polls (0081) link to the page itself, as messages did
// before 0021 gave them the chat's link; a program or review that went
// through the group (0056) links to the Trainer tab with the group beside it.
// Never its chat's (`/trainer/group/<id>/chat`): those are messages still to
// be read.
//
// Pure, so scripts/verify-notification-routes.ts runs it.

import { programPushOf } from "./programPushRoute";

/** A notification's data is about this group's page: shown once it's open. */
export function answeredByGroupPage(data: unknown, groupId: string): boolean {
  if (!groupId || !data || typeof data !== "object") return false;
  if ((data as Record<string, unknown>).url === `/trainer/group/${groupId}`) return true;
  return programPushOf(data)?.group === groupId;
}
