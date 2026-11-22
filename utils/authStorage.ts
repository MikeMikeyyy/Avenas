// utils/authStorage.ts
//
// Where this phone keeps its sign-in: the Keychain (on Android, the Keystore),
// through expo-secure-store, never AsyncStorage, a plain file that goes into
// every phone backup (CLAUDE.md: secrets in expo-secure-store; the 2026-11-20
// audit). supabase-js reads and writes the session through this, and so do the
// launch's offline read and sign-out (lib/supabase.ts).
//
// - A sign-in saved before this came in is moved across the first time it's
//   read: written to the Keychain, read back, and only then taken out of
//   AsyncStorage, so nobody is signed out by the update.
// - The Keychain outlives the app on iOS: deleted and installed again, the app
//   would open signed in on an empty phone. A marker in AsyncStorage, which goes
//   with the app, says this install has run; with none, the Keychain's sign-in
//   is an old install's and is wiped first. (A phone signed in before the
//   update has nothing in the Keychain yet, so the wipe touches nothing.)
// - A session with an Apple or Google sign-in can pass the 2048 bytes a
//   Keychain entry is documented to hold, so it's kept in pieces, in one of two
//   slots: a new session is written whole into the slot not in use and then
//   named the current one in a single write, so a write cut short leaves the
//   last session whole rather than half of each.
// - If the Keychain can't be used (a build without the module, an error), it
//   falls back to AsyncStorage rather than signing anyone out.
//
// Pure: the stores come in, so scripts/verify-auth-storage.ts runs it.

export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** The most UTF-8 bytes in one Keychain entry, under the 2048 documented. */
export const PIECE_BYTES = 2000;

/** In AsyncStorage: this install has run, so a sign-in in the Keychain is its own. */
export const INSTALL_MARKER_KEY = "@avenas/auth_installed";

const SLOTS = ["a", "b"] as const;
type Slot = (typeof SLOTS)[number];

function utf8Bytes(codePoint: number): number {
  return codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;
}

/** `value` in pieces of at most `maxBytes` UTF-8 bytes, split between whole
 *  characters (half an emoji in each of two pieces wouldn't survive either). */
export function splitForKeychain(value: string, maxBytes = PIECE_BYTES): string[] {
  const pieces: string[] = [];
  let piece = "";
  let bytes = 0;
  for (const char of value) {
    const size = utf8Bytes(char.codePointAt(0)!);
    if (bytes + size > maxBytes && piece) {
      pieces.push(piece);
      piece = "";
      bytes = 0;
    }
    piece += char;
    bytes += size;
  }
  if (piece || pieces.length === 0) pieces.push(piece);
  return pieces;
}

// Keychain keys: letters, digits, ".", "-" and "_" only.
const slotKey = (key: string) => `${key}.slot`;
const pieceKey = (key: string, slot: Slot, i: number) => `${key}.${slot}${i}`;

/** The slot in use and how many pieces it has, or null for none. */
async function currentSlot(secure: KeyValueStore, key: string): Promise<{ slot: Slot; count: number } | null> {
  const raw = await secure.getItem(slotKey(key));
  if (!raw) return null;
  const slot = raw[0] as Slot;
  const count = Number(raw.slice(1));
  if (!SLOTS.includes(slot) || !Number.isInteger(count) || count < 1) return null;
  return { slot, count };
}

async function readSecure(secure: KeyValueStore, key: string): Promise<string | null> {
  const at = await currentSlot(secure, key);
  if (!at) return null;
  const pieces: string[] = [];
  for (let i = 0; i < at.count; i++) {
    const piece = await secure.getItem(pieceKey(key, at.slot, i));
    // A piece missing is a session that can't be put together: none.
    if (piece === null) return null;
    pieces.push(piece);
  }
  return pieces.join("");
}

async function removePieces(secure: KeyValueStore, key: string, slot: Slot, count: number): Promise<void> {
  for (let i = 0; i < count; i++) await secure.removeItem(pieceKey(key, slot, i));
}

async function writeSecure(secure: KeyValueStore, key: string, value: string): Promise<void> {
  const pieces = splitForKeychain(value);
  const was = await currentSlot(secure, key);
  const slot: Slot = was?.slot === "a" ? "b" : "a";
  try {
    for (let i = 0; i < pieces.length; i++) await secure.setItem(pieceKey(key, slot, i), pieces[i]);
    // The one write that makes it the session.
    await secure.setItem(slotKey(key), `${slot}${pieces.length}`);
  } catch (e) {
    // Cut short: the pieces written so far never became the session, so they
    // go rather than sit in the Keychain unread.
    try { await removePieces(secure, key, slot, pieces.length); } catch { /* never read */ }
    throw e;
  }
  if (was) {
    try {
      await removePieces(secure, key, was.slot, was.count);
    } catch {
      // Left over, never read: the slot points at the new pieces.
    }
  }
}

async function removeSecure(secure: KeyValueStore, key: string): Promise<void> {
  const at = await currentSlot(secure, key);
  await secure.removeItem(slotKey(key));
  if (at) await removePieces(secure, key, at.slot, at.count);
}

/**
 * The sign-in's storage. `secure` is the Keychain (null where it isn't there),
 * `plain` AsyncStorage, `keys` every key supabase-js keeps (wiped on a new
 * install).
 */
export function makeAuthStorage({ secure, plain, keys }: {
  secure: KeyValueStore | null;
  plain: KeyValueStore;
  keys: readonly string[];
}): KeyValueStore {
  if (!secure) return plain;

  // One at a time: supabase-js and the launch's own read can both ask at once,
  // and two moves or two writes interleaved would mix their pieces.
  let queue: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(job, job);
    queue = run.catch(() => {});
    return run;
  };

  // Once a launch: a new install's Keychain wiped, then the marker set. If
  // that fails, this launch stays on AsyncStorage: moving the sign-in to the
  // Keychain with no marker saved, the next launch would wipe it as an old
  // install's and sign the person out.
  let checked: Promise<boolean> | null = null;
  const keychainReady = () => (checked ??= (async () => {
    try {
      if (await plain.getItem(INSTALL_MARKER_KEY)) return true;
      for (const key of keys) await removeSecure(secure, key);
      await plain.setItem(INSTALL_MARKER_KEY, "1");
      return true;
    } catch {
      return false;
    }
  })());

  return {
    getItem: key => inTurn(async () => {
      if (!(await keychainReady())) return plain.getItem(key);
      let kept: string | null;
      try {
        kept = await readSecure(secure, key);
      } catch {
        return plain.getItem(key);
      }
      if (kept !== null) return kept;
      // Saved before the Keychain: moved across, AsyncStorage's copy taken out
      // only once the Keychain gives it back.
      const old = await plain.getItem(key);
      if (old === null) return null;
      try {
        await writeSecure(secure, key, old);
        if ((await readSecure(secure, key)) === old) await plain.removeItem(key);
      } catch {
        // Stays where it was, moved on a later read.
      }
      return old;
    }),

    setItem: (key, value) => inTurn(async () => {
      if (!(await keychainReady())) return plain.setItem(key, value);
      try {
        await writeSecure(secure, key, value);
      } catch {
        // Kept in AsyncStorage instead, and the Keychain's older session
        // taken out, so it's never read in place of this one.
        try { await removeSecure(secure, key); } catch { /* read past: AsyncStorage's is newer */ }
        await plain.setItem(key, value);
        return;
      }
      await plain.removeItem(key);
    }),

    removeItem: key => inTurn(async () => {
      try {
        await removeSecure(secure, key);
      } catch {
        // AsyncStorage's copy still goes.
      }
      await plain.removeItem(key);
    }),
  };
}
