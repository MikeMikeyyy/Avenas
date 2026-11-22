// Supabase client. Pure JS (works in Expo Go). Credentials come from .env via
// Expo's EXPO_PUBLIC_* convention; the anon key is public-by-design and gated
// server-side by Row Level Security.
//
// Auth sessions persist in the Keychain (utils/authStorage.ts; a sign-in from
// before it is moved across from AsyncStorage on its first read) and
// auto-refresh while the app is foregrounded (the AppState wiring below is the
// Supabase-recommended pattern for React Native). Who's signed in at launch is read straight from that
// storage (readSavedSession), never from getSession(), which waits on the
// server to renew an old token (utils/savedSession.ts).

import "react-native-url-polyfill/auto";
import { AppState } from "react-native";
import { requireOptionalNativeModule } from "expo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type Session } from "@supabase/supabase-js";
import { authStorageKey, endSession, sessionFromStorage } from "../utils/savedSession";
import { makeAuthStorage, type KeyValueStore } from "../utils/authStorage";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY. Add them to .env.",
  );
}

/** For the few requests supabase-js can't make well itself: a file streamed
 *  from disk to Storage (lib/exerciseMedia.ts), which its upload() would first
 *  read whole into JS memory. */
export const SUPABASE_URL: string = supabaseUrl;
export const SUPABASE_ANON_KEY: string = supabaseAnonKey;

/** Where supabase-js keeps this phone's sign-in: its own default, named so the
 *  launch can read it (readSavedSession). */
export const AUTH_STORAGE_KEY = authStorageKey(supabaseUrl);

/** The Keychain, or null in a build without expo-secure-store (asked first:
 *  a native module missing fails as the package loads, see lib/speech.ts).
 *  Readable once the phone has been unlocked since it started, so a launch
 *  from a notification on a locked phone still finds the sign-in; and on this
 *  phone only, never carried to another in a backup (a phone set up from one
 *  signs in once more). */
function keychain(): KeyValueStore | null {
  if (!requireOptionalNativeModule("ExpoSecureStore")) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- only once it's known to be there, see above
  const SecureStore = require("expo-secure-store") as typeof import("expo-secure-store");
  const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  return {
    getItem: key => SecureStore.getItemAsync(key, options),
    setItem: (key, value) => SecureStore.setItemAsync(key, value, options),
    removeItem: key => SecureStore.deleteItemAsync(key, options),
  };
}

/** Where the sign-in is kept (utils/authStorage.ts): every key supabase-js
 *  saves under, the session, PKCE's code verifier and the user. */
const authStorage = makeAuthStorage({
  secure: keychain(),
  plain: AsyncStorage,
  keys: [AUTH_STORAGE_KEY, `${AUTH_STORAGE_KEY}-code-verifier`, `${AUTH_STORAGE_KEY}-user`],
});

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: authStorage,
    storageKey: AUTH_STORAGE_KEY,
    autoRefreshToken: true,
    persistSession: true,
    // No URL-based session detection on native (OAuth returns via deep link,
    // which we handle explicitly in the auth flow).
    detectSessionInUrl: false,
    // PKCE is the secure flow for native OAuth: signInWithOAuth returns a code
    // we exchange for a session (see lib/auth.ts).
    flowType: "pkce",
  },
});

// Pause token refresh in the background, resume on foreground.
AppState.addEventListener("change", (state) => {
  if (state === "active") supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

/** The sign-in saved on this phone, read without the server: what the launch
 *  opens on, signal or not (utils/savedSession.ts). */
export async function readSavedSession(): Promise<Session | null> {
  try {
    return sessionFromStorage(await authStorage.getItem(AUTH_STORAGE_KEY));
  } catch {
    return null;
  }
}

// Sign-outs this phone has under way, so AuthContext can tell them from a
// sign-in the server ended (utils/savedSession.ts:signedOutElsewhere).
let ownSignOuts = 0;

/** True while this phone is signing itself out. */
export function isOwnSignOut(): boolean {
  return ownSignOuts > 0;
}

/** Every sign-out the app makes goes through here: Settings' Sign Out (via
 *  lib/auth.ts), Delete Account, a sign-in cancelled to protect the device's
 *  data. Works with no signal (utils/savedSession.ts:endSession). */
export async function signOutHere(): Promise<void> {
  ownSignOuts += 1;
  try {
    await endSession(supabase.auth, () => authStorage.removeItem(AUTH_STORAGE_KEY));
  } finally {
    ownSignOuts -= 1;
  }
}
