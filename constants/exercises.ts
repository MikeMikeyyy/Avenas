export const CUSTOM_KEY = "@avenas/custom_exercises";
export const MAX_CUSTOM = 10;

/**
 * The longest demo video a custom exercise takes. A demo is a few reps; at the
 * 720p iOS re-encodes to on pick, a minute is roughly 35-45 MB, inside
 * MAX_MEDIA_BYTES. Checked when the video is picked (create-custom-exercise),
 * before it's copied anywhere, so a long video never reaches the phone's
 * storage or the upload.
 */
export const MAX_VIDEO_SECONDS = 60;
/**
 * The largest photo or video file a custom exercise takes: the exercise-media
 * bucket's file_size_limit (migration 0038), so anything the phone accepts can
 * also be uploaded when a program is sent. The SQL's 52428800 and this move
 * together. Android has no re-encode on pick, so there this is the limit that
 * bites first.
 */
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
/** Exercise names the user starred, catalogue and custom alike. Device-local
 *  preference — never in the cloud snapshot. See utils/exerciseFavourites.ts. */
export const FAVOURITE_EXERCISES_KEY = "@avenas/favourite_exercises";

export const MUSCLE_GROUPS = ["All", "Chest", "Back", "Shoulders", "Legs", "Arms", "Core"] as const;
export type MuscleGroup = typeof MUSCLE_GROUPS[number];
export type SelectableMuscle = Exclude<MuscleGroup, "All">;

export type CustomExercise = {
  /** Its own identity, so a deleted exercise and a new one made later with the
   *  same name are two exercises (user request, 2026-10-15): every program day
   *  and logged session using it records it (`customId`). Absent on one made
   *  before ids, which is known by its name, as it always was
   *  (utils/customExercises.ts). */
  id?: string;
  /** When it was deleted ("YYYY-MM-DD"). A deleted exercise stays in the list,
   *  hidden: out of the picker and the slots, and out of every program, but
   *  still what its logged sessions are read with (their muscles on the radar,
   *  its steps on the exercise screen). Its photo and video go with it. */
  deletedAt?: string;
  name: string;
  muscles: SelectableMuscle[];
  imageUri?: string;
  videoUri?: string;
  /** Play the demo clip muted. Controls playback only (the audio track is kept). */
  muted?: boolean;
  /** Numbered how-to steps, rendered like the bundled catalogue's `instructions`. */
  steps?: string[];
  /** Legacy single-paragraph description. Kept for exercises saved before steps existed. */
  description?: string;
  /** Its weight is help, not load (a machine-assisted exercise): less is
   *  harder, so less is its record (utils/assisted.ts). Create Exercise's
   *  Assisted switch. Synced as `custom_exercises.assisted` (migration 0058),
   *  and carried with programs in `customDetails`. */
  assisted?: boolean;
  /** Loaded with plates, on what (utils/plates.ts): Create Exercise's Loaded
   *  with Plates switch and its bar. Absent: not loaded with plates. Synced as
   *  `custom_exercises.plates` (migration 0069), and carried with programs in
   *  `customDetails`. */
  plates?: PlateKind;
};

/**
 * A custom exercise as it travels INSIDE a program (`Exercise.customDetails`),
 * so whoever the program reaches sees what its author made: muscles, steps,
 * photo and video. Never stored in anyone's CUSTOM_KEY list, so it takes none
 * of their MAX_CUSTOM slots. Its media are public URLs (lib/exerciseMedia.ts),
 * never the author's local files, which exist only on the author's phone.
 * `by` is the author's account id, so the picker can tell a trainer's exercise
 * from one of your own that came back to you inside a reviewed program.
 * See utils/customExerciseDetails.ts.
 */
export type CarriedExercise = CustomExercise & { by?: string };

/** Local file URI → public URL of that file in the exercise-media bucket, for
 *  every custom exercise photo or video this device has uploaded. Keyed by the
 *  file, so a replaced photo (a new file) uploads again and an unchanged one
 *  never does. Local-only cache. See lib/exerciseMedia.ts. */
export const EXERCISE_MEDIA_UPLOADS_KEY = "@avenas/exercise_media_uploads";

// ─── Bundled exercise library ─────────────────────────────────────────────────
// The curated catalogue lives in `constants/exerciseData.ts`. Each entry's `id`
// is a stable slug that also keys the bundled image maps in
// `assets/exerciseImages.ts` (a static thumbnail + the animated GIF).
export type Exercise = {
  /** Stable slug — keys the thumbnail + GIF require-maps. e.g. "barbell-bench-press". */
  id: string;
  /** Display name, title-cased. */
  name: string;
  /** The muscle group this exercise trains — drives the picker's filter + chip. */
  primaryMuscle: SelectableMuscle;
  /** Equipment label, e.g. "Barbell", "Dumbbell", "Cable", "Body weight". */
  equipment: string;
  /** Secondary muscles as free-text labels — display only, optional. */
  secondaryMuscles?: string[];
  /** Step-by-step instructions — display only, optional. */
  instructions?: string[];
  /** True for the curated "main" set — surfaced first in the picker. */
  featured?: boolean;
  /** Retired from the list: never offered in the picker, kept so workouts and
   *  programs that used it still resolve its muscles and steps. */
  hidden?: boolean;
  /** Names it used to have. Anything stored under one of these counts as this
   *  exercise (utils/exerciseNames.ts). */
  formerNames?: string[];
  /** Extra words search matches: other common names and the muscles worked. */
  searchTerms?: string[];
  /** A staple lift most people mean by a word: in a search it wins a tie with
   *  an exercise just as close ("squat" puts Barbell Back Squat above Band
   *  Squat; utils/exerciseSearch.ts). */
  common?: boolean;
  /** Its weight is help, not load (an assisted pull-up machine's
   *  counterweight): less is harder, so less is its record (utils/assisted.ts). */
  assisted?: boolean;
  /** What it's loaded on, where its equipment says wrong (utils/plates.ts
   *  catalogueKind): a plate-loaded machine, a trap bar, or "none" for a lift
   *  on a bar the plate calculator leaves alone till it's switched on (a
   *  landmine, an inverted row). */
  plates?: PlateKind | "none";
  /** Its plates go on one side: where the plate calculator starts on a machine
   *  (the Hip Thrust Machine), and all a landmine's bar has (utils/plates.ts
   *  plateLiftFor). */
  oneSide?: true;
};

/** What a plate-loaded lift is loaded on (utils/plates.ts): a bar, its
 *  weight counted in, or a machine's plates alone. */
export type PlateKind = "barbell" | "ez" | "smith" | "trap" | "machine";

/** The plate calculator's switch in Settings: false off, anything else on
 *  (the default). Read by the Workout tab on focus (utils/plateStore.ts). */
export const PLATE_CALC_KEY = "@avenas/plate_calculator";
/** Your Plates (utils/plates.ts PlateSetup): the plates a gym has and each
 *  bar's weight, per unit, and what's been picked for a lift (its calculator
 *  on or off, its plates on one side or both). Absent: the defaults. On this
 *  phone only. */
export const PLATE_SETUP_KEY = "@avenas/plate_setup";
