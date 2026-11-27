// A custom exercise travelling with a program (utils/customExerciseDetails.ts):
//
//   * a trainer's custom exercise reaches the client with the trainer's
//     muscles, steps, photo and video, and takes none of the client's slots;
//   * the client's Progress radar places it by the trainer's muscles;
//   * the client can pick it ("From your trainer") and it keeps its details in
//     their own program, even after the trainer's program is gone;
//   * only media that were uploaded travel (a local path means nothing on
//     another phone), and nothing is stamped twice or onto the wrong row;
//   * your own photo and video are found on your phone by their file name
//     (utils/mediaFiles.ts), a full address an older build saved included:
//     iOS moves the app's folder when a new build is installed, and every
//     custom photo had turned into a blank grey box (user report, 2026-11-25).
//
// The upload itself and the bucket's write rules are covered by
// scripts/verify-db.ts (0038); this is the logic around them.
//
// Run:  npx tsx scripts/verify-custom-details.ts

import type { CarriedExercise, CustomExercise } from "../constants/exercises";
import type { CompletedWorkout, Exercise, SavedProgram, WorkoutMap } from "../constants/programs";
import {
  carriedExercises,
  customToShow,
  exercisePageParams,
  exerciseSummaryParams,
  knownCustomExercises,
  sharedExercises,
  stampCustomDetails,
  withRemoteMedia,
} from "../utils/customExerciseDetails";
import { mediaToSave, mediaUriIn, uploadsByName } from "../utils/mediaFiles";
import { musclesForExercise } from "../utils/muscleGroups";
import { computeMuscleGroupStats } from "../utils/progressStats";

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, what: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed += 1; return; }
  failed += 1;
  console.log(`✗ ${what}\n    expected: ${b}\n    actual:   ${a}`);
}

const TRAINER = "trainer-uid";
const CLIENT = "client-uid";
const URL = (file: string) => `https://x.supabase.co/storage/v1/object/public/exercise-media/${TRAINER}/${file}`;

const program = (id: string, status: SavedProgram["status"], workouts: WorkoutMap): SavedProgram => ({
  id, name: id, totalWeeks: 8, currentWeek: 1, status, startDate: "01 Sep 2026",
  trainingDays: 1, cycleDays: 2, cyclePattern: ["Push", "Rest"], workouts,
});
const ex = (id: string, name: string, extra: Partial<Exercise> = {}): Exercise =>
  ({ id, name, sets: [{ type: "working", reps: "10" }], ...extra });

// ─── What travels ────────────────────────────────────────────────────────────
// The trainer's own exercise, as it sits in their list: files on their phone.
const twist: CustomExercise = {
  name: "Landmine Twist",
  muscles: ["Core", "Shoulders"],
  imageUri: "file:///trainer/exercise_icon_1.jpg",
  videoUri: "file:///trainer/exercise_video_1.mp4",
  muted: true,
  steps: ["Brace", "Rotate through the hips"],
};
// What went up, by file name (lib/exerciseMedia.ts uploadExerciseMedia).
const uploaded = { "exercise_icon_1.jpg": URL("exercise_icon_1.jpg"), "exercise_video_1.mp4": URL("exercise_video_1.mp4") };

eq(withRemoteMedia(twist, uploaded),
  { name: twist.name, muscles: twist.muscles, steps: twist.steps, imageUri: URL("exercise_icon_1.jpg"), videoUri: URL("exercise_video_1.mp4"), muted: true },
  "media: the uploaded copies replace the trainer's local files");
eq(withRemoteMedia(twist, { "exercise_icon_1.jpg": URL("exercise_icon_1.jpg") }),
  { name: twist.name, muscles: twist.muscles, steps: twist.steps, imageUri: URL("exercise_icon_1.jpg") },
  "media: a clip that didn't upload is left out, with its muted flag, never sent as a path");
eq(withRemoteMedia({ name: "X", muscles: ["Arms"], imageUri: URL("a.jpg") }, {}).imageUri, URL("a.jpg"),
  "media: one that's already a URL stays");
eq(withRemoteMedia({ ...twist, imageUri: "exercise_icon_1.jpg", videoUri: "exercise_video_1.mp4" }, uploaded),
  withRemoteMedia(twist, uploaded), "media: one saved by its name finds its upload as one saved by its address does");

// ─── Your own photo, found again ─────────────────────────────────────────────
// Create Exercise used to save a photo's full address, which has the app's
// container in it, and iOS moves the app to a new container when a new build
// is installed: every saved address then named a folder that was gone, and
// every custom photo drew as a blank grey box (user report, 2026-11-25). A
// file is saved by its name now and found in this install's folder; an old
// full address by the name at its end.
const BEFORE = "file:///var/mobile/Containers/Data/Application/1111-AAAA/Documents/";
const NOW = "file:///var/mobile/Containers/Data/Application/2222-BBBB/Documents/";
const oldPhoto = `${BEFORE}exercise_icon_1731000000000.jpg`;
eq(mediaUriIn(oldPhoto, NOW), `${NOW}exercise_icon_1731000000000.jpg`,
  "files: a full address saved before a new build's install is found in this install's folder (the reported bug)");
eq(mediaUriIn("exercise_icon_1731000000000.jpg", NOW), `${NOW}exercise_icon_1731000000000.jpg`,
  "files: what's saved now, its name, is found there too");
eq(mediaUriIn(`${NOW}exercise_video_1.mp4`, NOW), `${NOW}exercise_video_1.mp4`, "files: one already in this folder stays where it is");
eq(mediaUriIn(URL("exercise_icon_1.jpg"), NOW), URL("exercise_icon_1.jpg"), "files: a link (a trainer's photo) is used as it is");
eq(mediaUriIn(oldPhoto, null), oldPhoto, "files: with no folder, as saved");
eq(mediaUriIn("exercise_icon_1.jpg", "file:///phone/Documents"), "file:///phone/Documents/exercise_icon_1.jpg",
  "files: a folder given without its slash");
eq(mediaToSave(oldPhoto), "exercise_icon_1731000000000.jpg", "save: a file is saved by its name, never its address");
eq(mediaToSave("exercise_icon_1731000000000.jpg"), "exercise_icon_1731000000000.jpg", "save: a name stays a name");
eq(mediaToSave(URL("exercise_icon_1.jpg")), URL("exercise_icon_1.jpg"), "save: a link stays a link");

// The uploads a phone remembers were kept by full address. By name, one made
// before the install is still found, so nothing goes up twice, and another
// account's never counts.
const mine = `/exercise-media/${TRAINER}/`;
const elsewhere = "https://x.supabase.co/storage/v1/object/public/exercise-media/someone-else/exercise_icon_9.jpg";
eq(uploadsByName({
  [oldPhoto]: URL("exercise_icon_1731000000000.jpg"),
  "exercise_video_2.mp4": URL("exercise_video_2.mp4"),
  [`${BEFORE}exercise_icon_9.jpg`]: elsewhere,
}, mine), {
  "exercise_icon_1731000000000.jpg": URL("exercise_icon_1731000000000.jpg"),
  "exercise_video_2.mp4": URL("exercise_video_2.mp4"),
}, "uploads: by file name, an older build's full addresses included, never another account's");
eq(uploadsByName(null, mine), {}, "uploads: nothing remembered reads as none");
eq(uploadsByName(["exercise_icon_1.jpg"], mine), {}, "uploads: a damaged entry reads as none");
eq(withRemoteMedia({ name: "Y", muscles: ["Arms"], imageUri: oldPhoto }, uploadsByName({ [oldPhoto]: URL("exercise_icon_1731000000000.jpg") }, mine)).imageUri,
  URL("exercise_icon_1731000000000.jpg"), "send: a photo uploaded before the install goes with the program, not uploaded again");

// ─── The trainer sends ───────────────────────────────────────────────────────
const trainerProgram = program("tp", "active", {
  "0:Push": [ex("e1", "Barbell Bench Press"), ex("e2", "Landmine Twist"), ex("e3", "Mystery Move")],
});
const send = (w: WorkoutMap, own: CustomExercise[], by: string, carried: CarriedExercise[] = []) =>
  stampCustomDetails(w, { own: own.map(c => withRemoteMedia(c, uploaded)), stampOwn: true, carried, by });
const sent = send(trainerProgram.workouts, [twist], TRAINER);
const [bench, sentTwist, mystery] = sent["0:Push"];
eq(bench.customDetails, undefined, "send: a catalogue exercise carries nothing");
eq(sentTwist.customDetails?.by, TRAINER, "send: the trainer's exercise is marked as theirs");
eq(sentTwist.customDetails?.imageUri, URL("exercise_icon_1.jpg"), "send: ...with their photo");
eq(sentTwist.customDetails?.videoUri, URL("exercise_video_1.mp4"), "send: ...and their video");
eq(sentTwist.customDetails?.steps, twist.steps, "send: ...and their steps");
eq(mystery.customDetails, undefined, "send: a name nobody knows carries nothing");
eq(send(sent, [twist], TRAINER), sent, "send: stamping again changes nothing (the same object back)");
eq(trainerProgram.workouts["0:Push"][1].customDetails, undefined, "send: the trainer's own program is untouched");

// ─── The client accepts ──────────────────────────────────────────────────────
// Accepting copies the snapshot's workouts as they are (trainerStore
// materialiseSnapshot), so the client's program IS the sent one.
// A name the catalogue doesn't have: a catalogue exercise carries no custom
// details ("Band Pull-Apart", used here before, joined the catalogue).
const clientOwn: CustomExercise[] = [{ name: "Towel Pull-Apart", muscles: ["Back"] }];
const accepted = program("accepted", "active", sent);
const clientKnown = knownCustomExercises(clientOwn, carriedExercises([accepted]));
eq(clientOwn.length, 1, "slots: the client's own list is untouched, so no slot is taken");
eq(clientKnown.map(c => c.name), ["Towel Pull-Apart", "Landmine Twist"], "lookup: the client can look up the trainer's exercise by name");
eq(clientKnown.find(c => c.name === "Landmine Twist")?.imageUri, URL("exercise_icon_1.jpg"),
  "lookup: ...and gets the trainer's photo (the exercise screen's hero)");
eq(musclesForExercise({ name: "landmine twist" }, clientKnown), ["Core", "Shoulders"], "lookup: ...and the trainer's muscles");

// The Progress radar places a logged set of it by those muscles.
const session: CompletedWorkout = {
  id: "w1", date: "2026-09-24", completedAt: "2026-09-24T18:00:00.000Z", workoutName: "Push", durationSeconds: 1800,
  programId: "accepted", dayId: "d0",
  exercises: [{ name: "Landmine Twist", notes: "", sets: [
    { type: "working", weight: "20", reps: "10", done: true },
    { type: "working", weight: "20", reps: "10", done: true },
  ] }],
};
const withTrainers = computeMuscleGroupStats([session], clientKnown);
const ownOnly = computeMuscleGroupStats([session], clientOwn);
eq([withTrainers.Core.sets, withTrainers.Shoulders.sets], [1, 1], "progress: its sets are split across the trainer's two muscles");
eq([withTrainers.Core.volume, withTrainers.Shoulders.volume], [200, 200], "progress: ...and so is its volume");
eq(ownOnly.Core.sets + ownOnly.Shoulders.sets, 0, "progress: (from the client's own list alone it placed nowhere, the reported bug)");

// ─── "From your trainer" ─────────────────────────────────────────────────────
eq(sharedExercises(clientOwn, carriedExercises([accepted]), CLIENT).map(c => c.name), ["Landmine Twist"],
  "picker: the client is offered the trainer's exercise");
eq(sharedExercises([{ name: "landmine twist", muscles: ["Core"] }], carriedExercises([accepted]), CLIENT), [],
  "picker: not when the client has one of that name (theirs is under CUSTOM)");
eq(sharedExercises([], carriedExercises([accepted]), TRAINER), [],
  "picker: never your own exercise that came back to you in a program");
eq(sharedExercises([], [{ name: "Barbell Bench Press", muscles: ["Chest"], by: TRAINER }], CLIENT), [],
  "picker: never something the catalogue already has");

// The client picks it into their own program. The builder's save stamps it
// from what their programs carry (not their own list: stampOwn is off).
const clientBuild: WorkoutMap = { "0:Legs": [ex("c1", "Landmine Twist"), ex("c2", "Towel Pull-Apart")] };
const saved = stampCustomDetails(clientBuild, { own: clientOwn, stampOwn: false, carried: carriedExercises([accepted]) });
eq(saved["0:Legs"][0].customDetails, sentTwist.customDetails, "builder: a picked trainer exercise is saved with the trainer's details");
eq(saved["0:Legs"][1].customDetails, undefined, "builder: the client's own custom exercise isn't stamped (their list has it)");
// ...so it outlives the trainer's program.
const clientProgram = program("mine", "created", saved);
eq(musclesForExercise({ name: "Landmine Twist" }, knownCustomExercises(clientOwn, carriedExercises([clientProgram]))), ["Core", "Shoulders"],
  "builder: with the trainer's program deleted, the client's own program still knows it");

// A builder swap renames the row and leaves the old details on it; the save
// clears them rather than label another exercise with them.
const swapped: WorkoutMap = { "0:Push": [{ ...sentTwist, name: "Barbell Bench Press" }, { ...sentTwist, name: "Mystery Move" }] };
const afterSwap = stampCustomDetails(swapped, { own: [], stampOwn: false, carried: [] });
eq(afterSwap["0:Push"].map(e => e.customDetails), [undefined, undefined], "builder: a swapped-out exercise's details go with it");
eq(exerciseSummaryParams(swapped["0:Push"][1]), { exerciseName: "Mystery Move" }, "summary: ...and never open for the new name");
eq(exerciseSummaryParams(sentTwist).details, JSON.stringify(sentTwist.customDetails), "summary: a carried exercise opens with its details");

// ─── Both ends of a review ───────────────────────────────────────────────────
// The client sends their program for review: their own exercise goes as
// theirs, the trainer's keeps the trainer's details.
const forReview = send(saved, clientOwn, CLIENT, carriedExercises([accepted]));
eq(forReview["0:Legs"].map(e => e.customDetails?.by), [TRAINER, CLIENT], "review: each exercise keeps its own author");
// The client's own list wins a clash on their phone, and the carried copy of
// the trainer's is the one the program was sent with, not a newer one elsewhere.
const newer: CarriedExercise = { ...sentTwist.customDetails!, steps: ["A newer version"] };
const kept = stampCustomDetails(saved, { own: clientOwn, stampOwn: false, carried: [newer] });
eq(kept["0:Legs"][0].customDetails?.steps, twist.steps, "review: an exercise keeps the version it was sent with");
eq(knownCustomExercises([{ name: "Landmine Twist", muscles: ["Legs"] }], [sentTwist.customDetails!])[0].muscles, ["Legs"],
  "lookup: your own exercise wins a name clash");

// The active program's copy wins over an older program's.
const older = program("older", "completed", { "0:Push": [ex("o1", "Landmine Twist", { customDetails: newer })] });
eq(carriedExercises([older, accepted])[0].steps, twist.steps, "lookup: the active program's version wins");

// ─── An exercise's pages, opened from logged training ───────────────────────
// The Progress charts and Exercise History open the exercise screen (and it
// its history) by identity, and on a trainer's view of a client say whose.
eq(exercisePageParams({ name: "Towel Row", customId: "cxRow" }), { exerciseName: "Towel Row", customId: "cxRow" },
  "pages: a custom exercise opens as itself, by its id (the history button used to drop it and list nothing)");
eq(exercisePageParams({ name: "Barbell Bench Press" }, CLIENT), { exerciseName: "Barbell Bench Press", clientId: CLIENT },
  "pages: a client's opens their copy");
// What they show of it. On the trainer's phone a client's own photo is a file
// on the client's phone, so only what's online shows; their steps always do.
const clientRow: CustomExercise = { id: "cxRow", name: "Towel Row", muscles: ["Back"], imageUri: "file:///client/exercise_icon_2.jpg", steps: ["Pull to the ribs"] };
const clientSide = knownCustomExercises([clientRow], carriedExercises([accepted]));
eq(customToShow({ name: "Towel Row", customId: "cxRow" }, clientSide, false)?.imageUri, clientRow.imageUri,
  "show: your own photo, on your own phone");
eq(customToShow({ name: "Towel Row", customId: "cxRow" }, clientSide, true), { id: "cxRow", name: "Towel Row", muscles: ["Back"], steps: ["Pull to the ribs"] },
  "show: a client's own photo isn't shown on the trainer's phone, their muscles and steps are");
eq(customToShow({ name: "Landmine Twist" }, clientSide, true)?.imageUri, URL("exercise_icon_1.jpg"),
  "show: a trainer's photo the client's program carries is online, so it shows");
eq(customToShow({ name: "Towel Row", customId: "cxOther" }, clientSide, false), undefined,
  "show: by id, never another exercise of its name");

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
