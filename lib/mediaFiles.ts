// lib/mediaFiles.ts
//
// utils/mediaFiles.ts on the phone: a saved photo or video found in this
// install's documents folder. The folder is read on every call, never kept
// with what's saved: its address changes when a new build is installed.

import * as FileSystem from "expo-file-system/legacy";
import { mediaUriIn } from "../utils/mediaFiles";

/**
 * Where a saved photo or video (a custom exercise's `imageUri` / `videoUri`)
 * is on this phone now. Everything that shows, uploads or deletes one goes
 * through here (ExerciseImage, VideoDemo, lib/exerciseMedia.ts,
 * utils/customExerciseStore.ts), and so does Create Exercise's copy of a new
 * one.
 */
export function mediaUri(saved: string): string {
  return mediaUriIn(saved, FileSystem.documentDirectory);
}
