// utils/messageHides.ts
//
// The messages an account has taken out of its own chats (0072, 0078), as
// this phone keeps them: two lists, by what the thread does with each.
//
//   hidden        not shown at all, and no Undo: reported, or hidden before
//                 0078 (an older build's Delete for you included).
//   deletedForMe  shown in its place as "Message deleted for you", with Undo
//                 there whenever it's wanted back (user request, 2026-12-06,
//                 after Instagram's).
//
// The server's list (hidden_messages) says which each is, and it's the word
// for every message of a real conversation: a delete and its Undo go to the
// server first (utils/moderation.ts), so this phone never holds one the server
// hasn't got. A report may be made offline, though, and its hide goes up as
// the chats next load (`hidesToSend`). A mock contact's messages have no
// server: their ids are this phone's alone. Pure, no React.

/** What the server has for one message: hidden for good, deleted for the
 *  account (Undo there), or deleted and then undone (shown again). */
export type MessageHideKind = "hidden" | "deleted" | "undone";
export type ServerHide = { id: string; kind: MessageHideKind };
export type MessageHides = { hidden: string[]; deletedForMe: string[] };

/** This phone's hidden ids the server hasn't got as hidden: reports made
 *  offline, or before 0072, to send up (hide_messages). */
export function hidesToSend(localHidden: readonly string[], server: readonly ServerHide[], isCloud: (id: string) => boolean): string[] {
  const hiddenThere = new Set(server.filter(s => s.kind === "hidden").map(s => s.id));
  return localHidden.filter(id => isCloud(id) && !hiddenThere.has(id));
}

/**
 * The two lists as they now stand, from this phone's and the server's:
 *   - hidden: a mock contact's from this phone; a real conversation's that the
 *     server has hidden, or that were sent up just now and are `kept` (the
 *     server took them, or couldn't be asked, so they wait for the next time);
 *     one the server wouldn't take (a message since removed, a group left) is
 *     let go.
 *   - deletedForMe: a mock contact's from this phone; a real conversation's
 *     exactly as the server has them, so an Undo on another phone brings the
 *     message back here; never one that's hidden.
 */
export function mergeHides(
  local: MessageHides,
  server: readonly ServerHide[],
  kept: ReadonlySet<string>,
  isCloud: (id: string) => boolean,
): MessageHides {
  const kinds = new Map(server.map(s => [s.id, s.kind]));
  const hidden = [...new Set([
    ...local.hidden.filter(id => !isCloud(id) || kinds.get(id) === "hidden" || kept.has(id)),
    ...server.filter(s => s.kind === "hidden").map(s => s.id),
  ])];
  const hiddenSet = new Set(hidden);
  const deletedForMe = [...new Set([
    ...local.deletedForMe.filter(id => !isCloud(id)),
    ...server.filter(s => s.kind === "deleted").map(s => s.id),
  ])].filter(id => !hiddenSet.has(id));
  return { hidden, deletedForMe };
}

/** Whether a list changed, to write it back only when it did. */
export function listChanged(before: readonly string[], after: readonly string[]): boolean {
  return before.length !== after.length || after.some((id, i) => id !== before[i]);
}
