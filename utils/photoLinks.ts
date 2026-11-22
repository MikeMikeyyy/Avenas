// utils/photoLinks.ts
//
// Where a person's or a group's photo may load from (security audit,
// 2026-11-20). The link comes from another account's profile or group row,
// and an account can put any address there through the API. Every phone that
// showed it would fetch it from that server, which then learns each viewer's
// address and when they looked, and can change the picture after a report has
// captured it. So a photo shows only from this project's own public storage,
// where the app uploads every one (lib/cloud.ts uploadAvatar, lib/groups.ts
// uploadGroupAvatar), or from this phone (one just picked). Anything else
// shows the initials or the icon (components/Avatar.tsx, GroupAvatar.tsx).

/** True for a photo the app may load. `projectUrl` is the Supabase project's
 *  URL (lib/supabase.ts SUPABASE_URL). */
export function isShowablePhoto(uri: string | null | undefined, projectUrl: string): uri is string {
  if (!uri) return false;
  if (uri.startsWith("file://")) return true;
  return uri.startsWith(`${projectUrl.replace(/\/+$/, "")}/storage/v1/object/public/`);
}
