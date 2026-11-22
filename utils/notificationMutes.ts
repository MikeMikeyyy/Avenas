// utils/notificationMutes.ts
//
// The people and groups this account has muted, as the phone knows it (user
// request, 2026-11-22; migration 0068). The server's notification_mutes is the
// truth: the push triggers read it, so a mute holds on every phone on the
// account. This keeps the last copy, stamped with whose it is
// (NOTIFICATION_MUTES_KEY), so a muted person's or group's page shows its bell
// at once and offline. Screens follow it with hooks/useNotificationMutes.ts,
// which reads the server again as one is focused (no more than once a
// FRESH_MS).
//
// A mute shows at once and is put back if the server refuses; the refusal is
// thrown for the screen to say (server actions fail honestly). A read of the
// server begun before a mute changed is set aside, so it can't undo it.

import { NOTIFICATION_MUTES_KEY } from "../constants/notifications";
import { fetchMyMutes, saveMute } from "../lib/notificationMutes";
import { mutesFromSaved, NO_MUTES, sameMutes, savedMutes, withMute, type Mutes, type MuteTarget } from "./mutes";
import { getJSON, setJSON } from "./storage";

/** This launch's copy, and when the server last confirmed it (0: only off the
 *  device so far). */
let held: { owner: string; mutes: Mutes; readAt: number } | null = null;
const listeners = new Set<() => void>();
/** A read of the server under way, so screens focused together ask once. */
let reading: Promise<void> | null = null;
/** Mutes changed this launch: a read begun before one is from before it. */
let changes = 0;

/** How long a read stands before a focused screen asks again. */
const FRESH_MS = 30_000;

export function subscribeMutes(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** What `owner` has muted, as far as this launch knows (nothing, until known). */
export function peekMutes(owner: string): Mutes {
  return held && held.owner === owner ? held.mutes : NO_MUTES;
}

/** Hold `mutes` for `owner`, keeping the copy on the phone; a change re-renders
 *  whoever follows it. */
function hold(owner: string, mutes: Mutes, readAt: number): void {
  const before = held && held.owner === owner ? held.mutes : null;
  const same = !!before && sameMutes(before, mutes);
  held = { owner, mutes: same && before ? before : mutes, readAt };
  if (same) return;
  void setJSON(NOTIFICATION_MUTES_KEY, savedMutes(owner, mutes));
  notify();
}

/** The copy off the device, once a launch (a read already held is newer). */
export async function hydrateMutes(owner: string): Promise<void> {
  if (!owner || held?.owner === owner) return;
  const saved = mutesFromSaved(await getJSON<unknown>(NOTIFICATION_MUTES_KEY, null), owner);
  if (!saved || held?.owner === owner) return;
  hold(owner, saved, 0);
}

/** Read what the server has for `owner`, unless a read stands (FRESH_MS) and
 *  it isn't `force`d. A failed read keeps what's held. Never rejects. */
export function refreshMutes(owner: string, force = false): Promise<void> {
  if (!owner) return Promise.resolve();
  if (!force && held?.owner === owner && held.readAt > 0 && Date.now() - held.readAt < FRESH_MS) return Promise.resolve();
  if (reading) return reading;
  const begunAt = changes;
  reading = (async () => {
    try {
      const server = await fetchMyMutes();
      // A mute changed while it read: what it read is from before.
      if (!server || server.owner !== owner || changes !== begunAt) return;
      hold(owner, { people: new Set(server.people), groups: new Set(server.groups) }, Date.now());
    } catch (err) {
      if (__DEV__) console.warn("[avenas]", "refresh mutes", err);
    } finally {
      reading = null;
    }
  })();
  return reading;
}

/**
 * Mute or unmute one person or group for `owner`. Shown at once; if the
 * server refuses (offline, or a call it won't take), it's put back and the
 * error thrown.
 */
export async function setMuted(owner: string, target: MuteTarget, muted: boolean): Promise<void> {
  const readAt = held?.owner === owner ? held.readAt : 0;
  changes += 1;
  hold(owner, withMute(peekMutes(owner), target, muted), readAt);
  try {
    await saveMute(target, muted);
  } catch (err) {
    // Only this one put back: another changed meanwhile stays.
    changes += 1;
    hold(owner, withMute(peekMutes(owner), target, !muted), held?.owner === owner ? held.readAt : 0);
    throw err;
  }
}
