// scripts/verify-photo-links.ts
//
// Where a person's or a group's photo may load from (utils/photoLinks.ts):
// this project's own public storage, or this phone, and nowhere else, so an
// address someone wrote on their profile through the API is never fetched.
//
// Run: npx tsx scripts/verify-photo-links.ts

import { isShowablePhoto } from "../utils/photoLinks";

declare const process: { exitCode?: number };

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, what: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) { passed++; return; }
  failed++;
  console.error(`✗ ${what}\n    expected ${b}\n    actual   ${a}`);
}

const PROJECT = "https://abcd.supabase.co";
const show = (uri: string | null | undefined) => isShowablePhoto(uri, PROJECT);

eq(show(`${PROJECT}/storage/v1/object/public/avatars/u1/avatar?t=1732000000000`), true, "a profile photo the app uploaded");
eq(show(`${PROJECT}/storage/v1/object/public/group-avatars/g1/avatar?t=1`), true, "a group photo the app uploaded");
eq(show("file:///var/mobile/Containers/Data/photo.jpg"), true, "a photo just picked, still on this phone");
eq(isShowablePhoto(`${PROJECT}/storage/v1/object/public/avatars/u1/avatar`, `${PROJECT}/`), true,
  "the project's URL with a trailing slash");
eq(show("https://tracker.example/pixel.png"), false, "any other server");
eq(show(`https://abcd.supabase.co.tracker.example/storage/v1/object/public/avatars/u1/avatar`), false,
  "a look-alike of the project's address");
eq(show("https://other.supabase.co/storage/v1/object/public/avatars/u1/avatar"), false, "another project's storage");
eq(show(`${PROJECT}/storage/v1/object/sign/avatars/u1/avatar`), false, "the project, but not its public storage");
eq(show("http://abcd.supabase.co/storage/v1/object/public/avatars/u1/avatar"), false, "the project over plain http");
eq([show(null), show(undefined), show("")], [false, false, false], "no photo");

console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
