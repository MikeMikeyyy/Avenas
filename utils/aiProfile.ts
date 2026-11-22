// utils/aiProfile.ts
//
// What the Program Builder remembers about someone (user ask, 2026-11-22: it
// kept asking how long they'd been lifting, about injuries and what they like
// at every build; "they should be one offs"): how long they've lifted, where
// they train, injuries, what they like and avoid, their preferences and the
// last program's schedule.
//
// Each build brings it back beside the program (supabase/functions/ai/
// request.ts GeneratedProfile, prompt version 2), told to carry on whatever
// still holds of what was kept; mergeProfile keeps an old answer the build
// left empty all the same. It's kept per account on this phone
// (utils/aiChatStore.ts, never synced or backed up, like the chats), sent to
// the builder in its training summary (utils/aiContext.ts), whose prompt says
// never to ask it again, and shown when a new builder chat opens, to forget.
//
// Pure, so scripts/verify-ai.ts runs it.

import { PROFILE_FIELDS, type GeneratedProfile } from "../supabase/functions/ai/request";

export { PROFILE_FIELDS };

export type ProfileField = (typeof PROFILE_FIELDS)[number];

export type BuilderProfile = GeneratedProfile & {
  /** When a build last brought it up to date ("" when that can't be read). */
  updatedAtISO: string;
};

/** Longest one answer is kept. */
const FIELD_MAX = 200;

/** One answer, tidied: on one line, an em dash a comma, kept short. */
const answer = (v: unknown): string =>
  typeof v === "string" ? v.replace(/\s*—\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, FIELD_MAX) : "";

const blank = (p: GeneratedProfile) => PROFILE_FIELDS.every(f => !p[f]);

/**
 * What's kept once a build brings `generated` back: each answer it gives in
 * place of the one before, an answer it leaves empty keeping the one before
 * (it's told to carry them on; this holds if it didn't). A build that brought
 * nothing (an older function) changes nothing. Null when there's nothing to
 * keep.
 */
export function mergeProfile(
  previous: BuilderProfile | null,
  generated: Partial<GeneratedProfile> | null | undefined,
  now: Date = new Date(),
): BuilderProfile | null {
  const fresh = {} as GeneratedProfile;
  for (const f of PROFILE_FIELDS) fresh[f] = answer(generated?.[f]);
  if (blank(fresh)) return previous;
  const merged = {} as GeneratedProfile;
  for (const f of PROFILE_FIELDS) merged[f] = fresh[f] || previous?.[f] || "";
  return { ...merged, updatedAtISO: now.toISOString() };
}

/** What's stored for an account, if it reads as a profile with anything in it. */
export function profileFrom(stored: unknown): BuilderProfile | null {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return null;
  const s = stored as Record<string, unknown>;
  const kept = {} as GeneratedProfile;
  for (const f of PROFILE_FIELDS) kept[f] = answer(s[f]);
  if (blank(kept)) return null;
  const at = typeof s.updatedAtISO === "string" && !Number.isNaN(Date.parse(s.updatedAtISO)) ? s.updatedAtISO : "";
  return { ...kept, updatedAtISO: at };
}

/** How each answer reads to the person, when a new builder chat opens. */
const SHOWN_AS: Record<ProfileField, string> = {
  experience: "Experience",
  equipment: "Where you train",
  injuries: "Injuries",
  likes: "Likes",
  avoids: "To avoid",
  preferences: "Preferences",
  schedule: "Last program",
};

/** The answers kept, as the person is shown them: "Where you train: a full gym". */
export function rememberedLines(profile: BuilderProfile): string[] {
  return PROFILE_FIELDS.filter(f => profile[f]).map(f => `${SHOWN_AS[f]}: ${profile[f]}`);
}
