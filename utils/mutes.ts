// utils/mutes.ts
//
// The people and groups an account has muted (user request, 2026-11-22;
// migration 0068): what a mute is, and the saved copy's shape. The pure part
// of utils/notificationMutes.ts, apart so scripts/verify-notification-prefs.ts
// runs it without the phone.

/** Muted people and groups, by id. */
export type Mutes = { people: ReadonlySet<string>; groups: ReadonlySet<string> };

/** One person or one group. */
export type MuteTarget = { person: string } | { group: string };

/** Nothing muted (or nothing known yet). One object, so a screen holding it
 *  doesn't re-render for another empty one. */
export const NO_MUTES: Mutes = { people: new Set(), groups: new Set() };

export function isMuted(mutes: Mutes, target: MuteTarget): boolean {
  return "person" in target ? mutes.people.has(target.person) : mutes.groups.has(target.group);
}

/** `mutes` with `target` muted or not: the same object when that changes
 *  nothing, so nothing holding it re-renders. */
export function withMute(mutes: Mutes, target: MuteTarget, muted: boolean): Mutes {
  if (isMuted(mutes, target) === muted) return mutes;
  const edit = (ids: ReadonlySet<string>, id: string) => {
    const next = new Set(ids);
    if (muted) next.add(id);
    else next.delete(id);
    return next;
  };
  return "person" in target
    ? { people: edit(mutes.people, target.person), groups: mutes.groups }
    : { people: mutes.people, groups: edit(mutes.groups, target.group) };
}

const sameIds = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every(id => b.has(id));

export function sameMutes(a: Mutes, b: Mutes): boolean {
  return sameIds(a.people, b.people) && sameIds(a.groups, b.groups);
}

/** The copy kept on the phone (NOTIFICATION_MUTES_KEY), stamped with whose. */
export type SavedMutes = { owner: string; people: string[]; groups: string[] };

export function savedMutes(owner: string, mutes: Mutes): SavedMutes {
  return { owner, people: [...mutes.people].sort(), groups: [...mutes.groups].sort() };
}

/** The saved copy, when it's `owner`'s and reads as one; null otherwise (never
 *  saved, another account's, or broken). */
export function mutesFromSaved(saved: unknown, owner: string): Mutes | null {
  if (!owner || !saved || typeof saved !== "object" || Array.isArray(saved)) return null;
  const s = saved as Partial<Record<keyof SavedMutes, unknown>>;
  if (s.owner !== owner) return null;
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : []);
  return { people: new Set(ids(s.people)), groups: new Set(ids(s.groups)) };
}
