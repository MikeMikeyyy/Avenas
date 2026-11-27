// A custom exercise that travels with a program.
//
// A program exercise is just a name and its sets, and a custom exercise's
// muscles, steps, photo and video live in its AUTHOR's list (CUSTOM_KEY). So a
// trainer's "Landmine Twist" reached a client as a bare name: the exercise
// screen showed the dumbbell tile with nothing under it, and the Progress radar
// couldn't place it in any muscle group. Copying it into the client's list
// would have fixed that at the cost of one of their MAX_CUSTOM slots.
//
// Instead the details ride on the exercise itself (`Exercise.customDetails`, a
// `CarriedExercise`), inside the workouts jsonb every copy of a program already
// carries: sends, reviews, accepts, the backup and a trainer's read of a
// client's training. The rules:
//
//   * STAMPED on send (lib/exerciseMedia.ts detailsForSend: the sender's own
//     custom exercises, media uploaded first) and on builder save (only what
//     other programs carry, so a trainer's exercise picked into your own
//     program keeps its details after that program is gone).
//   * READ by name, your own list first: `knownCustomExercises` is what every
//     name → details lookup uses (exercise screen, radar, builder, summary).
//   * OFFERED in the picker as "From your trainer" (`sharedExercises`), which
//     leaves out your own names, the catalogue's, and anything you authored.
//
// Everything here goes by an exercise's IDENTITY (utils/exerciseNames.ts
// exerciseIdentity): a custom exercise with an id by its id, anything else by
// its name. So a deleted exercise, kept hidden for its old sessions, and a new
// one later given its name are two entries, never merged into one
// (utils/customExercises.ts).
//
// Pure: no storage, no network. scripts/verify-custom-details.ts covers it.

import { exerciseByName } from "./exerciseLookup";
import { exerciseIdentity, type ExerciseRef } from "./exerciseNames";
import { customFor, liveCustoms } from "./customExercises";
import { isRemoteUri, mediaFileName } from "./mediaFiles";
import type { CarriedExercise, CustomExercise } from "../constants/exercises";
import type { Exercise, SavedProgram, WorkoutMap } from "../constants/programs";

/** A custom exercise's identity: its id when it has one, else its name. */
export function customIdentity(c: CustomExercise): string {
  return exerciseIdentity({ name: c.name, customId: c.id });
}

/** By the file's name, as the uploads are kept (utils/mediaFiles.ts): a photo
 *  saved by an older build as a full address is the same file. */
function remoteCopy(uri: string | undefined, uploads: Record<string, string>): string | undefined {
  if (!uri) return undefined;
  return isRemoteUri(uri) ? uri : uploads[mediaFileName(uri)];
}

/**
 * `c` as it can be shown on someone else's phone: each photo or video swapped
 * for its uploaded copy (`uploads`, file name → public URL, as
 * lib/exerciseMedia.ts uploadExerciseMedia returns them). Media that exist
 * only on this phone are left out rather than sent as a path nobody else can
 * open; `muted` goes with the video it describes.
 */
export function withRemoteMedia(c: CustomExercise, uploads: Record<string, string>): CustomExercise {
  const { imageUri, videoUri, muted, ...rest } = c;
  const image = remoteCopy(imageUri, uploads);
  const video = remoteCopy(videoUri, uploads);
  return {
    ...rest,
    ...(image ? { imageUri: image } : {}),
    ...(video ? { videoUri: video, ...(muted ? { muted: true } : {}) } : {}),
  };
}

/** Details that belong to this exercise: a builder swap renames the row and
 *  leaves the old exercise's details on it until the next stamp. */
function ownDetails(ex: Exercise): CarriedExercise | undefined {
  const d = ex.customDetails;
  return d && customIdentity(d) === exerciseIdentity(ex) ? d : undefined;
}

/**
 * Route params for app/exercise-summary.tsx: the name, which custom exercise it
 * is, and the details this row carries. A program that isn't in your own list
 * (one you're reviewing in the builder) still opens its author's exercise, not
 * a blank one.
 */
export function exerciseSummaryParams(ex: Exercise): { exerciseName: string; customId?: string; details?: string } {
  const d = ownDetails(ex);
  return {
    exerciseName: ex.name,
    ...(ex.customId ? { customId: ex.customId } : {}),
    ...(d ? { details: JSON.stringify(d) } : {}),
  };
}

/**
 * Route params for an exercise's two pages opened from logged training (the
 * Progress page's charts, Exercise History) rather than a program row: the
 * exercise screen (app/exercise-summary.tsx) and its history
 * (app/exercise-history.tsx). The name, which custom exercise it is, and on a
 * trainer's view of a client whose it is, so both pages read that client's
 * exercises and sessions, never the trainer's own.
 */
export function exercisePageParams(ex: ExerciseRef, clientId?: string): { exerciseName: string; customId?: string; clientId?: string } {
  return {
    exerciseName: ex.name,
    ...(ex.customId ? { customId: ex.customId } : {}),
    ...(clientId ? { clientId } : {}),
  };
}

/**
 * The custom exercise a page about `ex` shows (the exercise screen, Exercise
 * History): the one in `known` (knownCustomExercises) by identity, a deleted
 * one included. Shown on a trainer's phone for a client (`forClient`), it keeps
 * only the photo and video that are online: the client's own are files on
 * their phone, which this one can't open.
 */
export function customToShow(ex: ExerciseRef, known: CustomExercise[], forClient: boolean): CustomExercise | undefined {
  const c = customFor(ex, known);
  return c && forClient ? withRemoteMedia(c, {}) : c;
}

/** Every custom exercise one program's days carry, the first copy of each. */
export function carriedIn(workouts: WorkoutMap | undefined): CarriedExercise[] {
  const out = new Map<string, CarriedExercise>();
  for (const list of Object.values(workouts ?? {})) {
    if (!Array.isArray(list)) continue;
    for (const ex of list) {
      const d = ownDetails(ex);
      const k = d && customIdentity(d);
      if (d && k && !out.has(k)) out.set(k, d);
    }
  }
  return [...out.values()];
}

/**
 * Every custom exercise these programs carry, one per name. The active
 * program's copy wins, then the newest program's (programs are appended, so
 * later in the list is newer): the version you're most likely following when
 * a trainer's exercise has changed between two sends.
 */
export function carriedExercises(programs: SavedProgram[]): CarriedExercise[] {
  const ordered = [
    ...programs.filter(p => p.status === "active"),
    ...programs.filter(p => p.status !== "active").reverse(),
  ];
  return mergeByIdentity(...ordered.map(p => carriedIn(p.workouts)));
}

/** Lists merged by identity (customIdentity), the first list's copy winning. */
export function mergeByIdentity<T extends CustomExercise>(...lists: T[][]): T[] {
  const out = new Map<string, T>();
  for (const list of lists) {
    for (const c of list) {
      const k = customIdentity(c);
      if (!out.has(k)) out.set(k, c);
    }
  }
  return [...out.values()];
}

/**
 * Everything an exercise can be looked up in: your own custom exercises, the
 * deleted ones included (their sessions are still read with them), then the
 * ones your programs carry. Your own win a clash, so an exercise you made is
 * never shown as someone else's version of it. This is the list every
 * exercise → details lookup takes (`musclesForExercise`, the exercise screen,
 * the builder's photos); it is never a list of your slots.
 */
export function knownCustomExercises(own: CustomExercise[], ...carried: CarriedExercise[][]): CustomExercise[] {
  return mergeByIdentity<CustomExercise>(own, ...carried);
}

/**
 * The picker's "From your trainer" section: what your programs carry that you
 * can't already pick. Leaves out your own names (the CUSTOM section has them),
 * the catalogue's, and anything `me` authored (your own exercise that came back
 * inside a reviewed program, which is yours even if you've since deleted it).
 * Alphabetical.
 */
export function sharedExercises(
  own: CustomExercise[],
  carried: CarriedExercise[],
  me: string | null,
): CarriedExercise[] {
  // Your live exercises' names: a deleted one's name is free.
  const ownNames = new Set(liveCustoms(own).map(c => c.name.trim().toLowerCase()));
  return carried
    .filter(c => !ownNames.has(c.name.trim().toLowerCase()))
    .filter(c => !exerciseByName(c.name))
    .filter(c => !me || c.by !== me)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The exercises a program's days use, by identity. */
export function exerciseIdentitiesIn(workouts: WorkoutMap | undefined): Set<string> {
  const out = new Set<string>();
  for (const list of Object.values(workouts ?? {})) {
    if (!Array.isArray(list)) continue;
    for (const ex of list) out.add(exerciseIdentity(ex));
  }
  return out;
}

export type StampSources = {
  /** Your own custom exercises, already through `withRemoteMedia`. Stamped
   *  only when `stampOwn` is set: a send, where the program is leaving you. */
  own: CustomExercise[];
  stampOwn: boolean;
  /** Details other programs carry, for an exercise picked from "From your
   *  trainer" that doesn't have them yet. */
  carried: CarriedExercise[];
  /** Your account id, recorded on your own exercises as their author. */
  by?: string;
};

/**
 * `workouts` with every exercise carrying the details it should, and the same
 * object back when nothing changed (like stampWeightUnits), so a caller can
 * tell. Per exercise:
 *
 *   1. a catalogue exercise carries nothing (the catalogue has its own);
 *   2. one of YOUR custom exercises: on a send, your current version, marked as
 *      yours; otherwise left as it is (your list already has it);
 *   3. an exercise already carrying its own details keeps them: they're the
 *      version it was sent with, and your other programs don't outrank it;
 *   4. otherwise whatever another program carries for that name, if any;
 *   5. and a row whose details were for a different name (a swap) loses them.
 */
export function stampCustomDetails(workouts: WorkoutMap, sources: StampSources): WorkoutMap {
  // Your live exercises only: a deleted one is out of every program.
  const ownById = new Map(liveCustoms(sources.own).map(c => [customIdentity(c), c]));
  const carriedById = new Map(mergeByIdentity(sources.carried).map(c => [customIdentity(c), c]));

  const detailsFor = (ex: Exercise): CarriedExercise | undefined => {
    if (!ex.customId && exerciseByName(ex.name)) return undefined;
    const k = exerciseIdentity(ex);
    const mine = ownById.get(k);
    if (mine && sources.stampOwn) return sources.by ? { ...mine, by: sources.by } : { ...mine };
    const kept = ownDetails(ex);
    if (kept || mine) return kept;
    return carriedById.get(k);
  };

  let changed = false;
  const next: WorkoutMap = {};
  for (const [key, list] of Object.entries(workouts)) {
    if (!Array.isArray(list)) { next[key] = list; continue; }
    let dayChanged = false;
    const out = list.map(ex => {
      const want = detailsFor(ex);
      if (JSON.stringify(want) === JSON.stringify(ex.customDetails)) return ex;
      dayChanged = true;
      if (!want) {
        const { customDetails: _drop, ...rest } = ex;
        return rest;
      }
      return { ...ex, customDetails: want };
    });
    next[key] = dayChanged ? out : list;
    changed ||= dayChanged;
  }
  return changed ? next : workouts;
}
