// scripts/verify-auth-storage.ts
//
// The sign-in kept in the Keychain (utils/authStorage.ts): a sign-in saved in
// AsyncStorage before the update moves across without anyone being signed out,
// a reinstall's leftover Keychain sign-in is wiped, a session too big for one
// Keychain entry is kept in pieces and a write cut short leaves the last one
// whole, and a Keychain that fails falls back to AsyncStorage. Then the real
// supabase-js, renewing an old sign-in through it.
//
// Run: npx tsx scripts/verify-auth-storage.ts

import { createClient } from "@supabase/supabase-js";
import {
  INSTALL_MARKER_KEY, PIECE_BYTES, makeAuthStorage, splitForKeychain, type KeyValueStore,
} from "../utils/authStorage";
import { authStorageKey, endSession, sessionFromStorage } from "../utils/savedSession";

declare const process: { exitCode?: number };

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, what: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed++; return; }
  failed++;
  console.error(`✗ ${what}\n    expected ${b}\n    actual   ${a}`);
}

/** A store in memory; `fail` makes the named operations throw. */
function memory(fail: { get?: boolean; set?: boolean | ((key: string) => boolean); remove?: boolean } = {}) {
  const map = new Map<string, string>();
  const store: KeyValueStore & { map: Map<string, string>; fail: typeof fail } = {
    map,
    fail,
    getItem: async key => {
      if (store.fail.get) throw new Error("locked");
      return map.get(key) ?? null;
    },
    setItem: async (key, value) => {
      const f = store.fail.set;
      if (f === true || (typeof f === "function" && f(key))) throw new Error("write failed");
      map.set(key, value);
    },
    removeItem: async key => {
      if (store.fail.remove) throw new Error("remove failed");
      map.delete(key);
    },
  };
  return store;
}

const KEY = authStorageKey("https://abcdefghijklmnop.supabase.co");
const KEYS = [KEY, `${KEY}-code-verifier`, `${KEY}-user`];
const utf8 = (s: string) => new TextEncoder().encode(s).length;
const signIn = (refresh: string, extra = "") => JSON.stringify({
  access_token: `access-for-${refresh}`, refresh_token: refresh, expires_in: 3600,
  expires_at: Math.round(Date.now() / 1000) + 3600, token_type: "bearer",
  user: { id: "user-1", aud: "authenticated", app_metadata: {}, user_metadata: { name: extra }, created_at: "2026-01-01T00:00:00Z" },
});
const open = (secure: KeyValueStore | null, plain: KeyValueStore) => makeAuthStorage({ secure, plain, keys: KEYS });

async function main() {
  // ─── Pieces ──────────────────────────────────────────────────────────────
  {
    const long = "é💪a".repeat(900); // 2- and 4-byte characters, 6300 bytes
    const pieces = splitForKeychain(long);
    eq(pieces.join(""), long, "the pieces put back together are the value");
    eq(pieces.every(p => utf8(p) <= PIECE_BYTES), true, "no piece over the Keychain's size");
    eq(pieces.every(p => !/[\uD800-\uDBFF]$/.test(p)), true, "an emoji never split between two pieces");
    eq(splitForKeychain(""), [""], "an empty value is one empty piece");
    eq(splitForKeychain("abc", 2), ["ab", "c"], "split at the limit");
  }

  // ─── A sign-in from before the update moves across ───────────────────────
  const secure = memory();
  const plain = memory();
  const before = signIn("refresh-1");
  plain.map.set(KEY, before);
  {
    const auth = open(secure, plain);
    eq(await auth.getItem(KEY), before, "the first read after the update finds the old sign-in");
    eq(plain.map.has(KEY), false, "and takes it out of AsyncStorage");
    eq(plain.map.get(INSTALL_MARKER_KEY), "1", "this install is marked as run");
    eq(sessionFromStorage(await auth.getItem(KEY))?.user.id, "user-1", "read again, it comes from the Keychain");
  }
  {
    const auth = open(secure, plain);
    eq(await auth.getItem(KEY), before, "the next launch reads it from the Keychain, not wiped");
  }

  // ─── A big session, in pieces, replaced whole ────────────────────────────
  {
    const auth = open(secure, plain);
    const big = signIn("refresh-2", "Zoë 💪 ".repeat(700));
    await auth.setItem(KEY, big);
    eq(await auth.getItem(KEY), big, "a session of several KB reads back whole");
    const pieces = [...secure.map.keys()].filter(k => k.startsWith(`${KEY}.`) && k !== `${KEY}.slot`);
    eq(pieces.length > 1, true, "kept in more than one Keychain entry");
    const small = signIn("refresh-3");
    await auth.setItem(KEY, small);
    eq(await auth.getItem(KEY), small, "a smaller session after it reads back");
    eq([...secure.map.keys()].filter(k => k.startsWith(`${KEY}.`)).length, 2, "the big one's pieces are gone (the slot and one piece left)");
  }
  {
    // A write cut short: the new pieces written, the switch to them never made.
    const auth = open(secure, plain);
    secure.fail.set = key => key === `${KEY}.slot`;
    await auth.setItem(KEY, signIn("refresh-4"));
    secure.fail.set = undefined;
    eq(sessionFromStorage(await auth.getItem(KEY))?.refresh_token, "refresh-4", "a Keychain write that fails lands in AsyncStorage instead");
    eq(plain.map.has(KEY), false, "and moves back to the Keychain on the next read");
    eq(sessionFromStorage(await open(secure, plain).getItem(KEY))?.refresh_token, "refresh-4", "never the older session in its place");
  }

  // ─── Sign-out ────────────────────────────────────────────────────────────
  {
    const auth = open(secure, plain);
    await auth.removeItem(KEY);
    eq(await auth.getItem(KEY), null, "signed out: nothing saved");
    eq([...secure.map.keys()].filter(k => k.startsWith(`${KEY}.`)), [], "nothing of it left in the Keychain");
  }

  // ─── A reinstall ─────────────────────────────────────────────────────────
  {
    const keychain = memory();
    const first = open(keychain, memory());
    await first.getItem(KEY);
    await first.setItem(KEY, signIn("refresh-5"));
    await first.setItem(`${KEY}-code-verifier`, "verifier");
    // Deleted and installed again: AsyncStorage empty, the Keychain kept.
    const auth = open(keychain, memory());
    eq(await auth.getItem(KEY), null, "a reinstall opens signed out, not on the old install's sign-in");
    eq(await auth.getItem(`${KEY}-code-verifier`), null, "its other keys wiped too");
    eq(keychain.map.size, 0, "the Keychain left empty");
  }

  // ─── The Keychain failing ────────────────────────────────────────────────
  {
    const p = memory();
    const auth = open(null, p);
    await auth.setItem(KEY, signIn("refresh-6"));
    eq(p.map.has(KEY), true, "no Keychain module: AsyncStorage, as before");
  }
  {
    const p = memory();
    p.map.set(KEY, signIn("refresh-7"));
    const auth = open(memory({ get: true }), p);
    eq(sessionFromStorage(await auth.getItem(KEY))?.refresh_token, "refresh-7", "a Keychain that can't be read: still signed in from AsyncStorage");
    eq(p.map.has(KEY), true, "and AsyncStorage's copy kept");
  }
  {
    const p = memory({ set: key => key === INSTALL_MARKER_KEY });
    p.map.set(KEY, signIn("refresh-8"));
    const s = memory();
    const auth = open(s, p);
    eq(sessionFromStorage(await auth.getItem(KEY))?.refresh_token, "refresh-8", "the marker can't be saved: still signed in");
    eq([p.map.has(KEY), s.map.size], [true, 0], "and nothing moved, so the next launch can't wipe it as a reinstall's");
  }
  {
    // supabase-js and the launch's own read asking at once.
    const s = memory();
    const p = memory();
    p.map.set(KEY, signIn("refresh-9"));
    const auth = open(s, p);
    const [a, b] = await Promise.all([auth.getItem(KEY), auth.getItem(KEY)]);
    eq([sessionFromStorage(a)?.refresh_token, sessionFromStorage(b)?.refresh_token], ["refresh-9", "refresh-9"], "two reads at once both find it");
    eq(sessionFromStorage(await open(s, memory()).getItem(KEY)), null, "(a fresh install still wipes it: the marker is AsyncStorage's)");
  }

  // ─── The real supabase-js, renewing through it ───────────────────────────
  {
    const s = memory();
    const p = memory();
    // Saved before the update, its token an hour past.
    p.map.set(KEY, JSON.stringify({ ...JSON.parse(signIn("refresh-old")), expires_at: Math.round(Date.now() / 1000) - 3600 }));
    const fakeFetch = (async (input: unknown) => {
      const url = String(input);
      if (url.includes("grant_type=refresh_token")) {
        return new Response(JSON.stringify(JSON.parse(signIn("refresh-new"))), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const client = createClient("https://abcdefghijklmnop.supabase.co", "anon", {
      auth: { storage: open(s, p), storageKey: KEY, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false },
      global: { fetch: fakeFetch },
    });
    const { data } = await client.auth.getSession();
    eq(data.session?.refresh_token, "refresh-new", "supabase-js finds the old sign-in through it and renews it");
    eq(p.map.has(KEY), false, "AsyncStorage no longer holds it");
    eq(sessionFromStorage(await open(s, p).getItem(KEY))?.refresh_token, "refresh-new", "the renewed session is the Keychain's");
  }
  {
    // Signing out with no signal, the way signOutHere does (utils/savedSession.ts
    // endSession): supabase-js can't reach the server and keeps the session,
    // so the saved copy is removed through this, then the local sign-out.
    const s = memory();
    const p = memory();
    p.map.set(KEY, signIn("refresh-out"));
    const noSignal = (async () => { throw new TypeError("Network request failed"); }) as unknown as typeof fetch;
    const auth = open(s, p);
    const client = createClient("https://abcdefghijklmnop.supabase.co", "anon", {
      auth: { storage: auth, storageKey: KEY, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false },
      global: { fetch: noSignal },
    });
    eq((await client.auth.getSession()).data.session?.refresh_token, "refresh-out", "signed in, moved to the Keychain, with no signal");
    // supabase-js prints the failed request it carries on past: kept out of the run's output.
    const realError = console.error;
    console.error = () => {};
    try {
      await endSession(client.auth, () => auth.removeItem(KEY));
    } finally {
      console.error = realError;
    }
    eq((await client.auth.getSession()).data.session, null, "signing out with no signal signs this phone out");
    eq([[...s.map.keys()].filter(k => k.startsWith(KEY)), p.map.has(KEY)], [[], false], "...and leaves nothing of it in either store");
    eq(sessionFromStorage(await open(s, p).getItem(KEY)), null, "...so the next launch opens signed out");
  }

  console.log(`${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

void main();
