// lib/exerciseMedia.ts
//
// The RN side of a custom exercise travelling with a program
// (utils/customExerciseDetails.ts has the rules): uploading its photo and video
// so someone else's phone can open them, stamping a program on its way out,
// and the loaders the screens use to look a name up.
//
// A custom exercise's photo and video are files in its author's app folder
// (create-custom-exercise copies them there and saves their names; found again
// through lib/mediaFiles.ts), so a path to one means nothing on any other
// phone. They're uploaded to the public exercise-media bucket (migration 0038)
// at "<uid>/<file name>" the first time a program using them is sent, and only
// then: nobody's clips are uploaded just for being made. The file name carries
// its creation time, so a replaced photo is a new file and a new upload, and an
// unchanged one is never uploaded twice (EXERCISE_MEDIA_UPLOADS_KEY remembers
// what went up, by file name).
//
// Never throws: a send must not fail because a clip couldn't upload, so the
// program goes without that clip instead (and a server without 0038 simply
// sends no media).

import * as FileSystem from "expo-file-system/legacy";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from "./supabase";
import { getMyUid } from "./shares";
import { mediaUri } from "./mediaFiles";
import { getJSON, setJSON } from "../utils/storage";
import { liveCustoms } from "../utils/customExercises";
import {
  carriedExercises,
  customIdentity,
  exerciseIdentitiesIn,
  knownCustomExercises,
  stampCustomDetails,
  withRemoteMedia,
} from "../utils/customExerciseDetails";
import { isRemoteUri, mediaFileName, uploadsByName } from "../utils/mediaFiles";
import {
  CUSTOM_KEY,
  EXERCISE_MEDIA_UPLOADS_KEY,
  MAX_MEDIA_BYTES,
  type CarriedExercise,
  type CustomExercise,
} from "../constants/exercises";
import { PROGRAMS_KEY, type SavedProgram } from "../constants/programs";

const BUCKET = "exercise-media";

const warn = (op: string, err: unknown) => {
  if (__DEV__) console.warn("[avenas] exercise media", op, err);
};

/** The bucket only takes these (0038's allowed_mime_types). The picker saves
 *  .jpg and .mp4; the others cover files from older builds. */
function contentTypeOf(uri: string): string | null {
  switch (uri.split("?")[0].split(".").pop()?.toLowerCase()) {
    case "jpg":
    case "jpeg": return "image/jpeg";
    case "png": return "image/png";
    case "mp4": return "video/mp4";
    case "mov": return "video/quicktime";
    default: return null;
  }
}

/**
 * Stream one saved file (its name, or a full address an older build saved) to
 * "<uid>/<file name>" and return its public URL, or null when there's nothing
 * to upload (the file isn't on this phone, e.g. after a restore onto a new
 * one, or it isn't a type the bucket takes).
 *
 * FileSystem.uploadAsync rather than supabase-js's upload(), which would read
 * the whole clip into JS memory first. x-upsert makes a retry after a lost
 * response harmless: same file, same path.
 */
async function uploadFile(uid: string, saved: string): Promise<string | null> {
  const name = mediaFileName(saved);
  const type = contentTypeOf(name);
  if (!type || !name) return null;
  // Where it is in this install's folder, wherever it was when it was saved.
  const localUri = mediaUri(saved);
  const info = await FileSystem.getInfoAsync(localUri);
  if (!info.exists) return null;
  // A clip saved before the pick-time limit can be over it. The bucket would
  // refuse it anyway, but only after the whole file had been sent.
  if (info.size > MAX_MEDIA_BYTES) return null;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const path = `${uid}/${name}`;
  const res = await FileSystem.uploadAsync(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, localUri, {
    httpMethod: "POST",
    // A foreground session, never the default background one (user report,
    // 2026-12-03, build 68 on iOS 27: Send on a photo, or on a program with a
    // custom exercise's photo, closed the app). expo-file-system's legacy
    // module makes its background session lazily on its own queue, and making
    // it calls a main-actor API (ExpoAppDelegateSubscriberRepository), which
    // the Swift runtime stops the app for. Nothing here outlives the app
    // being open anyway: a send waits on it.
    sessionType: FileSystem.FileSystemSessionType.FOREGROUND,
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: SUPABASE_ANON_KEY,
      "Content-Type": type,
      "x-upsert": "true",
      // Each name is one file forever (see above), so it can be cached as long as a phone likes.
      "cache-control": "max-age=31536000",
    },
  });
  if (res.status < 200 || res.status >= 300) throw new Error(`${res.status} ${res.body}`);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/**
 * Upload whatever these exercises' photos and videos still need, and return
 * the whole file name → public URL map (what withRemoteMedia takes). A cached
 * URL counts only if it's in this account's folder, so a device that changed
 * hands never sends another account's copy (uploadsByName).
 */
export async function uploadExerciseMedia(exercises: CustomExercise[]): Promise<Record<string, string>> {
  const remembered = await getJSON<unknown>(EXERCISE_MEDIA_UPLOADS_KEY, {});
  const uid = await getMyUid();
  if (!uid) return {};
  const out = uploadsByName(remembered, `/${BUCKET}/${uid}/`);
  // By file name, each saved as it was: a full address and a name for one
  // file upload it once.
  const pending = new Map<string, string>();
  for (const c of exercises) {
    for (const saved of [c.imageUri, c.videoUri]) {
      if (saved && !isRemoteUri(saved) && !out[mediaFileName(saved)]) pending.set(mediaFileName(saved), saved);
    }
  }
  let added = false;
  for (const [name, saved] of pending) {
    try {
      const url = await uploadFile(uid, saved);
      if (url) { out[name] = url; added = true; }
    } catch (e) {
      warn("upload", e);
    }
  }
  if (added) await setJSON(EXERCISE_MEDIA_UPLOADS_KEY, out);
  return out;
}

/**
 * A program on its way to someone else, with every custom exercise in it
 * carrying its details: the sender's own (current version, media uploaded
 * first, marked as theirs), and anything else their programs carry. Every
 * snapshot that leaves this phone goes through here (utils/trainerStore.ts),
 * beside withSenderUnits. Returns the snapshot unchanged if anything fails.
 */
export async function detailsForSend(snapshot: SavedProgram): Promise<SavedProgram> {
  try {
    const [own, programs, uid] = await Promise.all([
      getJSON<CustomExercise[]>(CUSTOM_KEY, []),
      getJSON<SavedProgram[]>(PROGRAMS_KEY, []),
      getMyUid(),
    ]);
    // Your live exercises this program uses, by identity: a deleted one has no
    // media left to upload, and a new one given its name is another exercise.
    const ownList = liveCustoms(Array.isArray(own) ? own : []);
    const used = exerciseIdentitiesIn(snapshot.workouts);
    const ownUsed = ownList.filter(c => used.has(customIdentity(c)));
    const uploads = await uploadExerciseMedia(ownUsed);
    const workouts = stampCustomDetails(snapshot.workouts ?? {}, {
      own: ownUsed.map(c => withRemoteMedia(c, uploads)),
      stampOwn: true,
      carried: carriedExercises(Array.isArray(programs) ? programs : []),
      by: uid ?? undefined,
    });
    return workouts === snapshot.workouts ? snapshot : { ...snapshot, workouts };
  } catch (e) {
    warn("detailsForSend", e);
    return snapshot;
  }
}

/** What your programs carry, and who you are: the picker's "From your
 *  trainer" is built from these (utils/customExerciseDetails.ts sharedExercises). */
export async function loadCarriedExercises(): Promise<{ carried: CarriedExercise[]; me: string | null }> {
  const [programs, me] = await Promise.all([
    getJSON<SavedProgram[]>(PROGRAMS_KEY, []),
    getMyUid().catch(() => null),
  ]);
  return { carried: carriedExercises(Array.isArray(programs) ? programs : []), me };
}

/** Every custom exercise a name can be looked up in on this phone: yours,
 *  then what your programs carry. See knownCustomExercises. */
export async function loadKnownCustomExercises(): Promise<CustomExercise[]> {
  const [own, programs] = await Promise.all([
    getJSON<CustomExercise[]>(CUSTOM_KEY, []),
    getJSON<SavedProgram[]>(PROGRAMS_KEY, []),
  ]);
  return knownCustomExercises(
    Array.isArray(own) ? own : [],
    carriedExercises(Array.isArray(programs) ? programs : []),
  );
}

/**
 * Remove everything this account uploaded, for account deletion: the auth
 * cascade never reaches Storage, and the files would otherwise stay reachable
 * by their links. Programs already sent lose their media with it, which is
 * what deleting an account means. Best effort, never throws.
 */
export async function deleteMyExerciseMedia(uid: string): Promise<void> {
  try {
    const bucket = supabase.storage.from(BUCKET);
    // Bounded, and stops on a page that removed nothing: a refused remove
    // comes back as an empty success, which would otherwise list the same
    // page forever.
    for (let page = 0; page < 50; page++) {
      const { data, error } = await bucket.list(uid, { limit: 100 });
      if (error) throw error;
      if (!data || data.length === 0) return;
      const { data: removed, error: removeError } = await bucket.remove(data.map(f => `${uid}/${f.name}`));
      if (removeError) throw removeError;
      if (!removed || removed.length === 0 || data.length < 100) return;
    }
  } catch (e) {
    warn("delete", e);
  }
}
