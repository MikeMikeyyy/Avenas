// utils/mediaFiles.ts
//
// A custom exercise's photo and video on this phone: what's saved for one, and
// where to find it (user report, 2026-11-25: every custom exercise's photo had
// turned into a blank grey box).
//
// Create Exercise copies a picked photo or video into the app's documents
// folder. It used to save the copy's full address, and that address has the
// app's container in it (file:///var/mobile/Containers/Data/Application/<id>/
// Documents/exercise_icon_<time>.jpg). iOS moves the app to a container with a
// new id whenever a new build is installed. The files go with it, so every
// address saved before pointed at a folder that no longer existed. So what's
// saved now is the file's NAME, and the file is looked up in this install's
// folder whenever it's shown, uploaded or deleted. A full address saved by an
// older build is read the same way, by the name at its end, so those photos
// came back without rewriting anything. A link (a photo carried with a program,
// uploaded by lib/exerciseMedia.ts) is used as it is.
//
// Pure: lib/mediaFiles.ts adds this install's folder.
// scripts/verify-custom-details.ts covers it.

/** A URL another phone can load, rather than a file on this one. */
export function isRemoteUri(uri: string | undefined): uri is string {
  return !!uri && /^https?:\/\//i.test(uri);
}

/** A saved file's name: what's saved now, or the end of a full address an
 *  older build saved. */
export function mediaFileName(saved: string): string {
  return saved.slice(saved.lastIndexOf("/") + 1);
}

/** What's saved for a photo or video: a file by its name, a link as it is. */
export function mediaToSave(uri: string): string {
  return isRemoteUri(uri) ? uri : mediaFileName(uri);
}

/**
 * Where a saved photo or video is: a file in `folder` (this install's documents
 * folder), a link as it is. With no folder (a platform without one), as saved.
 */
export function mediaUriIn(saved: string, folder: string | null | undefined): string {
  if (isRemoteUri(saved) || !folder) return saved;
  const name = mediaFileName(saved);
  if (!name) return saved;
  return `${folder.endsWith("/") ? folder : `${folder}/`}${name}`;
}

/**
 * The uploads this phone remembers (EXERCISE_MEDIA_UPLOADS_KEY), by file name,
 * keeping only those in `accountFolder` ("/exercise-media/<uid>/"), so a phone
 * that changed hands never sends another account's copy. An older build kept
 * them by full address; looked up by name, a photo uploaded then is still
 * found and never uploaded twice.
 */
export function uploadsByName(saved: unknown, accountFolder: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return out;
  for (const [file, url] of Object.entries(saved as Record<string, unknown>)) {
    if (typeof url === "string" && url.includes(accountFolder)) out[mediaFileName(file)] = url;
  }
  return out;
}
