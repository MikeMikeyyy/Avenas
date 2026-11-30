// utils/groupInvites.ts
//
// Inviting people to a group (migration 0071; user request and decisions,
// 2026-11-30). The owner invites from Manage Group, and so, since 0071, does
// anyone the owner has made a trainer OF THAT GROUP, from the + beside Members
// on the group's page (components/trainer/GroupInviteSheet.tsx). The group
// role decides, never the account type: a trainer account that's a plain
// member of someone's group invites nobody there.
//
// Whoever invites, the people offered are their own connections, clients and
// trainers alike, who aren't in the group yet or invited to it (the server
// asks the same, invite_to_group). An invite is taken back before it's
// answered by the owner, any, or by the trainer who sent it; taking someone
// out of the group stays the owner's.
//
// Pure: the calls are lib/groups.ts (inviteToGroup, cancelGroupInvite).

import type { Client } from "./trainerStore";
import type { GroupInvite, GroupMember, GroupRole } from "../constants/groups";

/** Whether I may invite people to the group: its owner, or a trainer of it
 *  (invite_to_group asks coaches_group, the same test as a program send). */
export const canInviteToGroup = (role: GroupRole): boolean => role === "owner" || role === "trainer";

/**
 * Everyone I'm connected with who could be put in a group, by id: both roster
 * buckets (a group is role-blind, so a fellow trainer joins as a client does),
 * someone in both once, flagged a trainer. Never a device-only entry (no
 * account to invite) or someone I've blocked.
 */
export function groupConnections(
  roster: { clients: Client[]; trainers: Pick<Client, "id" | "name" | "initials" | "photoUri">[] },
  blocked: ReadonlySet<string>,
  isAccount: (id: string) => boolean,
): Map<string, Client> {
  const byId = new Map<string, Client>();
  for (const c of roster.clients) {
    if (isAccount(c.id) && !blocked.has(c.id)) byId.set(c.id, c);
  }
  for (const tr of roster.trainers) {
    if (!isAccount(tr.id) || blocked.has(tr.id)) continue;
    const already = byId.get(tr.id);
    byId.set(tr.id, already
      ? { ...already, isTrainer: true }
      : { id: tr.id, name: tr.name, initials: tr.initials, photoUri: tr.photoUri, isTrainer: true });
  }
  return byId;
}

/** Who can be invited: my connections not in the group or invited to it,
 *  alphabetical (the buckets come in orders of their own, and a list that
 *  changes order by which one someone came from reads as random). */
export function invitableConnections(connections: Map<string, Client>, members: Pick<GroupMember, "id">[]): Client[] {
  const inGroup = new Set(members.map(m => m.id));
  return [...connections.values()].filter(c => !inGroup.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * What Manage Group's Save hands set_group_members, which replaces the roster
 * wholesale: everyone in the group as the server has it NOW, the owner aside,
 * less those the owner ticked to remove, plus those ticked to add. The list
 * the page loaded would take away an invite one of the group's trainers sent
 * while it was open.
 */
export function rosterAfter(
  now: Pick<GroupMember, "id" | "isOwner">[],
  removed: ReadonlySet<string>,
  added: Iterable<string>,
): string[] {
  const out = now.filter(m => !m.isOwner && !removed.has(m.id)).map(m => m.id);
  const have = new Set(out);
  for (const id of added) {
    if (!have.has(id) && !removed.has(id)) {
      out.push(id);
      have.add(id);
    }
  }
  return out;
}

/** Whether I may take back their invite: unanswered, and I own the group or
 *  I'm a trainer of it who sent it (cancel_group_invite). */
export function canTakeBackInvite(
  me: string | null,
  myRole: GroupRole,
  them: Pick<GroupMember, "id" | "accepted" | "isOwner" | "invitedBy">,
): boolean {
  if (!me || them.accepted || them.isOwner || them.id === me) return false;
  return myRole === "owner" || (myRole === "trainer" && them.invitedBy === me);
}

/** Who an invite card says added you: whoever sent it, the owner on one of
 *  theirs (or on a copy saved before 0071). */
export function inviteFrom(invite: GroupInvite): { id: string; name: string; initials: string; photoUri?: string } {
  return invite.inviter ?? { id: invite.ownerId, name: invite.ownerName, initials: invite.ownerInitials, photoUri: invite.ownerPhotoUri };
}

/** Names as a sentence: "Sam", "Sam and Alex", "Sam, Alex and 2 others". */
export function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length <= 3) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  const rest = names.length - 2;
  return `${names.slice(0, 2).join(", ")} and ${rest} other${rest === 1 ? "" : "s"}`;
}

/**
 * What to say after inviting, or null when everyone picked was invited (the
 * sheet closes and their rows say INVITED). Someone the server skipped (just
 * joined or invited by someone else, no longer connected, or across a block
 * with the owner, which stays unsaid) is named, without a reason.
 */
export function inviteOutcome(
  picked: Pick<Client, "id" | "name">[],
  invited: string[],
  groupName: string,
): { title: string; body: string } | null {
  const went = new Set(invited);
  const left = picked.filter(p => !went.has(p.id));
  if (left.length === 0) return null;
  const names = listNames(left.map(p => p.name || "Someone"));
  if (left.length === picked.length) {
    return {
      title: left.length === 1 ? `Couldn't invite ${names}` : "Couldn't invite them",
      body: `${names} can't be invited to ${groupName} just now.`,
    };
  }
  return {
    title: "Some invites didn't go",
    body: `${names} couldn't be invited to ${groupName}. Everyone else you picked was.`,
  };
}
