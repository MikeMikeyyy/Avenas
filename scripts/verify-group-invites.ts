// Inviting people to a group (utils/groupInvites.ts, migration 0071): who may
// invite, whom, who takes an invite back, what Manage Group's Save sends, and
// what's said.
//
//   * the owner and the group's trainers invite, a member never: the ROLE in
//     the group, so a trainer account that's a plain member invites nobody;
//   * the people offered: my connections, both buckets once each (a trainer
//     flagged), never a device-only entry or someone I've blocked, never
//     someone in the group or invited, alphabetical;
//   * an unanswered invite is taken back by the owner, any, or by the trainer
//     who sent it; never someone who's joined, the owner, or me;
//   * Save keeps whoever's in the group on the server now (an invite a
//     trainer sent while the page was open), with the owner's ticks on it;
//   * the invite card names whoever sent it, the owner on a copy without;
//   * each outcome in words, no em dashes.
//
// The server's half (who may, the blocks, the size, taking back) is
// scripts/verify-db.ts.
//
// Run:  npx tsx scripts/verify-group-invites.ts

import {
  canInviteToGroup,
  canTakeBackInvite,
  groupConnections,
  invitableConnections,
  inviteFrom,
  inviteOutcome,
  listNames,
  rosterAfter,
} from "../utils/groupInvites";
import { GROUP_FULL_FOR_TRAINER, GROUP_FULL_MESSAGE, type GroupInvite, type GroupMember } from "../constants/groups";
import type { Client } from "../utils/trainerStore";

declare const process: { exitCode?: number };

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, what: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failed += 1;
  console.log(`✗ ${what}\n    expected: ${b}\n    actual:   ${a}`);
}

const UUID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const isAccount = (id: string) => id.startsWith("00000000-");
const person = (n: number, name: string, extra: Partial<Client> = {}): Client => ({ id: UUID(n), name, initials: name.slice(0, 2).toUpperCase(), ...extra });
const member = (n: number, extra: Partial<GroupMember> = {}): GroupMember => ({
  id: UUID(n), name: `M${n}`, initials: "M", isOwner: false, role: "member", accepted: true, ...extra,
});

// ─── Who may invite ──────────────────────────────────────────────────────────
eq([canInviteToGroup("owner"), canInviteToGroup("trainer"), canInviteToGroup("member")], [true, true, false],
  "invite: the owner and the group's trainers, never a member (whatever their account)");

// ─── Whom ────────────────────────────────────────────────────────────────────
const zoe = person(1, "Zoe");
const amy = person(2, "Amy");
const kai = person(3, "Kai", { isTrainer: true });
const blockedOne = person(4, "Bea");
const local = { id: "local-1", name: "Demo", initials: "DE" };
const connections = groupConnections({
  clients: [zoe, amy, kai, blockedOne, local],
  trainers: [{ id: kai.id, name: kai.name, initials: kai.initials }, { id: UUID(5), name: "Lee", initials: "LE" }, { id: "local-2", name: "Old", initials: "OL" }],
}, new Set([blockedOne.id]), isAccount);
eq([...connections.keys()], [zoe.id, amy.id, kai.id, UUID(5)],
  "invite: both buckets, someone in both once; never someone blocked or a device-only entry");
eq([connections.get(kai.id)?.isTrainer, connections.get(UUID(5))?.isTrainer, connections.get(zoe.id)?.isTrainer ?? false], [true, true, false],
  "invite: a trainer flagged, whichever bucket");
eq(invitableConnections(connections, [member(1), member(9)]).map(c => c.name), ["Amy", "Kai", "Lee"],
  "invite: never someone in the group or invited to it; alphabetical");
eq(invitableConnections(new Map(), [member(1)]), [], "invite: nobody, with no connections");

// ─── Taking one back ─────────────────────────────────────────────────────────
const ME = UUID(50);
const mine = member(10, { accepted: false, invitedBy: ME });
const ownersInvite = member(11, { accepted: false, invitedBy: UUID(60) });
const joined = member(12);
eq([canTakeBackInvite(ME, "owner", mine), canTakeBackInvite(ME, "owner", ownersInvite)], [true, true],
  "take back: the owner, any invite");
eq([canTakeBackInvite(ME, "trainer", mine), canTakeBackInvite(ME, "trainer", ownersInvite)], [true, false],
  "take back: a trainer of the group, only one they sent");
eq(canTakeBackInvite(ME, "member", mine), false, "take back: never a member, even one they sent before they lost the role");
eq([canTakeBackInvite(ME, "owner", joined), canTakeBackInvite(ME, "trainer", { ...joined, invitedBy: ME })], [false, false],
  "take back: never someone who's joined (taking them out is the owner's Remove)");
eq([canTakeBackInvite(ME, "owner", member(13, { isOwner: true, accepted: false })), canTakeBackInvite(ME, "owner", { ...mine, id: ME })], [false, false],
  "take back: never the owner, never me");
eq(canTakeBackInvite(null, "trainer", mine), false, "take back: not before I'm known");
eq(canTakeBackInvite(ME, "trainer", { ...mine, invitedBy: undefined }), false,
  "take back: a copy saved before 0071 says nobody sent it, so a trainer isn't offered it");

// ─── Manage Group's Save ─────────────────────────────────────────────────────
const owner = member(20, { isOwner: true, role: "owner" });
const nowOnServer = [owner, member(21), member(22), member(23, { accepted: false, invitedBy: UUID(30) })];
eq(rosterAfter(nowOnServer, new Set([UUID(22)]), [UUID(24)]), [UUID(21), UUID(23), UUID(24)],
  "save: whoever's in it now, a trainer's invite since the page opened included, less those ticked off, plus those ticked on; never the owner");
eq(rosterAfter(nowOnServer, new Set(), [UUID(21), UUID(24), UUID(24)]), [UUID(21), UUID(22), UUID(23), UUID(24)],
  "save: someone added who's in already, or twice, once");
eq(rosterAfter(nowOnServer, new Set([UUID(24)]), [UUID(24)]), [UUID(21), UUID(22), UUID(23)],
  "save: ticked off wins over ticked on");

// ─── The invite card ─────────────────────────────────────────────────────────
const invite: GroupInvite = {
  groupId: "g", name: "Mornings", ownerId: UUID(20), ownerName: "Olly", ownerInitials: "OL", memberCount: 4, invitedAtISO: "2026-11-30T00:00:00Z",
};
eq(inviteFrom(invite), { id: UUID(20), name: "Olly", initials: "OL" }, "card: the owner's own invite, and a copy saved before 0071");
eq(inviteFrom({ ...invite, inviter: { id: UUID(21), name: "Tia", initials: "TI" } }).name, "Tia", "card: a trainer's names the trainer");

// ─── What's said ─────────────────────────────────────────────────────────────
eq([listNames(["Sam"]), listNames(["Sam", "Alex"]), listNames(["Sam", "Alex", "Jo"]), listNames(["Sam", "Alex", "Jo", "Kim"])],
  ["Sam", "Sam and Alex", "Sam, Alex and Jo", "Sam, Alex and 2 others"], "words: names as a sentence");
eq(inviteOutcome([zoe, amy], [zoe.id, amy.id], "Mornings"), null, "words: everyone invited, nothing to say");
eq(inviteOutcome([zoe, amy], [zoe.id], "Mornings"),
  { title: "Some invites didn't go", body: "Amy couldn't be invited to Mornings. Everyone else you picked was." },
  "words: someone skipped is named, without a reason (a block stays unsaid)");
eq(inviteOutcome([zoe], [], "Mornings"), { title: "Couldn't invite Zoe", body: "Zoe can't be invited to Mornings just now." },
  "words: the one picked, skipped");
eq(inviteOutcome([zoe, amy], [], "Mornings")?.title, "Couldn't invite them", "words: everyone picked, skipped");

const copy: string[] = [GROUP_FULL_FOR_TRAINER, GROUP_FULL_MESSAGE];
for (const invited of [[], [zoe.id], [zoe.id, amy.id]]) {
  const said = inviteOutcome([zoe, amy], invited, "Mornings");
  if (said) copy.push(said.title, said.body);
}
eq(copy.filter(s => s.includes("—")), [], "copy: no em dashes");

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
