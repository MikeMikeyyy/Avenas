// utils/readMarkStore.ts
//
// This phone's read marks (utils/readMarks.ts has the rules): kept in memory
// for the pages that draw badges, which re-render the moment one moves
// (hooks/useReadMarks.ts), and on the device under CHAT_SEEN_KEY, by account,
// so a count saved before a read still clears after a relaunch.
//
// Written only by reading a chat (utils/chatStore.ts markThreadRead,
// utils/groupStore.ts markGroupThreadRead) and by a group's pages showing the
// programs sent to me there (hooks/useOffersSeen.ts). Device-only, never
// backed up: the server's read stamps are the account's record; these only
// stand in for one the server hasn't taken yet and clear what a page kept from
// before it. A program's has no record on the server: seen here is all it is.

import { getJSON, removeKey, setJSON } from "./storage";
import { withMarks, type ReadMarks } from "./readMarks";
import { CHAT_SEEN_KEY } from "../constants/chat";

type Saved = Record<string, ReadMarks>;

const NONE: ReadMarks = {};

/** This launch's copy, once read off the device. */
let saved: Saved | null = null;
let reading: Promise<Saved> | null = null;
/** Writes in order, each after the last (read → write on one key). */
let writing: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach(l => l());

/** Read the marks off the device, once a launch. */
export async function hydrateReadMarks(): Promise<void> {
  if (saved) return;
  reading ??= getJSON<Saved>(CHAT_SEEN_KEY, {}).then(s => {
    // A mark made while this read was on its way wins over the device's.
    const read = s && typeof s === "object" ? s : {};
    saved = saved ? { ...read, ...saved } : read;
    return saved;
  });
  await reading;
  notify();
}

/** This account's marks as they stand ({} before the device's are read). The
 *  same object until one moves, for useSyncExternalStore. */
export function peekReadMarks(owner: string): ReadMarks {
  return saved?.[owner] ?? NONE;
}

/** This account's marks, the device's read first. */
export async function loadReadMarks(owner: string): Promise<ReadMarks> {
  await hydrateReadMarks();
  return peekReadMarks(owner);
}

/** Its listener runs whenever a mark moves (or the device's are read). */
export function subscribeReadMarks(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * `owner` has seen the conversation `key` (personMark / groupMark) up to
 * `iso`, the newest message on screen. Every page drawing a badge hears it at
 * once; the device copy follows. A mark only ever moves forward.
 */
export async function noteSeen(owner: string, key: string, iso: string | undefined): Promise<void> {
  if (!iso) return;
  await noteAllSeen(owner, { [key]: iso });
}

/** `owner` has seen each of `seen` (key → time) at once, in one write: the
 *  programs a group's page shows (offerMark). Each moves only forward. */
export async function noteAllSeen(owner: string, seen: ReadMarks): Promise<void> {
  await hydrateReadMarks();
  const all = saved ?? {};
  const next = withMarks(all[owner] ?? NONE, seen);
  if (!next) return;
  saved = { ...all, [owner]: next };
  notify();
  const toWrite = saved;
  writing = writing.then(() => setJSON(CHAT_SEEN_KEY, toWrite));
  await writing;
}

/** Forget every mark: the account is deleted or switched (clearChatData). */
export async function clearReadMarks(): Promise<void> {
  saved = {};
  notify();
  writing = writing.then(() => removeKey(CHAT_SEEN_KEY));
  await writing;
}
