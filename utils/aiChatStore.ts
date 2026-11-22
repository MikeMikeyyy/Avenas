// utils/aiChatStore.ts
//
// The AI's things kept per account on this phone: Insights' chats
// (AI_CHATS_BY_ACCOUNT_KEY), the Program Builder's (AI_BUILDER_CHATS_BY_ACCOUNT_KEY)
// and what the builder remembers about them (AI_BUILDER_PROFILE_BY_ACCOUNT_KEY,
// utils/aiProfile.ts). Read and kept here, the rules in utils/aiChat.ts and
// utils/aiProfile.ts. Never synced or backed up: deleting a chat, or
// forgetting what the builder remembers, deletes it everywhere it ever was
// (the server never had the words, only that a question was asked; 0060).

import { AI_BUILDER_CHATS_BY_ACCOUNT_KEY, AI_BUILDER_PROFILE_BY_ACCOUNT_KEY, AI_CHAT_BY_ACCOUNT_KEY, AI_CHATS_BY_ACCOUNT_KEY } from "../constants/ai";
import type { GeneratedProfile } from "../supabase/functions/ai/request";
import { chatFromOldThread, chatsFrom, handedOverChat, putChat, type AiChat } from "./aiChat";
import { mergeProfile, profileFrom, type BuilderProfile } from "./aiProfile";
import { getJSON, removeKey, setJSON } from "./storage";

type ByAccount = Record<string, unknown>;

const asMap = (v: unknown): ByAccount => (v && typeof v === "object" && !Array.isArray(v) ? (v as ByAccount) : {});

// Reads and writes of the maps run one at a time, each reading it fresh, so two
// quick saves can't write over each other or over another account's things.
let chain: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
}

/** This account's chats under `key` (Insights' by default), newest first.
 *  Insights' one conversation kept before chats were a list becomes the
 *  first of them, once. */
export function loadChats(owner: string, key: string = AI_CHATS_BY_ACCOUNT_KEY): Promise<AiChat[]> {
  return oneAtATime(async () => {
    const all = asMap(await getJSON<unknown>(key, {}));
    if (owner in all || key !== AI_CHATS_BY_ACCOUNT_KEY) return chatsFrom(all[owner]);

    const old = asMap(await getJSON<unknown>(AI_CHAT_BY_ACCOUNT_KEY, {}));
    const carried = chatFromOldThread(old[owner]);
    if (!carried) return [];
    const chats = [carried];
    await setJSON(AI_CHATS_BY_ACCOUNT_KEY, { ...all, [owner]: chats });
    const { [owner]: _gone, ...rest } = old;
    if (Object.keys(rest).length) await setJSON(AI_CHAT_BY_ACCOUNT_KEY, rest);
    else await removeKey(AI_CHAT_BY_ACCOUNT_KEY);
    return chats;
  });
}

/** Keeps this account's chats under `key` as they now are. Never rejects. */
export function saveChats(owner: string, chats: AiChat[], key: string = AI_CHATS_BY_ACCOUNT_KEY): void {
  void oneAtATime(async () => {
    const all = asMap(await getJSON<unknown>(key, {}));
    await setJSON(key, { ...all, [owner]: chats });
  }).catch(err => { if (__DEV__) console.warn("[avenas]", "setJSON", key, err); });
}

/**
 * The Program Builder chat a hand-over from Insights opens (user ask,
 * 2026-11-22): the one made from it before, while it's still there, else a new
 * one holding `text` (utils/aiChat.ts handedOverChat), added to this account's
 * builder chats. Its id.
 */
export function builderChatFor(owner: string, text: string, madeBefore?: string): Promise<string> {
  return oneAtATime(async () => {
    const all = asMap(await getJSON<unknown>(AI_BUILDER_CHATS_BY_ACCOUNT_KEY, {}));
    const chats = chatsFrom(all[owner]);
    if (madeBefore && chats.some(c => c.id === madeBefore)) return madeBefore;
    const chat = handedOverChat(text);
    await setJSON(AI_BUILDER_CHATS_BY_ACCOUNT_KEY, { ...all, [owner]: putChat(chats, chat) });
    return chat.id;
  });
}

/** What the Program Builder remembers about this account, if anything. */
export function loadBuilderProfile(owner: string): Promise<BuilderProfile | null> {
  return oneAtATime(async () => profileFrom(asMap(await getJSON<unknown>(AI_BUILDER_PROFILE_BY_ACCOUNT_KEY, {}))[owner]));
}

/** Keeps what a build brought back about this account over what was kept
 *  (utils/aiProfile.ts mergeProfile), and gives what's kept now. */
export function rememberProfile(owner: string, generated: Partial<GeneratedProfile> | null | undefined): Promise<BuilderProfile | null> {
  return oneAtATime(async () => {
    const all = asMap(await getJSON<unknown>(AI_BUILDER_PROFILE_BY_ACCOUNT_KEY, {}));
    const before = profileFrom(all[owner]);
    const kept = mergeProfile(before, generated);
    if (kept && kept !== before) await setJSON(AI_BUILDER_PROFILE_BY_ACCOUNT_KEY, { ...all, [owner]: kept });
    return kept;
  });
}

/** Forgets what the Program Builder remembers about this account. */
export function forgetBuilderProfile(owner: string): Promise<void> {
  return oneAtATime(async () => {
    const { [owner]: _gone, ...rest } = asMap(await getJSON<unknown>(AI_BUILDER_PROFILE_BY_ACCOUNT_KEY, {}));
    if (Object.keys(rest).length) await setJSON(AI_BUILDER_PROFILE_BY_ACCOUNT_KEY, rest);
    else await removeKey(AI_BUILDER_PROFILE_BY_ACCOUNT_KEY);
  });
}
