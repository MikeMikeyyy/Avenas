// The server side, against a real Postgres.
//
// Every file in supabase/migrations is applied, in order, to PGlite (Postgres
// compiled to WebAssembly, running in memory: no install, no server), and then
// the SQL nothing else tests is exercised with fake accounts:
//
//   1. BACKUP ROUND-TRIP. A program, workout, journal entry and custom exercise
//      with EVERY field filled in go through the app's own payload builder
//      (lib/mappers.ts) and replace_user_data, come back out through the app's
//      own row mappers, and must come back unchanged. replace_user_data lists
//      its insert columns by hand, and forgetting to add a new one silently
//      blanked it on every backup: paused_at, then skipped/pushed/pulled_dates.
//      The fixtures are typed `Required<...>`, so adding a field to SavedProgram
//      (or the others) fails the type-check here until it's added below, and
//      then this run fails until the backup actually carries it.
//   2. A custom exercise with no steps backs up. `steps: null` made every backup
//      from such an account fail outright, from 0004 until 0032.
//   3. WHO READS WHOSE TRAINING (0032): only a trainer with an accepted
//      connection; never a gym user, never someone unconnected or pending, and
//      not after the connection goes. What they read is the same data, with
//      each workout still pointing at its program.
//   4. SENDING A REVIEW BACK (0034): the builder's edits stay a draft until
//      the trainer sends it back; Send Update hands over the new version and
//      reopens Accept for a client who took the last one; only the review's
//      trainer (or an accepted trainer of its group) can do it.
//   5-6. The group limits (0042: groups made, groups joined, people in a
//      group) and people's units (0036).
//   7. ARCHIVING (0037): a send is archived by its sender or a trainer of its
//      group, a review by its trainer(s), and never by the person on the
//      other end; a whole send moves in one call, and restoring clears it.
//   8. CUSTOM EXERCISE MEDIA (0038): anyone reads a photo or clip a program
//      carries; only its author writes, and only inside their own folder. The
//      carried details themselves are in the round-trip's program (1).
//   9. WHICH COLUMNS (0039): through the API, each party to a shared program
//      may change only what the app changes for them; archiving, closing and
//      sending back are the security-definer functions' alone, and nobody can
//      re-address a row.
//  14. WHAT THE SECURITY AUDIT CLOSED (0064): nobody sends a notification
//      but the triggers; nobody asks who blocked whom; storage lists only your
//      own files; a block holds against new requests; nobody files a program
//      under a group they aren't in; and once connected, account type moves
//      only through change_account_type, so nobody makes themselves a
//      "trainer" to read someone's journal.
//  15. REPORTS FROM THE APP (0065, appReports below): errors, bug reports and
//      feature requests go in only through send_app_report(), signed in, so
//      many a day; nobody reads them through the API; they go with the account.
//  17. RECENT WINS (0070, groupWins below): a win is written by its owner
//      alone and read straight only by them; a group's members read the
//      group's through get_group_wins: only joined members', the last 30
//      days, never someone with Share My Wins off (but to themselves), never
//      across a block either way, never to someone outside the group or only
//      invited, never signed out; and they go with the account.
//  18. HOLDING A CHAT MESSAGE (0072, messageReactions below): reactions only
//      through react_to_message / react_to_group_message, by someone in the
//      conversation, only an emoji, never on a deleted message; the author
//      alone is told, never across a block or a mute; a reply answers a
//      message in its own conversation; Delete for you is each account's own
//      list, written only through hide_messages, of messages it can see.
//  19. A PROGRAM SENT IN A CHAT (0073, programMessages below): the send and its
//      message together or neither, by the caller's own rights; one
//      notification, the message's; a card only for a program its sender
//      sent in that conversation; deleting it leaves the program sent.
//  20. PHOTOS AND VIDEOS IN A CHAT (0074, chatMedia below): a private
//      bucket, one folder per conversation and sender, written by the sender
//      while still in it, read by its people alone, removed by the sender or
//      a group's owner; a message's file lies in its own conversation's folder.
//  21. DELETE FOR YOU AND UNDO (0078, deleteForYouUndo below): each row a
//      kind (hidden, deleted, undone), written only through hide_messages,
//      delete_messages_for_me and undo_delete_for_me, on messages the caller
//      can see; a report hides over a delete or an undo and nothing takes it
//      back; an undo keeps its row (an older build's sync can't hide it
//      again); rows from before 0078 stay hidden for good.
//  22. GROUP ACTIVITY (0079, groupActivity below): a workout shared to a group
//      names it and a card never does; only a joined member shares one there,
//      never as someone else or into a group they aren't in; a group reads
//      its cards and the workouts shared to it alone (get_group_activity), a
//      workout whatever Share My Wins says, with the session each came from;
//      older builds read the cards alone (get_group_wins); Undo, deleting its
//      session and deleting the group take it back; the biggest story the
//      app shares fits the row; and nothing rings a phone for someone's win
//      or workout (only messages, programs sent, connections and reactions
//      do, and nothing that does reads anyone's training).
//  23. A GROUP'S WEEK (0080, groupWeek below): get_group_week adds up every
//      workout its joined members logged in the last 7 days, shared or not,
//      by the app's own volume (computeWorkoutTonnage), as two totals alone;
//      only for a joined member; never a workout of someone with Share My
//      Wins off unless they shared it there, nor anyone's across a block; and
//      a backup holding something that isn't a workout doesn't break it.
//  24. A GROUP'S BOARD (0081 to 0084, groupBoard below): its owner and trainers post,
//      pin one and run polls; only who wrote a post edits it, and only them or
//      the owner delete it or end a poll; everyone who has joined the group
//      reads it, joins a program and votes, nobody else; an answer says who
//      picked it, and a poll takes none once it has ended; a block hides who
//      posted, who joined and who picked what, never from a count; leaving the
//      group takes you off it; a phone rings
//      only for a post sent to ring it, and only one whose build has a board;
//      a poll's answer can be a program, which comes in full only when it's
//      opened; cancelling the group's program is its author's or the owner's,
//      leaves everyone on it, asks them on the next one till they switch or
//      keep going, and takes it off the board in a week or when they say;
//      and nobody reaches its tables past the functions.
//  16. SAVED WORKOUTS (0066, in twoPhones below): every field comes back from a
//      backup, a backup that sends none of them (an app from before them)
//      leaves them be, an empty list empties them, only the owner reads them
//      and only the backup writes them, nobody signed out backs up or
//      restores, and they go with the account.
//
// Supabase-only pieces are stood in for by SUPABASE_STANDINS in
// scripts/harness/db.ts (the auth and storage schemas, pg_net, the API roles),
// shared with scripts/verify-program-flows.ts. Login is simulated: auth.uid()
// reads a setting the test switches between accounts, so most of this checks
// what the functions DO for a given caller; 8 and 9 also run as the API's own
// role, since there the policies and triggers are the rule.
//
// Run:  npx tsx scripts/verify-db.ts
// Exits non-zero if a migration fails to apply or any assertion fails.

import { PGlite } from "@electric-sql/pglite";

import type { CompletedWorkout, SavedProgram, SavedWorkout } from "../constants/programs";
import type { JournalEntry } from "../constants/journal";
import type { CustomExercise } from "../constants/exercises";
import type { CustomExerciseRow, JournalRow, MyBackupPayload, ProgramRow, WorkoutRow } from "../lib/database.types";
import {
  customFromRow,
  journalFromRow,
  journalFromRows,
  savedFromRow,
  snapshotFromRows,
  toReplaceUserDataPayload,
} from "../lib/mappers";
import { baseOf, sameBase } from "../utils/syncMerge";
import { migrationFiles, readMigration, SUPABASE_STANDINS } from "./harness/db";
import { compareCandidates, greenRunFor } from "../utils/programCompare";
import type { ProgramRunView } from "../utils/programRuns";
import { sessionRowOf, winOf, type WinRow } from "../utils/groupWins";
import { STORY_MAX, storyPayload, type WorkoutStory } from "../utils/workoutStory";
import { EXERCISES } from "../constants/exerciseData";
import { noteAssistedCustoms } from "../utils/assisted";
import { computeWorkoutTonnage } from "../utils/progressStats";

let passed = 0;
const failures: string[] = [];
/** Key order ignored: jsonb stores an object's keys in its own order, and key
 *  order means nothing to the app (see workoutsEqual in new-program.tsx). */
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort().map(k => [k, canon(o[k])]));
  }
  return v;
}
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(canon(actual));
  const b = JSON.stringify(canon(expected));
  if (a === b) { passed += 1; return; }
  failures.push(`✗ ${label}\n    expected: ${b}\n    actual:   ${a}`);
}

// ─── Accounts ───────────────────────────────────────────────────────────────
const TRAINER    = "aaaaaaaa-0000-4000-8000-000000000001"; // connected to CLIENT and COACHED_PT
const CLIENT     = "bbbbbbbb-0000-4000-8000-000000000002"; // gym user, backs up below
const STRANGER   = "cccccccc-0000-4000-8000-000000000003"; // trainer, not connected to CLIENT
const GYM_USER   = "dddddddd-0000-4000-8000-000000000004"; // gym user, connected to STRANGER only
const COACHED_PT = "eeeeeeee-0000-4000-8000-000000000005"; // a trainer taken on as a client
const PENDING_PT = "ffffffff-0000-4000-8000-000000000006"; // trainer whose request CLIENT hasn't accepted

// ─── Fixtures: every field set ──────────────────────────────────────────────
// `Required<>` is the point: a new field on these types won't type-check here
// until it's given a value, and then the round-trip below has to carry it.

const fullProgram: Required<SavedProgram> = {
  id: "program_1",
  name: "Push Pull Legs",
  totalWeeks: 8,
  currentWeek: 3,
  status: "active",
  startDate: "01 Sep 2026",
  completedDate: "20 Oct 2026",
  cycleOffset: 2,
  pausedAt: "2026-09-18",
  // A hold it came back from (0043): without it the program page loses every
  // session before the hold once a backup is restored.
  holds: [{ from: "2026-09-05", to: "2026-09-09", shift: 4, offsetShift: 4 }],
  archivedAt: "2026-09-20",
  // A copy accepted from a trainer's send (0044): which of whose programs it
  // is, so an update or re-send still finds it after a restore.
  shareOrigin: `${TRAINER}|program_9`,
  // An earlier run (0047), with every field it keeps: without it a restore
  // loses the run the Progress page compares this one with.
  runs: [{
    startDate: "01 Jun 2026",
    cycleOffset: 1,
    holds: [{ from: "2026-06-20", to: "2026-06-23", shift: 3, offsetShift: 0 }],
    skippedDates: ["2026-06-10"],
    pushedDates: ["2026-06-12"],
    pulledDates: ["2026-06-14"],
    totalWeeks: 8,
    cycleDays: 4,
    cyclePattern: ["Push", "Pull", "Legs", "Rest"],
    dayIds: ["d0", "d1", "d2", "d3"],
    // Its own cycles from before its days were changed (0077) go with it.
    cycles: [{ until: "2026-06-15", cycleDays: 3, cyclePattern: ["Push", "Pull", "Rest"], dayIds: ["d0", "d1", "d3"], holdsThen: 0 }],
    currentWeek: 8,
    status: "completed",
    endDate: "2026-07-29",
  }],
  // The cycle it ran with before its days were changed (0077), with every
  // field it keeps: without it a restore re-labels the days gone by.
  cycles: [{
    until: "2026-09-08", cycleDays: 3, cyclePattern: ["Push", "Pull", "Rest"], dayIds: ["d0", "d1", "d3"],
    cycleOffset: 1, holdsThen: 1,
  }],
  trainingDays: 3,
  cycleDays: 4,
  cyclePattern: ["Push", "Pull", "Legs", "Rest"],
  dayIds: ["d0", "d1", "d2", "d3"],
  skippedDates: ["2026-09-10", "2026-09-12"],
  pushedDates: ["2026-09-10"],
  pulledDates: ["2026-09-14"],
  workouts: {
    "0:Push": [{
      id: "e1", name: "Bench Press", isIsometric: false, restSeconds: 120, programNotes: "Pause on the chest",
      // Its effort target and drop set (utils/setMarks.ts) ride in the
      // workouts jsonb: they must come back as they went.
      sets: [
        { type: "warmup", weightKg: "40", reps: "10" },
        { type: "working", weightKg: "80", weightUnit: "lb", repMode: "range", repsMin: "6", repsMax: "8", rpe: 8.5 },
        { type: "working", drop: true, repMode: "range", repsMin: "6", repsMax: "8" },
      ],
    }],
    "1:Pull": [
      // A superset, Row then the twist in rounds (utils/supersets.ts): its id
      // rides in the workouts jsonb, so the backup must bring it back.
      { id: "e2", name: "Row", sets: [{ type: "working", weightKg: "60", repMode: "target", reps: "10" }], supersetId: "ss_pull" },
      // A trainer's custom exercise, carried with the program (0038): its
      // details ride in the workouts jsonb, so the backup must bring them back.
      {
        id: "e4", name: "Landmine Twist", sets: [{ type: "working", reps: "12" }],
        supersetId: "ss_pull",
        customDetails: {
          name: "Landmine Twist",
          muscles: ["Core", "Shoulders"],
          imageUri: `https://example.supabase.co/storage/v1/object/public/exercise-media/${TRAINER}/exercise_icon_1.jpg`,
          videoUri: `https://example.supabase.co/storage/v1/object/public/exercise-media/${TRAINER}/exercise_video_1.mp4`,
          muted: true,
          steps: ["Brace", "Rotate through the hips"],
          by: TRAINER,
        },
      },
    ],
  },
  extraWorkouts: ["Arms"],
};

/** A second program, so program_index has something to tell apart, with the
 *  optional fields absent: they must come back absent, not as empty values. */
const bareProgram: SavedProgram = {
  id: "program_2",
  name: "Old Block",
  totalWeeks: 4,
  currentWeek: 0,
  status: "created",
  startDate: "",
  trainingDays: 2,
  cycleDays: 3,
  cyclePattern: ["Upper", "Lower", "Rest"],
  workouts: {},
  extraWorkouts: [],
};

const fullWorkout: Required<CompletedWorkout> = {
  id: "workout_1",
  date: "2026-09-02",
  completedAt: "2026-09-02T18:30:00.000Z",
  workoutName: "Push",
  durationSeconds: 3725,
  exercises: [{
    name: "Bench Press",
    notes: "Felt strong",
    // A set's marks (drop, failure, RPE; utils/setMarks.ts) ride in the
    // exercises jsonb: they must come back as they went.
    sets: [
      { type: "warmup", weight: "40", reps: "10", done: true },
      { type: "working", weight: "82.5", reps: "6", done: false, failure: true, rpe: 9.5 },
      { type: "working", weight: "60", reps: "10", done: true, drop: true },
    ],
    programExerciseId: "e1",
  }, {
    // Swapped in for the program's exercise: the record of what it replaced
    // must survive a backup, or the note stops reaching the original.
    name: "Dumbbell Fly",
    notes: "Cable machine was busy",
    sets: [{ type: "working", weight: "14", reps: "12", done: true }],
    swappedFrom: "Cable Fly",
    programExerciseId: "e3",
    // Done in a superset with the plank after it (utils/supersets.ts): lost
    // in a backup, the Journal shows them done one by one.
    supersetId: "ss_core",
  }, {
    // A timed hold: its reps are seconds, and the flag that says so must
    // survive a backup or a restored plank counts as reps again.
    name: "Plank",
    notes: "",
    sets: [{ type: "working", weight: "", reps: "60", done: true }],
    programExerciseId: "e4",
    isIsometric: true,
    supersetId: "ss_core",
  }],
  sessionNotes: "Good session",
  programId: "program_1",
  dayId: "d0",
  // What the day planned (0046): what the Journal's "Planned 2nd" and
  // "Skipped" read against, so a restore or a trainer's read must keep it.
  plan: [
    { id: "e1", name: "Bench Press" },
    { id: "e2", name: "Incline Bench Press" },
    { id: "e3", name: "Cable Fly" },
    { id: "e4", name: "Plank" },
  ],
  // The name its program had, kept as that program was deleted (0052): after
  // a restore it's all that says where the session was logged.
  programName: "Push Pull Legs",
  // The saved workout it was begun from or saved as (0067): lost in a
  // backup, a saved workout renamed since splits from its sessions again.
  savedId: "sw_push_a",
};
const oldBlockWorkout: CompletedWorkout = {
  id: "workout_2", date: "2026-08-01", completedAt: "2026-08-01T09:00:00.000Z", workoutName: "Upper",
  durationSeconds: 1800, exercises: [], programId: "program_2", dayId: "d0",
};
const freeWorkout: CompletedWorkout = {
  id: "workout_3", date: "2026-09-05", completedAt: "2026-09-05T07:15:00.000Z", workoutName: "Run",
  durationSeconds: 900, exercises: [], programId: "",
};
/** From before programId existed: no programId at all, so the app works out
 *  its program from the day name and dates. Must not come back as free (""),
 *  which counts towards no program (0033). */
const legacyWorkout: CompletedWorkout = {
  id: "workout_4", date: "2026-07-01", completedAt: "2026-07-01T17:00:00.000Z", workoutName: "Push",
  durationSeconds: 2400, exercises: [],
};

const fullEntry: Required<JournalEntry> = {
  id: "journal_1", title: "Week 1", body: "Solid start.\nSleep was good.", createdAt: "2026-09-03T07:30:00.000Z",
};

/** Every field, its id and its deletion included (0048): a deleted exercise is
 *  kept for the sessions logged with it, and must come back deleted. */
const fullCustom: Required<CustomExercise> = {
  id: "cx_band_1",
  name: "Band Pull-Apart",
  muscles: ["Back", "Shoulders"],
  imageUri: "file:///photo.jpg",
  videoUri: "file:///clip.mov",
  muted: true,
  steps: ["Grip the band", "Pull apart"],
  description: "Old single-paragraph description",
  // Its Assisted switch (0058): must come back on.
  assisted: true,
  // Its Loaded with Plates switch (0069): must come back on, on its bar.
  plates: "ez",
  deletedAt: "2026-10-15",
};
/** A new exercise later given the deleted one's name: another exercise, with
 *  its own id, which must not come back merged with it. */
const recreated: CustomExercise = { id: "cx_band_2", name: "Band Pull-Apart", muscles: ["Back"] };
/** No steps: the case that failed every backup until 0032. Made before ids, so
 *  it has none, and must come back without one (it's known by its name). */
const stepless: CustomExercise = { name: "Cable Fly", muscles: ["Chest"] };

/** A saved workout with every field (0066): set rows of both kinds, a hold, a
 *  superset, rest and a custom exercise, all of which must come back. */
const fullSaved: Required<SavedWorkout> = {
  id: "sw_push_a",
  name: "Push A",
  exercises: [
    { id: "sw_1", name: "Bench Press", sets: [{ type: "warmup" }, { type: "working" }, { type: "working" }], restSeconds: 120 },
    { id: "sw_2", name: "Cable Fly", sets: [{ type: "working" }, { type: "working" }], supersetId: "ss_a", restSeconds: 60 },
    { id: "sw_3", name: "Band Pull-Apart", customId: "cx_band_1", sets: [{ type: "working" }], supersetId: "ss_a", restSeconds: 60 },
    { id: "sw_4", name: "Plank", sets: [{ type: "working" }], isIsometric: true },
  ],
  createdAt: "2026-11-20T18:30:00.000Z",
  updatedAt: "2026-11-21T07:15:00.000Z",
};
/** Nothing in it yet. */
const bareSaved: SavedWorkout = { id: "sw_empty", name: "Custom Workout", exercises: [], createdAt: "2026-11-21T08:00:00.000Z", updatedAt: "2026-11-21T08:00:00.000Z" };

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Timestamps come back in Postgres's form ("+00:00"), so they're compared as instants. */
const INSTANT_FIELDS = new Set(["completedAt", "createdAt", "updatedAt"]);

/** Field-by-field, so a failure names the field that didn't survive. */
function sameFields(label: string, actual: object, expected: object, skip: string[] = []) {
  const a = actual as Record<string, unknown>;
  const e = expected as Record<string, unknown>;
  const keys = new Set([...Object.keys(a), ...Object.keys(e)].filter(k => !skip.includes(k)));
  for (const k of keys) {
    if (INSTANT_FIELDS.has(k) && typeof a[k] === "string" && typeof e[k] === "string") {
      eq(Date.parse(a[k] as string), Date.parse(e[k] as string), `${label}: ${k}`);
    } else {
      eq(a[k], e[k], `${label}: ${k}`);
    }
  }
}

async function main() {
  const db = new PGlite();
  await db.exec(SUPABASE_STANDINS);

  // ─── Every migration applies, in order ────────────────────────────────────
  for (const f of migrationFiles()) {
    try {
      await db.exec(readMigration(f));
      passed += 1;
    } catch (e) {
      failures.push(`✗ migration ${f} failed to apply: ${(e as Error).message}\n    (if it needs a Supabase-only feature, give it a stand-in in SUPABASE_STANDINS)`);
      break; // later migrations build on it
    }
  }
  if (failures.length > 0) return finish(db);

  // ─── Every table grants the app its access ───────────────────────────────
  // From 30 Oct 2026 Supabase no longer grants new tables to the API roles, so
  // a table whose migration doesn't grant them is out of the app's reach
  // (0049 granted every table before it). Row Level Security decides rows.
  {
    const { rows } = await db.query<{ table: string }>(
      `select c.relname as table from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
          and not (has_table_privilege('authenticated', c.oid, 'select') and has_table_privilege('authenticated', c.oid, 'insert')
               and has_table_privilege('authenticated', c.oid, 'update') and has_table_privilege('authenticated', c.oid, 'delete'))
        order by 1`,
    );
    eq(rows.map(r => r.table), [], "every public table is granted to authenticated in its own migration (or 0049)");
    const unsecured = await db.query<{ table: string }>(
      `select c.relname as table from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity order by 1`,
    );
    eq(unsecured.rows.map(r => r.table), [], "every public table has Row Level Security on, so its grant exposes only what policies allow");
  }

  const as = (uid: string | null) => db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [uid ?? ""]);
  for (const [id, type] of [
    [TRAINER, "pt"], [CLIENT, "user"], [STRANGER, "pt"], [GYM_USER, "user"], [COACHED_PT, "pt"], [PENDING_PT, "pt"],
  ] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);
    await db.query(`update public.profiles set account_type = $2 where id = $1`, [id, type]);
  }
  const connect = (from: string, to: string, status = "accepted") =>
    db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, $3)`, [from, to, status]);
  await connect(CLIENT, TRAINER);   // the client asked: direction must not matter
  await connect(STRANGER, GYM_USER);
  await connect(TRAINER, COACHED_PT);
  await connect(PENDING_PT, CLIENT, "pending");

  /** A backup exactly as lib/cloud.ts pushes one. */
  const backup = async (uid: string, programs: SavedProgram[], history: CompletedWorkout[], journal: JournalEntry[], custom: CustomExercise[]) => {
    await as(uid);
    const p = toReplaceUserDataPayload(programs, history, journal, custom, uid);
    await db.query(`select public.replace_user_data($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb)`,
      [JSON.stringify(p.p_programs), JSON.stringify(p.p_workouts), JSON.stringify(p.p_journal), JSON.stringify(p.p_custom)]);
  };
  /**
   * One table's rows for `uid`, shaped the way the API hands them to the app.
   * The API serialises rows through Postgres's own JSON, so dates arrive as
   * "YYYY-MM-DD" and timestamps as ISO strings; read straight through PGlite
   * they'd be JavaScript Dates, which the app never sees.
   */
  const rowsOf = async <T>(table: string, uid: string, orderBy: string): Promise<T[]> =>
    (await db.query<{ rows: T[] }>(
      `select coalesce(jsonb_agg(to_jsonb(t) order by ${orderBy}), '[]'::jsonb) as rows from public.${table} t where t.user_id = $1`,
      [uid],
    )).rows[0].rows;
  /** The owner's own read, as lib/cloud.ts pulls it. */
  const pull = async (uid: string) => ({
    ...snapshotFromRows(
      await rowsOf<ProgramRow>("programs", uid, "t.created_at"),
      await rowsOf<WorkoutRow>("workouts", uid, "t.completed_at desc"),
    ),
    journal: (await rowsOf<JournalRow>("journal_entries", uid, "t.created_at desc")).map(journalFromRow),
    custom: (await rowsOf<CustomExerciseRow>("custom_exercises", uid, "t.name")).map(customFromRow),
  });

  // ─── 1 + 2. Backup round-trip ─────────────────────────────────────────────
  // Backed up TWICE: a backup replaces, so the second must leave one copy, not two.
  const backUpEverything = () => backup(
    CLIENT,
    [fullProgram, bareProgram],
    [fullWorkout, oldBlockWorkout, freeWorkout, legacyWorkout],
    [fullEntry],
    [fullCustom, recreated, stepless],
  );
  try {
    await backUpEverything();
    await backUpEverything();
  } catch (e) {
    // What a phone sees: the whole backup refused, so nothing of theirs is in
    // the cloud. Nothing below means anything without it.
    failures.push(`✗ backup: replace_user_data refused the backup outright: ${(e as Error).message}`);
    return finish(db);
  }
  const cloud = await pull(CLIENT);
  eq([cloud.programs.length, cloud.workouts.length, cloud.journal.length, cloud.custom.length], [2, 4, 1, 3],
    "backup: a second backup replaces the first rather than adding to it");

  const byName = new Map(cloud.programs.map(p => [p.name, p]));
  const full = byName.get(fullProgram.name);
  const bare = byName.get(bareProgram.name);
  if (!full || !bare) {
    failures.push("✗ backup: a program didn't come back at all");
  } else {
    // Everything survives, the program's own id included (0044): the rows'
    // ids are minted afresh by every backup, and read back as the ids, a
    // restore renamed every program, so the trainer's next send of it, or the
    // client's next accept, made a second copy (user report, 2026-10-13).
    sameFields("program with every field", full, fullProgram);
    sameFields("program with no optional fields", bare, bareProgram);

    const back = new Map(cloud.workouts.map(w => [Date.parse(w.completedAt), w]));
    const w1 = back.get(Date.parse(fullWorkout.completedAt));
    const w2 = back.get(Date.parse(oldBlockWorkout.completedAt));
    const w3 = back.get(Date.parse(freeWorkout.completedAt));
    const w4 = back.get(Date.parse(legacyWorkout.completedAt));
    if (!w1 || !w2 || !w3 || !w4) {
      failures.push("✗ backup: a workout didn't come back at all");
    } else {
      // Its own id included (0057): two phones on one account know a session
      // by it, and a restore used to hand back the row's, new every backup.
      sameFields("workout with every field", w1, fullWorkout);
      eq(w1.programId, full.id, "workout: still points at its program, by the program's own id");
      eq(w2.programId, bare.id, "workout: a second program's session points at the second program");
      eq(w3.programId, "", "workout: a free workout stays free");
      eq(w4.programId, undefined, "workout: a legacy record stays legacy (still counted by name), not free");
    }
  }
  const entry = cloud.journal[0];
  if (entry) sameFields("journal entry", entry, fullEntry);
  // Two of one name (rows come back in name order, so found by id), and one
  // from before ids.
  const bandPull = cloud.custom.find(c => c.id === fullCustom.id);
  const newBand = cloud.custom.find(c => c.id === recreated.id);
  const cableFly = cloud.custom.find(c => c.name === stepless.name);
  if (bandPull) sameFields("custom exercise with every field", bandPull, fullCustom);
  else failures.push("✗ backup: a deleted custom exercise didn't come back under its own id (0048)");
  if (newBand) sameFields("custom exercise given a deleted one's name", newBand, recreated);
  else failures.push("✗ backup: a new exercise of a deleted one's name didn't come back under its own id (0048)");
  if (cableFly) sameFields("custom exercise with no steps", cableFly, stepless);

  // Another account's backup never touches this one's rows.
  await backup(STRANGER, [], [freeWorkout], [], []);
  eq((await pull(CLIENT)).workouts.length, cloud.workouts.length, "backup: one account's backup leaves another's rows alone");

  // A backup from an app before 0044 carries no local_id: its programs read
  // back under their row ids, as they always did, with their sessions on them.
  {
    await as(GYM_USER);
    const old = toReplaceUserDataPayload([fullProgram], [fullWorkout], [], [], GYM_USER);
    const without = old.p_programs.map(({ local_id: _id, share_origin: _origin, ...rest }) => rest);
    await db.query(`select public.replace_user_data($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb)`,
      [JSON.stringify(without), JSON.stringify(old.p_workouts), "[]", "[]"]);
    const legacy = await pull(GYM_USER);
    eq(legacy.programs.length === 1 && legacy.programs[0].id !== fullProgram.id && legacy.programs[0].shareOrigin === undefined, true,
      "backup from an older app: the program reads back under its row id, with no origin");
    eq(legacy.workouts[0]?.programId, legacy.programs[0]?.id, "backup from an older app: its session still points at it");
    await backup(GYM_USER, [], [], [], []);
  }

  // A backup from an app before 0048 carries neither a custom exercise's id nor
  // its deletion: it reads back live and known by its name, as it always was.
  {
    await as(GYM_USER);
    const old = toReplaceUserDataPayload([], [], [], [recreated], GYM_USER);
    const without = old.p_custom.map(({ local_id: _id, deleted_at: _deleted, ...rest }) => rest);
    await db.query(`select public.replace_user_data($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb)`,
      ["[]", "[]", "[]", JSON.stringify(without)]);
    const legacy = await pull(GYM_USER);
    eq(legacy.custom.map(c => [c.name, c.id ?? null, c.deletedAt ?? null]), [[recreated.name, null, null]],
      "backup from an older app: a custom exercise reads back live, known by its name");
    await backup(GYM_USER, [], [], [], []);
  }

  // A backup from an app before 0077 sends no cycles: each program's stay as
  // stored, so a second phone not yet updated doesn't wipe them. One from 0077
  // on always sends the key, null for none.
  {
    await backup(GYM_USER, [fullProgram], [], [], []);
    const old = toReplaceUserDataPayload([fullProgram], [], [], [], GYM_USER);
    const without = old.p_programs.map(({ cycles: _cycles, ...rest }) => rest);
    await db.query(`select public.replace_user_data($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb)`,
      [JSON.stringify(without), "[]", "[]", "[]"]);
    eq((await pull(GYM_USER)).programs[0]?.cycles, fullProgram.cycles, "backup from an app before 0077: the cycles stored stay");
    await backup(GYM_USER, [{ ...fullProgram, cycles: undefined }], [], [], []);
    eq((await pull(GYM_USER)).programs[0]?.cycles, undefined, "a backup sending none: none");
    await backup(GYM_USER, [], [], [], []);
  }

  // ─── 3. Who reads whose training ──────────────────────────────────────────
  const training = async (of: string) =>
    (await db.query<{ j: Record<string, unknown[]> & { backed_up_at: string | null } | null }>(
      `select public.get_client_training($1) as j`, [of])).rows[0].j;

  await as(TRAINER);
  const read = await training(CLIENT);
  eq(read !== null, true, "access: a connected trainer reads a client's training");
  if (read) {
    const { programs, workouts } = snapshotFromRows(read.programs as ProgramRow[], read.workouts as WorkoutRow[]);
    eq([programs.length, workouts.length, read.journal.length, read.custom.length], [2, 4, 1, 3],
      "access: all four lists come through");
    const theirCustoms = (read.custom as CustomExerciseRow[]).map(customFromRow);
    eq(theirCustoms.filter(c => c.name === fullCustom.name).map(c => [c.id, c.deletedAt ?? null]).sort(),
      [[fullCustom.id, fullCustom.deletedAt], [recreated.id, null]].sort(),
      "access: the trainer reads a deleted exercise as deleted and a new one of its name apart from it, by their ids");
    eq(workouts.filter(w => w.programId).every(w => programs.some(p => p.id === w.programId)), true,
      "access: every program session points at a program in the same read");
    eq(programs.map(p => p.id).sort(), [fullProgram.id, bareProgram.id].sort(),
      "access: the trainer reads the client's programs under the client's own ids, the same from one backup to the next");
    eq(workouts.map(w => w.workoutName), ["Run", "Push", "Upper", "Push"], "access: workouts newest first");
    eq(workouts.map(w => w.programId === undefined), [false, false, false, true],
      "access: the trainer sees the legacy session as legacy too, so it counts towards its program");
    const syncedAgo = Date.now() - Date.parse(read.backed_up_at ?? "");
    eq(syncedAgo >= 0 && syncedAgo < 60_000, true, "access: backed_up_at is the last backup's time");
  }
  const active = async (ids: string[]) =>
    (await db.query<{ user_id: string; name: string }>(`select * from public.get_clients_active_programs($1::uuid[])`, [ids])).rows;
  eq(await active([CLIENT, STRANGER, GYM_USER, COACHED_PT]), [{ user_id: CLIENT, name: fullProgram.name }],
    "access: active programs only for people the trainer may read");

  const coached = await training(COACHED_PT);
  eq(coached && [coached.programs.length, coached.backed_up_at], [0, null],
    "access: a trainer taken on as a client reads like anyone else (nothing backed up: empty, no sync time)");

  // Compare on a client's Progress tab (user request, 2026-10-15): the trainer
  // is offered the same programs to compare as the client is on their own
  // phone, each run with the same sessions in it. The client finished Upper
  // Lower in the summer and is on Push Pull Legs again, whose run in the spring
  // is kept in `runs` (0047): without that column the earlier run never reached
  // the trainer, and only the finished program was offered.
  {
    const cycle = ["Push", "Rest", "Legs", "Rest", "Pull", "Rest", "Rest"];
    const days = ["d0", "d1", "d2", "d3", "d4", "d5", "d6"];
    const ppl: SavedProgram = {
      id: "PPL", name: "Push Pull Legs", totalWeeks: 8, currentWeek: 5, status: "active",
      startDate: "14 Sep 2026", trainingDays: 3, cycleDays: 7, cyclePattern: cycle, dayIds: days,
      workouts: { "0:Push": [{ id: "e1", name: "Barbell Bench Press", sets: [] }] },
      runs: [{
        startDate: "02 Mar 2026", totalWeeks: 8, cycleDays: 7, cyclePattern: cycle, dayIds: days,
        currentWeek: 8, status: "completed", endDate: "2026-04-26",
      }],
    };
    const ul: SavedProgram = {
      id: "UL", name: "Upper Lower", totalWeeks: 8, currentWeek: 8, status: "completed",
      startDate: "01 Jun 2026", completedDate: "26 Jul 2026", trainingDays: 2, cycleDays: 7,
      cyclePattern: ["Upper", "Lower", "Rest", "Rest", "Rest", "Rest", "Rest"], dayIds: days,
      workouts: { "0:Upper": [{ id: "u1", name: "Barbell Bench Press", sets: [] }] },
    };
    const lifted = (id: string, programId: string, date: string, workoutName: string): CompletedWorkout => ({
      id, date, completedAt: `${date}T08:00:00.000Z`, workoutName, durationSeconds: 3600, programId, dayId: "d0",
      exercises: [{ name: "Barbell Bench Press", notes: "", sets: [{ type: "working", weight: "80", reps: "8", done: true }] }],
    });
    const history = [
      lifted("now-2", "PPL", "2026-09-21", "Push"), lifted("now-1", "PPL", "2026-09-14", "Push"),
      lifted("ul-2", "UL", "2026-06-08", "Upper"), lifted("ul-1", "UL", "2026-06-01", "Upper"),
      lifted("spring-1", "PPL", "2026-03-02", "Push"),
    ];
    // Sessions by date: a backup gives workouts new ids (programs keep theirs,
    // 0044), and a trainer's page only ever opens the ids of its own copy.
    const offered = (programs: SavedProgram[], workouts: CompletedWorkout[]) => {
      const view = (v: ProgramRunView) => ({ ...v.ref, finished: v.finished, sessions: v.sessions.map(w => w.date).sort() });
      const green = greenRunFor({ kind: "current" }, programs, workouts);
      return { green: green && view(green), blue: compareCandidates(programs, workouts, green?.ref ?? null).map(view) };
    };
    const own = offered([ppl, ul], history);
    eq([own.green?.programId, own.blue.map(b => `${b.programId}:${b.run}`)], ["PPL", ["UL:latest", "PPL:0"]],
      "compare: the client is offered the finished program and the spring run of the one on the go");

    await backup(COACHED_PT, [ppl, ul], history, [], []);
    await as(TRAINER);
    const theirs = await training(COACHED_PT);
    const seen = theirs ? snapshotFromRows(theirs.programs as ProgramRow[], theirs.workouts as WorkoutRow[]) : null;
    eq(seen && offered(seen.programs, seen.workouts), own,
      "compare: the trainer, on the client's Progress tab, is offered the same, each run with the same sessions");
  }
  eq(await training(TRAINER), null, "access: nobody reads themselves through it");
  eq(await training("99999999-0000-4000-8000-000000000009"), null, "access: an unknown account gives nothing");

  await as(STRANGER);
  eq(await training(CLIENT), null, "access: an unconnected trainer gets nothing");
  eq(await active([CLIENT]), [], "access: ...and no active program either");
  await as(PENDING_PT);
  eq(await training(CLIENT), null, "access: a trainer whose request is still pending gets nothing");
  await as(CLIENT);
  eq(await training(TRAINER), null, "access: a gym user can't read their trainer");
  await as(GYM_USER);
  eq(await training(CLIENT), null, "access: a gym user can't read another gym user");
  await as(null);
  let refused = false;
  try { await training(CLIENT); } catch { refused = true; }
  eq(refused, true, "access: signed out is an error, not an empty answer");

  await db.query(`delete from public.connections where requester_id = $1 and addressee_id = $2`, [CLIENT, TRAINER]);
  await as(TRAINER);
  eq(await training(CLIENT), null, "access: removing the connection ends it");
  await connect(CLIENT, TRAINER);
  await db.query(`update public.profiles set account_type = 'user' where id = $1`, [TRAINER]);
  eq(await training(CLIENT), null, "access: a trainer who switches to gym user loses it");

  // ─── 4. Sending a review back (0034) ──────────────────────────────────────
  // Rows written straight in, as the app writes them through the API: the
  // request, then the builder's saves (a draft_snapshot patch), then the RPC.
  const askForReview = async (sender: string, recipient: string, groupId: string | null = null) =>
    (await db.query<{ id: string }>(
      `insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key, group_id)
       values ($1, $2, 'review', 'program_1', 'Original', '{"name":"Original"}'::jsonb, 'k', $3) returning id`,
      [sender, recipient, groupId])).rows[0].id;
  const saveDraft = (id: string, name: string) =>
    db.query(`update public.shared_programs set draft_snapshot = $2::jsonb where id = $1`, [id, JSON.stringify({ name })]);
  type ReviewState = { draft: string | null; returned: string | null; isReturned: boolean; isAccepted: boolean };
  const stateOf = async (id: string): Promise<ReviewState> => (await db.query<ReviewState>(
    `select draft_snapshot->>'name' as draft, returned_snapshot->>'name' as returned,
            returned_at is not null as "isReturned", accepted_at is not null as "isAccepted"
       from public.shared_programs where id = $1`, [id])).rows[0];
  const sendBack = async (as_: string | null, id: string): Promise<boolean> => {
    await as(as_);
    try { await db.query(`select public.return_shared_review($1)`, [id]); return true; } catch { return false; }
  };
  const accept = (id: string) => db.query(`update public.shared_programs set accepted_at = now() where id = $1`, [id]);

  // 1:1: CLIENT asks TRAINER.
  const direct = await askForReview(CLIENT, TRAINER);
  await saveDraft(direct, "Draft 1");
  eq(await stateOf(direct), { draft: "Draft 1", returned: null, isReturned: false, isAccepted: false },
    "review: a builder save is a draft, not something the client can see");
  eq(await sendBack(TRAINER, direct), true, "review: the trainer can send it back");
  eq(await stateOf(direct), { draft: null, returned: "Draft 1", isReturned: true, isAccepted: false },
    "review: Send Back hands over the draft and clears it");
  await accept(direct);
  await saveDraft(direct, "Draft 2");
  eq((await stateOf(direct)).returned, "Draft 1", "review: an edit after sending back doesn't reach the client until it's sent");
  eq(await sendBack(TRAINER, direct), true, "review: the trainer can send an update");
  eq(await stateOf(direct), { draft: null, returned: "Draft 2", isReturned: true, isAccepted: false },
    "review: Send Update hands over the new version and reopens Accept");
  eq(await sendBack(TRAINER, direct), true, "review: sending again with no new edits is allowed");
  eq((await stateOf(direct)).returned, "Draft 2", "review: ...and keeps what was sent, rather than blanking it");
  eq(await sendBack(CLIENT, direct), false, "review: the person who asked can't send their own request back");
  eq(await sendBack(STRANGER, direct), false, "review: nobody else can send it back");
  eq(await sendBack(null, direct), false, "review: signed out can't send it back");

  // A group review: GYM_USER asks the group STRANGER owns. It's addressed to
  // the owner, but any accepted trainer of the group may send it back.
  const gid = (await db.query<{ id: string }>(
    `insert into public.groups (owner_id, name) values ($1, 'Gym') returning id`, [STRANGER])).rows[0].id;
  await db.query(
    `insert into public.group_members (group_id, user_id, role, accepted_at) values
       ($1, $2, 'member', now()), ($1, $3, 'trainer', now()), ($1, $4, 'trainer', null)`,
    [gid, GYM_USER, COACHED_PT, PENDING_PT]);
  const inGroup = await askForReview(GYM_USER, STRANGER, gid);
  await saveDraft(inGroup, "Coach's edit");
  eq(await sendBack(PENDING_PT, inGroup), false, "review: a trainer who hasn't accepted the group's invite can't send it back");
  eq(await sendBack(GYM_USER, inGroup), false, "review: the member who asked can't send it back");
  eq(await sendBack(TRAINER, inGroup), false, "review: a trainer outside the group can't send it back");
  eq(await sendBack(COACHED_PT, inGroup), true, "review: a trainer of the group who isn't its owner can send it back");
  eq((await stateOf(inGroup)).returned, "Coach's edit", "review: ...handing over that trainer's edits");

  // The trainer's comments go with the version sent back, in the same step
  // (0054): Send Back's box, blank for none, which clears the last version's.
  // A build from before 0054 names the review alone and leaves them as they are.
  const commentsOf = async (id: string) => (await db.query<{ c: string | null }>(
    `select trainer_comments as c from public.shared_programs where id = $1`, [id])).rows[0].c;
  const sendBackWith = async (as_: string | null, id: string, comments: string | null): Promise<boolean> => {
    await as(as_);
    try { await db.query(`select public.return_shared_review($1, $2)`, [id, comments]); return true; } catch { return false; }
  };
  await saveDraft(direct, "Draft 3");
  eq(await sendBackWith(TRAINER, direct, "  Kept your rest days  "), true, "comments: Send Back takes them");
  eq({ returned: (await stateOf(direct)).returned, comments: await commentsOf(direct) }, { returned: "Draft 3", comments: "Kept your rest days" },
    "comments: ...with the version they're about, trimmed");
  eq(await sendBack(TRAINER, direct), true, "comments: an older build's Send Back still works");
  eq(await commentsOf(direct), "Kept your rest days", "comments: ...and leaves them as they were");
  eq(await sendBackWith(TRAINER, direct, "   "), true, "comments: an update with a blank box goes");
  eq(await commentsOf(direct), null, "comments: ...and takes the last version's off");
  eq(await sendBackWith(TRAINER, direct, "x".repeat(1001)), false, "comments: more than 1000 characters is refused");
  eq(await commentsOf(direct), null, "comments: ...sending nothing");
  eq(await sendBackWith(CLIENT, direct, "Fine by me"), false, "comments: the person who asked can't write them");
  eq(await sendBackWith(COACHED_PT, inGroup, "From the group's trainer"), true, "comments: a group's trainer can send them");
  eq(await commentsOf(inGroup), "From the group's trainer", "comments: ...on the group's review");

  // Comments alone are an answer too (0054; user request, 2026-11-06). Sent
  // back with nothing changed, it has no copy sent back (the app's noChanges:
  // Got it, not Accept); once back, comments with no new edit keep the accept,
  // since it's the version they took; changes reopen it.
  const asIs = await askForReview(CLIENT, TRAINER);
  eq(await sendBackWith(TRAINER, asIs, "Looks good as it is"), true, "no changes: sent back with comments alone");
  eq(await stateOf(asIs), { draft: null, returned: null, isReturned: true, isAccepted: false }, "no changes: ...with no copy sent back");
  await accept(asIs);
  eq(await sendBackWith(TRAINER, asIs, "One more thing"), true, "no changes: another comment");
  eq(await stateOf(asIs), { draft: null, returned: null, isReturned: true, isAccepted: true }, "no changes: ...keeps their Got it");
  await saveDraft(asIs, "Changed after all");
  eq(await sendBackWith(TRAINER, asIs, ""), true, "no changes: then changes");
  eq(await stateOf(asIs), { draft: null, returned: "Changed after all", isReturned: true, isAccepted: false },
    "no changes: ...which reopen Accept");
  await accept(asIs);
  eq(await sendBackWith(TRAINER, asIs, "A note on them"), true, "comments: a comment on changes they've taken");
  eq((await stateOf(asIs)).isAccepted, true, "comments: ...leaves them taken");

  // A trainer's message as they remove a review without sending it back
  // (0053): only through set_review_removal_note, only the review's trainer,
  // and only while it hasn't been sent back.
  const noteOf = async (id: string) => (await db.query<{ note: string | null }>(
    `select removal_note as note from public.shared_programs where id = $1`, [id])).rows[0].note;
  const setNote = async (as_: string | null, id: string, note: string | null): Promise<number | string> => {
    await as(as_);
    try {
      return (await db.query<{ n: number }>(`select public.set_review_removal_note($1, $2) as n`, [id, note])).rows[0].n;
    } catch (e) {
      return (e as Error).message;
    }
  };
  const toRemove = await askForReview(CLIENT, TRAINER);
  eq(await setNote(TRAINER, toRemove, "  Not taking reviews this month  "), 1, "removal note: the review's trainer can leave one");
  eq(await noteOf(toRemove), "Not taking reviews this month", "removal note: ...trimmed");
  eq(await setNote(CLIENT, toRemove, "Looks fine to me"), 0, "removal note: the person who asked can't write their own");
  eq(await setNote(STRANGER, toRemove, "x"), 0, "removal note: nor can anyone else");
  eq(await noteOf(toRemove), "Not taking reviews this month", "removal note: ...so it's still the trainer's");
  eq(/not authenticated/.test(String(await setNote(null, toRemove, "x"))), true, "removal note: signed out can't");
  eq(/too long/.test(String(await setNote(TRAINER, toRemove, "x".repeat(501)))), true, "removal note: over 500 characters is refused");
  eq(await setNote(TRAINER, toRemove, "   "), 1, "removal note: a blank one clears it (as a restore does)");
  eq(await noteOf(toRemove), null, "removal note: ...to nothing, not an empty string");
  eq(await setNote(TRAINER, direct, "Too late"), 0, "removal note: not on one already sent back");
  const groupToRemove = await askForReview(GYM_USER, STRANGER, gid);
  eq(await setNote(COACHED_PT, groupToRemove, "Ask in the group chat first"), 1, "removal note: a trainer of the group can leave one on its review");
  eq(await setNote(STRANGER, groupToRemove, "From the owner"), 1, "removal note: ...and so can the group's owner");
  eq(await setNote(PENDING_PT, groupToRemove, "x"), 0, "removal note: not a trainer still to accept the group's invite");
  eq(await setNote(GYM_USER, groupToRemove, "x"), 0, "removal note: nor the member who asked");
  eq(await setNote(TRAINER, groupToRemove, "x"), 0, "removal note: nor a trainer outside the group");
  eq(await noteOf(groupToRemove), "From the owner", "removal note: ...leaving the group trainers' one");

  // ─── 5. The group limits (0042) ───────────────────────────────────────────
  // An account creates at most 3 groups and is in at most 3 of other people's,
  // the two counted apart. Only ACCEPTING counts toward the second, so an
  // invite can still be sent to someone at the limit. A group holds at most 10
  // people, its owner and anyone still to answer an invite included.
  const LIMITED = "ffffffff-0000-4000-8000-000000000007"; // runs groups and joins others'
  const INVITER = "ffffffff-0000-4000-8000-000000000008"; // invites LIMITED
  const INVITER2 = "ffffffff-0000-4000-8000-000000000009"; // ...and so does this one
  for (const id of [LIMITED, INVITER, INVITER2]) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);
    await db.query(`update public.profiles set account_type = 'pt' where id = $1`, [id]);
  }
  await connect(INVITER, LIMITED);
  await connect(INVITER2, LIMITED);
  const newGroup = async (owner: string, name: string, members: string[] = []) => {
    await as(owner);
    return (await db.query<{ id: string }>(`select public.create_group($1, $2::uuid[]) as id`, [name, members])).rows[0].id;
  };
  const joinGroup = async (uid: string, groupId: string) => {
    await as(uid);
    await db.query(`select public.accept_group_invite($1)`, [groupId]);
  };
  const setMembers = async (owner: string, groupId: string, members: string[]) => {
    await as(owner);
    await db.query(`select public.set_group_members($1, $2::uuid[])`, [groupId, members]);
  };
  /** The refusal's message, or null when it went through. */
  const refusal = async (run: () => Promise<unknown>): Promise<string | null> => {
    try { await run(); return null; } catch (e) { return (e as Error).message; }
  };
  const ownedBy = async (uid: string) => (await db.query<{ n: number }>(
    `select count(*)::int as n from public.groups where owner_id = $1`, [uid])).rows[0].n;
  const joinedBy = async (uid: string) => (await db.query<{ n: number }>(
    `select count(*)::int as n from public.group_members m join public.groups g on g.id = m.group_id
      where m.user_id = $1 and m.accepted_at is not null and g.owner_id <> $1`, [uid])).rows[0].n;
  const isPending = async (groupId: string, uid: string) => (await db.query<{ p: boolean }>(
    `select accepted_at is null as p from public.group_members where group_id = $1 and user_id = $2`, [groupId, uid])).rows[0]?.p;
  const sizeOf = async (groupId: string) => (await db.query<{ n: number }>(
    `select count(*)::int as n from public.group_members where group_id = $1`, [groupId])).rows[0].n;

  // Creating: three, and no more.
  const own: string[] = [];
  for (let i = 1; i <= 3; i++) own.push(await newGroup(LIMITED, `Own ${i}`));
  eq(await refusal(() => newGroup(LIMITED, "Own 4")), "group_limit_reached", "group limits: creating a 4th is refused");
  eq((await db.query(`select 1 from public.groups where name = 'Own 4'`)).rows.length, 0,
    "group limits: ...and leaves no ownerless group behind");

  // Joining: three of other people's, whatever you've made yourself.
  const invites = [];
  for (const name of ["Invite A", "Invite B", "Invite C"]) invites.push(await newGroup(INVITER, name, [LIMITED]));
  const inviteD = await newGroup(INVITER2, "Invite D", [LIMITED]);
  eq(await joinedBy(LIMITED), 0, "group limits: pending invites don't count");
  for (const g of invites) eq(await refusal(() => joinGroup(LIMITED, g)), null, "group limits: joining up to three goes through");
  eq([await ownedBy(LIMITED), await joinedBy(LIMITED)], [3, 3],
    "group limits: ...beside three of your own, the two counted apart");
  eq(await refusal(() => joinGroup(LIMITED, inviteD)), "group_limit_reached", "group limits: accepting a 4th is refused");
  eq(await isPending(inviteD, LIMITED), true, "group limits: ...and the invite is still there to accept later");

  let inviteE = "";
  eq(await refusal(async () => { inviteE = await newGroup(INVITER2, "Invite E", [LIMITED]); }), null,
    "group limits: someone at the limit can still be invited");
  eq(inviteE ? await isPending(inviteE, LIMITED) : undefined, true, "group limits: ...as a pending invite");
  await db.query(`update public.group_members set role = 'trainer' where group_id = $1 and user_id = $2`, [invites[0], LIMITED]);
  eq(await joinedBy(LIMITED), 3, "group limits: a role change at the limit isn't refused");

  await db.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [invites[0], LIMITED]);
  eq(await refusal(() => joinGroup(LIMITED, inviteD)), null, "group limits: leaving a group makes room to accept");
  await db.query(`delete from public.groups where id = $1`, [own[0]]);
  eq(await refusal(() => newGroup(LIMITED, "Own 4")), null, "group limits: deleting one of your groups makes room to create");
  eq([await ownedBy(LIMITED), await joinedBy(LIMITED)], [3, 3], "group limits: back at three and three");

  // A group's size: ten people, counting its owner and every invite.
  const crowd = Array.from({ length: 11 }, (_, i) => `ffffffff-0000-4000-8000-0000000003${String(i).padStart(2, "0")}`);
  for (const id of crowd) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);
    await connect(INVITER2, id);
  }
  let ten = "";
  eq(await refusal(async () => { ten = await newGroup(INVITER2, "Ten", crowd.slice(0, 9)); }), null,
    "group size: an owner and nine others go in");
  eq(await sizeOf(ten), 10, "group size: ...ten people, the invites still pending among them");
  eq(await refusal(() => setMembers(INVITER2, ten, crowd.slice(0, 10))), "group_full", "group size: inviting an 11th is refused");
  eq(await sizeOf(ten), 10, "group size: ...and the save changes nothing else");
  eq(await refusal(() => db.query(`insert into public.group_members (group_id, user_id) values ($1, $2)`, [ten, crowd[10]])),
    "group_full", "group size: ...however the row arrives");
  eq(await refusal(() => setMembers(INVITER2, ten, crowd.slice(0, 9))), null,
    "group size: saving a full group as it is goes through (a rename, a new photo)");
  eq(await refusal(() => joinGroup(crowd[0], ten)), null, "group size: accepting into a full group goes through: the invite held the place");
  await as(crowd[1]);
  await db.query(`select public.decline_group_invite($1)`, [ten]);
  eq(await refusal(() => setMembers(INVITER2, ten, [crowd[0], ...crowd.slice(2, 10)])), null,
    "group size: an invite declined makes room for someone else");
  eq(await refusal(() => setMembers(INVITER2, ten, [crowd[0], ...crowd.slice(3, 11)])), null,
    "group size: taking one invite back and adding someone in the same save goes through");
  eq(await sizeOf(ten), 10, "group size: ...still ten");
  await db.query(`delete from public.groups where id = $1`, [inviteE]);
  eq(await refusal(() => newGroup(INVITER2, "Eleven", crowd.slice(0, 10))), "group_full", "group size: creating with ten others is refused");
  eq((await db.query(`select 1 from public.groups where name = 'Eleven'`)).rows.length, 0,
    "group size: ...and leaves no group behind");

  // ─── 6. Units (0036) ──────────────────────────────────────────────────────
  // A trainer reads a client's unit with their training, and the send /
  // review warnings read the unit of anyone they're connected to or share a
  // group with. Nobody else's comes back.
  const setUnit = async (uid: string, unit: "kg" | "lb") => {
    await as(uid); // the owner writes their own, as lib/cloud.ts pushUnit does
    await db.query(`update public.profiles set unit = $1 where id = auth.uid()`, [unit]);
  };
  await db.query(`update public.profiles set account_type = 'pt' where id = $1`, [TRAINER]);
  await setUnit(CLIENT, "lb");
  await setUnit(GYM_USER, "lb");
  await as(TRAINER);
  eq((await training(CLIENT))?.unit, "lb", "units: a client's training carries the unit they log in");
  await setUnit(CLIENT, "kg");
  await as(TRAINER);
  eq((await training(CLIENT))?.unit, "kg", "units: ...and follows a change to it");

  const unitsFor = async (viewer: string, ids: string[]) => {
    await as(viewer);
    const rows = (await db.query<{ user_id: string; unit: string }>(
      `select * from public.get_people_units($1::uuid[])`, [ids])).rows;
    return Object.fromEntries(rows.map(r => [r.user_id, r.unit]));
  };
  eq(await unitsFor(TRAINER, [CLIENT, STRANGER]), { [CLIENT]: "kg" }, "units: a connection's unit, and nobody unconnected");
  eq(await unitsFor(PENDING_PT, [CLIENT]), {}, "units: a pending connection gets nothing");
  eq(await unitsFor(COACHED_PT, [GYM_USER]), { [GYM_USER]: "lb" }, "units: someone you share a group with (not a connection)");
  eq(await unitsFor(PENDING_PT, [GYM_USER]), {}, "units: an invite you haven't accepted shares nothing");
  eq(await unitsFor(CLIENT, [CLIENT]), {}, "units: never your own, which the phone already knows");

  // ─── 7. Archiving (0037) ──────────────────────────────────────────────────
  // An archived SEND is hidden from the people it went to as well, so only
  // the sender or a trainer of its group may do it; an archived REVIEW only
  // tidies the trainers' list, so only they may, never the person who asked.
  // Rows the caller may not touch are skipped, and the count says so.
  const sendShare = async (sender: string, recipient: string, key: string, groupId: string | null = null) =>
    (await db.query<{ id: string }>(
      `insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key, group_id)
       values ($1, $2, 'share', 'program_9', 'Block', '{"name":"Block"}'::jsonb, $3, $4) returning id`,
      [sender, recipient, key, groupId])).rows[0].id;
  /** How many rows moved, or null when the call raised. */
  const setArchived = async (as_: string | null, ids: string[], archived = true): Promise<number | null> => {
    await as(as_);
    try {
      return (await db.query<{ n: number }>(`select public.set_share_archived($1::uuid[], $2) as n`, [ids, archived])).rows[0].n;
    } catch {
      return null;
    }
  };
  const archivedCount = async (ids: string[]) => (await db.query<{ n: number }>(
    `select count(*)::int as n from public.shared_programs where id = any($1::uuid[]) and archived_at is not null`, [ids])).rows[0].n;

  const direct1 = await sendShare(TRAINER, CLIENT, "send-1");
  eq(await setArchived(CLIENT, [direct1]), 0, "archive: the person a program was sent to can't archive the send");
  eq(await setArchived(STRANGER, [direct1]), 0, "archive: nor can anyone else");
  eq(await setArchived(TRAINER, [direct1]), 1, "archive: the sender can");
  eq(await archivedCount([direct1]), 1, "archive: ...and it's archived");
  eq(await setArchived(TRAINER, [direct1], false), 1, "archive: the sender can restore it");
  eq(await archivedCount([direct1]), 0, "archive: ...which clears it");

  // A group send: one row per member, sent by the owner. A trainer of the
  // group who didn't send it can archive it too, as they can remove it.
  const groupSend = [await sendShare(STRANGER, GYM_USER, "send-2", gid), await sendShare(STRANGER, COACHED_PT, "send-2", gid)];
  eq(await setArchived(GYM_USER, groupSend), 0, "archive: a member can't archive a group's send");
  eq(await setArchived(PENDING_PT, groupSend), 0, "archive: a trainer who hasn't accepted the invite can't");
  eq(await setArchived(TRAINER, groupSend), 0, "archive: a trainer outside the group can't");
  eq(await setArchived(COACHED_PT, groupSend), 2, "archive: a trainer of the group can, the whole send in one call");
  eq(await setArchived(STRANGER, groupSend, false), 2, "archive: the owner restores it, every row");
  eq(await setArchived(TRAINER, [direct1, ...groupSend]), 1, "archive: only the rows the caller may archive move");
  await setArchived(TRAINER, [direct1], false);

  // Reviews: `direct` is CLIENT asking TRAINER, `inGroup` GYM_USER asking the group.
  // The app no longer archives a review (it's reviewed or removed, 2026-11-05),
  // but the server still allows its trainer to, so who may is still pinned.
  eq(await setArchived(CLIENT, [direct]), 0, "archive: the person who asked can't archive their own request");
  eq(await setArchived(TRAINER, [direct]), 1, "archive: the review's trainer can");
  eq(await setArchived(TRAINER, [direct], false), 1, "archive: ...and restore it");
  eq(await setArchived(GYM_USER, [inGroup]), 0, "archive: a member can't archive their own group review");
  eq(await setArchived(TRAINER, [inGroup]), 0, "archive: a trainer outside the group can't archive its review");
  eq(await setArchived(COACHED_PT, [inGroup]), 1, "archive: a trainer of the group can archive its review");
  eq(await setArchived(STRANGER, [inGroup], false), 1, "archive: another trainer of it can restore it");
  eq(await setArchived(null, [direct1]), null, "archive: signed out is an error");

  // ─── 8. Custom exercise media (0038) ──────────────────────────────────────
  // A custom exercise's photo and video go wherever its program goes, so
  // anyone may read them; only their author may write, and only in their own
  // folder. Storage has no functions to call, so the policies are the rule,
  // and they're checked here as the API's own `authenticated` role (Supabase
  // grants it the public tables; the group-photo policy reads groups).
  eq((await db.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'exercise-media'`)).rows[0],
    { public: true, file_size_limit: 52428800, allowed_mime_types: ["image/jpeg", "image/png", "video/mp4", "video/quicktime"] },
    "exercise media: a public bucket for photos and clips, capped at 50 MB");
  await db.exec(`
    grant usage on schema storage to authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
    grant usage on schema public to authenticated;
    grant select on all tables in schema public to authenticated;
  `);
  /** Run as `uid` through the API role; the error message, or null. */
  const asApi = async (uid: string, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec("set role authenticated");
    try {
      await db.query(sql, params);
      return null;
    } catch (e) {
      return (e as Error).message;
    } finally {
      await db.exec("reset role");
    }
  };
  const putMedia = (uid: string, path: string) =>
    asApi(uid, `insert into storage.objects (bucket_id, name, owner) values ('exercise-media', $1, $2)`, [path, uid]);
  eq(await putMedia(TRAINER, `${TRAINER}/exercise_icon_1.jpg`), null, "exercise media: you can upload into your own folder");
  eq(/row-level security/.test((await putMedia(TRAINER, `${CLIENT}/exercise_icon_2.jpg`)) ?? ""), true,
    "exercise media: ...and not into anyone else's");
  eq(/row-level security/.test((await putMedia(TRAINER, `exercise_icon_3.jpg`)) ?? ""), true,
    "exercise media: ...nor outside a folder");
  // Everyone reads a photo or clip by its link, which a public bucket serves
  // without asking any policy. Through the API an account lists its own files
  // and nobody else's (0064: listing handed out every user id).
  const listed = async (uid: string) => {
    await as(uid);
    await db.exec("set role authenticated");
    try {
      return (await db.query<{ n: number }>(
        `select count(*)::int as n from storage.objects where bucket_id = 'exercise-media' and name = $1`, [`${TRAINER}/exercise_icon_1.jpg`])).rows[0].n;
    } finally {
      await db.exec("reset role");
    }
  };
  eq(await listed(TRAINER), 1, "exercise media: its author lists it, as deleting an account does");
  eq(await listed(CLIENT), 0, "exercise media: nobody else lists it through the API (they read it by its link)");
  await asApi(CLIENT, `delete from storage.objects where bucket_id = 'exercise-media' and name = $1`, [`${TRAINER}/exercise_icon_1.jpg`]);
  eq((await db.query(`select 1 from storage.objects where name = $1`, [`${TRAINER}/exercise_icon_1.jpg`])).rows.length, 1,
    "exercise media: only its author can delete it");

  // ─── 8b. Group photos (0030, fixed by 0045) ───────────────────────────────
  // Only a group's owner may write inside "<groupId>/". 0030's check looked the
  // group up with an unqualified `name`, which inside `from public.groups`
  // is the GROUP's name, not the object's path, so nobody could ever upload
  // one and every Save with a photo failed. The owner here is STRANGER, of
  // "Gym" above; GYM_USER is a member of it and COACHED_PT one of its trainers.
  const groupPhoto = `${gid}/avatar`;
  const putGroupPhoto = (uid: string, path = groupPhoto) =>
    asApi(uid, `insert into storage.objects (bucket_id, name, owner) values ('group-avatars', $1, $2)`, [path, uid]);
  eq(await putGroupPhoto(STRANGER), null, "group photo: its owner can upload it");
  // A refused update changes nothing without an error, so each writes a
  // different value and the row says whose landed.
  const photoOwner = async () => (await db.query<{ owner: string }>(
    `select owner from storage.objects where bucket_id = 'group-avatars' and name = $1`, [groupPhoto])).rows[0]?.owner;
  const touchPhoto = (uid: string, mark: string) =>
    asApi(uid, `update storage.objects set owner = $2 where bucket_id = 'group-avatars' and name = $1`, [groupPhoto, mark]);
  await touchPhoto(STRANGER, COACHED_PT);
  eq(await photoOwner(), COACHED_PT, "group photo: its owner can replace it (an upsert is an update)");
  await touchPhoto(GYM_USER, GYM_USER);
  eq(await photoOwner(), COACHED_PT, "group photo: ...and a member can't");
  eq(/row-level security/.test((await putGroupPhoto(COACHED_PT, `${gid}/other`)) ?? ""), true,
    "group photo: a trainer of the group can't, only its owner");
  eq(/row-level security/.test((await putGroupPhoto(GYM_USER, `${gid}/other`)) ?? ""), true,
    "group photo: nor a member");
  eq(/row-level security/.test((await putGroupPhoto(TRAINER, `${gid}/other`)) ?? ""), true,
    "group photo: nor someone outside it");
  await asApi(GYM_USER, `delete from storage.objects where bucket_id = 'group-avatars' and name = $1`, [groupPhoto]);
  eq((await db.query(`select 1 from storage.objects where bucket_id = 'group-avatars' and name = $1`, [groupPhoto])).rows.length, 1,
    "group photo: only its owner can delete it");
  {
    // Deleting a group (lib/groups.ts:deleteGroup) takes its photo first: the
    // owner can while the group is there, and nobody can through the API once
    // it's gone, since the policy finds the owner on the group row.
    const tempGroup = async (name: string) => (await db.query<{ id: string }>(
      `insert into public.groups (owner_id, name) values ($1, $2) returning id`, [STRANGER, name])).rows[0].id;
    const photoLeft = async (path: string) =>
      (await db.query(`select 1 from storage.objects where bucket_id = 'group-avatars' and name = $1`, [path])).rows.length;
    const deletePhoto = (path: string) =>
      asApi(STRANGER, `delete from storage.objects where bucket_id = 'group-avatars' and name = $1`, [path]);

    const going = await tempGroup("Going");
    await putGroupPhoto(STRANGER, `${going}/avatar`);
    await deletePhoto(`${going}/avatar`);
    eq(await photoLeft(`${going}/avatar`), 0, "group photo: its owner deletes it while the group is there (Delete Group, Delete Account)");
    await db.query(`delete from public.groups where id = $1`, [going]);

    const gone = await tempGroup("Gone");
    await putGroupPhoto(STRANGER, `${gone}/avatar`);
    await db.query(`delete from public.groups where id = $1`, [gone]);
    await deletePhoto(`${gone}/avatar`);
    eq(await photoLeft(`${gone}/avatar`), 1, "group photo: ...and can't once the group is gone, so it goes first");
    await db.query(`delete from storage.objects where bucket_id = 'group-avatars' and name = $1`, [`${gone}/avatar`]);
  }

  // ─── 9. Who may change which columns of a shared program (0039) ──────────
  // Through the API, with their own login, a party to a row could change any
  // of it. Now each may change only what the app changes for them; the rest
  // is the security-definer functions' alone. Run as the API role, which
  // Supabase grants every table in public (RLS still decides which rows).
  await db.exec(`
    grant insert, update, delete on all tables in schema public to authenticated;
    grant usage on schema auth to authenticated;
  `);
  const blocked =(msg: string | null) => msg !== null && /can't be changed here|can't start/.test(msg);
  const setRow = (uid: string, id: string, set: string, params: unknown[] = []) =>
    asApi(uid, `update public.shared_programs set ${set} where id = $1`, [id, ...params]);
  const rowOf = async (id: string) => (await db.query<Record<string, unknown>>(
    `select * from public.shared_programs where id = $1`, [id])).rows[0];

  const send9 = await sendShare(TRAINER, CLIENT, "send-9");
  eq(await setRow(CLIENT, send9, "accepted_at = now(), deleted_by_recipient_at = null"), null, "columns: a client accepts a send");
  eq(await setRow(CLIENT, send9, "deleted_by_recipient_at = now(), accepted_at = null"), null, "columns: ...and deletes their copy");
  // That's also turning it down, which the trainer reads as Rejected; only
  // their update re-offers it (0055).
  eq(blocked(await setRow(TRAINER, send9, "deleted_by_recipient_at = null")), true,
    "columns: the trainer can't take back the client's turning it down...");
  eq(await setRow(TRAINER, send9,
    `snapshot = '{"name":"v1b"}'::jsonb, last_edited_at = now(), accepted_at = null, deleted_by_recipient_at = null`), null,
    "columns: ...but an update re-offers it, clearing it");
  eq(blocked(await setRow(TRAINER, send9, "deleted_by_recipient_at = now(), last_edited_at = now()")), true,
    "columns: ...and the trainer can never turn it down for them");
  eq(await setRow(TRAINER, send9, `snapshot = '{"name":"v2"}'::jsonb, program_name = 'v2', last_edited_at = now(), accepted_at = null`), null,
    "columns: the trainer sends an update, re-opening Accept");
  eq(await asApi(TRAINER, `select public.set_share_archived(array[$1]::uuid[], true)`, [send9]), null, "columns: the trainer archives it (the function)");
  eq(blocked(await setRow(CLIENT, send9, "archived_at = null")), true, "columns: the client can't un-archive it");
  eq((await rowOf(send9)).archived_at !== null, true, "columns: ...and it stays archived");
  eq(blocked(await setRow(CLIENT, send9, "sender_id = $2, recipient_id = $3", [CLIENT, STRANGER])), true,
    "columns: the client can't re-address it to someone they aren't connected to");
  eq(blocked(await setRow(TRAINER, send9, "recipient_id = $2", [STRANGER])), true, "columns: nor can the trainer");
  eq(blocked(await setRow(TRAINER, send9, "accepted_at = now()")), true, "columns: the trainer can't accept it for the client");
  eq(blocked(await setRow(CLIENT, send9, `snapshot = '{"name":"mine"}'::jsonb`)), true, "columns: the client can't rewrite what was sent");

  const review9 = (await db.query<{ id: string }>(
    `insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key)
     values ($1, $2, 'review', 'program_1', 'PPL', '{"name":"PPL"}'::jsonb, 'review-9') returning id`, [CLIENT, TRAINER])).rows[0].id;
  eq(await setRow(TRAINER, review9, `draft_snapshot = '{"name":"edit"}'::jsonb, program_name = 'edit', last_edited_at = now()`), null,
    "columns: the trainer saves a review in the builder");
  eq(blocked(await setRow(TRAINER, review9, `returned_snapshot = '{"name":"x"}'::jsonb, returned_at = now()`)), true,
    "columns: ...but can't send it back except through the function");
  eq(blocked(await setRow(TRAINER, review9, "trainer_comments = 'Nice'")), true,
    "columns: ...nor write comments but with a version sent back (0054)");
  eq(await asApi(TRAINER, `select public.return_shared_review($1, $2)`, [review9, "Nice"]), null, "columns: the trainer sends it back with comments (the function)");
  eq(await asApi(TRAINER, `select public.return_shared_review($1)`, [review9]), null, "columns: ...and as an older build does, naming the review alone");
  eq(await setRow(CLIENT, review9, "accepted_at = now()"), null, "columns: the client accepts the changes");
  eq(blocked(await setRow(CLIENT, review9, "returned_at = now()")), true, "columns: the client can't fake a send-back");
  eq(blocked(await setRow(CLIENT, review9, "trainer_comments = 'Great work, me'")), true, "columns: ...or write the trainer's comments");
  eq(blocked(await setRow(CLIENT, review9, "completed_at = now()")), true, "columns: ...or close their own review");
  eq(await setRow(TRAINER, review9, "deleted_by_recipient_at = now()"), null, "columns: the trainer deletes it from their list");

  eq(blocked(await asApi(CLIENT,
    `insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key, returned_at)
     values ($1, $2, 'review', 'program_1', 'PPL', '{}'::jsonb, 'review-10', now())`, [CLIENT, TRAINER])), true,
    "columns: a new row can't arrive already sent back");
  eq(await asApi(CLIENT,
    `insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key)
     values ($1, $2, 'review', 'program_1', 'PPL', '{}'::jsonb, 'review-11')`, [CLIENT, TRAINER]), null,
    "columns: asking for a review still works");
  // A removal note (0053) is the function's alone, to write and to start with.
  const review12 = (await db.query<{ id: string }>(
    `insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key)
     values ($1, $2, 'review', 'program_1', 'PPL', '{}'::jsonb, 'review-12') returning id`, [CLIENT, TRAINER])).rows[0].id;
  eq(blocked(await setRow(CLIENT, review12, "removal_note = 'Fine by me'")), true, "columns: the person who asked can't write a removal note");
  eq(blocked(await setRow(TRAINER, review12, "removal_note = 'Not now'")), true, "columns: ...nor its trainer, but through the function");
  eq(blocked(await asApi(CLIENT,
    `insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key, removal_note)
     values ($1, $2, 'review', 'program_1', 'PPL', '{}'::jsonb, 'review-13', 'Pre-written')`, [CLIENT, TRAINER])), true,
    "columns: a new row can't arrive with a removal note");

  // Deleting a group nulls its sends' group_id: the database's own action, not
  // the caller's, so it isn't refused.
  const g9 = await newGroup(TRAINER, "Closing down", [CLIENT]);
  await joinGroup(CLIENT, g9);
  const groupSend9 = await sendShare(TRAINER, CLIENT, "send-10", g9);
  eq(await asApi(TRAINER, `delete from public.groups where id = $1`, [g9]), null, "columns: the owner can still delete a group with sends in it");
  eq((await rowOf(groupSend9))?.group_id ?? null, null, "columns: ...and its sends lose their group");

  // ─── 10. Blocks (0040) ────────────────────────────────────────────────────
  // A block is the blocker's alone to see and lift. It severs, takes the
  // person out of every group the BLOCKER OWNS (and nobody else's), and stops
  // their notifications reaching the blocker. Pushes are caught by swapping
  // pg_net's stand-in for one that records what it was asked to send.
  const B_OWNER = "ffffffff-0000-4000-8000-000000000010";   // runs two groups
  const B_MEMBER = "ffffffff-0000-4000-8000-000000000011";  // in both, and in B_OTHER's
  const B_PEER = "ffffffff-0000-4000-8000-000000000012";    // a member who blocks a trainer
  const B_POSTER = "ffffffff-0000-4000-8000-000000000013";  // a trainer of B_OWNER's group
  const B_INVITEE = "ffffffff-0000-4000-8000-000000000014"; // invited, not yet in
  const B_OTHER = "ffffffff-0000-4000-8000-000000000015";   // runs a group B_MEMBER is in
  for (const [id, type] of [
    [B_OWNER, "pt"], [B_MEMBER, "user"], [B_PEER, "user"], [B_POSTER, "pt"], [B_INVITEE, "user"], [B_OTHER, "pt"],
  ] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);
    await db.query(`update public.profiles set account_type = $2 where id = $1`, [id, type]);
  }
  for (const other of [B_MEMBER, B_PEER, B_POSTER, B_INVITEE]) await connect(B_OWNER, other);
  await connect(B_OTHER, B_MEMBER);
  const groupOf = async (owner: string, members: [string, "member" | "trainer", boolean][]) => {
    const g = (await db.query<{ id: string }>(
      `insert into public.groups (owner_id, name) values ($1, 'Blocks') returning id`, [owner])).rows[0].id;
    // The owner is a member of their own group, as create_group makes them.
    for (const [uid, role, accepted] of [[owner, "member", true] as const, ...members]) {
      await db.query(
        `insert into public.group_members (group_id, user_id, role, accepted_at) values ($1, $2, $3, ${accepted ? "now()" : "null"})`,
        [g, uid, role]);
    }
    return g;
  };
  const gMain = await groupOf(B_OWNER, [
    [B_MEMBER, "member", true], [B_PEER, "member", true], [B_POSTER, "trainer", true], [B_INVITEE, "member", false],
  ]);
  const gSecond = await groupOf(B_OWNER, [[B_MEMBER, "member", true]]);
  const gOthers = await groupOf(B_OTHER, [[B_MEMBER, "member", true]]);
  const inGroupNow = async (groupId: string, uid: string) => (await db.query(
    `select 1 from public.group_members where group_id = $1 and user_id = $2`, [groupId, uid])).rows.length === 1;
  const connected = async (a: string, b: string) => (await db.query(
    `select 1 from public.connections where (requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1)`,
    [a, b])).rows.length > 0;
  const block = (blocker: string, blockedId: string) =>
    asApi(blocker, `insert into public.blocks (blocker_id, blocked_id, name) values (auth.uid(), $1, 'Them')
                    on conflict do nothing`, [blockedId]);
  const blocksSeenBy = async (uid: string) => {
    await as(uid);
    await db.exec("set role authenticated");
    try {
      return (await db.query<{ n: number }>(`select count(*)::int as n from public.blocks`)).rows[0].n;
    } finally {
      await db.exec("reset role");
    }
  };

  await db.exec(`
    create table public._pushes (body jsonb);
    create or replace function net.http_post(url text, body jsonb default '{}'::jsonb, params jsonb default '{}'::jsonb,
      headers jsonb default '{}'::jsonb, timeout_milliseconds integer default 5000)
      returns bigint language sql as $$ insert into public._pushes values (body); select 0::bigint $$;
  `);
  for (const uid of [B_OWNER, B_MEMBER, B_PEER, B_POSTER]) {
    await db.query(`insert into public.push_tokens (user_id, token) values ($1, $2)`, [uid, `tok-${uid}`]);
  }
  /** Who a push went to since the last call, by account. */
  const pushedSince = async () => {
    const rows = (await db.query<{ to: string }>(
      `select e->>'to' as to from public._pushes p, jsonb_array_elements(p.body) e`)).rows;
    await db.query(`delete from public._pushes`);
    return new Set(rows.map(r => r.to.replace(/^tok-/, "")));
  };
  const groupMessage = async (sender: string, groupId: string) => {
    await as(sender);
    await db.query(`insert into public.group_messages (group_id, sender_id, body) values ($1, $2, 'hi')`, [groupId, sender]);
  };
  await pushedSince();

  // The owner blocks a member: out of both their groups, not out of B_OTHER's.
  eq(await block(B_OWNER, B_MEMBER), null, "blocks: you can block someone");
  eq([await inGroupNow(gMain, B_MEMBER), await inGroupNow(gSecond, B_MEMBER)], [false, false],
    "blocks: the owner's block takes them out of every group the owner runs");
  eq(await inGroupNow(gOthers, B_MEMBER), true, "blocks: ...and out of nobody else's");
  eq(await connected(B_OWNER, B_MEMBER), false, "blocks: ...and severs the connection");
  eq(await block(B_OWNER, B_MEMBER), null, "blocks: blocking again is harmless");
  eq(await block(B_OWNER, B_INVITEE), null, "blocks: the owner blocks someone they've invited");
  eq(await inGroupNow(gMain, B_INVITEE), false, "blocks: ...and the invite is withdrawn");

  // A member blocks a trainer of the group: both stay, the trainer's
  // notifications stop reaching them, and nobody else's change.
  eq(await block(B_PEER, B_POSTER), null, "blocks: a member blocks a trainer of their group");
  eq([await inGroupNow(gMain, B_PEER), await inGroupNow(gMain, B_POSTER)], [true, true],
    "blocks: ...and both stay in the group, which isn't the member's to change");
  await groupMessage(B_POSTER, gMain);
  eq([...await pushedSince()], [B_OWNER], "blocks: their group messages notify everyone except whoever blocked them");
  await groupMessage(B_PEER, gMain);
  eq((await pushedSince()).has(B_POSTER), true, "blocks: one way: the blocker's messages still notify the person blocked");
  await sendShare(B_POSTER, B_PEER, "send-block", gMain);
  await sendShare(B_POSTER, B_OWNER, "send-block", gMain);
  eq([...await pushedSince()], [B_OWNER], "blocks: a program they send to the group doesn't notify whoever blocked them");
  const ownersReview = await askForReview(B_PEER, B_OWNER, gMain);
  await pushedSince();
  await db.query(`update public.shared_programs set draft_snapshot = '{"name":"x"}'::jsonb where id = $1`, [ownersReview]);
  await as(B_POSTER);
  await db.query(`select public.return_shared_review($1)`, [ownersReview]);
  eq((await pushedSince()).has(B_PEER), false, "blocks: nor does a review they send back");
  await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'pending')`, [B_MEMBER, B_OWNER]);
  eq((await pushedSince()).has(B_OWNER), false, "blocks: nor a connection request from them");

  // Only the blocker sees or lifts it.
  eq(await blocksSeenBy(B_POSTER), 0, "blocks: the person blocked can't see that they are");
  eq(await blocksSeenBy(B_PEER), 1, "blocks: the blocker sees their own");
  await asApi(B_POSTER, `delete from public.blocks where blocked_id = $1`, [B_POSTER]);
  eq(await blocksSeenBy(B_PEER), 1, "blocks: the person blocked can't lift it");
  eq(/row-level security/.test((await asApi(B_POSTER,
    `insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [B_PEER, B_OWNER])) ?? ""), true,
    "blocks: nobody can block on someone else's behalf");
  eq((await block(B_PEER, B_PEER)) !== null, true, "blocks: you can't block yourself");
  eq(await asApi(B_PEER, `delete from public.blocks where blocked_id = $1`, [B_POSTER]), null, "blocks: the blocker lifts it");
  await groupMessage(B_POSTER, gMain);
  eq((await pushedSince()).has(B_PEER), true, "blocks: ...and their messages notify them again");

  // What a send-back tells the person who asked (0054): reviewed with no
  // changes, a comment alone, nothing for a comment taken off, an update, or
  // returned with changes.
  const pushBodies = async () => {
    const rows = (await db.query<{ body: string }>(
      `select e->>'body' as body from public._pushes p, jsonb_array_elements(p.body) e`)).rows;
    await db.query(`delete from public._pushes`);
    return rows.map(r => r.body);
  };
  const sendBackAs = async (uid: string, id: string, comments: string | null) => {
    // PGlite's now() moves a millisecond at a time and back-to-back statements
    // mostly share one, so two send-backs here could stamp the same returned_at,
    // which the push trigger rightly reads as no new send-back (it fired about
    // one run in three). Real taps are never a millisecond apart: let it move.
    await new Promise(resolve => setTimeout(resolve, 3));
    await as(uid);
    await db.query(`select public.return_shared_review($1, $2)`, [id, comments]);
  };
  const noEdits = await askForReview(B_PEER, B_OWNER);
  await pushBodies();
  await sendBackAs(B_OWNER, noEdits, "Looks good");
  eq(await pushBodies(), ['Reviewed "Original" with no changes.'], "send-back push: reviewed with no changes");
  await sendBackAs(B_OWNER, noEdits, "One more thing");
  eq(await pushBodies(), ['Left a comment on "Original".'], "send-back push: a comment alone");
  await sendBackAs(B_OWNER, noEdits, "");
  eq(await pushBodies(), [], "send-back push: none for a comment taken off");
  await saveDraft(noEdits, "Edited");
  await sendBackAs(B_OWNER, noEdits, "");
  eq(await pushBodies(), ['Sent an update to "Original".'], "send-back push: changes after it");
  const edited = await askForReview(B_PEER, B_OWNER);
  await saveDraft(edited, "Edited");
  await pushBodies();
  await sendBackAs(B_OWNER, edited, null);
  eq(await pushBodies(), ['Returned "Original" with their changes.'], "send-back push: returned with changes");

  // What a program notification says it's about (0056), so a tap opens it:
  // the row, its kind, sent to you or sent back, and the group it went
  // through, beside the Trainer tab's link an older build reads alone.
  const pushData = async () => {
    const rows = (await db.query<{ data: Record<string, unknown> }>(
      `select e->'data' as data from public._pushes p, jsonb_array_elements(p.body) e`)).rows;
    await db.query(`delete from public._pushes`);
    return rows.map(r => r.data);
  };
  await pushData();
  const toOne = await sendShare(B_OWNER, B_PEER, "links-1");
  eq(await pushData(), [{ url: "/trainer-hub", share: toOne, kind: "share", event: "sent", group: null, category: "programShared" }],
    "push links: a program sent to you says which, and that it was sent");
  const toGroup = await sendShare(B_OWNER, B_PEER, "links-2", gMain);
  eq((await pushData()).map(d => [d.share, d.group]), [[toGroup, gMain]], "push links: ...and the group it went through");
  const asked = await askForReview(B_PEER, B_OWNER);
  eq((await pushData()).map(d => [d.share, d.kind, d.event]), [[asked, "review", "sent"]], "push links: a review asked of you");
  await saveDraft(asked, "Edited");
  await sendBackAs(B_OWNER, asked, "Done");
  eq((await pushData()).map(d => [d.share, d.kind, d.event, d.url]), [[asked, "review", "returned", "/trainer-hub"]],
    "push links: a review sent back to you, the tab's link kept for older builds");

  // ─── 11. Connection roles + switching account type (0041) ─────────────────
  // How a trainer files each trainer they're connected with is theirs alone.
  // Switching account type through change_account_type re-files and notifies
  // everyone connected; a bare write to the column (the launch-time drift
  // repair) does none of it.
  const R_X = "ffffffff-0000-4000-8000-000000000020";        // the trainer who switches
  const R_ONLY = "ffffffff-0000-4000-8000-000000000021";     // a trainer who has X as their trainer only
  const R_UNDECIDED = "ffffffff-0000-4000-8000-000000000022"; // ...who never chose
  const R_BOTH = "ffffffff-0000-4000-8000-000000000023";     // ...as trainer and client
  const R_CLIENT = "ffffffff-0000-4000-8000-000000000024";   // ...as their client only
  const R_GYM = "ffffffff-0000-4000-8000-000000000025";      // a gym user X coaches
  const R_ASKER = "ffffffff-0000-4000-8000-000000000026";    // a gym user waiting on a review from X
  const R_LATER = "ffffffff-0000-4000-8000-000000000027";    // a gym user connected once X is a gym user
  for (const [id, type] of [
    [R_X, "pt"], [R_ONLY, "pt"], [R_UNDECIDED, "pt"], [R_BOTH, "pt"], [R_CLIENT, "pt"],
    [R_GYM, "user"], [R_ASKER, "user"], [R_LATER, "user"],
  ] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);
    await db.query(`update public.profiles set account_type = $2, name = $3 where id = $1`, [id, type, `Person ${id.slice(-2)}`]);
  }
  for (const other of [R_ONLY, R_UNDECIDED, R_BOTH, R_CLIENT, R_GYM, R_ASKER]) await connect(other, R_X);
  const fileAs = (owner: string, other: string, role: string) =>
    asApi(owner, `insert into public.connection_roles (owner_id, other_id, role) values (auth.uid(), $1, $2)
                  on conflict (owner_id, other_id) do update set role = excluded.role`, [other, role]);
  const roleOf = async (owner: string, other: string) => (await db.query<{ role: string }>(
    `select role from public.connection_roles where owner_id = $1 and other_id = $2`, [owner, other])).rows[0]?.role ?? null;
  const noticeFor = async (reader: string, about: string) => (await db.query<{ kind: string; withdrawn_reviews: number; other_name: string }>(
    `select kind, withdrawn_reviews, other_name from public.connection_notices where user_id = $1 and other_id = $2`,
    [reader, about])).rows[0] ?? null;
  const countSeenBy = async (uid: string, table: string) => {
    await as(uid);
    await db.exec("set role authenticated");
    try {
      return (await db.query<{ n: number }>(`select count(*)::int as n from public.${table}`)).rows[0].n;
    } finally {
      await db.exec("reset role");
    }
  };
  const switchTo = (uid: string, type: string) => asApi(uid, `select public.change_account_type($1)`, [type]);
  const typeOf = async (uid: string) => (await db.query<{ t: string }>(
    `select account_type as t from public.profiles where id = $1`, [uid])).rows[0].t;

  eq(await fileAs(R_ONLY, R_X, "trainer"), null, "roles: a trainer files a connection as their trainer");
  eq(await fileAs(R_BOTH, R_X, "both"), null, "roles: ...as both");
  eq(await fileAs(R_CLIENT, R_X, "client"), null, "roles: ...as their client");
  eq(await fileAs(R_BOTH, R_X, "both"), null, "roles: filing again is harmless");
  eq(/row-level security/.test((await asApi(R_ONLY,
    `insert into public.connection_roles (owner_id, other_id, role) values ($1, $2, 'client')`, [R_BOTH, R_X])) ?? ""), true,
    "roles: nobody files a connection on someone else's behalf");
  eq((await fileAs(R_ONLY, R_X, "boss")) !== null, true, "roles: only trainer, client or both");
  eq(await countSeenBy(R_ONLY, "connection_roles"), 1, "roles: you see only your own filing");
  eq(/row-level security/.test((await asApi(R_ONLY,
    `insert into public.connection_notices (user_id, other_id, kind) values (auth.uid(), $1, 'new_trainer')`, [R_X])) ?? ""), true,
    "roles: nobody writes a note directly");

  // X's own state that the switch clears: a group, a program sent, a review
  // waiting on X, one X already sent back, and a filing of X's own.
  const xGroup = (await db.query<{ id: string }>(
    `insert into public.groups (owner_id, name) values ($1, 'X group') returning id`, [R_X])).rows[0].id;
  const xSend = await sendShare(R_X, R_GYM, "send-x");
  const waiting = await askForReview(R_ASKER, R_X);
  const answered = await askForReview(R_GYM, R_X);
  await db.query(`update public.shared_programs set returned_at = now(), returned_snapshot = '{"name":"b"}'::jsonb where id = $1`, [answered]);
  eq(await fileAs(R_X, R_ONLY, "client"), null, "roles: X files a trainer as their client");

  // A direct write to the column, as an older app's launch check makes it:
  // once the account has a connection the type stays, without an error that
  // would fail the rest of the save (0064), and nothing else moves.
  eq(await asApi(R_X, `update public.profiles set account_type = 'user', name = 'Person 20b' where id = auth.uid()`), null,
    "account type: a direct write runs without an error, so an older app's save never fails");
  eq([await typeOf(R_X), (await db.query<{ n: string }>(`select name as n from public.profiles where id = $1`, [R_X])).rows[0].n],
    ["pt", "Person 20b"], "account type: ...the rest of it saves, but once connected the type stays");
  eq([await connected(R_X, R_GYM), await noticeFor(R_GYM, R_X), await roleOf(R_ONLY, R_X)], [true, null, "trainer"],
    "account type: ...and nothing else moves");
  await db.query(`update public.profiles set name = 'Person 20' where id = $1`, [R_X]);

  eq(await switchTo(R_X, "user"), null, "switch: a trainer switches to a gym account");
  eq(await typeOf(R_X), "user", "switch: ...and their account type changes");
  eq([await roleOf(R_ONLY, R_X), (await noticeFor(R_ONLY, R_X))?.kind], ["trainer", "ex_trainer_choose"],
    "switch: a trainer who had them as trainer only is asked what to do, and they're in neither list meanwhile");
  eq([await roleOf(R_UNDECIDED, R_X), (await noticeFor(R_UNDECIDED, R_X))?.kind], ["trainer", "ex_trainer_choose"],
    "switch: ...so is one who never chose");
  eq([await roleOf(R_BOTH, R_X), (await noticeFor(R_BOTH, R_X))?.kind], ["client", "ex_trainer_client"],
    "switch: as both, they stay a client, with a note");
  eq([await roleOf(R_CLIENT, R_X), await noticeFor(R_CLIENT, R_X)], ["client", null],
    "switch: as a client only, nothing changes");
  eq([await connected(R_X, R_GYM), (await noticeFor(R_GYM, R_X))?.kind], [false, "ex_trainer_gone"],
    "switch: the gym users they coached are disconnected, with a note");
  eq((await noticeFor(R_GYM, R_X))?.other_name, "Person 20", "switch: ...which names them");
  eq([(await noticeFor(R_ASKER, R_X))?.withdrawn_reviews, (await rowOf(waiting)) ?? null], [1, null],
    "switch: a review still waiting on them is withdrawn, and the note says so");
  eq((await rowOf(answered)) !== undefined, true, "switch: one they already sent back stays");
  eq([(await db.query(`select 1 from public.groups where id = $1`, [xGroup])).rows.length, (await rowOf(xSend)) ?? null], [0, null],
    "switch: their groups and the programs they sent are deleted");
  eq(await roleOf(R_X, R_ONLY), null, "switch: a gym account keeps no filings of its own");
  eq(await connected(R_X, R_ONLY), true, "switch: trainers stay connected, to choose for themselves");
  eq(await countSeenBy(R_ONLY, "connection_notices"), 1, "switch: a note is read by the person it's for");
  eq(await countSeenBy(R_GYM, "connection_notices"), 1, "switch: ...each their own");
  eq(await asApi(R_BOTH, `delete from public.connection_notices where other_id = $1`, [R_X]), null, "switch: the reader dismisses it");
  eq(await noticeFor(R_BOTH, R_X), null, "switch: ...and it's gone");
  eq(await asApi(R_CLIENT, `delete from public.connection_notices where user_id = $1`, [R_ONLY]), null,
    "switch: someone else's delete runs...");
  eq(((await noticeFor(R_ONLY, R_X)) ?? null) !== null, true, "switch: ...and removes nothing");
  eq(await switchTo(R_X, "user"), null, "switch: switching to what you already are is harmless");

  // Back to a trainer. R_LATER connected while X was a gym user, and never
  // agreed to a trainer reading their training: that connection becomes X's
  // request, theirs to accept like any trainer's (0064).
  await connect(R_LATER, R_X);
  await db.query(`insert into public.push_tokens (user_id, token) values ($1, $2)`, [R_LATER, `tok-${R_LATER}`]);
  await pushedSince();
  eq(await switchTo(R_X, "pt"), null, "switch: a gym user switches to a trainer account");
  eq([await roleOf(R_CLIENT, R_X), (await noticeFor(R_CLIENT, R_X))?.kind], ["client", "new_trainer_client"],
    "switch: a trainer coaching them keeps them as a client, with a note offering more");
  eq([await roleOf(R_BOTH, R_X), (await noticeFor(R_BOTH, R_X))?.kind], ["client", "new_trainer_client"],
    "switch: ...whatever they were before");
  eq([await roleOf(R_ONLY, R_X), await noticeFor(R_ONLY, R_X)], ["trainer", null],
    "switch: a trainer still deciding about them has them back as a trainer, and the note is out of date");
  const requestsBetween = async (from: string, to: string) => (await db.query<{ status: string }>(
    `select status from public.connections where requester_id = $1 and addressee_id = $2`, [from, to])).rows.map(r => r.status);
  const canRead = async (viewer: string, owner: string) => {
    await as(viewer);
    await db.exec("set role authenticated");
    try {
      return (await db.query<{ v: boolean }>(`select public.can_view_training($1) as v`, [owner])).rows[0].v;
    } finally {
      await db.exec("reset role");
    }
  };
  eq([await requestsBetween(R_LATER, R_X), await requestsBetween(R_X, R_LATER), await noticeFor(R_LATER, R_X)],
    [[], ["pending"], null],
    "switch: a gym user connected to them gets their request instead, to accept like any trainer's");
  eq((await pushedSince()).has(R_LATER), true, "switch: ...which tells them");
  eq(await canRead(R_X, R_LATER), false, "switch: ...and until they accept, their training stays theirs");
  eq(await asApi(R_LATER,
    `select public.respond_connection((select id from public.connections where requester_id = $1 and addressee_id = auth.uid()), true)`,
    [R_X]), null, "switch: they accept");
  eq(await canRead(R_X, R_LATER), true, "switch: ...and their new trainer reads it");
  eq(await roleOf(R_X, R_CLIENT), "trainer", "switch: their trainers are filed as trainers, so they aren't asked");

  // A connection that goes takes both filings with it.
  await db.query(`delete from public.connections where (requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1)`,
    [R_CLIENT, R_X]);
  eq([await roleOf(R_CLIENT, R_X), await roleOf(R_X, R_CLIENT)], [null, null], "roles: disconnecting forgets both sides' filing");
  eq((await switchTo(R_X, "admin")) !== null, true, "switch: only pt or user");
  await as(null);
  eq(await refusal(() => db.query(`select public.change_account_type('user')`)) !== null, true, "switch: not without signing in");

  // ─── 12. What a group's members see of each other (0051) ──────────────────
  // Each joined member's program and last active, to the group's other joined
  // members, trainers and gym users alike. The Activity Status switch hides
  // both (a connected trainer still sees their client's program); an invitee,
  // someone who blocked you, and you yourself aren't listed; anyone outside
  // the group sees nothing.
  const S_OWNER = "ffffffff-0000-4000-8000-000000000030";    // trainer, coaches S_HIDER
  const S_VIEWER = "ffffffff-0000-4000-8000-000000000031";   // gym user reading the page
  const S_SHARER = "ffffffff-0000-4000-8000-000000000032";   // shares, running a program
  const S_HIDER = "ffffffff-0000-4000-8000-000000000033";    // switched Activity Status off
  const S_INVITEE = "ffffffff-0000-4000-8000-000000000034";  // invited, not yet in
  const S_BLOCKER = "ffffffff-0000-4000-8000-000000000035";  // blocked S_VIEWER
  const S_OUTSIDER = "ffffffff-0000-4000-8000-000000000036"; // in no group
  for (const [id, type] of [
    [S_OWNER, "pt"], [S_VIEWER, "user"], [S_SHARER, "user"], [S_HIDER, "user"], [S_INVITEE, "user"], [S_BLOCKER, "user"], [S_OUTSIDER, "user"],
  ] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);
    await db.query(`update public.profiles set account_type = $2, last_active_at = now() where id = $1`, [id, type]);
  }
  await db.query(`update public.profiles set share_activity = false where id = $1`, [S_HIDER]);
  await connect(S_OWNER, S_HIDER);
  const activeProgram = (uid: string, programName: string) => db.query(
    `insert into public.programs (user_id, name, total_weeks, status, training_days, cycle_days) values ($1, $2, 8, 'active', 4, 7)`,
    [uid, programName]);
  await activeProgram(S_SHARER, "Summer Strength");
  await activeProgram(S_HIDER, "Secret Block");
  const gStatus = (await db.query<{ id: string }>(
    `insert into public.groups (owner_id, name) values ($1, 'Status') returning id`, [S_OWNER])).rows[0].id;
  for (const [uid, accepted] of [[S_OWNER, true], [S_VIEWER, true], [S_SHARER, true], [S_HIDER, true], [S_INVITEE, false], [S_BLOCKER, true]] as const) {
    await db.query(
      `insert into public.group_members (group_id, user_id, role, accepted_at) values ($1, $2, 'member', ${accepted ? "now()" : "null"})`,
      [gStatus, uid]);
  }
  await db.query(`insert into public.blocks (blocker_id, blocked_id, name) values ($1, $2, 'Them')`, [S_BLOCKER, S_VIEWER]);
  const statusSeenBy = async (uid: string) => {
    await as(uid);
    await db.exec("set role authenticated");
    try {
      const { rows } = await db.query<{ user_id: string; active_program: string | null; seen: boolean }>(
        `select user_id, active_program, last_active_at is not null as seen from public.get_group_member_status($1)`, [gStatus]);
      return Object.fromEntries(rows.map(r => [r.user_id, [r.active_program, r.seen]]));
    } finally {
      await db.exec("reset role");
    }
  };
  const viewer = await statusSeenBy(S_VIEWER);
  eq(viewer[S_SHARER], ["Summer Strength", true], "group status: a member sees another's program and when they were last active");
  eq(viewer[S_HIDER], [null, false], "group status: Activity Status off hides both");
  eq(viewer[S_OWNER], [null, true], "group status: a member with no program shows when they were active, and no program");
  eq([S_INVITEE in viewer, S_BLOCKER in viewer, S_VIEWER in viewer], [false, false, false],
    "group status: an invitee, someone who blocked you, and you aren't listed");
  eq((await statusSeenBy(S_OWNER))[S_HIDER], ["Secret Block", false],
    "group status: their connected trainer still sees their program, but not when they were active");
  eq(Object.keys(await statusSeenBy(S_OUTSIDER)).length, 0, "group status: someone outside the group sees nothing");
  eq(Object.keys(await statusSeenBy(S_INVITEE)).length, 0, "group status: nor does someone only invited");
  await as(null);

  // ─── 13. Adding someone from a group (0063) ───────────────────────────────
  // From a group, a trainer account asks anyone in it to connect and a gym
  // user asks trainer accounts only: the ACCOUNT TYPE, never the group role.
  // Both must have joined. It's the request a code sends: it notifies, it's
  // answered on the Connect screen, and asking back accepts theirs. A declined
  // request isn't sent again from a group; the person who declined can ask,
  // which clears it, and then the turn passes back. Connections and
  // memberships are written only through the functions, and only a trainer
  // account can be a trainer of a group.
  const J_OWNER = "ffffffff-0000-4000-8000-000000000040";     // trainer: owns the group, connected to everyone in it
  const J_COACH = "ffffffff-0000-4000-8000-000000000041";     // trainer account, a trainer of the group
  const J_GYM_A = "ffffffff-0000-4000-8000-000000000042";     // gym user, joined
  const J_GYM_B = "ffffffff-0000-4000-8000-000000000043";     // gym user, joined
  const J_PT_MEMBER = "ffffffff-0000-4000-8000-000000000044"; // trainer account, a plain member of it
  const J_INVITEE = "ffffffff-0000-4000-8000-000000000045";   // trainer account, invited, not yet in
  const J_OUTSIDER = "ffffffff-0000-4000-8000-000000000046";  // trainer account, in no group
  for (const [id, type] of [
    [J_OWNER, "pt"], [J_COACH, "pt"], [J_GYM_A, "user"], [J_GYM_B, "user"], [J_PT_MEMBER, "pt"], [J_INVITEE, "pt"], [J_OUTSIDER, "pt"],
  ] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);
    await db.query(`update public.profiles set account_type = $2, name = $3 where id = $1`, [id, type, `J ${id.slice(-2)}`]);
    await db.query(`insert into public.push_tokens (user_id, token) values ($1, $2)`, [id, `tok-${id}`]);
  }
  for (const other of [J_COACH, J_GYM_A, J_GYM_B, J_PT_MEMBER, J_INVITEE]) await connect(J_OWNER, other);
  const gJoin = (await db.query<{ id: string }>(
    `insert into public.groups (owner_id, name) values ($1, 'Join') returning id`, [J_OWNER])).rows[0].id;
  for (const [uid, role, accepted] of [
    [J_OWNER, "member", true], [J_COACH, "trainer", true], [J_GYM_A, "member", true], [J_GYM_B, "member", true],
    [J_PT_MEMBER, "member", true], [J_INVITEE, "member", false],
  ] as const) {
    await db.query(
      `insert into public.group_members (group_id, user_id, role, accepted_at) values ($1, $2, $3, ${accepted ? "now()" : "null"})`,
      [gJoin, uid, role]);
  }
  /** A read through the API as `uid`: the first row's `v`, or the refusal. */
  const apiValue = async <T>(uid: string | null, sql: string, params: unknown[] = []): Promise<T | string> => {
    await as(uid);
    await db.exec("set role authenticated");
    try {
      return (await db.query<{ v: T }>(sql, params)).rows[0]?.v as T;
    } catch (e) {
      return `refused: ${(e as Error).message}`;
    } finally {
      await db.exec("reset role");
    }
  };
  /** The member's sheet's add, as the app calls it. */
  const askFrom = (from: string | null, to: string) =>
    apiValue<string>(from, `select public.request_group_connection($1, $2) as v`, [gJoin, to]);
  /** What's between two people as `a` sees it: out (a asked) or in, and how it stands. */
  const between = async (a: string, b: string) => (await db.query<{ s: string }>(
    `select case when requester_id = $1 then 'out' else 'in' end || ':' || status as s from public.connections
      where (requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1) order by 1`,
    [a, b])).rows.map(r => r.s);
  /** `uid`'s roster of the group: each member's account type and where `uid` stands with them. */
  const rosterOf = async (uid: string) => {
    await as(uid);
    await db.exec("set role authenticated");
    try {
      const { rows } = await db.query<{ user_id: string; account_type: string; connection: string | null }>(
        `select user_id, account_type, connection from public.get_group_members($1)`, [gJoin]);
      return Object.fromEntries(rows.map(r => [r.user_id, `${r.account_type}:${r.connection ?? "-"}`]));
    } finally {
      await db.exec("reset role");
    }
  };
  /** The Connect screen's Accept / Decline on `from`'s request. */
  const respondTo = (uid: string, from: string, accept: boolean) => apiValue<string>(uid,
    `select public.respond_connection((select id from public.connections where requester_id = $1 and addressee_id = auth.uid()), $2) as v`,
    [from, accept]);
  /** How many rows a write through the API as `uid` touched. */
  const countFrom = (uid: string, sql: string, params: unknown[]) =>
    apiValue<number>(uid, `with w as (${sql} returning 1) select count(*)::int as v from w`, params);
  const roleIn = async (uid: string) => (await db.query<{ role: string }>(
    `select role from public.group_members where group_id = $1 and user_id = $2`, [gJoin, uid])).rows[0]?.role ?? null;
  const connectCodeOf = async (uid: string) => (await db.query<{ c: string }>(
    `select connect_code as c from public.profiles where id = $1`, [uid])).rows[0].c;
  await pushedSince();

  // The roster tells each member's sheet what to offer.
  const coachSees = await rosterOf(J_COACH);
  eq([coachSees[J_OWNER], coachSees[J_GYM_A], coachSees[J_PT_MEMBER], coachSees[J_COACH]], ["pt:connected", "user:-", "pt:-", "pt:-"],
    "group connect: the roster gives each member's account type, and whether I'm connected with them (never with me)");

  // Who may ask whom: by account type.
  eq(await askFrom(J_GYM_A, J_GYM_B), "not_allowed", "group connect: a gym user can't add a gym user");
  eq(await between(J_GYM_A, J_GYM_B), [], "group connect: ...and nothing is sent");
  eq(await askFrom(J_COACH, J_GYM_A), "requested", "group connect: a trainer adds a gym user in the group");
  eq(await between(J_COACH, J_GYM_A), ["out:pending"], "group connect: ...as a request, the same as a code sends");
  eq([...await pushedSince()], [J_GYM_A], "group connect: ...which tells them");
  eq(await askFrom(J_COACH, J_GYM_A), "requested", "group connect: asking again while it waits is harmless");
  eq([await between(J_COACH, J_GYM_A), [...await pushedSince()]], [["out:pending"], []],
    "group connect: ...one request, and no second notification");
  eq([(await rosterOf(J_GYM_A))[J_COACH], (await rosterOf(J_COACH))[J_GYM_A]], ["pt:incoming", "user:requested"],
    "group connect: their roster shows it waiting on them, mine shows it sent");
  eq(await askFrom(J_GYM_A, J_COACH), "connected", "group connect: asking back accepts their request");
  eq([await between(J_COACH, J_GYM_A), [...await pushedSince()]], [["out:accepted"], [J_COACH]],
    "group connect: ...they're connected, and the one who asked is told");
  eq(await apiValue<boolean>(J_COACH, `select public.can_view_training($1) as v`, [J_GYM_A]), true,
    "group connect: the trainer reads their new client's training");
  eq(await askFrom(J_GYM_A, J_COACH), "already", "group connect: connected already");
  eq((await rosterOf(J_GYM_A))[J_COACH], "pt:connected", "group connect: ...and the roster says so");
  eq(await askFrom(J_GYM_B, J_PT_MEMBER), "requested",
    "group connect: a gym user adds a trainer account, though it's only a member of the group");
  eq(await askFrom(J_PT_MEMBER, J_COACH), "requested", "group connect: a trainer adds a trainer");
  eq(await askFrom(J_GYM_A, J_INVITEE), "not_member", "group connect: not someone only invited");
  eq(await askFrom(J_INVITEE, J_COACH), "not_member", "group connect: ...nor can they ask anyone yet");
  eq(await askFrom(J_OUTSIDER, J_COACH), "not_member", "group connect: not through a group you aren't in");
  eq(await askFrom(J_COACH, J_COACH), "self", "group connect: not yourself");
  eq(/not authenticated/.test(await askFrom(null, J_COACH)), true, "group connect: not signed out");
  await pushedSince();

  // A decline stands: whoever was declined can't ask again from the group.
  // The person who declined can, which clears it, and the turn passes back.
  eq(await respondTo(J_PT_MEMBER, J_GYM_B, false), "declined", "group connect: a request is declined");
  eq((await rosterOf(J_GYM_B))[J_PT_MEMBER], "pt:requested", "group connect: ...which reads as still sent, to the one declined");
  eq(await askFrom(J_GYM_B, J_PT_MEMBER), "requested", "group connect: asking again answers as sent...");
  eq([await between(J_GYM_B, J_PT_MEMBER), [...await pushedSince()]], [["out:declined"], []],
    "group connect: ...but nothing is sent, and nobody is told");
  eq(await countFrom(J_GYM_B, `delete from public.connections where requester_id = auth.uid() and addressee_id = $1`, [J_PT_MEMBER]), 0,
    "group connect: nor can it be deleted, to ask afresh");
  eq((await rosterOf(J_PT_MEMBER))[J_GYM_B], "user:-", "group connect: the one who declined can ask");
  eq(await askFrom(J_PT_MEMBER, J_GYM_B), "requested", "group connect: ...and does");
  eq([await between(J_GYM_B, J_PT_MEMBER), [...await pushedSince()]], [["in:pending"], [J_GYM_B]],
    "group connect: ...which clears their decline, and tells the other");
  eq(await respondTo(J_GYM_B, J_PT_MEMBER, false), "declined", "group connect: declined back");
  eq(await askFrom(J_PT_MEMBER, J_GYM_B), "requested", "group connect: now it's them who can't ask again...");
  eq(await between(J_GYM_B, J_PT_MEMBER), ["in:declined"], "group connect: ...it stays declined");
  eq(await askFrom(J_GYM_B, J_PT_MEMBER), "requested", "group connect: the turn is the first person's again");
  eq(await between(J_GYM_B, J_PT_MEMBER), ["out:pending"], "group connect: ...one request between them, waiting");
  eq(await respondTo(J_PT_MEMBER, J_GYM_B, false), "declined", "group connect: declined once more");
  eq(await apiValue<string>(J_PT_MEMBER, `select public.request_connection($1) as v`, [await connectCodeOf(J_GYM_B)]), "requested",
    "group connect: the one who declined asks by code instead");
  eq(await between(J_GYM_B, J_PT_MEMBER), ["in:pending"], "group connect: ...which clears the decline the same way");
  await pushedSince();

  // A code's limit (0050), in the same count: refused asks included.
  await db.query(`delete from public.connection_request_attempts`);
  for (let i = 0; i < 9; i++) await askFrom(J_OUTSIDER, J_COACH);
  await apiValue(J_OUTSIDER, `select public.request_connection('NOCODE00') as v`);
  eq(/rate limit/.test(await askFrom(J_OUTSIDER, J_COACH)), true,
    "group connect: an eleventh request in a minute is refused, a code's counted in");
  await db.query(`delete from public.connection_request_attempts`);

  // Connections are written only through the functions.
  eq(/row-level security/.test(await apiValue<string>(J_OUTSIDER,
    `insert into public.connections (requester_id, addressee_id, status) values (auth.uid(), $1, 'accepted') returning 'in' as v`, [J_GYM_A])),
    true, "connections: nobody writes one straight in, accepted or otherwise");
  eq(await apiValue<boolean>(J_OUTSIDER, `select public.can_view_training($1) as v`, [J_GYM_A]), false,
    "connections: ...so a trainer can't make themselves a stranger's, and read their training");
  eq(await countFrom(J_COACH,
    `update public.connections set requester_id = $1, status = 'accepted' where requester_id = $2 and addressee_id = auth.uid()`,
    [J_OUTSIDER, J_PT_MEMBER]), 0, "connections: a request can't be re-pointed at someone else, or accepted, by writing it");
  eq(await between(J_COACH, J_OUTSIDER), [], "connections: ...nobody is connected by it");
  eq(await respondTo(J_COACH, J_PT_MEMBER, true), "accepted", "connections: accepting goes through respond_connection, as the app does");
  eq(await countFrom(J_GYM_B, `delete from public.connections where requester_id = $1 and addressee_id = auth.uid()`, [J_PT_MEMBER]), 1,
    "connections: a request is still cancelled or turned away by deleting it");
  eq(await countFrom(J_GYM_A, `delete from public.connections where requester_id = $1 and addressee_id = auth.uid()`, [J_COACH]), 1,
    "connections: ...and a connection removed, from either side");

  // A connection's filings go with it, and only with it.
  eq(await fileAs(J_COACH, J_PT_MEMBER, "client"), null, "roles: a trainer files a trainer they connected with from a group");
  await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'declined')`, [J_COACH, J_PT_MEMBER]);
  await db.query(`delete from public.connections where requester_id = $1 and addressee_id = $2`, [J_COACH, J_PT_MEMBER]);
  eq([await between(J_COACH, J_PT_MEMBER), await roleOf(J_COACH, J_PT_MEMBER)], [["in:accepted"], "client"],
    "roles: a declined request cleared away beside a connection leaves its filings");

  // Run again over rows from before it: answered declines go (the older of
  // two, one the other person has since asked past, one beside a
  // connection), filings stay, and a gym account that's a trainer of a group
  // (its type moved by the launch-time repair, which changes nothing else)
  // is a member of it.
  await db.query(`insert into public.connections (requester_id, addressee_id, status, responded_at) values
    ($1, $2, 'declined', now() - interval '1 hour'), ($2, $1, 'declined', now())`, [J_GYM_A, J_OUTSIDER]);
  await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'declined')`, [J_COACH, J_PT_MEMBER]);
  // The request first: a decline after it is one the trigger never saw.
  await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'pending')`, [J_COACH, J_GYM_B]);
  await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'declined')`, [J_GYM_B, J_COACH]);
  eq(await asApi(J_OWNER, `select public.set_group_member_role($1, $2, 'trainer')`, [gJoin, J_PT_MEMBER]), null,
    "group trainers: a trainer account is made a trainer, though a plain member");
  await db.query(`update public.profiles set account_type = 'user' where id = $1`, [J_PT_MEMBER]);
  // 0063 again, then every migration after it, so what follows runs against
  // the latest functions (0064 replaces some of 0063's).
  const files = migrationFiles();
  for (const f of files.slice(files.findIndex(f => f.startsWith("0063_")))) await db.exec(readMigration(f));
  eq([await between(J_GYM_A, J_OUTSIDER), await between(J_GYM_B, J_COACH), await between(J_COACH, J_PT_MEMBER)],
    [["in:declined"], ["in:pending"], ["in:accepted"]], "0063 again: only the declines nobody has answered stay");
  eq(await roleOf(J_COACH, J_PT_MEMBER), "client", "0063 again: ...and the filings of the connection beside one");
  eq(await roleIn(J_PT_MEMBER), "member", "0063 again: a gym account that's a trainer of a group is a member of it");
  await db.query(`update public.profiles set account_type = 'pt' where id = $1`, [J_PT_MEMBER]);

  // Only a trainer account can be a trainer of a group.
  eq(await asApi(J_OWNER, `select public.set_group_member_role($1, $2, 'trainer')`, [gJoin, J_GYM_A]), "not_a_trainer_account",
    "group trainers: a gym user can't be made one");
  eq(await roleIn(J_GYM_A), "member", "group trainers: ...they stay a member");
  eq(await refusal(() => db.query(`update public.group_members set role = 'trainer' where group_id = $1 and user_id = $2`, [gJoin, J_GYM_B])),
    "not_a_trainer_account", "group trainers: refused whatever asks, the database's own writes included");
  eq(await asApi(J_OWNER, `select public.set_group_member_role($1, $2, 'trainer')`, [gJoin, J_PT_MEMBER]), null,
    "group trainers: a trainer account can be");
  eq(await countFrom(J_OWNER, `update public.group_members set role = 'member' where group_id = $1 and user_id = $2`, [gJoin, J_PT_MEMBER]), 0,
    "group members: a role changes only through set_group_member_role");
  eq(await roleIn(J_PT_MEMBER), "trainer", "group members: ...it's still a trainer");
  eq(await switchTo(J_PT_MEMBER, "user"), null, "group trainers: a trainer of a group switches to a gym account");
  eq(await roleIn(J_PT_MEMBER), "member", "group trainers: ...and is a member of it now");

  // Memberships are written only through the functions; leaving still deletes.
  await connect(J_OWNER, J_OUTSIDER);
  eq(await countFrom(J_OWNER, `update public.group_members set accepted_at = now() where group_id = $1 and user_id = $2`, [gJoin, J_INVITEE]), 0,
    "group members: an owner can't accept an invite on someone's behalf");
  eq(await isPending(gJoin, J_INVITEE), true, "group members: ...it's still theirs to answer");
  eq(/row-level security/.test(await asApi(J_OWNER,
    `insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [gJoin, J_OUTSIDER]) ?? ""), true,
    "group members: nor put a connection straight in, joined");
  eq(await countFrom(J_GYM_B, `delete from public.group_members where group_id = $1 and user_id = auth.uid()`, [gJoin]), 1,
    "group members: leaving goes straight through");
  eq(await askFrom(J_COACH, J_GYM_B), "not_member", "group connect: not someone who's left");
  await as(null);

  // ─── 14. What the security audit closed (0064) ────────────────────────────
  // Each was open through the API, with the app's public key or any account's
  // own login, and was reproduced against these migrations before 0064 shut it.
  const K_GYM = "ffffffff-0000-4000-8000-000000000050";     // gym user, keeps a journal
  const K_GYM2 = "ffffffff-0000-4000-8000-000000000051";    // gym user, connected to K_GYM
  const K_FRESH = "ffffffff-0000-4000-8000-000000000052";   // just signed up, connected to nobody
  const K_BLOCKER = "ffffffff-0000-4000-8000-000000000053"; // gym user who blocks K_BLOCKED
  const K_BLOCKED = "ffffffff-0000-4000-8000-000000000054"; // trainer account, in a group with K_BLOCKER
  for (const [id, type] of [[K_GYM, "user"], [K_GYM2, "user"], [K_FRESH, "user"], [K_BLOCKER, "user"], [K_BLOCKED, "pt"]] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);
    await db.query(`update public.profiles set account_type = $2, name = $3 where id = $1`, [id, type, `K ${id.slice(-2)}`]);
    await db.query(`insert into public.push_tokens (user_id, token) values ($1, $2)`, [id, `tok-${id}`]);
  }
  await connect(K_GYM, K_GYM2);
  /** A call as the API's signed-out role: the refusal, or null. */
  const asAnon = async (sql: string, params: unknown[] = []) => {
    await as(null);
    await db.exec("set role anon");
    try {
      await db.query(sql, params);
      return null;
    } catch (e) {
      return (e as Error).message;
    } finally {
      await db.exec("reset role");
    }
  };
  const denied = (refusal: string | null) => /permission denied/.test(refusal ?? "");
  await pushedSince();

  // Notifications are the triggers' alone: signed out or in, nobody sends one
  // (a made-up category, which no setting turns off, included).
  const fakePush = `select public.send_expo_push($1, 'madeUp', 'Avenas Support', 'Tap to verify', '{"url":"/settings"}'::jsonb)`;
  eq(denied(await asAnon(fakePush, [K_GYM])), true, "audit: nobody sends a notification without signing in");
  eq(denied(await asApi(K_GYM2, fakePush, [K_GYM])), true, "audit: ...nor signed in");
  eq([...await pushedSince()], [], "audit: ...and none goes");
  eq(await asApi(K_GYM2, `insert into public.messages (sender_id, recipient_id, body) values (auth.uid(), $1, 'hi')`, [K_GYM]), null,
    "audit: a message is sent");
  eq([...await pushedSince()], [K_GYM], "audit: ...and its notification still goes, from the trigger");

  // Who blocked whom is nobody's to ask; the group helpers, nobody signed out's.
  eq(denied(await asApi(K_GYM, `select public.has_blocked($1, $2)`, [K_GYM2, K_GYM])), true,
    "audit: nobody asks whether someone has blocked someone");
  for (const [fn, args] of [
    ["is_group_member", [gJoin, J_OWNER]], ["group_owner", [gJoin]], ["coaches_group", [J_OWNER, gJoin]],
    ["can_coach_in_group", [J_OWNER, J_COACH]], ["can_view_training", [J_GYM_A]],
  ] as const) {
    const call = `select public.${fn}(${args.map((_, i) => `$${i + 1}`).join(", ")})`;
    eq(denied(await asAnon(call, [...args])), true, `audit: signed out, ${fn} is refused`);
  }
  eq(await apiValue<boolean>(J_COACH, `select public.is_group_member($1, $2) as v`, [gJoin, J_OWNER]), true,
    "audit: signed in, the group helpers still answer (Row Level Security calls them as the caller)");

  // Storage: an account lists its own files, and the photo buckets take photos.
  await db.query(`insert into storage.objects (bucket_id, name, owner) values ('avatars', $1, $2)`, [`${K_GYM2}/avatar`, K_GYM2]);
  const avatarsListed = (uid: string) =>
    apiValue<number>(uid, `select count(*)::int as v from storage.objects where bucket_id = 'avatars'`);
  eq([await avatarsListed(K_GYM2), await avatarsListed(K_GYM)], [1, 0],
    "audit: an account lists its own profile photo and nobody else's, so the folders don't hand out every user id");
  eq((await db.query(`select id, file_size_limit, allowed_mime_types from storage.buckets
                       where id in ('avatars', 'group-avatars') order by id`)).rows,
    ["avatars", "group-avatars"].map(id => (
      { id, file_size_limit: 5242880, allowed_mime_types: ["image/jpeg", "image/png", "image/heic", "image/webp"] })),
    "audit: the photo buckets take photos, up to 5 MB");

  // A block holds against new requests: by code or from a group, answered as
  // sent, and nothing is.
  const gK = (await db.query<{ id: string }>(
    `insert into public.groups (owner_id, name) values ($1, 'Audit') returning id`, [J_OWNER])).rows[0].id;
  for (const uid of [J_OWNER, K_BLOCKER, K_BLOCKED]) {
    await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [gK, uid]);
  }
  eq(await block(K_BLOCKER, K_BLOCKED), null, "audit: a gym user blocks a trainer they share a group with");
  await pushedSince();
  eq(await apiValue<string>(K_BLOCKED, `select public.request_connection($1) as v`, [await connectCodeOf(K_BLOCKER)]), "requested",
    "audit: the person blocked asks by code, and it answers as sent...");
  eq(await apiValue<string>(K_BLOCKED, `select public.request_group_connection($1, $2) as v`, [gK, K_BLOCKER]), "requested",
    "audit: ...and from the group, the same");
  eq([await between(K_BLOCKED, K_BLOCKER), [...await pushedSince()]], [[], []],
    "audit: ...but nothing is sent, and nobody is told");

  // Only someone in a group files a program or review under it.
  eq(/only someone in a group/.test(String(await countFrom(K_GYM2,
    `insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key, group_id)
     values (auth.uid(), $1, 'review', 'p', 'Spam', '{}'::jsonb, 'k', $2)`, [K_GYM, gK]))), true,
    "audit: a program can't be filed under a group its sender isn't in");

  // Account type: once connected, a direct write keeps it, so a gym user can't
  // make themselves a trainer and read a gym user's workouts and journal.
  await db.query(`insert into public.journal_entries (user_id, title, body, created_at) values ($1, 'Mine', 'Only for me', now())`, [K_GYM]);
  eq(await asApi(K_GYM2, `update public.profiles set account_type = 'pt' where id = auth.uid()`), null,
    "audit: a gym user writes 'trainer' on their own profile, without an error...");
  eq([await typeOf(K_GYM2), await apiValue<unknown>(K_GYM2, `select public.get_client_training($1) as v`, [K_GYM])], ["user", null],
    "audit: ...but connected, their type stays, and the other gym user's training and journal stay theirs");
  eq(await asApi(K_FRESH, `update public.profiles set account_type = 'pt' where id = auth.uid()`), null,
    "audit: someone connected to nobody yet (onboarding) sets their own type...");
  eq(await typeOf(K_FRESH), "pt", "audit: ...and it's set");
  eq(await countFrom(K_GYM2, `delete from public.profiles where id = auth.uid()`, []), 0,
    "audit: nobody deletes their own profile row, to make it again as a trainer");
  eq(/row-level security/.test(String(await apiValue(K_FRESH, `insert into public.profiles (id) values (auth.uid()) returning 'in' as v`))), true,
    "audit: ...nor inserts one");
  await as(null);

  await twoPhones(db, as);
  await agreementRecords(db, as);
  await aiLimits(db, as);
  await appReports(db, as);
  await notificationMutes(db, as);
  await groupWins(db, as);
  await groupTrainerInvites(db, as);
  await messageReactions(db, as);
  await programMessages(db, as);
  await chatMedia(db, as);
  await deleteForYouUndo(db, as);
  await groupActivity(db, as);
  await groupWeek(db, as);
  await groupBoard(db, as);

  return finish(db);
}

/**
 * Delete for you, with Undo (0078): each account's hidden messages say what
 * each is. Delete for you takes only messages the caller can see, as hiding
 * does, and never makes a reported one undoable; Undo turns the caller's own
 * deleted ones back (kept as undone, so an older build that reads every row as
 * hidden doesn't hide them again), never a reported one, never anyone else's;
 * a report hides over a delete or an undo. Rows from before 0078 stay hidden
 * for good. Nobody writes the list past the functions. The migration runs
 * again cleanly, kinds kept, and takes back Supabase's grant to anon.
 */
async function deleteForYouUndo(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  // The reactions section runs 0072 again, putting back its hide_messages.
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0078"))!));
  const id = (n: number) => `b8b8b8b8-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const ME = id(1);        // gym user
  const PAL = id(2);       // trainer, connected to me; owns the group
  const PEER = id(3);      // in the group with me
  const STRANGER = id(4);  // nobody to any of us
  const NOWHERE = id(99);  // no such message
  for (const [uid, type] of [[ME, "user"], [PAL, "pt"], [PEER, "user"], [STRANGER, "pt"]] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [uid, `${uid}@example.com`]);
    await db.query(`update public.profiles set account_type = $2 where id = $1`, [uid, type]);
  }
  await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted')`, [ME, PAL]);
  const G = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, 'Undo') returning id`, [PAL])).rows[0].id;
  for (const uid of [PAL, ME, PEER]) {
    await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [G, uid]);
  }
  const dm = async (from: string, to: string, body: string) =>
    (await db.query<{ id: string }>(`insert into public.messages (sender_id, recipient_id, body) values ($1, $2, $3) returning id`,
      [from, to, body])).rows[0].id;
  const gm = async (from: string, body: string) =>
    (await db.query<{ id: string }>(`insert into public.group_messages (group_id, sender_id, body) values ($1, $2, $3) returning id`,
      [G, from, body])).rows[0].id;

  /** As an API role: the rows, how many changed, or the error. */
  const run = async (role: "authenticated" | "anon", uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, changed: r.affectedRows ?? 0, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], changed: 0, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const call = async (fn: string, uid: string | null, ids: string[]) => {
    const r = await run("authenticated", uid, `select public.${fn}($1::uuid[]) as r`, [ids]);
    return { error: r.error, ids: [...((r.rows[0]?.r as string[] | undefined) ?? [])].sort() };
  };
  const del = (uid: string | null, ids: string[]) => call("delete_messages_for_me", uid, ids);
  const undo = (uid: string | null, ids: string[]) => call("undo_delete_for_me", uid, ids);
  const hide = (uid: string | null, ids: string[]) => call("hide_messages", uid, ids);
  /** What the account reads of its own list, as the app does. */
  const kinds = async (uid: string) => Object.fromEntries(
    (await run("authenticated", uid, `select message_id, kind from public.hidden_messages order by message_id`)).rows
      .map(r => [String(r.message_id), String(r.kind)]),
  );

  const m1 = await dm(PAL, ME, "Leg day tomorrow");
  const m2 = await dm(ME, PAL, "See you there");
  const g1 = await gm(PEER, "Who's in Saturday?");
  const elsewhere = await dm(STRANGER, PAL, "Not yours");
  const fresh = await dm(PAL, ME, "New plan");

  // A row from before 0078 (an older Delete for you): hidden for good.
  const old = await dm(PAL, ME, "Old one");
  await db.query(`insert into public.hidden_messages (user_id, message_id) values ($1, $2)`, [ME, old]);
  eq((await kinds(ME))[old], "hidden", "delete for you, undo: a row from before 0078 stays hidden for good (user decision)");
  eq((await undo(ME, [old])).ids, [], "delete for you, undo: ...and Undo doesn't bring it back");

  // Delete for you.
  const d1 = await del(ME, [m1, m2, g1, elsewhere, NOWHERE]);
  eq([d1.error, d1.ids], [null, [m1, m2, g1].sort()], "delete for you: I delete messages I can see, and only those, and am told which");
  eq([(await kinds(ME))[m1], (await kinds(ME))[g1]], ["deleted", "deleted"], "delete for you: ...each kept as deleted, for its Undo");
  eq(await kinds(PAL), {}, "delete for you: nobody else reads my list");
  eq((await del(ME, [m1])).ids, [m1], "delete for you: deleting one again is harmless");

  // Undo.
  eq((await undo(ME, [m1, fresh])).ids, [fresh, m1].sort(), "undo: it's back, and so is one never deleted (I see both)");
  eq((await kinds(ME))[m1], "undone", "undo: ...its row kept as undone, which an older build still reads as hidden");
  eq((await hide(ME, [m1])).ids, [m1], "undo: a report of it later hides it again");
  await undo(ME, [m1]);
  eq((await kinds(ME))[m1], "hidden", "undo: ...and Undo never brings back a hidden one");
  eq((await del(ME, [m1])).ids, [], "delete for you: nor does Delete for you make a reported one undoable");
  eq((await kinds(ME))[m1], "hidden", "delete for you: ...it stays hidden");
  await undo(ME, [g1]);
  eq((await del(ME, [g1])).ids, [g1], "delete for you: one undone is deleted again");
  eq((await kinds(ME))[g1], "deleted", "delete for you: ...as deleted");

  // A report over a delete.
  eq((await hide(ME, [m2])).ids, [m2], "a report: hides one deleted for me...");
  eq((await kinds(ME))[m2], "hidden", "a report: ...for good, its Undo gone");

  // Nobody else's.
  const before = await kinds(ME);
  await undo(PAL, [g1]);
  await del(PEER, [g1]);
  eq(await kinds(ME), before, "undo: someone else's Undo or delete never touches my list");
  eq([(await run("authenticated", ME, `update public.hidden_messages set kind = 'undone' where message_id = $1`, [g1])).changed,
    (await kinds(ME))[g1]], [0, "deleted"], "undo: nobody changes a row past the functions");
  eq(/hidden_messages_kind/.test(String(await db.query(
    `insert into public.hidden_messages (user_id, message_id, kind) values ($1, $2, 'gone')`, [ME, NOWHERE]).catch(e => (e as Error).message))),
  true, "delete for you: a row is hidden, deleted or undone, never anything else");

  // Who may call them.
  for (const fn of ["delete_messages_for_me", "undo_delete_for_me"]) {
    eq(/not authenticated/.test((await call(fn, null, [g1])).error ?? ""), true, `${fn}: nobody signed out`);
    eq(/too many/.test((await call(fn, ME, Array.from({ length: 501 }, () => g1))).error ?? ""), true, `${fn}: at most 500 a call`);
    eq(/permission denied/.test((await run("anon", null, `select public.${fn}($1::uuid[])`, [[g1]])).error ?? ""), true,
      `${fn}: ...nor the signed-out role at all`);
  }
  const fns = ["public.delete_messages_for_me(uuid[])", "public.undo_delete_for_me(uuid[])", "public.hide_messages(uuid[])"];
  for (const fn of fns) await db.exec(`grant execute on function ${fn} to anon`);
  const kept = await kinds(ME);
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0078"))!));
  for (const fn of fns) {
    eq((await db.query<{ anon: boolean; authed: boolean }>(
      `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
    { anon: false, authed: true }, `delete for you: given Supabase's grant to anon, the migration (run again) takes ${fn} back`);
  }
  eq(await kinds(ME), kept, "delete for you: running the migration again changes nothing already there");
  await as(null);
}

/**
 * Photos and videos in a chat (0074): a private bucket, one folder per
 * conversation and sender. Only the sender writes their own folder, while
 * still connected (one to one, the pair in its sorted order) or a joined
 * member (a group); only someone in the conversation reads it; only the
 * sender removes a file, or a group's owner one of the group's. A message's
 * photo or video lies in its own conversation's folder and its sender's;
 * my_chat_media lists my own files alone. The migration runs again cleanly
 * and takes back Supabase's grant to anon.
 */
async function chatMedia(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  // The section before runs 0073 again, putting back its attachment checks;
  // 0074's take photos and videos too, and 0076's voice messages, the ones a
  // database has.
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0074"))!));
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0076"))!));
  const id = (n: number) => `d9d9d9d9-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const A = id(1);         // gym user
  const B = id(2);         // trainer, connected to A; owns the group
  const C = id(3);         // in the group, connected to nobody
  const D = id(4);         // nobody to any of them
  for (const [uid, type] of [[A, "user"], [B, "pt"], [C, "user"], [D, "pt"]] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [uid, `${uid}@example.com`]);
    await db.query(`update public.profiles set account_type = $2, name = $3 where id = $1`, [uid, type, `M ${uid.slice(-2)}`]);
  }
  await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted')`, [A, B]);
  const G = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, 'Media') returning id`, [B])).rows[0].id;
  for (const uid of [B, A, C]) {
    await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [G, uid]);
  }

  /** As an API role: the rows, how many changed, or the error. */
  const run = async (role: "authenticated" | "anon", uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, changed: r.affectedRows ?? 0, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], changed: 0, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const pair = [A, B].sort().join("_");
  const put = async (uid: string, name: string) =>
    (await run("authenticated", uid, `insert into storage.objects (bucket_id, name, owner) values ('chat-media', $1, $2)`, [name, uid])).error;
  const sees = async (uid: string, name: string) =>
    (await run("authenticated", uid, `select name from storage.objects where bucket_id = 'chat-media' and name = $1`, [name])).rows.length === 1;
  const removes = async (uid: string, name: string) =>
    (await run("authenticated", uid, `delete from storage.objects where bucket_id = 'chat-media' and name = $1`, [name])).changed;
  const refused = (e: string | null) => /row-level security/.test(e ?? "");

  eq((await db.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'chat-media'`)).rows[0],
    { public: false, file_size_limit: 52428800, allowed_mime_types: ["image/jpeg", "video/mp4", "video/quicktime", "audio/mp4", "audio/x-m4a"] },
    "chat media: a private bucket (never a public link) for photos, clips and voice messages (0076), capped at 50 MB");

  // Writing.
  const mine = `dm/${pair}/${A}/one.jpg`;
  eq(await put(A, mine), null, "chat media: I put a photo in my own folder of our conversation");
  eq(refused(await put(A, `dm/${pair}/${B}/two.jpg`)), true, "chat media: never in the other person's folder");
  eq(refused(await put(A, `dm/${[A, B].sort().reverse().join("_")}/${A}/three.jpg`)), true, "chat media: never under the pair out of order");
  eq(refused(await put(D, `dm/${[A, D].sort().join("_")}/${D}/four.jpg`)), true, "chat media: never to someone I'm not connected with");
  eq(refused(await put(A, `dm/${pair}/five.jpg`)), true, "chat media: never outside a sender's folder");
  eq(refused(await put(A, `group/not-an-id/${A}/six.jpg`)), true, "chat media: never under a folder that isn't a group");
  const groupFile = `group/${G}/${C}/seven.jpg`;
  eq(await put(C, groupFile), null, "chat media: a member puts a photo in their folder of the group");
  eq(refused(await put(D, `group/${G}/${D}/eight.jpg`)), true, "chat media: someone outside the group can't");

  // Reading.
  eq([await sees(A, mine), await sees(B, mine), await sees(C, mine), await sees(D, mine)], [true, true, false, false],
    "chat media: our conversation's photo is ours to read, nobody else's");
  eq([await sees(A, groupFile), await sees(B, groupFile), await sees(D, groupFile)], [true, true, false],
    "chat media: a group's, everyone in it, nobody outside");

  // Removing.
  eq(await removes(B, mine), 0, "chat media: the other person can't remove my photo");
  eq(await removes(B, groupFile), 1, "chat media: the group's owner removes a member's (a reported message's)");
  eq(await removes(A, mine), 1, "chat media: I remove my own (deleting the message for everyone)");

  // What a message may carry.
  const media = (path: string, kind: "image" | "video" = "image", thumb?: string) =>
    JSON.stringify({ kind, path, ...(thumb ? { thumb } : {}), width: 1080, height: 1350 });
  const dmWith = (uid: string, to: string, att: string) => run("authenticated", uid,
    `insert into public.messages (sender_id, recipient_id, body, attachment) values (auth.uid(), $1, 'Sent a photo', $2::jsonb)`, [to, att]);
  const groupWith = (uid: string, att: string) => run("authenticated", uid,
    `insert into public.group_messages (group_id, sender_id, body, attachment) values ($1, auth.uid(), 'Sent a photo', $2::jsonb)`, [G, att]);
  eq((await dmWith(A, B, media(`dm/${pair}/${A}/nine.jpg`))).error, null, "chat media: I send a photo from my folder of our conversation");
  eq(/not a file sent in this conversation/.test((await dmWith(A, B, media(`dm/${pair}/${B}/nine.jpg`))).error ?? ""), true,
    "chat media: never one from the other person's folder");
  eq(/not a file sent in this conversation/.test((await dmWith(A, B, media(`dm/${pair}/${A}/`))).error ?? ""), true,
    "chat media: never the folder itself");
  eq(/not a file sent in this conversation/.test((await dmWith(A, B, media(`dm/${pair}/${A}/clip.mp4`, "video", `group/${G}/${A}/f.jpg`))).error ?? ""), true,
    "chat media: a video's first frame from its folder too");
  eq((await groupWith(A, media(`group/${G}/${A}/ten.mp4`, "video", `group/${G}/${A}/ten.jpg`))).error, null,
    "chat media: a member sends the group a video");
  eq(/not a file sent in this group/.test((await groupWith(A, media(`dm/${pair}/${A}/nine.jpg`))).error ?? ""), true,
    "chat media: never a file of another conversation, in a group");
  // A voice message (0076): its recording from the sender's own folder, as a photo.
  const voice = (path: string) => JSON.stringify({ kind: "voice", path, durationMs: 12000 });
  eq((await dmWith(A, B, voice(`dm/${pair}/${A}/note.m4a`))).error, null, "voice: I send a voice message from my folder of our conversation");
  eq(/not a file sent in this conversation/.test((await dmWith(A, B, voice(`dm/${pair}/${B}/note.m4a`))).error ?? ""), true,
    "voice: never one from the other person's folder");
  eq((await groupWith(A, voice(`group/${G}/${A}/note.m4a`))).error, null, "voice: a member sends the group one");
  eq(/not a file sent in this group/.test((await groupWith(A, voice(`dm/${pair}/${A}/note.m4a`))).error ?? ""), true,
    "voice: never a recording of another conversation, in a group");
  eq(/not one this app sends/.test((await dmWith(A, B, JSON.stringify({ kind: "audio", path: `dm/${pair}/${A}/x.m4a` }))).error ?? ""), true,
    "voice: and no kind the app doesn't send");

  // Mine, for deleting my account.
  await put(A, `group/${G}/${A}/eleven.jpg`);
  await put(B, `dm/${pair}/${B}/twelve.jpg`);
  eq((await run("authenticated", A, `select * from public.my_chat_media() as name order by 1`)).rows.map(r => r.name),
    [`group/${G}/${A}/eleven.jpg`], "chat media: my_chat_media lists my own files, nobody else's");

  // Who may call what.
  for (const fn of ["public.chat_media_folder_ok(text, boolean)", "public.chat_media_group_owner(text)", "public.my_chat_media()"]) {
    await db.exec(`grant execute on function ${fn} to anon`);
  }
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0074"))!));
  for (const fn of ["public.chat_media_folder_ok(text, boolean)", "public.chat_media_group_owner(text)", "public.my_chat_media()"]) {
    eq((await db.query<{ anon: boolean; authed: boolean }>(
      `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
    { anon: false, authed: true }, `chat media: given Supabase's grant to anon, the migration (run again) takes ${fn} back`);
  }
  // Back to the newest checks (0076's), as a database has them.
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0076"))!));
  for (const fn of ["public.check_message_attachment()", "public.check_group_message_attachment()"]) {
    eq((await db.query<{ authed: boolean }>(`select has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
      { authed: false }, `voice: 0076 leaves ${fn} the trigger's alone`);
  }
  await as(null);
}

/**
 * A program sent in a chat (0073): send_program_message makes the send and
 * its message together or neither, with the caller's own rights (the sends'
 * rules and the messages'); it rings once, the message's push naming the
 * program, never the program's own as well, while a program sent anywhere
 * else still rings as before. A message carries only a program its sender
 * sent in that conversation; deleting it takes the card and leaves the
 * program sent. The migration runs again cleanly and takes back Supabase's
 * grant to anon.
 */
async function programMessages(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  // The sections before this one run 0068 and 0072 again (to check their
  // grants), which puts back their versions of notify_shared_program and the
  // delete functions; 0073's are the ones a database has, so they go back.
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0073"))!));
  const id = (n: number) => `c8c8c8c8-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const COACH = id(1);     // trainer account; owns the group
  const CLIENT = id(2);    // gym user, connected to the coach, in the group
  const MEMBER = id(3);    // gym user in the group, connected to nobody
  const STRANGER = id(4);  // trainer the client doesn't know
  for (const [uid, type] of [[COACH, "pt"], [CLIENT, "user"], [MEMBER, "user"], [STRANGER, "pt"]] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [uid, `${uid}@example.com`]);
    await db.query(`update public.profiles set account_type = $2, name = $3 where id = $1`, [uid, type, `P ${uid.slice(-2)}`]);
    await db.query(`insert into public.push_tokens (user_id, token) values ($1, $2)`, [uid, `tok-${uid}`]);
  }
  await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted')`, [COACH, CLIENT]);
  const G = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, 'Block 2') returning id`, [COACH])).rows[0].id;
  for (const uid of [COACH, CLIENT, MEMBER]) {
    await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [G, uid]);
  }

  /** As an API role: the rows, or the error. */
  const run = async (role: "authenticated" | "anon", uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, changed: r.affectedRows ?? 0, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], changed: 0, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const pushed = async () => {
    const rows = (await db.query<{ to: string; category: string; title: string; body: string }>(
      `select e->>'to' as to, e->'data'->>'category' as category, e->>'title' as title, e->>'body' as body
         from public._pushes p, jsonb_array_elements(p.body) e`)).rows;
    await db.query(`delete from public._pushes`);
    return rows.map(r => ({ ...r, to: r.to.replace(/^tok-/, "") })).sort((a, b) => a.to.localeCompare(b.to));
  };
  let key = 0;
  /** One send's rows and its card, as the app builds them. */
  const sendOf = (recipients: string[], kind: "share" | "review" = "share", name = "PPL") => {
    const sentKey = `2026-12-02T10:00:00.${String(++key).padStart(3, "0")}Z`;
    return {
      sentKey,
      rows: recipients.map(r => ({
        recipient_id: r, kind, sender_program_id: "prog-1", program_name: name, snapshot: { name }, sent_key: sentKey,
      })),
      attachment: { kind: "program", mode: kind, programId: "prog-1", sentKey, name, weeks: 8, days: 4, cycleDays: 7 },
    };
  };
  const send = (uid: string | null, peer: string | null, group: string | null, s: ReturnType<typeof sendOf>, body: string) =>
    run("authenticated", uid, `select public.send_program_message($1, $2, $3::jsonb, $4, $5::jsonb) as r`,
      [peer, group, JSON.stringify(s.rows), body, JSON.stringify(s.attachment)]);
  const sharesOf = async (sentKey: string) =>
    (await db.query<{ recipient_id: string; kind: string; group_id: string | null }>(
      `select recipient_id, kind, group_id from public.shared_programs where sent_key = $1 order by recipient_id`, [sentKey])).rows;
  const dmsWith = async (sentKey: string) =>
    Number((await db.query<{ n: number }>(`select count(*)::int as n from public.messages where attachment->>'sentKey' = $1`, [sentKey])).rows[0].n);
  await pushed();

  // ── One to one: a trainer's program ──
  const s1 = sendOf([CLIENT]);
  const r1 = await send(COACH, CLIENT, null, s1, 'Sent a program: "PPL"\nYour next block');
  const out1 = r1.rows[0]?.r as { message?: { attachment?: { sentKey?: string } }; shares?: { recipient_id: string }[] } | undefined;
  eq([r1.error, out1?.message?.attachment?.sentKey, out1?.shares?.map(s => s.recipient_id)], [null, s1.sentKey, [CLIENT]],
    "program messages: a trainer sends their client a program in the chat, and is answered the message and the send");
  eq(await sharesOf(s1.sentKey), [{ recipient_id: CLIENT, kind: "share", group_id: null }],
    "program messages: ...which is a program send like any other, on their Programs page");
  eq(await pushed(), [{ to: CLIENT, category: "coachMessages", title: `P ${COACH.slice(-2)}`, body: 'Sent a program: "PPL"\nYour next block' }],
    "program messages: one notification, the message's, naming the program: never the program's as well");
  await run("authenticated", COACH,
    `insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key)
     values (auth.uid(), $1, 'share', 'prog-2', 'Deload', '{}'::jsonb, 'plain-send')`, [CLIENT]);
  eq((await pushed()).map(p => [p.to, p.category]), [[CLIENT, "programShared"]],
    "program messages: a program sent anywhere else still rings as it always has, with no message");

  // ── One to one: a client's program for review ──
  const s2 = sendOf([COACH], "review", "My plan");
  eq((await send(CLIENT, COACH, null, s2, 'Sent "My plan" for review')).error, null, "program messages: a client sends their trainer a program for review");
  eq([await sharesOf(s2.sentKey), (await pushed()).map(p => [p.to, p.category])],
    [[{ recipient_id: COACH, kind: "review", group_id: null }], [[COACH, "coachMessages"]]],
    "program messages: ...a review request like any other, and one notification");

  // ── In a group ──
  const s3 = sendOf([CLIENT, MEMBER]);
  eq((await send(COACH, null, G, s3, 'Sent a program: "PPL"')).error, null, "program messages: the group's owner sends the group a program");
  eq(await sharesOf(s3.sentKey), [CLIENT, MEMBER].sort().map(r => ({ recipient_id: r, kind: "share", group_id: G })),
    "program messages: ...one for each of them, under the group, so it's on the group's Programs page");
  eq((await pushed()).map(p => [p.to, p.category, p.title, p.body]),
    [CLIENT, MEMBER].sort().map(r => [r, "coachMessages", "Block 2", `P ${COACH.slice(-2)}: Sent a program: "PPL"`]),
    "program messages: each member is told once, by the group's message");

  // ── Refused, and then nothing at all ──
  const s4 = sendOf([CLIENT]);
  eq(/row-level security/.test((await send(STRANGER, CLIENT, null, s4, "Hi")).error ?? ""), true, "program messages: never to someone not connected");
  eq([await sharesOf(s4.sentKey), await dmsWith(s4.sentKey), await pushed()], [[], 0, []],
    "program messages: ...and nothing of it is left behind: no program, no message, no notification");
  const s5 = sendOf([CLIENT]);
  eq(/row-level security/.test((await send(MEMBER, null, G, s5, "Hi")).error ?? ""), true,
    "program messages: a plain member can't send the group a program");
  eq((await sharesOf(s5.sentKey)).length, 0, "program messages: ...and none goes");
  const s6 = sendOf([CLIENT]);
  eq(/one person or one group/.test((await send(COACH, CLIENT, G, s6, "Hi")).error ?? ""), true, "program messages: one person or one group, never both");
  eq(/not authenticated/.test((await send(null, CLIENT, null, sendOf([CLIENT]), "Hi")).error ?? ""), true, "program messages: nobody signed out");
  eq(/permission denied/.test((await run("anon", null, `select public.send_program_message($1, null, '[]'::jsonb, 'x', '{}'::jsonb)`, [CLIENT])).error ?? ""), true,
    "program messages: ...nor the signed-out role at all");

  // ── What a message may carry ──
  const card = (sentKey: string) => JSON.stringify({ kind: "program", mode: "share", programId: "prog-1", sentKey, name: "PPL" });
  eq(/not a program sent in this conversation/.test((await run("authenticated", COACH,
    `insert into public.messages (sender_id, recipient_id, body, attachment) values (auth.uid(), $1, 'x', $2::jsonb)`,
    [CLIENT, card("never-sent")])).error ?? ""), true, "program messages: never a card for a program that wasn't sent");
  eq(/not a program sent in this conversation/.test((await run("authenticated", COACH,
    `insert into public.messages (sender_id, recipient_id, body, attachment) values (auth.uid(), $1, 'x', $2::jsonb)`,
    [CLIENT, card(s3.sentKey)])).error ?? ""), true, "program messages: ...nor one sent to the group, in a chat with one of them");
  eq(/not a program sent in this group/.test((await run("authenticated", COACH,
    `insert into public.group_messages (group_id, sender_id, body, attachment) values ($1, auth.uid(), 'x', $2::jsonb)`,
    [G, card(s1.sentKey)])).error ?? ""), true, "program messages: ...nor one sent to one person, in the group");
  eq(/not one this app sends/.test((await run("authenticated", COACH,
    `insert into public.messages (sender_id, recipient_id, body, attachment) values (auth.uid(), $1, 'x', '{"kind":"sticker"}'::jsonb)`,
    [CLIENT])).error ?? ""), true, "program messages: nothing of a kind the app doesn't send");
  eq(/not one this app sends/.test((await run("authenticated", COACH,
    `insert into public.messages (sender_id, recipient_id, body, attachment) values (auth.uid(), $1, 'x', $2::jsonb)`,
    [CLIENT, JSON.stringify({ kind: "program", junk: "x".repeat(5000) })])).error ?? ""), true, "program messages: nothing too big");
  await pushed();

  // ── Deleting the message ──
  const msgId = (await db.query<{ id: string }>(`select id from public.messages where attachment->>'sentKey' = $1`, [s1.sentKey])).rows[0].id;
  eq((await run("authenticated", COACH, `select public.delete_message($1)`, [msgId])).error, null, "program messages: the trainer deletes the message for everyone");
  eq([(await db.query<{ a: unknown }>(`select attachment as a from public.messages where id = $1`, [msgId])).rows[0].a,
    (await sharesOf(s1.sentKey)).length], [null, 1], "program messages: ...its card goes with its words, and the program stays sent");

  // ── Who may call what ──
  for (const fn of ["public.check_message_attachment()", "public.check_group_message_attachment()"]) {
    eq((await db.query<{ anon: boolean; authed: boolean }>(
      `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
    { anon: false, authed: false }, `program messages: ${fn} is the triggers' own`);
  }
  const fn = "public.send_program_message(uuid, uuid, jsonb, text, jsonb)";
  await db.exec(`grant execute on function ${fn} to anon`);
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0073"))!));
  eq((await db.query<{ anon: boolean; authed: boolean }>(
    `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
  { anon: false, authed: true }, "program messages: given Supabase's grant to anon, the migration (run again) takes it back");
  await as(null);
}

/**
 * Holding a chat message (0072). A reaction goes on (or changes, or comes off)
 * only through react_to_message / react_to_group_message: by someone in the
 * conversation (still connected, one to one; a joined member, in a group),
 * never on a deleted message, and only an emoji. It tells the message's
 * author and nobody else (never the rest of a group, never the one reacting),
 * never across a block or a mute, never for taking one off. A reply answers a
 * message in its own conversation, and loses it when that one is removed
 * outright. Delete for you is each account's own: written only through
 * hide_messages, only messages it can see, read by nobody else. Deleting a
 * message takes its reactions. The migration runs again cleanly and takes
 * back Supabase's grant to anon.
 */
async function messageReactions(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const id = (n: number) => `b7b7b7b7-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const ME = id(1);        // gym user
  const PAL = id(2);       // trainer, connected to me; owns the group
  const PEER = id(3);      // in the group with me, not connected
  const LURKER = id(4);    // invited to the group, never joined
  const STRANGER = id(5);  // trainer I don't know; owns a group of their own
  const NOWHERE = id(99);  // no such message
  for (const [uid, type] of [[ME, "user"], [PAL, "pt"], [PEER, "user"], [LURKER, "user"], [STRANGER, "pt"]] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [uid, `${uid}@example.com`]);
    await db.query(`update public.profiles set account_type = $2, name = $3 where id = $1`, [uid, type, `R ${uid.slice(-2)}`]);
    await db.query(`insert into public.push_tokens (user_id, token) values ($1, $2)`, [uid, `tok-${uid}`]);
  }
  await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted')`, [ME, PAL]);
  const groupOf = async (owner: string, name: string, members: string[], invited: string[] = []) => {
    const gid = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, $2) returning id`, [owner, name])).rows[0].id;
    for (const uid of [owner, ...members]) {
      await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [gid, uid]);
    }
    for (const uid of invited) {
      await db.query(`insert into public.group_members (group_id, user_id) values ($1, $2)`, [gid, uid]);
    }
    return gid;
  };
  const G = await groupOf(PAL, "Reactions", [ME, PEER], [LURKER]);
  const G_OTHER = await groupOf(STRANGER, "Elsewhere", []);

  /** As an API role: the rows, how many changed, or the error. */
  const run = async (role: "authenticated" | "anon", uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, changed: r.affectedRows ?? 0, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], changed: 0, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  /** Who a push went to since the last call, and what it said. */
  const pushed = async () => {
    const rows = (await db.query<{ to: string; category: string; title: string; body: string }>(
      `select e->>'to' as to, e->'data'->>'category' as category, e->>'title' as title, e->>'body' as body
         from public._pushes p, jsonb_array_elements(p.body) e`)).rows;
    await db.query(`delete from public._pushes`);
    return rows.map(r => ({ ...r, to: r.to.replace(/^tok-/, "") }));
  };
  const pushedTo = async () => (await pushed()).map(p => p.to).sort();
  /** Straight in, past the API (the reply check still runs). */
  const dm = async (from: string, to: string, body: string, replyTo: string | null = null) =>
    (await db.query<{ id: string }>(
      `insert into public.messages (sender_id, recipient_id, body, reply_to) values ($1, $2, $3, $4) returning id`,
      [from, to, body, replyTo])).rows[0].id;
  const gm = async (groupId: string, from: string, body: string, replyTo: string | null = null) =>
    (await db.query<{ id: string }>(
      `insert into public.group_messages (group_id, sender_id, body, reply_to) values ($1, $2, $3, $4) returning id`,
      [groupId, from, body, replyTo])).rows[0].id;
  const react = (uid: string | null, msgId: string, emoji: string | null) =>
    run("authenticated", uid, `select public.react_to_message($1, $2) as r`, [msgId, emoji]);
  const reactG = (uid: string | null, msgId: string, emoji: string | null) =>
    run("authenticated", uid, `select public.react_to_group_message($1, $2) as r`, [msgId, emoji]);
  const reactionsOf = async (table: "messages" | "group_messages", msgId: string) =>
    (await db.query<{ r: Record<string, string> }>(`select reactions as r from public.${table} where id = $1`, [msgId])).rows[0].r;
  const mute = (uid: string, person: string | null, group: string | null, muted: boolean) =>
    run("authenticated", uid, `select public.set_notification_mute($1, $2, $3)`, [person, group, muted]);

  // ── One to one ──
  const m1 = await dm(PAL, ME, "Leg day tomorrow");
  await pushed();
  const first = await react(ME, m1, "❤️");
  eq([first.error, first.rows[0]?.r], [null, { [ME]: "❤️" }], "reactions: I react to a message from someone I'm connected with, and get its reactions back");
  eq(await pushed(), [{ to: PAL, category: "coachMessages", title: `R ${ME.slice(-2)}`, body: `Reacted ❤️ to your message: "Leg day tomorrow"` }],
    "reactions: its author is told who and what, under their message switch, and nobody else");
  await react(ME, m1, "❤️");
  eq(await pushedTo(), [], "reactions: the same reaction again tells nobody");
  eq((await react(ME, m1, "😂")).rows[0]?.r, { [ME]: "😂" }, "reactions: one each: a new one takes the last one's place");
  eq(await pushedTo(), [PAL], "reactions: ...and its author is told of the change");
  eq((await react(PAL, m1, "👍")).rows[0]?.r, { [ME]: "😂", [PAL]: "👍" }, "reactions: the author reacts to their own message too...");
  eq(await pushedTo(), [], "reactions: ...and isn't told of their own");
  eq((await react(ME, m1, null)).rows[0]?.r, { [PAL]: "👍" }, "reactions: I take mine off, and theirs stays");
  eq(await pushedTo(), [], "reactions: taking one off tells nobody");
  eq(/no such message/.test((await react(STRANGER, m1, "❤️")).error ?? ""), true, "reactions: not on a message of someone else's conversation");
  eq((await react(STRANGER, m1, "❤️")).error === (await react(STRANGER, NOWHERE, "❤️")).error, true,
    "reactions: ...the same refusal as for no message at all, so a call can't find one out");
  for (const word of ["hello", "1", "#", "❤️ love", "Ж"]) {
    eq(/not an emoji/.test((await react(ME, m1, word)).error ?? ""), true, `reactions: "${word}" isn't an emoji, so it isn't a reaction`);
  }
  for (const emoji of ["1️⃣", "🇦🇺", "👍🏽", "👩‍👩‍👧", "🫶", "©️"]) {
    eq((await react(ME, m1, emoji)).error, null, `reactions: ${emoji} is`);
  }
  await react(ME, m1, null);
  await pushed();
  eq(/not authenticated/.test((await react(null, m1, "❤️")).error ?? ""), true, "reactions: nobody signed out");
  eq(/permission denied/.test((await run("anon", null, `select public.react_to_message($1, '❤️')`, [m1])).error ?? ""), true,
    "reactions: ...nor the signed-out role at all");
  eq([(await run("authenticated", ME, `update public.messages set reactions = '{"x":"y"}'::jsonb where id = $1`, [m1])).changed,
    await reactionsOf("messages", m1)], [0, { [PAL]: "👍" }], "reactions: nobody writes them past the function");

  // A mute and a deletion.
  eq((await mute(PAL, ME, null, true)).error, null, "reactions: (they mute me)");
  await react(ME, m1, "🔥");
  eq(await pushedTo(), [], "reactions: a muted person's reaction tells nobody");
  await mute(PAL, ME, null, false);
  await run("authenticated", PAL, `select public.delete_message($1)`, [m1]);
  eq(await reactionsOf("messages", m1), {}, "reactions: deleting a message takes its reactions");
  eq(/message deleted/.test((await react(ME, m1, "❤️")).error ?? ""), true, "reactions: and a deleted message takes none");

  // ── Replies ──
  const m2 = await dm(PAL, ME, "Squat or deadlift?");
  const r1 = await run("authenticated", ME,
    `insert into public.messages (sender_id, recipient_id, body, reply_to) values (auth.uid(), $1, 'Squat', $2) returning id`, [PAL, m2]);
  eq(r1.error, null, "replies: I answer their message");
  const r1Id = String(r1.rows[0]?.id);
  eq((await run("authenticated", ME,
    `insert into public.messages (sender_id, recipient_id, body, reply_to) values (auth.uid(), $1, 'And then deadlift', $2)`, [PAL, r1Id])).error,
  null, "replies: ...and my own");
  const elsewhere = await dm(STRANGER, PAL, "Not yours to quote");
  eq(/not a message in this conversation/.test((await run("authenticated", ME,
    `insert into public.messages (sender_id, recipient_id, body, reply_to) values (auth.uid(), $1, 'Ha', $2)`, [PAL, elsewhere])).error ?? ""),
  true, "replies: never a message from another conversation");
  const gElsewhere = await gm(G_OTHER, STRANGER, "Group words");
  eq(/not a message in this conversation/.test((await run("authenticated", ME,
    `insert into public.messages (sender_id, recipient_id, body, reply_to) values (auth.uid(), $1, 'Ha', $2)`, [PAL, gElsewhere])).error ?? ""),
  true, "replies: ...nor a group's");
  await db.query(`delete from public.messages where id = $1`, [m2]);
  eq((await db.query<{ reply_to: string | null }>(`select reply_to from public.messages where id = $1`, [r1Id])).rows[0].reply_to, null,
    "replies: a message removed outright leaves its replies answering nothing");
  await pushed();

  // ── In a group ──
  const g1 = await gm(G, PEER, "Who's in Saturday?");
  await pushed();
  eq((await reactG(ME, g1, "🔥")).rows[0]?.r, { [ME]: "🔥" }, "group reactions: a member reacts");
  const told = await pushed();
  eq(told.map(p => [p.to, p.title, p.body]), [[PEER, "Reactions", `R ${ME.slice(-2)} reacted 🔥 to your message: "Who's in Saturday?"`]],
    "group reactions: its author is told, in the group's name, and nobody else in the group");
  eq(/no such message/.test((await reactG(LURKER, g1, "❤️")).error ?? ""), true, "group reactions: not someone only invited");
  eq(/no such message/.test((await reactG(STRANGER, g1, "❤️")).error ?? ""), true, "group reactions: nor someone outside it");
  await mute(PEER, null, G, true);
  await reactG(PAL, g1, "👍");
  eq(await pushedTo(), [], "group reactions: a muted group's tell nobody");
  await mute(PEER, null, G, false);
  await reactG(ME, g1, null);
  eq([await reactionsOf("group_messages", g1), await pushedTo()], [{ [PAL]: "👍" }, []], "group reactions: taken off, telling nobody");
  eq((await run("authenticated", ME,
    `insert into public.group_messages (group_id, sender_id, body, reply_to) values ($1, auth.uid(), 'Me!', $2)`, [G, g1])).error,
  null, "group replies: a member answers a message in the group");
  eq(/not a message in this group/.test((await run("authenticated", ME,
    `insert into public.group_messages (group_id, sender_id, body, reply_to) values ($1, auth.uid(), 'Me!', $2)`, [G, gElsewhere])).error ?? ""),
  true, "group replies: never one from another group");
  await pushed();
  await db.query(`insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [PEER, ME]);
  eq([(await reactG(ME, g1, "😮")).error, await pushedTo()], [null, []],
    "group reactions: blocked by its author (not the group's owner), I still react, and they aren't told");
  await run("authenticated", PEER, `select public.delete_group_message($1)`, [g1]);
  eq(await reactionsOf("group_messages", g1), {}, "group reactions: deleting the message takes them");

  // ── Delete for you ──
  const m3 = await dm(PAL, ME, "Keep this one");
  const g2 = await gm(G, PAL, "And this");
  const hide = (uid: string | null, ids: string[]) =>
    run("authenticated", uid, `select public.hide_messages($1::uuid[]) as h`, [ids]);
  const hid = await hide(ME, [m3, g2, elsewhere, gElsewhere, NOWHERE]);
  eq([hid.error, [...(hid.rows[0]?.h as string[] ?? [])].sort()], [null, [g2, m3].sort()],
    "delete for you: I hide messages I can see, and only those, and am told which");
  eq((await run("authenticated", ME, `select message_id from public.hidden_messages order by 1`)).rows.map(r => r.message_id),
    [g2, m3].sort(), "delete for you: I read my own list");
  eq((await run("authenticated", PAL, `select message_id from public.hidden_messages`)).rows, [], "delete for you: nobody else reads it");
  eq((await hide(ME, [m3])).error, null, "delete for you: hiding one again is harmless");
  eq(/row-level security/.test((await run("authenticated", ME,
    `insert into public.hidden_messages (user_id, message_id) values (auth.uid(), $1)`, [elsewhere])).error ?? ""), true,
  "delete for you: nobody writes the list past the function");
  eq((await run("authenticated", PAL, `delete from public.hidden_messages`)).changed, 0, "delete for you: nor empties someone's");
  eq(/not authenticated/.test((await hide(null, [m3])).error ?? ""), true, "delete for you: nobody signed out");
  eq(/too many/.test((await hide(ME, Array.from({ length: 501 }, () => m3))).error ?? ""), true, "delete for you: at most 500 a call");

  // ── A block severs, and then no reactions ──
  const m4 = await dm(PAL, ME, "See you there");
  await db.query(`insert into public.blocks (blocker_id, blocked_id) values ($1, $2)`, [PAL, ME]);
  eq(/not connected/.test((await react(ME, m4, "❤️")).error ?? ""), true, "reactions: once they've blocked me (and so cut us off), I can't react");
  await pushed();

  // ── Who may call what ──
  for (const fn of ["public.is_reaction(text)", "public.check_message_reply()", "public.check_group_message_reply()"]) {
    eq((await db.query<{ anon: boolean; authed: boolean }>(
      `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
    { anon: false, authed: false }, `reactions: ${fn} is the functions' and triggers' own`);
  }
  const fns = ["public.react_to_message(uuid, text)", "public.react_to_group_message(uuid, text)", "public.hide_messages(uuid[])",
    "public.delete_message(uuid)", "public.delete_group_message(uuid)"];
  for (const fn of fns) await db.exec(`grant execute on function ${fn} to anon`);
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0072"))!));
  for (const fn of fns) {
    eq((await db.query<{ anon: boolean; authed: boolean }>(
      `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
    { anon: false, authed: true }, `reactions: given Supabase's grant to anon, the migration (run again) takes ${fn} back`);
  }
  eq(await reactionsOf("group_messages", g2), {}, "reactions: running the migration again changes nothing already there");
  await as(null);
}

/**
 * A group's trainers invite people too (0071): the owner, or someone the owner
 * made a trainer OF THAT GROUP who has joined it, never a trainer account
 * that's a plain member there. Each person an accepted connection of whoever
 * invites them, never someone already in or invited, never across a block
 * with the group's owner; skipped without a word, and the answer is who was.
 * An invite holds a place (group_full), says who sent it on the roster and
 * on the invite card, and is taken back by its sender while they're a trainer
 * of the group, or by the owner, never once answered.
 */
async function groupTrainerInvites(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const id = (n: number) => `a8a8a8a8-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const OWNER = id(1);     // trainer account: owns the group
  const COACH = id(2);     // trainer account: a trainer of it, joined
  const LATE = id(3);      // trainer account: made a trainer of it, hasn't joined
  const PT_MEMBER = id(4); // trainer account: a plain member of it
  const GYM = id(5);       // gym user: a member of it
  const A = id(6);         // gym user: COACH's client
  const B = id(7);         // trainer account: connected with COACH
  const SHUNNED = id(8);   // gym user: COACH's client, blocked by the owner
  const SHUNNING = id(9);  // gym user: COACH's client, has blocked the owner
  const OWNERS = id(10);   // gym user: the owner's invite, still pending; COACH's client too
  const STRANGER = id(11); // gym user: the owner's client, not COACH's
  const people: [string, string][] = [
    [OWNER, "pt"], [COACH, "pt"], [LATE, "pt"], [PT_MEMBER, "pt"], [GYM, "user"], [A, "user"], [B, "pt"],
    [SHUNNED, "user"], [SHUNNING, "user"], [OWNERS, "user"], [STRANGER, "user"],
  ];
  for (const [uid, type] of people) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [uid, `${uid}@example.com`]);
    await db.query(`update public.profiles set account_type = $2, name = $3 where id = $1`, [uid, type, `I ${uid.slice(-2)}`]);
  }
  const connect = (a: string, b: string) =>
    db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted')`, [a, b]);
  for (const other of [COACH, LATE, PT_MEMBER, GYM, OWNERS, STRANGER]) await connect(OWNER, other);
  for (const other of [A, B, SHUNNED, SHUNNING, OWNERS]) await connect(COACH, other);
  for (const other of [A, B]) {
    await connect(PT_MEMBER, other);
    await connect(LATE, other);
  }
  await connect(GYM, A);
  const group = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, 'Invites') returning id`, [OWNER])).rows[0].id;
  for (const [uid, role, joined] of [
    [OWNER, "member", true], [COACH, "trainer", true], [LATE, "trainer", false], [PT_MEMBER, "member", true],
    [GYM, "member", true], [OWNERS, "member", false],
  ] as const) {
    await db.query(
      `insert into public.group_members (group_id, user_id, role, accepted_at) values ($1, $2, $3, ${joined ? "now()" : "null"})`,
      [group, uid, role]);
  }
  await db.query(`insert into public.blocks (blocker_id, blocked_id, name) values ($1, $2, 'Them'), ($3, $4, 'Them')`,
    [OWNER, SHUNNED, SHUNNING, OWNER]);

  /** As an API role: the first row, or the error. */
  const run = async (role: "authenticated" | "anon", uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const short = (uid: unknown) => String(uid).slice(-2);
  /** Who `uid`'s invite reached, by their last two digits, or the refusal. */
  const invite = async (uid: string | null, ids: (string | null)[], g = group, role: "authenticated" | "anon" = "authenticated") => {
    const r = await run(role, uid, `select public.invite_to_group($1, $2::uuid[]) as v`, [g, ids]);
    return r.error ?? ((r.rows[0]?.v as string[] | null) ?? []).map(short);
  };
  const cancel = async (uid: string, person: string) =>
    (await run("authenticated", uid, `select public.cancel_group_invite($1, $2) as v`, [group, person])).rows[0]?.v ?? null;
  /** Who's in the group, joined (+) or invited (?), with who sent the invite. */
  const rows = async (g = group) => (await db.query<{ u: string; j: boolean; by: string | null }>(
    `select user_id as u, accepted_at is not null as j, invited_by as by from public.group_members where group_id = $1 order by user_id`,
    [g])).rows.map(r => `${short(r.u)}${r.j ? "+" : "?"}${r.by ? `<${short(r.by)}` : ""}`);
  const before = await rows();

  // Who may invite: the role in this group, once joined.
  eq(/not_group_trainer/.test(String(await invite(PT_MEMBER, [A]))), true,
    "trainer invites: a trainer account that's a plain member of the group invites nobody");
  eq(/not_group_trainer/.test(String(await invite(GYM, [A]))), true, "trainer invites: ...nor does a gym user in it");
  eq(/not_group_trainer/.test(String(await invite(LATE, [A]))), true,
    "trainer invites: ...nor a trainer of it who hasn't joined yet");
  eq(/not_group_trainer/.test(String(await invite(STRANGER, [A]))), true, "trainer invites: ...nor someone outside it");
  eq(await invite(COACH, [A], id(99)), await invite(PT_MEMBER, [A]),
    "trainer invites: a group that isn't there is refused the same as one that is");
  eq(/not authenticated/.test(String(await invite(null, [A]))), true, "trainer invites: nobody signed out");
  eq(/permission denied/.test(String(await invite(null, [A], group, "anon"))), true, "trainer invites: ...nor the signed-out role at all");
  eq(await rows(), before, "trainer invites: ...and none of that put anyone in the group");

  // Whom: their own connections, nobody in it, nobody across a block with the owner.
  eq(await invite(COACH, [A, B, SHUNNED, SHUNNING, OWNERS, STRANGER, GYM, COACH, OWNER, null]), [short(A), short(B)],
    "trainer invites: a trainer of the group invites their own connections, a client and a trainer; never someone the owner " +
    "blocked or who blocked the owner, someone already in or invited, someone they aren't connected with, themselves or the owner");
  eq(await rows(), [...before, `${short(A)}?<${short(COACH)}`, `${short(B)}?<${short(COACH)}`].sort(),
    "trainer invites: ...who land invited, not joined, each stamped with who sent it; the owner's invite left as it was");
  eq(await invite(COACH, [A]), [], "trainer invites: asked again, nobody new");
  eq(await invite(OWNER, [STRANGER]), [short(STRANGER)], "trainer invites: the owner invites through it too");

  // Who sent it, on the roster (while unanswered) and on the invite card.
  const roster = await run("authenticated", COACH, `select user_id, invited_by from public.get_group_members($1)`, [group]);
  eq(Object.fromEntries(roster.rows.map(r => [short(r.user_id), r.invited_by ? short(r.invited_by) : null])), {
    [short(OWNER)]: null, [short(COACH)]: null, [short(LATE)]: short(OWNER), [short(PT_MEMBER)]: null, [short(GYM)]: null,
    [short(A)]: short(COACH), [short(B)]: short(COACH), [short(OWNERS)]: short(OWNER), [short(STRANGER)]: short(OWNER),
  }, "trainer invites: the roster says who sent each unanswered invite, the owner for one of theirs from before 0071");
  const card = async (uid: string) => {
    const r = await run("authenticated", uid, `select owner_id, owner_name, inviter_id, inviter_name from public.get_my_group_invites()`);
    return r.rows.map(x => `${short(x.owner_id)}:${x.owner_name}|${short(x.inviter_id)}:${x.inviter_name}`);
  };
  eq([await card(A), await card(OWNERS)], [[`${short(OWNER)}:I 01|${short(COACH)}:I 02`], [`${short(OWNER)}:I 01|${short(OWNER)}:I 01`]],
    "trainer invites: the invite card says who invited you, the owner on one of theirs");

  // An invite holds a place, and a call that would overfill the group invites nobody.
  const crowd = Array.from({ length: 7 }, (_, i) => id(20 + i));
  for (const uid of crowd) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [uid, `${uid}@example.com`]);
  }
  const roomy = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, 'Roomy') returning id`, [OWNER])).rows[0].id;
  await db.query(`insert into public.group_members (group_id, user_id, role, accepted_at) values ($1, $2, 'member', now()), ($1, $3, 'trainer', now())`,
    [roomy, OWNER, COACH]);
  for (const uid of crowd) await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [roomy, uid]);
  // 9 in it: one more fits, two don't.
  eq(/group_full/.test(String(await invite(COACH, [A, B], roomy))), true, "trainer invites: past the group's size, refused (group_full)");
  eq((await rows(roomy)).length, 9, "trainer invites: ...and nobody from that call is invited");
  eq(await invite(COACH, [A], roomy), [short(A)], "trainer invites: one that fits is");

  // Taking one back: its sender while a trainer of the group, or the owner; never once answered.
  eq(await cancel(PT_MEMBER, B), false, "trainer invites: a member can't take back a trainer's invite");
  eq(await cancel(COACH, OWNERS), false, "trainer invites: a trainer can't take back the owner's");
  eq(await cancel(COACH, GYM), false, "trainer invites: ...nor take out someone who's joined");
  eq(await cancel(COACH, A), true, "trainer invites: a trainer takes back their own");
  eq(await cancel(OWNER, B), true, "trainer invites: the owner takes back a trainer's");
  eq((await rows()).filter(r => [short(A), short(B), short(OWNERS), short(GYM)].includes(r.slice(0, 2))),
    [`${short(GYM)}+`, `${short(OWNERS)}?`], "trainer invites: ...so those two are gone and the rest stay");
  eq(/not authenticated/.test(String((await run("authenticated", null, `select public.cancel_group_invite($1, $2)`, [group, A])).error)), true,
    "trainer invites: nobody signed out takes one back");

  // Joining a trainer's invite is joining, and the role is what gives the right.
  eq(await invite(COACH, [A, B]), [short(A), short(B)], "trainer invites: invited again");
  eq((await run("authenticated", A, `select public.accept_group_invite($1)`, [group])).error, null, "trainer invites: a trainer's invite is accepted");
  const joined = await run("authenticated", A, `select invited_by from public.get_group_members($1) where user_id = $2`, [group, A]);
  eq(joined.rows[0]?.invited_by ?? null, null, "trainer invites: ...and once in, the roster no longer says who invited them");
  eq((await run("authenticated", OWNER, `select public.set_group_member_role($1, $2, 'member')`, [group, COACH])).error, null,
    "trainer invites: the owner makes the trainer a member");
  eq(/not_group_trainer/.test(String(await invite(COACH, [SHUNNED]))), true, "trainer invites: ...who invites nobody now");
  eq(await cancel(COACH, B), false, "trainer invites: ...nor takes back their own invite still waiting");

  // Given Supabase's grant to anon, the migration (run again) takes it back.
  const kept = await rows();
  for (const fn of ["public.invite_to_group(uuid, uuid[])", "public.cancel_group_invite(uuid, uuid)",
                    "public.get_group_members(uuid)", "public.get_my_group_invites()"]) {
    await db.exec(`grant execute on function ${fn} to anon`);
  }
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0071"))!));
  for (const fn of ["public.invite_to_group(uuid, uuid[])", "public.cancel_group_invite(uuid, uuid)",
                    "public.get_group_members(uuid)", "public.get_my_group_invites()"]) {
    eq((await db.query<{ anon: boolean; authed: boolean }>(
      `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
      { anon: false, authed: true }, `trainer invites: ${fn} is the signed-in API's, never anon's`);
  }
  eq(await rows(), kept, "trainer invites: the migration runs again without touching a row");
  await as(null);
}

/** Recent Wins (0070, Group Activity since 0079): who writes a win, and who reads a group's. */
async function groupWins(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const W_OWNER = "a7a7a7a7-0000-4000-8000-000000000001";   // owns the group, shares
  const W_ME = "a7a7a7a7-0000-4000-8000-000000000002";      // a member reading the page
  const W_HIDER = "a7a7a7a7-0000-4000-8000-000000000003";   // Share My Wins off
  const W_BLOCKER = "a7a7a7a7-0000-4000-8000-000000000004"; // blocked W_ME
  const W_BLOCKED = "a7a7a7a7-0000-4000-8000-000000000005"; // W_ME blocked them
  const W_INVITEE = "a7a7a7a7-0000-4000-8000-000000000006"; // invited, not yet in
  const W_OUTSIDER = "a7a7a7a7-0000-4000-8000-000000000007"; // in no group
  for (const id of [W_OWNER, W_ME, W_HIDER, W_BLOCKER, W_BLOCKED, W_INVITEE, W_OUTSIDER]) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);
  }
  await db.query(`update public.profiles set account_type = 'pt' where id = $1`, [W_OWNER]);
  const group = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, 'Wins') returning id`, [W_OWNER])).rows[0].id;
  for (const [uid, joined] of [[W_OWNER, true], [W_ME, true], [W_HIDER, true], [W_BLOCKER, true], [W_BLOCKED, true], [W_INVITEE, false]] as const) {
    await db.query(
      `insert into public.group_members (group_id, user_id, role, accepted_at) values ($1, $2, 'member', ${joined ? "now()" : "null"})`,
      [group, uid]);
  }
  await db.query(`insert into public.blocks (blocker_id, blocked_id, name) values ($1, $2, 'Them'), ($3, $4, 'Them')`, [W_BLOCKER, W_ME, W_ME, W_BLOCKED]);

  /** As an API role: the rows, how many changed, or the error. */
  const run = async (role: "authenticated" | "anon", uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, changed: r.affectedRows ?? 0, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], changed: 0, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const share = (uid: string, id: string, kind = "pr", payload: unknown = { prs: [{ exerciseName: "Bench Press", valueKg: 100, prevKg: 97.5 }] }, daysAgo = 0, owner = uid) =>
    run("authenticated", uid,
      `insert into public.shared_wins (user_id, id, kind, payload, workout_id, earned_at) values ($1, $2, $3, $4::jsonb, 'w1', now() - make_interval(days => $5))`,
      [owner, id, kind, JSON.stringify(payload), daysAgo]);
  const seenBy = async (uid: string | null, role: "authenticated" | "anon" = "authenticated") => {
    const r = await run(role, uid, `select user_id, id from public.get_group_wins($1) order by user_id, id`, [group]);
    return r.error ? r.error : r.rows.map(x => `${String(x.user_id).slice(-1)}:${x.id}`);
  };

  for (const uid of [W_OWNER, W_ME, W_HIDER, W_BLOCKER, W_BLOCKED, W_INVITEE, W_OUTSIDER]) {
    eq((await share(uid, "pr:1")).error, null, `wins: ${uid.slice(-1)} shares their own`);
  }
  eq((await share(W_OWNER, "streak:old", "streak", { days: 30 }, 40)).error, null, "wins: an old one is shared too");
  eq(/row-level security/.test(String((await share(W_ME, "pr:forged", "pr", { prs: [] }, 0, W_OWNER)).error)), true,
    "wins: nobody shares one as someone else");
  eq((await share(W_ME, "x:1", "hack", {})).error !== null, true, "wins: only the kinds there are");
  eq((await share(W_ME, "x:2", "pr", { prs: "x".repeat(10000) })).error !== null, true, "wins: nothing too big to be a card");
  await db.query(`update public.profiles set share_wins = false where id = $1`, [W_HIDER]);

  eq(await seenBy(W_ME), ["1:pr:1", "2:pr:1"],
    "wins: a member sees the group's joined members' and their own, the last 30 days; never Share My Wins off, a block either way, or someone only invited");
  eq(await seenBy(W_HIDER), ["1:pr:1", "2:pr:1", "3:pr:1", "4:pr:1", "5:pr:1"],
    "wins: with Share My Wins off, they still see the group's, and their own");
  eq(await seenBy(W_OUTSIDER), [], "wins: someone outside the group sees none");
  eq(await seenBy(W_INVITEE), [], "wins: nor does someone only invited");
  eq(/permission denied/.test(String(await seenBy(null, "anon"))), true, "wins: nor anyone signed out");
  const straight = await run("authenticated", W_ME, `select user_id from public.shared_wins`);
  eq([...new Set(straight.rows.map(r => r.user_id))], [W_ME], "wins: read straight from the table, only your own");
  eq((await run("authenticated", W_ME, `delete from public.shared_wins where user_id = $1`, [W_OWNER])).changed, 0, "wins: nobody takes back someone else's");
  eq((await run("authenticated", W_ME, `delete from public.shared_wins where user_id = $1 and workout_id = 'w1'`, [W_ME])).changed, 1,
    "wins: their own, taken back by its session");
  await db.query(`delete from auth.users where id = $1`, [W_OWNER]);
  eq((await db.query(`select 1 from public.shared_wins where user_id = $1`, [W_OWNER])).rows.length, 0, "wins: they go with the account");
  await as(null);
}

/**
 * Group Activity (0079): a finished workout shared to a group, as its story.
 * It names its group and a card never does; only a joined member of the group
 * shares one there, never as someone else, and never moves one to a group
 * they aren't in. A group reads, through get_group_activity, its cards as
 * before and the workouts shared to it alone, a workout whatever Share My
 * Wins says (the cards still not), each with the session it came from; builds
 * before it read get_group_wins, the cards alone. Its sharer takes it back
 * (Undo), deleting its session does, and it goes with its group. The biggest
 * story the app shares fits the row. The migration runs again cleanly.
 */
async function groupActivity(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const id = (n: number) => `c9c9c9c9-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const OWNER = id(1);    // owns group A
  const ME = id(2);       // in A and B: shares workouts
  const HIDER = id(3);    // in A, Share My Wins off
  const OTHER = id(4);    // owns B and C, never in A
  const INVITEE = id(5);  // invited to A, not in it yet
  const OUTSIDER = id(6); // in no group
  const who: Record<string, string> = { [OWNER]: "owner", [ME]: "me", [HIDER]: "hider", [OTHER]: "other", [INVITEE]: "invitee", [OUTSIDER]: "outsider" };
  for (const uid of Object.keys(who)) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [uid, `${uid}@example.com`]);
  }
  await db.query(`update public.profiles set account_type = 'pt' where id = any($1::uuid[])`, [[OWNER, OTHER]]);
  await db.query(`update public.profiles set share_wins = false where id = $1`, [HIDER]);
  const group = async (owner: string, name: string, members: [string, boolean][]) => {
    const g = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, $2) returning id`, [owner, name])).rows[0].id;
    for (const [uid, joined] of members) {
      await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, ${joined ? "now()" : "null"})`, [g, uid]);
    }
    return g;
  };
  const A = await group(OWNER, "A", [[OWNER, true], [ME, true], [HIDER, true], [INVITEE, false]]);
  const B = await group(OTHER, "B", [[OTHER, true], [ME, true]]);
  const C = await group(OTHER, "C", [[OTHER, true]]);
  // Everyone here can be told something (the pushes are recorded: section 10),
  // so a push for a shared workout or card would show below.
  for (const uid of Object.keys(who)) {
    await db.query(`insert into public.push_tokens (user_id, token) values ($1, $2)`, [uid, `tok-${uid}`]);
  }
  await db.query(`delete from public._pushes`);

  /** As an API role: the rows, how many changed, or the error. */
  const run = async (role: "authenticated" | "anon", uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, changed: r.affectedRows ?? 0, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], changed: 0, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const story = (name: string): WorkoutStory => ({
    name, number: 12, durationSeconds: 3120, volumeKg: 6780, volumeChange: 6, sets: 18,
    prs: [{ kind: "weight", name: "Barbell Bench Press", kg: 100, prevKg: 97.5 }], records: [], firsts: [],
    exercises: [{ name: "Barbell Bench Press", sets: 4, best: { kg: 100, reps: 5 }, mark: "pr" }], muscles: [{ group: "Chest", sets: 4 }],
  });
  const at = new Date().toISOString();
  /** The row the app's Share to Group writes (utils/groupWins.ts sessionRowOf). */
  const workoutTo = (g: string, workoutId: string, s: WorkoutStory = story("Push Day")) => sessionRowOf({ id: workoutId, completedAt: at }, s, g);
  const card = (workoutId: string): WinRow => ({
    id: `pr:${workoutId}`, kind: "pr", workout_id: workoutId, earned_at: at,
    payload: { prs: [{ exerciseName: "Barbell Bench Press", valueKg: 100, prevKg: 97.5 }] },
  });
  const write = (uid: string, r: WinRow, owner = uid, payload: unknown = r.payload) => run("authenticated", uid,
    `insert into public.shared_wins (user_id, id, kind, payload, workout_id, earned_at, group_id) values ($1, $2, $3, $4::jsonb, $5, $6, $7)`,
    [owner, r.id, r.kind, JSON.stringify(payload), r.workout_id, r.earned_at, r.group_id ?? null]);
  const refused = (e: string | null, rule: RegExp) => rule.test(String(e));
  const RLS = /row-level security/;
  const activity = async (uid: string | null, g: string, fn = "get_group_activity", role: "authenticated" | "anon" = "authenticated") => {
    const r = await run(role, uid, `select * from public.${fn}($1)`, [g]);
    return r.error ? r.error : r.rows.map(x => `${who[String(x.user_id)]}:${x.kind}:${x.workout_id ?? "-"}`).sort();
  };

  // Shared.
  eq((await write(ME, workoutTo(A, "w1"))).error, null, "group activity: a member shares a workout to their group");
  eq((await write(ME, workoutTo(B, "w1"))).error, null, "group activity: ...and to another of theirs, a row each");
  eq(refused((await write(ME, { ...workoutTo(A, "w2"), group_id: null })).error, /shared_wins_group_check/), true,
    "group activity: a workout names its group");
  eq(refused((await write(ME, { ...card("w1"), group_id: A })).error, /shared_wins_group_check/), true,
    "group activity: a card never does (every group its sharer is in reads it)");
  eq(refused((await write(OUTSIDER, workoutTo(A, "w3"))).error, RLS), true, "group activity: nobody shares to a group they aren't in");
  eq(refused((await write(INVITEE, workoutTo(A, "w3"))).error, RLS), true, "group activity: ...nor someone only invited");
  eq(refused((await write(ME, workoutTo(A, "w4"), OWNER)).error, RLS), true, "group activity: ...nor as someone else");
  eq(refused((await run("authenticated", ME, `update public.shared_wins set group_id = $1 where id = $2`, [C, workoutTo(A, "w1").id])).error, RLS),
    true, "group activity: nor moves one to a group they aren't in");
  eq((await write(HIDER, workoutTo(A, "w5"))).error, null, "group activity: with Share My Wins off, a workout is shared by hand");
  eq((await write(HIDER, card("w5"))).error, null, "group activity: ...and their cards as ever");
  eq((await write(OWNER, card("w9"))).error, null, "group activity: a card, with no group, as before");

  // Read.
  eq(await activity(OWNER, A), ["hider:session:w5", "me:session:w1", "owner:pr:w9"],
    "group activity: the group's cards and the workouts shared to it, a workout whatever Share My Wins says, a card not");
  eq(await activity(HIDER, A), ["hider:pr:w5", "hider:session:w5", "me:session:w1", "owner:pr:w9"], "group activity: their own cards to themselves");
  eq((await run("authenticated", OWNER, `select id from public.get_group_activity($1) where kind = 'session' and user_id = $2`, [A, ME])).rows.map(r => r.id),
    [workoutTo(A, "w1").id], "group activity: a workout shared to two groups shows in each only once, its own row");
  eq(await activity(OTHER, B), ["me:session:w1"], "group activity: one shared to another group shows there");
  eq(await activity(OTHER, C), [], "group activity: ...and never in a group it wasn't shared to");
  eq([await activity(OUTSIDER, A), await activity(INVITEE, A)], [[], []], "group activity: nobody outside the group reads it, nor anyone only invited");
  eq(refused(String(await activity(null, A, "get_group_activity", "anon")), /permission denied/), true, "group activity: nor anyone signed out");
  eq(await activity(OWNER, A, "get_group_wins"), ["owner:pr:-"], "group activity: builds before 0079 read the cards alone, never a shared workout");
  for (const fn of ["public.get_group_activity(uuid)", "public.get_group_wins(uuid)"]) {
    eq((await db.query(
      `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
      { anon: false, authed: true }, `group activity: ${fn} is the signed-in API's, never anon's`);
  }
  const rows = (await run("authenticated", OWNER, `select * from public.get_group_activity($1)`, [A])).rows
    .map(x => winOf({
      user_id: x.user_id, id: x.id, kind: x.kind, payload: x.payload, workout_id: x.workout_id,
      earned_at: x.earned_at instanceof Date ? x.earned_at.toISOString() : x.earned_at,
    }));
  const mine = rows.find(w => w?.kind === "session" && w.userId === ME);
  eq(mine?.kind === "session" ? [mine.workoutId, mine.story] : null, ["w1", storyPayload(story("Push Day"))],
    "group activity: the app reads a shared workout back as it was shared, with its session");
  eq((await db.query(`select 1 from public._pushes`)).rows.length, 0,
    "group activity: a workout or a card shared rings nobody's phone, and nor does reading them (user request, 2026-12-10)");

  // Taken back.
  eq((await run("authenticated", OTHER, `delete from public.shared_wins where id = $1`, [workoutTo(B, "w1").id])).changed, 0,
    "group activity: nobody takes back someone else's");
  eq((await run("authenticated", ME, `delete from public.shared_wins where user_id = $1 and kind = 'session' and id = any($2)`,
    [ME, [workoutTo(A, "w1").id]])).changed, 1, "group activity: Undo takes it back from the one group");
  eq(await activity(OTHER, B), ["me:session:w1"], "group activity: ...it's still in the other");
  await write(ME, workoutTo(A, "w1"));
  eq((await run("authenticated", ME, `delete from public.shared_wins where user_id = $1 and workout_id = any($2)`, [ME, ["w1"]])).changed, 2,
    "group activity: deleting its session takes it back from every group (utils/winsStore.ts)");
  await db.query(`delete from public.groups where id = $1`, [A]);
  eq((await db.query<{ kind: string }>(`select kind from public.shared_wins where user_id = $1 order by kind`, [HIDER])).rows.map(r => r.kind), ["pr"],
    "group activity: a workout goes with the group it was shared to; the cards stay");

  // The biggest story the app shares fits the row (8 KB of jsonb).
  const biggest = (name: (i: number) => string): WorkoutStory => ({
    name: name(0), number: 99999, durationSeconds: 99999, volumeKg: 99999.5, volumeChange: -99999, sets: 99999,
    prs: Array.from({ length: STORY_MAX.prs }, (_, i) => ({ kind: "reps" as const, name: name(i), kg: 9999.75, reps: 999.5, prevReps: 998.5, hold: true as const, assisted: true as const })),
    records: Array.from({ length: STORY_MAX.records }, (_, i) => ({ kind: "bestSetVolume" as const, name: name(i), kg: 99999.75, prevKg: 99998.25, set: { kg: 9999.75, reps: 999.5 } })),
    firsts: Array.from({ length: STORY_MAX.firsts }, (_, i) => ({ name: name(i), best: { kg: 9999.75, reps: 999.5, hold: true as const, assisted: true as const } })),
    exercises: Array.from({ length: STORY_MAX.exercises }, (_, i) => ({
      name: name(i), sets: 999, best: { kg: 9999.75, reps: 999.5, hold: true as const, assisted: true as const }, mark: "reps" as const, first: true as const,
    })),
    muscles: (["Chest", "Back", "Legs", "Core", "Shoulders", "Arms"] as const).map(group => ({ group, sets: 999 })),
    program: { name: name(99), weeks: 9999, winId: `program:${"p".repeat(36)}:2026-01-01` },
  });
  const names: [string, (i: number) => string][] = [
    ["short names", i => `Lift ${i}`.padEnd(8, "x")],
    ["long names", i => `Lift ${i}`.padEnd(80, "x")],
    ["names in Chinese", i => "字".repeat(78) + i],
    ["names in emoji", i => "💪".repeat(39) + i],
  ];
  for (const [label, name] of names) {
    eq((await write(ME, workoutTo(B, `big-${label}`, biggest(name)))).error, null, `group activity: the biggest story the app shares fits (${label})`);
  }
  eq(refused((await write(ME, workoutTo(B, "big-raw"), ME, biggest(names[2][1]))).error, /shared_wins_payload_size/), true,
    "group activity: ...which it wouldn't untrimmed");

  const count = async () => (await db.query(`select 1 from public.shared_wins`)).rows.length;
  const kept = await count();
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0079"))!));
  eq(await count(), kept, "group activity: the migration runs again without touching a row");

  // What can ring a phone: send_expo_push and every function calling it, however
  // far down. A message, a program sent, a connection and a reaction; never
  // someone's win or workout, which their groups see in Group Activity alone
  // (user request, 2026-12-10). A new kind of push is added here on purpose,
  // and never one for those.
  const fns = (await db.query<{ name: string; src: string }>(
    `select p.proname as name, p.prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`)).rows;
  const rings = new Set(["send_expo_push"]);
  for (let grew = true; grew;) {
    grew = false;
    for (const f of fns) {
      if (!rings.has(f.name) && [...rings].some(r => new RegExp(`\\b${r}\\s*\\(`).test(f.src))) { rings.add(f.name); grew = true; }
    }
  }
  const pushTables = (await db.query<{ tbl: string; fn: string }>(
    `select c.relname as tbl, p.proname as fn from pg_trigger t
       join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace join pg_proc p on p.oid = t.tgfoid
      where not t.tgisinternal and n.nspname = 'public'`)).rows.filter(r => rings.has(r.fn)).map(r => r.tbl);
  eq([...new Set(pushTables)].sort(), ["connections", "group_messages", "messages", "shared_programs"],
    "no notifications: only a message, a program sent and a connection ring a phone as they're written, never a win or a workout");
  const TRAINING = /\b(?:from|join|into|update)\s+(?:public\.)?(?:shared_wins|workouts|programs|journal_entries|custom_exercises|saved_workouts)\b/i;
  eq(fns.filter(f => rings.has(f.name) && TRAINING.test(f.src)).map(f => f.name), [],
    "no notifications: nothing that rings a phone reads a win, a workout or anyone's training");
  await as(null);
}

/**
 * A group's board (0081, 0082): the functions are the only way to its four
 * tables, so what they allow is the whole rule. Who posts, pins and runs a poll (the
 * owner and the group's trainers, by role), who changes what (its author, or
 * the owner), who reads, joins and votes (anyone in the group), what a block
 * hides, what leaving the group takes with you, what rings a phone, and what's
 * asked of whoever was doing a program the group has stopped.
 */
async function groupBoard(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const id = (n: number) => `b0a2d000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const OWNER = id(1);    // owns the group
  const COACH = id(2);    // its trainer, by role
  const ME = id(3);       // a member
  const PAL = id(4);      // a member; a trainer account, but a plain member here
  const BLOCKER = id(5);  // a member who has blocked COACH
  const INVITEE = id(6);  // invited, not in it yet
  const OUTSIDER = id(7); // in no group
  const names: Record<string, string> = {
    [OWNER]: "Olive", [COACH]: "Cole", [ME]: "Mia", [PAL]: "Pat", [BLOCKER]: "Bo", [INVITEE]: "Ivy", [OUTSIDER]: "Otis",
  };
  for (const uid of Object.keys(names)) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [uid, `${uid}@example.com`]);
    await db.query(`update public.profiles set name = $2, account_type = $3 where id = $1`,
      [uid, names[uid], [OWNER, COACH, PAL].includes(uid) ? "pt" : "user"]);
    await db.query(`insert into public.push_tokens (user_id, token, categories) values ($1, $2, '{"groupBoard": true, "groupMessages": true}'::jsonb)`,
      [uid, `tok-${uid}`]);
  }
  const makeGroup = async (name: string, members: [string, string, boolean][]) => {
    const g = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, $2) returning id`, [OWNER, name])).rows[0].id;
    for (const [uid, role, joined] of members) {
      await db.query(`insert into public.group_members (group_id, user_id, role, accepted_at) values ($1, $2, $3, ${joined ? "now()" : "null"})`, [g, uid, role]);
    }
    return g;
  };
  const G = await makeGroup("Morning Crew", [
    [OWNER, "member", true], [COACH, "trainer", true], [ME, "member", true], [PAL, "member", true], [BLOCKER, "member", true], [INVITEE, "member", false],
  ]);
  await db.query(`insert into public.blocks (blocker_id, blocked_id, name) values ($1, $2, 'Cole')`, [BLOCKER, COACH]);
  // Sections above run older migrations again, send_expo_push among them: this
  // build's back in its place.
  const files = ["0081", "0082", "0083", "0084", "0085", "0086"].map(n => migrationFiles().find(f => f.startsWith(n))!);
  for (const f of files) await db.exec(readMigration(f));
  await db.query(`delete from public._pushes`);

  type Line = { id: string; name: string | null; weeks: number | null; days: number | null; cycleDays: number | null };
  type Program = Line & { startsOn: string | null; joined: string[]; declined: string[]; cancelledAt: string | null; stillOn: string | null };
  type Poll = { options: string[]; programs: (Line | null)[]; votes: number[]; voters: string[][]; mine: number | null; closesAt: string | null; closedAt: string | null; open: boolean };
  type Post = {
    id: string; kind: string; body: string; pinned: boolean; createdAt: string; editedAt: string | null;
    author: { id: string; name: string; photo: string | null }; program: Program | null; poll: Poll | null;
  };
  type Answer<T> = { v: T; error: string | null };
  /** One of the board's functions, as someone, through the API's own role. A
   *  post, a join, a vote or a decline waits for the clock to move on first: this database's goes
   *  in whole milliseconds, and two on the same one have no order between them. */
  const call = async <T,>(uid: string | null, fn: string, args: [string, unknown][], role: "authenticated" | "anon" = "authenticated"): Promise<Answer<T>> => {
    if (/^(create_group_|join_group_|vote_group_|decline_group_)/.test(fn)) await new Promise(next => setTimeout(next, 3));
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<{ v: T }>(
        `select public.${fn}(${args.map(([name], i) => `${name} => $${i + 1}`).join(", ")}) as v`,
        args.map(([, v]) => v));
      return { v: r.rows[0]?.v as T, error: null };
    } catch (e) {
      return { v: undefined as T, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const block = {
    name: "Strength Block", totalWeeks: 8, trainingDays: 4, cycleDays: 7, cyclePattern: ["Push", "Rest"],
    workouts: { "0:Push": [{ id: "e1", name: "Barbell Bench Press", sets: [] }] },
  };
  type PostOver = { body?: string | null; program?: unknown; programId?: string | null; startsOn?: string | null; pin?: boolean; notify?: boolean; group?: string };
  const post = (uid: string | null, over: PostOver = {}) => call<Post>(uid, "create_group_post", [
    ["p_group", over.group ?? G], ["p_body", over.body === undefined ? "Hello" : over.body], ["p_program", over.program ?? null],
    ["p_program_id", over.programId ?? null], ["p_starts_on", over.startsOn ?? null], ["p_pin", over.pin ?? false], ["p_notify", over.notify ?? false],
  ]);
  const poll = (uid: string | null, options: string[], over: { question?: string; closesAt?: string | null; notify?: boolean; programs?: unknown } = {}) => call<Post>(uid, "create_group_poll", [
    ["p_group", G], ["p_question", over.question ?? "Which day?"], ["p_options", options], ["p_closes_at", over.closesAt ?? null], ["p_notify", over.notify ?? false],
    // As the app sends it: left out of a poll with none.
    ...(over.programs === undefined ? [] : [["p_programs", JSON.stringify(over.programs)] as [string, unknown]]),
  ]);
  const board = async (uid: string | null, before: string | null = null) =>
    (await call<{ posts: Post[]; next: string | null } | null>(uid, "get_group_board", [["p_group", G], ["p_before", before]])).v;
  const on = async (uid: string, pid: string) => (await board(uid))?.posts.find(p => p.id === pid) ?? null;
  const act = <T = Post,>(uid: string | null, fn: string, pid: string, ...args: [string, unknown][]) => call<T>(uid, fn, [["p_post", pid], ...args]);
  const refused = (r: { error: string | null }, rule: RegExp) => rule.test(String(r.error));
  const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
  /** Every push since the last call: who to, and what it said. */
  const pushed = async () => {
    const rows = (await db.query<{ e: { to: string; title: string; body: string; data: Record<string, unknown> } }>(
      `select e from public._pushes p, jsonb_array_elements(p.body) e`)).rows.map(r => r.e);
    await db.query(`delete from public._pushes`);
    return rows;
  };
  const rang = async () => (await pushed()).map(p => names[p.to.replace(/^tok-/, "")]).sort();

  // Posting.
  eq(await board(ME), { posts: [], next: null }, "board: a group with nothing on it reads as empty, not as no answer");
  const first = await post(OWNER, { body: "  Gym's shut Thursday.\n" });
  eq([first.error, first.v?.body, first.v?.author.name, first.v?.pinned, first.v?.program, first.v?.poll],
    [null, "Gym's shut Thursday.", "Olive", false, null, null], "board: the owner posts a message, trimmed, and gets it back as it stands");
  const prog = await post(COACH, { body: "Start light in week 1.", program: block, programId: "p1", startsOn: "2027-01-04", pin: true });
  eq(prog.v?.program, { id: "p1", name: "Strength Block", weeks: 8, days: 4, cycleDays: 7, startsOn: "2027-01-04", joined: [], declined: [], cancelledAt: null, stillOn: null },
    "board: a trainer of the group posts a program, its line read off the program itself");
  eq(prog.v?.pinned, true, "board: ...pinned as it's posted");
  eq((await post(COACH, { body: "", program: block, programId: "p9" })).error, null, "board: a program alone is a post");
  for (const [who, uid] of [["a member", ME], ["a trainer account that's a plain member here", PAL], ["someone only invited", INVITEE], ["someone outside it", OUTSIDER]] as const) {
    eq(refused(await post(uid), /not_group_trainer/), true, `board: ${who} posts nothing`);
    eq(refused(await poll(uid, ["A", "B"]), /not_group_trainer/), true, `board: ...and ${who} starts no poll`);
  }
  eq(refused(await post(OWNER, { group: id(99) }), /not_group_trainer/), true, "board: a group that isn't there is refused the same way");
  eq([
    refused(await post(null), /not authenticated/),
    refused(await call(null, "create_group_post", [
      ["p_group", G], ["p_body", "x"], ["p_program", null], ["p_program_id", null], ["p_starts_on", null], ["p_pin", false], ["p_notify", false],
    ], "anon"), /permission denied/),
  ], [true, true], "board: nobody signed out posts");
  eq(refused(await post(OWNER, { body: " \n " }), /nothing to post/), true, "board: a post says something or has a program");
  eq([
    refused(await post(OWNER, { program: JSON.stringify([1]), programId: "p" }), /not a program/),
    refused(await post(OWNER, { program: {}, programId: "p" }), /not a program/),
    refused(await post(OWNER, { program: block }), /not a program/),
  ], [true, true, true], "board: what isn't a program isn't posted as one");
  eq((await post(OWNER, { body: "No program", startsOn: "2027-01-04", programId: "p2" })).v?.program, null, "board: a start with no program is nothing");
  eq(refused(await post(OWNER, { body: "x".repeat(2001) }), /group_posts_body_size/), true, "board: the words are capped");
  await db.query(`delete from public.group_posts where group_id = $1 and id not in ($2, $3)`, [G, first.v.id, prog.v.id]);

  // Reading.
  const NOTE = first.v.id;
  const PROG = prog.v.id;
  for (const uid of [OWNER, COACH, ME, PAL]) eq((await board(uid))?.posts.map(p => p.id), [PROG, NOTE], `board: ${names[uid]} reads all of it, newest first`);
  eq([await board(INVITEE), await board(OUTSIDER), await board(null)], [null, null, null],
    "board: nobody outside the group reads it, nor anyone only invited, nor signed out");
  eq(refused(await call(null, "get_group_board", [["p_group", G]], "anon"), /permission denied/), true, "board: ...nor the signed-out role at all");
  eq((await board(BLOCKER))?.posts.map(p => p.id), [NOTE], "board: what someone I've blocked posted doesn't reach me");
  eq([JSON.stringify(await board(ME)).includes("Barbell Bench Press"), (await act<unknown>(ME, "get_group_post", PROG)).v],
    [false, { post: await on(ME, PROG), program: block }], "board: the program in full comes only when it's opened");
  eq([(await act(OUTSIDER, "get_group_post", PROG)).v, (await act(BLOCKER, "get_group_post", PROG)).v, (await act(ME, "get_group_post", id(98))).v], [null, null, null],
    "board: ...and to nobody who can't see its post, or once it's gone");
  const straightIn: Record<string, string> = {
    group_posts: `insert into public.group_posts (group_id, author_id, kind, body) values ('${G}', '${OWNER}', 'post', 'straight in')`,
    group_post_joins: `insert into public.group_post_joins (post_id, user_id) values ('${PROG}', '${OWNER}')`,
    group_poll_votes: `insert into public.group_poll_votes (post_id, user_id, choice) values ('${PROG}', '${OWNER}', 0)`,
    group_poll_programs: `insert into public.group_poll_programs (post_id, choice, program, program_id) values ('${PROG}', 1, '{}', 'p')`,
    group_post_declines: `insert into public.group_post_declines (post_id, user_id) values ('${PROG}', '${OWNER}')`,
  };
  // Something in each to find: an empty table reads the same locked or open.
  await db.query(`insert into public.group_post_joins (post_id, user_id) values ($1, $2)`, [PROG, PAL]);
  await db.query(`insert into public.group_poll_votes (post_id, user_id, choice) values ($1, $2, 0)`, [PROG, PAL]);
  await db.query(`insert into public.group_poll_programs (post_id, choice, program, program_id) values ($1, 0, '{}', 'p')`, [PROG]);
  await db.query(`insert into public.group_post_declines (post_id, user_id) values ($1, $2)`, [PROG, PAL]);
  for (const [table, insert] of Object.entries(straightIn)) {
    await as(OWNER);
    await db.exec("set role authenticated");
    const seen = (await db.query(`select * from public.${table}`)).rows.length;
    const write = await db.query(insert).then(() => null, (e: Error) => e.message);
    await db.exec("reset role");
    eq([seen, /row-level security/.test(String(write))], [0, true], `board: ${table} is out of reach past the functions, to the owner too`);
  }
  await db.query(`delete from public.group_post_joins`);
  await db.query(`delete from public.group_poll_votes`);
  await db.query(`delete from public.group_poll_programs`);
  await db.query(`delete from public.group_post_declines`);

  // Pinned: one at a time, by whoever coaches the group.
  eq((await act(OWNER, "pin_group_post", NOTE, ["p_pinned", true])).v?.pinned, true, "board: the owner pins another");
  eq((await board(ME))?.posts.map(p => [p.id, p.pinned]), [[PROG, false], [NOTE, true]], "board: ...in place of the one that was");
  eq([
    refused(await act(ME, "pin_group_post", PROG, ["p_pinned", true]), /not_group_trainer/),
    refused(await act(OUTSIDER, "pin_group_post", PROG, ["p_pinned", true]), /post_gone/),
  ], [true, true], "board: a member pins nothing, and to anyone outside it isn't there");
  // A post's pin is whoever put it up's and the owner's, and only the owner
  // pins over someone else's (0085).
  const pinsNow = async () => (await board(ME))?.posts.filter(p => p.pinned).map(p => p.id);
  eq([
    refused(await act(COACH, "pin_group_post", NOTE, ["p_pinned", false]), /not_your_post/),
    refused(await act(COACH, "pin_group_post", PROG, ["p_pinned", true]), /pin_taken/),
    refused(await post(COACH, { body: "Over the top", pin: true }), /pin_taken/),
    await pinsNow(),
  ], [true, true, true, [NOTE]], "board: a trainer takes no pin off someone else's post, nor pins over it, as a post goes up or after, and it stays");
  eq((await board(ME))?.posts.length, 2, "board: ...the post refused its pin not going up without it");
  eq((await act(OWNER, "pin_group_post", NOTE, ["p_pinned", false])).v?.pinned, false, "board: the owner takes their own pin off");
  await act(COACH, "pin_group_post", PROG, ["p_pinned", true]);
  await act(COACH, "pin_group_post", PROG, ["p_pinned", true]);
  eq(await pinsNow(), [PROG], "board: pinning the pinned one again is harmless");
  const overMine = await post(COACH, { body: "Over my own", pin: true });
  eq([overMine.error, await pinsNow()], [null, [overMine.v?.id]], "board: a trainer pins over their own");
  await act(COACH, "pin_group_post", PROG, ["p_pinned", true]);
  await db.query(`update public.group_members set role = 'member' where group_id = $1 and user_id = $2`, [G, COACH]);
  eq([refused(await act(COACH, "pin_group_post", PROG, ["p_pinned", false]), /not_group_trainer/), await pinsNow()], [true, [PROG]],
    "board: ...while they coach the group: a plain member again, theirs stays up");
  await db.query(`update public.group_members set role = 'trainer' where group_id = $1 and user_id = $2`, [G, COACH]);
  eq([(await act(OWNER, "pin_group_post", overMine.v.id, ["p_pinned", true])).error, (await act(OWNER, "pin_group_post", PROG, ["p_pinned", true])).error, await pinsNow()],
    [null, null, [PROG]], "board: the owner pins anyone's over anyone's");
  await act(COACH, "delete_group_post", overMine.v.id);

  // Edited by its author alone.
  const edited = await act(COACH, "edit_group_post", PROG, ["p_body", " Start lighter. "], ["p_starts_on", "2027-01-11"]);
  eq([edited.v?.body, edited.v?.program?.startsOn, edited.v?.editedAt !== null, edited.v?.pinned], ["Start lighter.", "2027-01-11", true, true],
    "board: its author changes its words and its start, and it says it was edited");
  eq([
    refused(await act(OWNER, "edit_group_post", PROG, ["p_body", "Mine now"], ["p_starts_on", null]), /not_your_post/),
    refused(await act(ME, "edit_group_post", PROG, ["p_body", "x"], ["p_starts_on", null]), /not_your_post/),
  ], [true, true], "board: nobody else does, the owner included");
  eq(refused(await act(OWNER, "edit_group_post", NOTE, ["p_body", "  "], ["p_starts_on", null]), /nothing to post/), true, "board: a message can't be edited into nothing");
  eq((await act(OWNER, "edit_group_post", NOTE, ["p_body", "Open again"], ["p_starts_on", "2027-01-04"])).v?.program, null, "board: ...nor given a start with no program");

  // Doing its program.
  const joined = await act<{ post: Post; program: unknown }>(ME, "join_group_post", PROG);
  eq([joined.v?.program, joined.v?.post.program?.joined], [block, [ME]], "board: joining hands over the program and shows the join, in one answer");
  await act(ME, "join_group_post", PROG);
  await act(COACH, "join_group_post", PROG);
  await act(OWNER, "join_group_post", PROG);
  eq((await on(PAL, PROG))?.program?.joined, [ME, COACH, OWNER], "board: who's doing it, in the order they joined, once each");
  eq([
    refused(await act(INVITEE, "join_group_post", PROG), /post_gone/),
    refused(await act(OUTSIDER, "join_group_post", PROG), /post_gone/),
    refused(await act(BLOCKER, "join_group_post", PROG), /post_gone/),
    refused(await act(ME, "join_group_post", NOTE), /no program/),
  ], [true, true, true, true], "board: nobody joins from outside the group, past a block, or a post with no program");
  await db.query(`insert into public.blocks (blocker_id, blocked_id, name) values ($1, $2, 'Mia')`, [PAL, ME]);
  eq((await on(PAL, PROG))?.program?.joined, [COACH, OWNER], "board: someone I've blocked isn't among them for me");
  await act(PAL, "join_group_post", PROG);
  eq([(await on(ME, PROG))?.program?.joined, (await on(OWNER, PROG))?.program?.joined], [[ME, COACH, OWNER], [ME, COACH, OWNER, PAL]],
    "board: ...nor whoever has blocked me, and everyone else's reads whole");
  await db.query(`delete from public.blocks where blocker_id = $1`, [PAL]);
  eq((await act(PAL, "leave_group_post", PROG)).v?.program?.joined, [ME, COACH, OWNER], "board: they say they're not doing it after all");

  // Declining it (0085): seen by whoever put it up and the group's owner and
  // trainers, by each the one of their own, and never across a block.
  await pushed();
  const declines = (uid: string | null, pid: string, declined = true) => act(uid, "decline_group_post", pid, ["p_declined", declined]);
  const declinedBy = async (uid: string, pid: string) => (await on(uid, pid))?.program?.declined;
  const palSays = await declines(PAL, PROG);
  eq([palSays.error, palSays.v?.program?.declined, palSays.v?.program?.joined], [null, [PAL], [ME, COACH, OWNER]], "decline: a member declines it, and reads it back");
  const OPROG = (await post(OWNER, { body: "", program: { ...block, name: "Owner's Block" }, programId: "p5" })).v.id;
  await declines(PAL, OPROG);
  await declines(BLOCKER, OPROG);
  eq([await declinedBy(OWNER, OPROG), await declinedBy(COACH, OPROG), await declinedBy(ME, OPROG), await declinedBy(PAL, OPROG), await declinedBy(COACH, PROG), await declinedBy(OWNER, PROG), await declinedBy(ME, PROG)],
    [[PAL, BLOCKER], [PAL], [], [PAL], [PAL], [PAL], []],
    "decline: whoever put it up, the owner and a trainer see who, the first to first, never someone on the other side of a block; another member sees none, each sees their own");
  eq([
    refused(await declines(OWNER, OPROG), /own_program/), refused(await declines(COACH, PROG), /own_program/),
    refused(await declines(ME, PROG), /program_joined/),
    refused(await declines(ME, NOTE), /no program/),
    refused(await declines(INVITEE, PROG), /post_gone/), refused(await declines(OUTSIDER, PROG), /post_gone/), refused(await declines(BLOCKER, PROG), /post_gone/),
    refused(await declines(null, PROG), /not authenticated/),
    refused(await call(null, "decline_group_post", [["p_post", PROG], ["p_declined", true]], "anon"), /permission denied/),
  ], Array(9).fill(true), "decline: never on your own, nor one you're doing (you leave it first), nor a message, nor from outside the group, past a block or signed out");
  eq([(await declines(PAL, PROG)).v?.program?.declined, (await declines(PAL, PROG, false)).v?.program?.declined, (await declines(PAL, PROG, false)).error],
    [[PAL], [], null], "decline: once however many taps, and taken back, however many times");
  await declines(PAL, PROG);
  const palIn = await act<{ post: Post }>(PAL, "join_group_post", PROG);
  eq([palIn.v?.post.program?.declined, palIn.v?.post.program?.joined, await declinedBy(OWNER, PROG)], [[], [ME, COACH, OWNER, PAL], []],
    "decline: joining it afterwards takes it back (Join stays on the card)");
  await act(PAL, "leave_group_post", PROG);
  // One I joined and stopped doing (another program made active, 0084) is left
  // behind for good by a decline: making mine active again doesn't put me back.
  await act(ME, "join_group_post", OPROG);
  await call(ME, "switch_group_program", [["p_author", OWNER], ["p_program_id", "p5"], ["p_doing", false]]);
  eq([(await declines(ME, OPROG)).v?.program?.joined, await declinedBy(OWNER, OPROG)], [[], [PAL, BLOCKER, ME]], "decline: one I've switched away from can be declined");
  await call(ME, "switch_group_program", [["p_author", OWNER], ["p_program_id", "p5"], ["p_doing", true]]);
  eq([(await on(OWNER, OPROG))?.program?.joined, await declinedBy(ME, OPROG)], [[], [ME]], "decline: ...and making my copy active again doesn't put me back on it");
  await db.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [G, PAL]);
  await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [G, PAL]);
  eq([await declinedBy(OWNER, OPROG), await declinedBy(PAL, OPROG)], [[BLOCKER, ME], []], "decline: leaving the group takes your declines with it");
  eq(await rang(), [], "decline: nobody's phone rings for one");
  await act(OWNER, "delete_group_post", OPROG);
  eq((await db.query(`select 1 from public.group_post_declines where post_id = $1`, [OPROG])).rows.length, 0, "decline: a post deleted takes its declines with it");
  const again = await post(COACH, { body: "Round two", program: block, programId: "p1" });
  await act(ME, "join_group_post", again.v.id);
  const other = await post(COACH, { body: "Another", program: { ...block, name: "Other" }, programId: "p3" });
  await act(ME, "join_group_post", other.v.id);
  await call(ME, "leave_group_program", [["p_author", COACH], ["p_program_id", "p1"]]);
  eq([(await on(OWNER, PROG))?.program?.joined, (await on(OWNER, again.v.id))?.program?.joined, (await on(OWNER, other.v.id))?.program?.joined],
    [[COACH, OWNER], [], [ME]], "board: deleting my copy of a program takes me off every post of it, off no other, and nobody else");
  // Deleted once the group has been through it: I still did it. Eight weeks
  // from its start, to the day.
  const ran = async (daysAgo: number, program: unknown = { ...block, name: "Ran" }) => {
    const p = await post(COACH, { body: "", program, programId: "p4" });
    await act(ME, "join_group_post", p.v.id);
    await db.query(`update public.group_posts set starts_on = current_date - $2::integer where id = $1`, [p.v.id, daysAgo]);
    return p.v.id;
  };
  const runs = [await ran(56), await ran(55), await ran(400, { ...block, name: "No length", totalWeeks: "8" }), await ran(400, { ...block, name: "Too long", totalWeeks: 1e30 })];
  await call(ME, "leave_group_program", [["p_author", COACH], ["p_program_id", "p4"]]);
  const still: unknown[] = [];
  for (const r of runs) still.push((await on(OWNER, r))?.program?.joined);
  eq(still, [[ME], [], [], []], "board: ...but not off one the group has finished, which its last day isn't yet, nor one whose length can't be read");
  await db.query(`delete from public.group_posts where id = any($1::uuid[])`, [[again.v.id, other.v.id, ...runs]]);

  // Polls.
  const asked = await poll(COACH, [" Monday ", "", "Friday", "Sunday"], { question: " Which day suits? " });
  const POLL = asked.v.id;
  const DAYS = ["Monday", "Friday", "Sunday"];
  const programs = [null, null, null];
  eq([asked.v.body, asked.v.poll], ["Which day suits?", { options: DAYS, programs, votes: [0, 0, 0], mine: null, closesAt: null, closedAt: null, open: true, voters: [[], [], []] }],
    "board: a trainer asks the group, blanks left out, open till it's closed");
  eq([
    refused(await poll(COACH, ["Only one", " "]), /two to six/),
    refused(await poll(COACH, ["1", "2", "3", "4", "5", "6", "7"]), /two to six/),
    refused(await poll(COACH, ["Yes", "yes "]), /pick between/),
    refused(await poll(COACH, ["Yes", "n".repeat(81)]), /pick between/),
    refused(await poll(COACH, ["Yes", "No"], { question: " " }), /not a question/),
    refused(await poll(COACH, ["Yes", "No"], { question: "q".repeat(201) }), /not a question/),
    refused(await poll(COACH, ["Yes", "No"], { closesAt: inDays(-1) }), /not a time/),
    refused(await poll(COACH, ["Yes", "No"], { closesAt: inDays(400) }), /not a time/),
  ], Array(8).fill(true), "board: two to six answers to pick between, a question, and an end that's to come");
  eq((await db.query(`insert into public.group_posts (group_id, author_id, kind, body) values ($1, $2, 'poll', 'No answers?')`, [G, OWNER])
    .then(() => null, (e: Error) => /group_posts_poll/.test(e.message))), true, "board: a poll with no answers is refused by the table itself");
  const vote = (uid: string, pid: string, choice: number | null) => act(uid, "vote_group_poll", pid, ["p_choice", choice]);
  eq((await vote(ME, POLL, 1)).v?.poll, { options: DAYS, programs, votes: [0, 1, 0], mine: 1, closesAt: null, closedAt: null, open: true, voters: [[], [ME], []] },
    "board: a member picks one, and is on it");
  await vote(PAL, POLL, 1);
  await vote(OWNER, POLL, 0);
  const moved = (await vote(ME, POLL, 2)).v?.poll;
  eq([moved?.votes, moved?.voters, (await on(ME, POLL))?.poll?.mine], [[1, 1, 1], [[OWNER], [PAL], [ME]], 2], "board: changing it moves their one vote, and them with it");
  eq((await vote(ME, POLL, null)).v?.poll, { options: DAYS, programs, votes: [1, 1, 0], mine: null, closesAt: null, closedAt: null, open: true, voters: [[OWNER], [PAL], []] },
    "board: ...and taking it back takes it out");
  await vote(ME, POLL, 1);
  const read = await on(COACH, POLL);
  eq([read?.poll?.votes, read?.poll?.mine, read?.poll?.voters], [[1, 2, 0], null, [[OWNER], [PAL, ME], []]],
    "board: everyone in the group sees who picked what, the first to pick it first");
  eq([
    refused(await vote(ME, POLL, 3), /not one of its answers/),
    refused(await vote(ME, POLL, -1), /not one of its answers/),
    refused(await vote(INVITEE, POLL, 0), /post_gone/),
    refused(await vote(OUTSIDER, POLL, 0), /post_gone/),
    refused(await vote(BLOCKER, POLL, 0), /post_gone/),
    refused(await vote(ME, PROG, 0), /not a poll/),
  ], Array(6).fill(true), "board: no vote that isn't one of its answers, or from anyone who can't see it");
  eq([
    refused(await act(COACH, "pin_group_post", POLL, ["p_pinned", true]), /under what is pinned/),
    refused(await act(COACH, "edit_group_post", POLL, ["p_body", "Reworded"], ["p_starts_on", null]), /not_your_post/),
  ], [true, true], "board: a poll is never pinned, and its question stays as it was asked");

  // How a poll ends.
  const soon = inDays(3);
  eq([
    Date.parse(String((await act(COACH, "set_group_poll_end", POLL, ["p_closes_at", soon])).v?.poll?.closesAt)),
    (await act(OWNER, "set_group_poll_end", POLL, ["p_closes_at", null])).v?.poll?.closesAt,
  ], [Date.parse(soon), null], "board: whoever runs it, or the owner, says when it ends, or that it doesn't");
  eq([
    refused(await act(ME, "set_group_poll_end", POLL, ["p_closes_at", soon]), /not_your_post/),
    refused(await act(ME, "close_group_poll", POLL), /not_your_post/),
    refused(await act(COACH, "set_group_poll_end", POLL, ["p_closes_at", inDays(-1)]), /not a time/),
  ], [true, true, true], "board: a member neither moves its end nor closes it, and it's never set to end in the past");
  const theirs = await poll(OWNER, ["Yes", "No"]);
  eq(refused(await act(COACH, "close_group_poll", theirs.v.id), /not_your_post/), true, "board: ...nor does a trainer close one the owner is running");
  // COACH and BLOCKER are on either side of a block: each is missing from the
  // other's faces, and from nobody else's, and the counts are the whole group's.
  for (const [uid, choice] of [[COACH, 0], [BLOCKER, 0], [PAL, 0], [ME, 1]] as const) await vote(uid, theirs.v.id, choice);
  const across = async (uid: string) => { const p = (await on(uid, theirs.v.id))?.poll; return [p?.votes, p?.voters]; };
  eq([await across(ME), await across(BLOCKER), await across(COACH)], [
    [[3, 1], [[COACH, BLOCKER, PAL], [ME]]], [[3, 1], [[BLOCKER, PAL], [ME]]], [[3, 1], [[COACH, PAL], [ME]]],
  ], "board: a block hides who picked an answer both ways, and changes no count");
  const shut = await act(OWNER, "close_group_poll", POLL);
  eq([shut.v?.poll?.open, shut.v?.poll?.closedAt !== null, shut.v?.poll?.votes], [false, true, [1, 2, 0]], "board: the owner closes a trainer's, its result standing");
  eq([
    refused(await vote(ME, POLL, 0), /poll_closed/),
    refused(await vote(ME, POLL, null), /poll_closed/),
    refused(await act(COACH, "set_group_poll_end", POLL, ["p_closes_at", soon]), /poll_closed/),
  ], [true, true, true], "board: closed, nobody votes, takes a vote back or opens it again");
  eq((await act(COACH, "close_group_poll", POLL)).v?.poll?.closedAt, shut.v?.poll?.closedAt, "board: closing it again changes nothing");
  const timed = await poll(COACH, ["Yes", "No"], { closesAt: inDays(1) });
  await vote(ME, timed.v.id, 0);
  await db.query(`update public.group_posts set closes_at = now() - interval '1 minute' where id = $1`, [timed.v.id]);
  eq([refused(await vote(PAL, timed.v.id, 0), /poll_closed/), (await on(PAL, timed.v.id))?.poll?.open, (await act(COACH, "close_group_poll", timed.v.id)).v?.poll?.closedAt],
    [true, false, null], "board: one whose time is up has ended by itself, with nobody closing it");

  // Leaving the group.
  const open = await poll(COACH, ["Yes", "No"]);
  await vote(ME, open.v.id, 0);
  await vote(PAL, open.v.id, 0);
  await act(ME, "join_group_post", PROG);
  await db.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [G, ME]);
  eq([(await on(OWNER, PROG))?.program?.joined, (await on(OWNER, open.v.id))?.poll?.votes, (await on(OWNER, POLL))?.poll?.votes, (await on(OWNER, timed.v.id))?.poll?.votes],
    [[COACH, OWNER], [1, 0], [1, 2, 0], [1, 0]], "board: leaving the group takes you off its programs and its open polls, and changes no result");
  eq((await on(OWNER, POLL))?.poll?.voters, [[OWNER], [PAL], []], "board: ...which no longer says you were one of them");
  eq(await board(ME), null, "board: ...and it's out of your reach");
  await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [G, ME]);
  eq([(await on(ME, open.v.id))?.poll?.mine, (await on(ME, PROG))?.program?.joined], [null, [COACH, OWNER]], "board: back in it, you start afresh");

  // A trainer no longer one: their posts stay, theirs to delete and no more.
  await db.query(`update public.group_members set role = 'member' where group_id = $1 and user_id = $2`, [G, COACH]);
  eq([
    refused(await act(COACH, "edit_group_post", PROG, ["p_body", "x"], ["p_starts_on", null]), /not_your_post/),
    refused(await act(COACH, "close_group_poll", open.v.id), /not_your_post/),
    refused(await post(COACH), /not_group_trainer/),
  ], [true, true, true], "board: made a plain member again, they run nothing on it");
  eq([
    refused(await act(ME, "delete_group_post", PROG), /not_your_post/),
    refused(await act(OUTSIDER, "delete_group_post", PROG), /not_your_post/),
    refused(await act(null, "delete_group_post", PROG), /not authenticated/),
  ], [true, true, true], "board: nobody deletes someone else's");
  eq([(await act(COACH, "delete_group_post", open.v.id)).error, (await act(COACH, "delete_group_post", open.v.id)).error, await on(ME, open.v.id)], [null, null, null],
    "board: ...but their own words are theirs to take down, there or already gone");
  eq([(await act(OWNER, "delete_group_post", timed.v.id)).error, (await db.query(`select 1 from public.group_poll_votes where post_id = $1`, [timed.v.id])).rows.length], [null, 0],
    "board: the owner deletes anyone's, its votes with it");
  await db.query(`update public.group_members set role = 'trainer' where group_id = $1 and user_id = $2`, [G, COACH]);

  // What rings a phone.
  eq(await rang(), [], "board: nothing above rang anybody's: a post not asked to, a vote, a join, an edit, a pin, a poll closing");
  await post(COACH, { body: "Start light.", program: block, programId: "p1", notify: true });
  const told = await pushed();
  eq([told.map(p => names[p.to.replace(/^tok-/, "")]).sort(), [...new Set(told.map(p => `${p.title} | ${p.body} | ${p.data.category} | ${p.data.url}`))]],
    [["Mia", "Olive", "Pat"], [`Morning Crew | Cole posted "Strength Block": Start light. | groupBoard | /trainer/group/${G}`]],
    "board: one sent to ring tells everyone else in the group once, never across a block or someone only invited, and opens the group");
  await post(OWNER, { body: "", program: block, programId: "p1", notify: true });
  eq([...new Set((await pushed()).map(p => p.body))], ['Olive posted a program: "Strength Block"'], "board: ...a program alone says which");
  await post(OWNER, { body: "Gym's shut Thursday.", notify: true });
  eq([...new Set((await pushed()).map(p => p.body))], ["Olive: Gym's shut Thursday."], "board: ...a message says itself");
  await poll(OWNER, ["Yes", "No"], { question: "Deload next week?", notify: true });
  eq([...new Set((await pushed()).map(p => p.body))], ["Olive started a poll: Deload next week?"], "board: ...and a poll asks");
  const mute = (uid: string, person: string | null, group: string | null, on: boolean) =>
    call(uid, "set_notification_mute", [["p_person", person], ["p_group", group], ["p_muted", on]]);
  eq([(await mute(ME, null, G, true)).error, (await mute(PAL, OWNER, null, true)).error], [null, null], "board: (two of them mute it)");
  await post(OWNER, { notify: true });
  eq(await rang(), ["Bo", "Cole"], "board: not whoever has muted the group, or whoever posted");
  await mute(ME, null, G, false);
  await mute(PAL, OWNER, null, false);
  const phone = (uid: string, categories: Record<string, boolean>) =>
    db.query(`update public.push_tokens set categories = $2::jsonb where user_id = $1`, [uid, JSON.stringify(categories)]);
  await phone(ME, { groupMessages: true });
  await phone(PAL, { groupBoard: false, groupMessages: true });
  await phone(BLOCKER, { groupBoard: true, groupMessages: false });
  await post(OWNER, { notify: true });
  eq(await rang(), ["Bo", "Cole"], "board: not a build from before it, which has nowhere to show it, nor one with its switch off; it has a switch of its own");
  for (const uid of [ME, PAL, BLOCKER]) await phone(uid, { groupBoard: true, groupMessages: true });

  // A page at a time, what's standing always on the first.
  await db.query(`delete from public.group_posts where group_id = $1`, [G]);
  const past = (body: string, extra: Record<string, string>, ago: string) =>
    db.query(`insert into public.group_posts (group_id, author_id, kind, body, created_at${Object.keys(extra).map(k => `, ${k}`).join("")})
              values ($1, $2, ${"options" in extra ? "'poll'" : "'post'"}, $3, now() - $4::interval${Object.values(extra).map(v => `, ${v}`).join("")})`, [G, OWNER, body, ago]);
  for (let i = 0; i < 35; i++) await past(`n${i}`, {}, `${i + 1} hours`);
  await past("open", { options: "'{A,B}'" }, "80 days");
  await past("over", { options: "'{A,B}'", closed_at: "now()" }, "70 days");
  await past("pinned", { pinned_at: "now()" }, "90 days");
  const page1 = await board(ME);
  eq([page1?.posts.length, page1?.posts.slice(0, 2).map(p => p.body), page1?.posts.slice(-3).map(p => p.body)], [32, ["n0", "n1"], ["n29", "open", "pinned"]],
    "board: the newest 30, with whatever's pinned and the polls still open, however old");
  const page2 = await board(ME, page1?.next ?? null);
  eq([page2?.posts.map(p => p.body), page2?.next], [["n30", "n31", "n32", "n33", "n34", "over", "open", "pinned"], null], "board: then the rest, down to the first, and no more after");

  // 30 a day.
  await db.query(`delete from public.group_posts where group_id = $1`, [G]);
  for (let i = 0; i < 30; i++) await post(OWNER, { body: `n${i}` });
  eq([refused(await post(OWNER), /board_limit/), refused(await poll(OWNER, ["A", "B"]), /board_limit/), (await post(COACH)).error], [true, true, null],
    "board: 30 posts and polls a day each");
  await db.query(`delete from public.group_posts where group_id = $1`, [G]);

  // Whatever an author's phone sends, the group's board still reads.
  const junk = await post(COACH, { program: { name: { a: 1 }, totalWeeks: "lots", trainingDays: {}, cycleDays: null }, programId: "p1" });
  eq([junk.error, (await on(ME, junk.v.id))?.program],
    [null, { id: "p1", name: '{"a": 1}', weeks: null, days: null, cycleDays: null, startsOn: null, joined: [], declined: [], cancelledAt: null, stillOn: null }], "board: a program that isn't one can't fail the board");
  eq(refused(await post(COACH, { program: { ...block, padding: "x".repeat(1_500_000) }, programId: "p1" }), /group_posts_program_size/), true, "board: nor one the size of a film");

  const clear = () => db.query(`delete from public.group_posts where group_id = $1`, [G]);

  // Three polls running at a time, whoever started them (0083).
  await clear();
  const trio = [await poll(OWNER, ["A", "B"]), await poll(COACH, ["A", "B"], { closesAt: inDays(1) }), await poll(COACH, ["A", "B"])];
  eq([trio.map(r => r.error), refused(await poll(OWNER, ["A", "B"], { notify: true }), /polls_running/), refused(await poll(COACH, ["A", "B"]), /polls_running/)],
    [[null, null, null], true, true], "board: a group has three polls running at the most, its trainers' and its owner's counted together");
  eq([(await board(ME))?.posts.length, await rang()], [3, []], "board: ...a fourth isn't there, and rang nobody");
  eq((await post(COACH)).error, null, "board: ...a message goes up all the same");
  await act(OWNER, "vote_group_poll", trio[0].v.id, ["p_choice", 0]);
  eq([(await act(COACH, "set_group_poll_end", trio[2].v.id, ["p_closes_at", inDays(2)])).error, refused(await poll(OWNER, ["A", "B"]), /polls_running/)], [null, true],
    "board: ...what's running can still be voted in and changed, with no more room for it");
  const nights = await makeGroup("Night Crew", [[OWNER, "member", true]]);
  eq((await call<Post>(OWNER, "create_group_poll", [["p_group", nights], ["p_question", "Q?"], ["p_options", ["A", "B"]], ["p_closes_at", null], ["p_notify", false]])).error, null,
    "board: ...another group's are its own");
  await act(COACH, "close_group_poll", trio[2].v.id);
  const fourth = await poll(OWNER, ["A", "B"]);
  eq([fourth.error, refused(await poll(OWNER, ["A", "B"]), /polls_running/)], [null, true], "board: one closed makes room for one");
  await db.query(`update public.group_posts set closes_at = now() - interval '1 minute' where id = $1`, [trio[1].v.id]);
  const fifth = await poll(OWNER, ["A", "B"]);
  eq([fifth.error, refused(await poll(OWNER, ["A", "B"]), /polls_running/)], [null, true], "board: ...so does one whose end has gone by");
  await act(OWNER, "delete_group_post", fifth.v.id);
  eq((await poll(OWNER, ["A", "B"])).error, null, "board: ...and one deleted");
  /** Every poll on the board over, so there's room for more. */
  const closeAll = () => db.query(`update public.group_posts set closed_at = now() where group_id = $1 and kind = 'poll' and closed_at is null`, [G]);

  // Programs to vote on (0082).
  await clear();
  const upper = { ...block, name: "Upper Lower", totalWeeks: 10 };
  const P1 = { id: "p1", program: block };
  const P2 = { id: "p2", program: upper };
  const lineOf = (pid: string, p: typeof block): Line => ({ id: pid, name: p.name, weeks: p.totalWeeks, days: p.trainingDays, cycleDays: p.cycleDays });
  const next = await poll(COACH, ["x", "", " Stay as we are ", "x"], { question: "Which next?", programs: [P1, null, null, P2] });
  const NEXT = next.v.id;
  eq([next.error, next.v.poll?.options, next.v.poll?.programs], [null, ["Strength Block", "Stay as we are", "Upper Lower"], [lineOf("p1", block), null, lineOf("p2", upper)]],
    "board: a poll's answer can be a program, by its own name whatever was sent with it, its place kept as blanks are left out");
  const inFull = (uid: string | null, pid: string, choice: number) => act<{ post: Post; program: unknown } | null>(uid, "get_group_poll_program", pid, ["p_choice", choice]);
  eq([(await inFull(ME, NEXT, 2)).v, JSON.stringify(await board(ME)).includes("Barbell Bench Press")], [{ post: await on(ME, NEXT), program: upper }, false],
    "board: ...each in full only when it's opened, its poll with it");
  eq([(await inFull(ME, NEXT, 1)).v, (await inFull(ME, NEXT, 4)).v, (await inFull(OUTSIDER, NEXT, 0)).v, (await inFull(INVITEE, NEXT, 0)).v, (await inFull(BLOCKER, NEXT, 0)).v, (await inFull(null, NEXT, 0)).v],
    Array(6).fill(null), "board: ...never a typed answer, nor to anyone who can't see the poll");
  eq((await vote(ME, NEXT, 2)).v?.poll?.votes, [0, 0, 1], "board: ...voted for as any answer is");
  const twins = await poll(COACH, ["", "", "strength block"], { programs: [P1, { id: "p3", program: block }, null] });
  eq(twins.v?.poll?.options, ["Strength Block", "Strength Block", "strength block"], "board: two programs can share a name, and so can something typed");
  const long = "L".repeat(120);
  const wordy = (await poll(COACH, ["", "No"], { programs: [{ id: "p1", program: { ...block, name: long } }, null] })).v?.poll;
  eq([wordy?.options[0], wordy?.programs[0]?.name], [long.slice(0, 80), long], "board: a long name is an answer's length among them, and whole as the program's");
  await closeAll();
  const spoilt = await poll(COACH, ["", "No"], { programs: [{ id: "p1", program: { name: "Junk", totalWeeks: "lots" } }, null] });
  eq((await on(ME, spoilt.v.id))?.poll?.programs, [{ id: "p1", name: "Junk", weeks: null, days: null, cycleDays: null }, null], "board: one that isn't a program can't fail the board there either");
  eq([
    refused(await poll(COACH, ["", ""], { programs: [P1, P1] }), /pick between/),
    refused(await poll(COACH, ["", "No"], { programs: [{ id: "p1", program: [block] }, null] }), /not a program/),
    refused(await poll(COACH, ["", "No"], { programs: [{ id: "p1", program: { name: " " } }, null] }), /not a program/),
    refused(await poll(COACH, ["", "No"], { programs: [{ program: block }, null] }), /not a program/),
    refused(await poll(COACH, ["A", "B"], { programs: P1 }), /not programs/),
    refused(await poll(COACH, ["", ""], { programs: [P1, null] }), /two to six/),
    refused(await poll(COACH, ["", "2", "3", "4", "5", "6", "7"], { programs: [P1] }), /two to six/),
    refused(await poll(COACH, ["", "No"], { programs: [{ id: "p1", program: { ...block, padding: "x".repeat(1_500_000) } }, null] }), /group_poll_programs_size/),
    refused(await poll(ME, ["", ""], { programs: [P1, P2] }), /not_group_trainer/),
  ], Array(9).fill(true), "board: the same one twice, what isn't a program, too few answers, too many and one the size of a film are refused, and a member starts none");
  eq([(await poll(COACH, ["A", "B"], { programs: null })).error, (await poll(COACH, ["A", "B"], { programs: [] })).error], [null, null], "board: ...and a poll sent with none is one with typed answers");
  await act(COACH, "delete_group_post", NEXT);
  eq((await db.query(`select 1 from public.group_poll_programs where post_id = $1`, [NEXT])).rows.length, 0, "board: a deleted poll's programs go with it");

  // Cancelling the group's program (0082).
  await clear();
  await pushed();
  const cancel = (uid: string | null, pid: string) => act(uid, "cancel_group_program", pid);
  const keep = (uid: string | null, pid: string) => act(uid, "keep_group_program", pid);
  const startedAgo = (pid: string, days: number) => db.query(`update public.group_posts set starts_on = current_date - $2::integer where id = $1`, [pid, days]);
  /** A program on the board, in its week 3, with these on it. */
  const running = async (program: typeof block, programId: string, ...doing: string[]) => {
    const p = await post(COACH, { body: "Go", program, programId, pin: true });
    await startedAgo(p.v.id, 15);
    for (const uid of doing) await act(uid, "join_group_post", p.v.id);
    return p.v.id;
  };
  const stillOn = async (uid: string, pid: string) => (await on(uid, pid))?.program?.stillOn;
  const rowOf = async (pid: string) => (await db.query<{ off: boolean; body: string; program: unknown }>(
    `select off_at is not null as off, body, program from public.group_posts where id = $1`, [pid])).rows[0] ?? null;
  const side = (await post(COACH, { body: "", program: { ...block, name: "Extra Core" }, programId: "p7" })).v.id;
  const OLD = await running(block, "p1", ME, PAL, COACH);
  const note = (await post(OWNER, { body: "Morning" })).v.id;
  eq([
    refused(await cancel(ME, OLD), /not_your_post/), refused(await cancel(PAL, OLD), /not_your_post/),
    refused(await cancel(OUTSIDER, OLD), /post_gone/), refused(await cancel(INVITEE, OLD), /post_gone/), refused(await cancel(BLOCKER, OLD), /post_gone/),
    refused(await cancel(null, OLD), /not authenticated/), refused(await cancel(OWNER, note), /no program/),
  ], Array(7).fill(true), "cancel: a member cancels nothing, nor anyone outside it, and there's a program to cancel");
  await db.query(`update public.group_members set role = 'member' where group_id = $1 and user_id = $2`, [G, COACH]);
  eq(refused(await cancel(COACH, OLD), /not_your_post/), true, "cancel: nor whoever posted it, once they're a plain member");
  await db.query(`update public.group_members set role = 'trainer' where group_id = $1 and user_id = $2`, [G, COACH]);
  const stopped = await cancel(OWNER, OLD);
  eq([stopped.error, stopped.v?.program?.cancelledAt !== null, stopped.v?.pinned, stopped.v?.program?.joined, stopped.v?.body],
    [null, true, true, [ME, PAL, COACH], "Go"], "cancel: the owner stops a trainer's; it keeps its place, and everyone on it");
  eq((await cancel(COACH, OLD)).v?.program?.cancelledAt, stopped.v?.program?.cancelledAt, "cancel: stopped again, it stopped when it did");
  eq(refused(await act(OWNER, "join_group_post", OLD), /program_cancelled/), true, "cancel: nobody joins it now");
  eq([refused(await act(OWNER, "decline_group_post", OLD, ["p_declined", true]), /program_stopped/), (await act(OWNER, "decline_group_post", OLD, ["p_declined", false])).error],
    [true, null], "cancel: ...nor declines it, though a decline from before can still be taken back");
  eq([await stillOn(ME, OLD), await stillOn(ME, side)], [null, null], "cancel: nothing's asked on it, nor on one put up before it that isn't in its place");
  eq(await rang(), [], "cancel: nobody's phone rings");

  const NEW = (await post(COACH, { body: "Over to this", program: upper, programId: "p2", pin: true })).v.id;
  eq([await stillOn(ME, NEW), await stillOn(PAL, NEW), await stillOn(COACH, NEW), await stillOn(OWNER, NEW), await stillOn(ME, side)],
    ["Strength Block", "Strength Block", "Strength Block", null, null], "cancel: the next one asks whoever was doing it, its author too, and nobody who wasn't");
  eq([await keep(ME, NEW).then(r => [r.error, r.v?.program?.stillOn]), refused(await keep(OUTSIDER, NEW), /post_gone/)], [[null, null], true], "cancel: Keep Going answers it");
  await act(PAL, "join_group_post", NEW);
  eq([(await on(OWNER, OLD))?.program?.joined, (await on(OWNER, NEW))?.program?.joined, await stillOn(PAL, NEW)], [[ME, COACH], [PAL], null],
    "cancel: ...which leaves them doing it; switching takes them off it, onto the new one");
  const LATER = (await post(COACH, { body: "", program: { ...block, name: "Full Body" }, programId: "p4" })).v.id;
  eq([await stillOn(ME, LATER), await stillOn(COACH, LATER)], [null, "Strength Block"], "cancel: whoever's keeping going isn't asked again by the one after");

  // Off the board: after a week, or by hand.
  eq([refused(await act(ME, "delete_group_post", OLD), /not_your_post/), (await act(COACH, "delete_group_post", OLD)).error, await on(ME, OLD), (await act(ME, "get_group_post", OLD)).v],
    [true, null, null, null], "cancel: taken off the board, it's gone for everyone");
  eq([await rowOf(OLD), await stillOn(COACH, NEW), refused(await act(ME, "leave_group_post", OLD), /post_gone/)],
    [{ off: true, body: "", program: { name: "Strength Block", totalWeeks: 8 } }, "Strength Block", true],
    "cancel: ...but someone still to decide is asked all the same, with nothing of it kept but its name and length");
  await keep(COACH, NEW);
  await act(COACH, "delete_group_post", OLD);
  eq([await rowOf(OLD), await stillOn(COACH, LATER)], [null, null], "cancel: ...and once everyone has, it goes");
  await clear();
  const WEEK = await running(block, "p1", ME);
  await cancel(COACH, WEEK);
  const age = (pid: string, ago: string) => db.query(`update public.group_posts set cancelled_at = now() - $2::interval where id = $1`, [pid, ago]);
  await age(WEEK, "6 days 23 hours");
  const before = (await board(ME))?.posts.map(p => p.id);
  await age(WEEK, "7 days 1 minute");
  eq([before, (await board(ME))?.posts.map(p => p.id)], [[WEEK], []], "cancel: by itself, it's on the board for a week, pinned or not");
  const THEN = (await post(COACH, { program: upper, programId: "p2", pin: true })).v.id;
  eq([await stillOn(ME, THEN), (await rowOf(WEEK))?.off, (await board(ME))?.posts.filter(p => p.pinned).map(p => p.id)], ["Strength Block", true, [THEN]],
    "cancel: ...and the next one still asks, however much later it's put up");
  await call(ME, "leave_group_program", [["p_author", COACH], ["p_program_id", "p1"]]);
  eq(await stillOn(ME, THEN), null, "cancel: deleting my copy answers it too");
  await act(ME, "join_group_post", THEN);
  await cancel(COACH, THEN);
  const ASKS = (await post(COACH, { program: { ...block, name: "Full Body" }, programId: "p4" })).v.id;
  const said = await stillOn(ME, ASKS);
  eq([said, (await act(ME, "leave_group_post", THEN)).v?.program?.joined, await stillOn(ME, ASKS)], ["Upper Lower", [], null], "cancel: ...and so does saying I'm not doing it, on the stopped one itself");
  await post(COACH);
  eq(await rowOf(WEEK), null, "cancel: ...and the board's next post clears it away");

  // Never asked about what's no longer a question.
  await clear();
  const OVER = await running(block, "p1", ME);
  await cancel(COACH, OVER);
  const AFTER = (await post(COACH, { program: upper, programId: "p2" })).v.id;
  const asked2 = await stillOn(ME, AFTER);
  await startedAgo(OVER, 56);
  eq([asked2, await stillOn(ME, AFTER)], ["Strength Block", null], "cancel: not once its weeks are up");
  await act(COACH, "delete_group_post", OVER);
  eq(await rowOf(OVER), null, "cancel: ...when taking it off the board takes it whole, as with nobody on it");
  await clear();
  const THEIRS = await running(block, "p1", PAL);
  await cancel(COACH, THEIRS);
  const OWNERS = (await post(OWNER, { program: upper, programId: "p2" })).v.id;
  const asksPat = await stillOn(PAL, OWNERS);
  await db.query(`insert into public.blocks (blocker_id, blocked_id, name) values ($1, $2, 'Cole')`, [PAL, COACH]);
  eq([asksPat, await stillOn(PAL, OWNERS)], ["Strength Block", null], "cancel: nor about the program of someone I've blocked");
  await db.query(`delete from public.blocks where blocker_id = $1`, [PAL]);
  await db.query(`delete from public.group_members where group_id = $1 and user_id = $2`, [G, PAL]);
  await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [G, PAL]);
  eq(await stillOn(PAL, OWNERS), null, "cancel: nor after leaving the group and coming back");
  // The next one put up first, and the old one stopped after it.
  await clear();
  const FIRST = await running(block, "p1", ME);
  const between = (await post(COACH, { program: { ...block, name: "Extra Core" }, programId: "p7" })).v.id;
  const READY = (await post(COACH, { program: upper, programId: "p2", pin: true })).v.id;
  const early = await stillOn(ME, READY);
  await cancel(COACH, FIRST);
  eq([early, await stillOn(ME, READY), await stillOn(ME, between)], [null, "Strength Block", null],
    "cancel: one pinned in its place before it was stopped asks from then, and no other that was up already");
  // Two stopped one after the other: the last of them is the question, and one
  // answer does for both.
  await clear();
  const A = await running(block, "p1", ME);
  const B = await running(upper, "p2", ME);
  await cancel(COACH, A);
  await new Promise(done => setTimeout(done, 3));
  await cancel(COACH, B);
  const C = (await post(COACH, { program: { ...block, name: "Full Body" }, programId: "p4" })).v.id;
  eq([await stillOn(ME, C), (await keep(ME, C)).v?.program?.stillOn], ["Upper Lower", null], "cancel: two stopped ask once");
  eq((await db.query(`insert into public.group_posts (group_id, author_id, kind, body, cancelled_at) values ($1, $2, 'post', 'No program', now())`, [G, OWNER])
    .then(() => null, (e: Error) => /group_posts_cancelled/.test(e.message))), true, "cancel: only a program is ever stopped, by the table itself");
  eq(await rang(), [], "cancel: ...and none of it rang a phone");

  // Switching to another program (0084).
  await clear();
  const switched = (uid: string, programId: string, doing: boolean, author = COACH) =>
    call(uid, "switch_group_program", [["p_author", author], ["p_program_id", programId], ["p_doing", doing]]);
  const DOES = await running(block, "p1", ME, PAL);
  const joinedOn = async (pid: string) => (await on(OWNER, pid))?.program?.joined;
  await switched(ME, "p1", false);
  eq([await joinedOn(DOES), (await on(ME, DOES))?.program?.joined], [[PAL], [PAL]], "switch: whoever's on to another program isn't among the ones doing it, for anyone");
  await switched(ME, "p1", true);
  eq(await joinedOn(DOES), [ME, PAL], "switch: ...and is again once they're back, where they were");
  await switched(COACH, "p1", true);
  await switched(ME, "p1", false, OWNER);
  await switched(ME, "p2", false);
  eq(await joinedOn(DOES), [ME, PAL], "switch: nobody's put on one they never joined, nor taken off another program, or another author's");
  await switched(ME, "p1", false);
  await act(ME, "join_group_post", DOES);
  eq(await joinedOn(DOES), [ME, PAL], "switch: joining again is doing it again");
  await switched(ME, "p1", false);
  await cancel(COACH, DOES);
  const NEXT1 = (await post(COACH, { program: upper, programId: "p2" })).v.id;
  eq([await stillOn(ME, NEXT1), await stillOn(PAL, NEXT1)], [null, "Strength Block"], "switch: someone off it already isn't asked what they're doing about it once it's stopped");
  await clear();
  const DID = await running(block, "p1", ME);
  await startedAgo(DID, 55);
  await switched(ME, "p1", false);
  const lastDay = await joinedOn(DID);
  await switched(ME, "p1", true);
  await startedAgo(DID, 56);
  await switched(ME, "p1", false);
  eq([lastDay, await joinedOn(DID)], [[], [ME]], "switch: one the group has been through keeps whoever did it");

  // Saying I'm not doing it is stopping, as a switch is (0086): off it for
  // everyone, and back where I was once my copy's made active again.
  await clear();
  const SAYS = await running(block, "p1", ME, PAL);
  await pushed();
  eq([(await act(ME, "leave_group_post", SAYS)).v?.program?.joined, await joinedOn(SAYS)], [[PAL], [PAL]],
    "leave: saying I'm not doing it takes me off it, for everyone");
  await switched(ME, "p1", true);
  eq(await joinedOn(SAYS), [ME, PAL], "leave: ...and making my copy active again puts me back, where I was");
  await act(ME, "leave_group_post", SAYS);
  await act(ME, "join_group_post", SAYS);
  eq(await joinedOn(SAYS), [ME, PAL], "leave: ...as Join does");
  await act(OWNER, "leave_group_post", SAYS);
  await switched(OWNER, "p1", true, COACH);
  eq(await joinedOn(SAYS), [ME, PAL], "leave: nobody who never joined is put on it by saying so first");
  await act(ME, "leave_group_post", SAYS);
  await act(ME, "decline_group_post", SAYS, ["p_declined", true]);
  await switched(ME, "p1", true);
  eq([await joinedOn(SAYS), (await on(COACH, SAYS))?.program?.declined], [[PAL], [ME]],
    "leave: a decline after it is for good: my copy made active doesn't put me back");
  eq(await rang(), [], "leave: ...and none of it rang a phone");

  // A trainer the owner blocks goes, their posts with them.
  await db.query(`delete from public.group_posts where group_id = $1`, [G]);
  const kept = await post(OWNER, { body: "Owner's" });
  const coachs = await post(COACH, { body: "Coach's" });
  await db.query(`insert into public.blocks (blocker_id, blocked_id, name) values ($1, $2, 'Cole')`, [PAL, COACH]);
  eq([(await on(ME, coachs.v.id))?.body, await on(PAL, coachs.v.id)], ["Coach's", null], "board: a member's block takes nothing off it for anyone else");
  await db.query(`insert into public.blocks (blocker_id, blocked_id, name) values ($1, $2, 'Cole')`, [OWNER, COACH]);
  eq((await board(ME))?.posts.map(p => p.id), [kept.v.id], "board: a trainer the owner blocks is out of the group, and their posts off its board");

  // They go with the account, and with the group.
  const last = await post(OWNER, { body: "Last", program: block, programId: "p1" });
  await act(PAL, "join_group_post", last.v.id);
  eq((await on(ME, last.v.id))?.program?.joined, [PAL], "board: (Pat joins one)");
  await db.query(`delete from auth.users where id = $1`, [PAL]);
  eq((await on(ME, last.v.id))?.program?.joined, [], "board: a deleted account is doing nothing");
  await db.query(`delete from public.groups where id = $1`, [G]);
  eq((await db.query(`select 1 from public.group_posts where group_id = $1`, [G])).rows.length, 0, "board: deleting the group takes its board");

  // Reported, as a message is.
  await as(ME);
  await db.exec("set role authenticated");
  const report = await db.query(
    `insert into public.reports (reporter_id, reported_id, kind, reason, message_id, message_text) values ($1, $2, 'post', 'Spam', $3, 'Coach''s')`,
    [ME, COACH, coachs.v.id]).then(() => null, (e: Error) => e.message);
  await db.exec("reset role");
  eq(report, null, "board: a post can be reported, with what it said");

  // Which functions the API may call: Supabase grants every new one to all
  // three roles, and the migration, run again, takes back what isn't theirs.
  const ofBoard = (await db.query<{ sig: string; name: string }>(
    `select p.oid::regprocedure::text as sig, p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and (p.proname like '%board%' or p.proname like '%group_post%' or p.proname like '%group_poll%' or p.proname like '%_group_program' or p.proname in ('send_expo_push', 'limit_open_polls'))
      order by 1`)).rows;
  const INSIDE = [
    "board_pin_free", "board_post", "board_program", "board_program_ends", "board_undecided", "board_writer", "held_board_post", "leave_group_board",
    "limit_open_polls", "notify_group_board", "runs_group_poll", "send_expo_push", "tidy_group_board",
  ];
  const APP = [
    "cancel_group_program", "get_group_poll_program", "keep_group_program", "close_group_poll", "create_group_poll", "create_group_post", "decline_group_post", "delete_group_post", "edit_group_post", "get_group_board", "get_group_post",
    "join_group_post", "leave_group_post", "leave_group_program", "pin_group_post", "set_group_poll_end", "switch_group_program", "vote_group_poll",
  ];
  eq(ofBoard.map(f => f.name).sort(), [...INSIDE, ...APP].sort(), "board: its functions are these, each one the app's or nobody's");
  for (const f of ofBoard) await db.exec(`grant execute on function ${f.sig} to anon, authenticated`);
  const G2 = await makeGroup("Kept", [[OWNER, "member", true]]);
  await post(OWNER, { group: G2, pin: true });
  for (const f of files) await db.exec(readMigration(f));
  for (const f of ofBoard) {
    eq((await db.query(`select has_function_privilege('anon', '${f.sig}', 'execute') as anon, has_function_privilege('authenticated', '${f.sig}', 'execute') as authed`)).rows[0],
      { anon: false, authed: APP.includes(f.name) }, `board: ${f.name} is ${APP.includes(f.name) ? "the signed-in app's, never anon's" : "nobody's to call"}`);
  }
  eq((await db.query(`select 1 from public.group_posts where group_id = $1 and pinned_at is not null`, [G2])).rows.length, 1, "board: the migrations run again without touching a post");
  await as(null);
}

/**
 * A group's week (0080): every workout its joined members logged in the last
 * 7 days, shared to the group or not (user decision, 2026-12-11), as two
 * totals. Its weight is the app's own volume, checked here against
 * computeWorkoutTonnage on the same workouts. Share My Wins off counts only
 * what was shared there by hand; a block either way counts nothing; nobody
 * outside the group reads it; and whatever a phone put in its backup, the
 * group's read still answers.
 */
async function groupWeek(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const id = (n: number) => `d7d7d7d7-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const OWNER = id(1);    // owns the group
  const ME = id(2);       // a member, reading it
  const HIDER = id(3);    // Share My Wins off
  const BLOCKER = id(4);  // blocked ME
  const INVITEE = id(5);  // invited, not in it yet
  const OUTSIDER = id(6); // in no group
  for (const uid of [OWNER, ME, HIDER, BLOCKER, INVITEE, OUTSIDER]) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [uid, `${uid}@example.com`]);
  }
  await db.query(`update public.profiles set account_type = 'pt' where id = $1`, [OWNER]);
  await db.query(`update public.profiles set share_wins = false where id = $1`, [HIDER]);
  const G = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, 'Week') returning id`, [OWNER])).rows[0].id;
  for (const [uid, joined] of [[OWNER, true], [ME, true], [HIDER, true], [BLOCKER, true], [INVITEE, false]] as const) {
    await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, ${joined ? "now()" : "null"})`, [G, uid]);
  }

  const week = async (uid: string | null, role: "authenticated" | "anon" = "authenticated") => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      return (await db.query<{ workouts: number; volume_kg: number }>(`select * from public.get_group_week($1)`, [G])).rows
        .map(r => [r.workouts, Math.round(r.volume_kg * 100) / 100]);
    } catch (e) {
      return (e as Error).message;
    } finally {
      await db.exec("reset role");
    }
  };
  let n = 0;
  const log = async (uid: string, exercises: unknown, daysAgo = 0) => {
    const localId = `wk${++n}`;
    await db.query(
      `insert into public.workouts (user_id, local_id, date, completed_at, workout_name, exercises)
       values ($1, $2, current_date, now() - make_interval(mins => $3), 'Push Day', $4::jsonb)`,
      [uid, localId, Math.round(daysAgo * 1440) + 5, JSON.stringify(exercises)]);
    return localId;
  };
  const clear = () => db.query(`delete from public.workouts where user_id = any($1::uuid[])`, [[OWNER, ME, HIDER, BLOCKER, INVITEE, OUTSIDER]]);
  type Lift = CompletedWorkout["exercises"][number];
  const set = (weight: string, reps: string, over: Partial<Lift["sets"][number]> = {}): Lift["sets"][number] => ({ type: "working", weight, reps, done: true, ...over });
  const lift = (name: string, sets: Lift["sets"], over: Partial<Lift> = {}): Lift => ({ name, sets, notes: "", ...over });
  const bench = [lift("Barbell Bench Press", [set("100", "5"), set("100", "5")])]; // 1000 kg

  // Counted, shared or not.
  eq(await week(ME), [[0, 0]], "group week: a quiet one reads nothing, not no answer");
  await log(ME, bench);
  eq([await week(ME), await week(OWNER)], [[[1, 1000]], [[1, 1000]]], "group week: a workout just logged counts, shared to nobody (user report: it read 0 kg)");
  await log(OWNER, bench, 3);
  await log(OWNER, bench, 6.9);
  await log(ME, bench, 7.1);
  eq(await week(ME), [[3, 3000]], "group week: everyone's, the last 7 days and no more");
  eq((await db.query(`select 1 from public.shared_wins where group_id = $1`, [G])).rows.length, 0, "group week: ...with nothing shared to the group at all");

  // Whose.
  await log(INVITEE, bench);
  await log(OUTSIDER, bench);
  eq(await week(ME), [[3, 3000]], "group week: never someone only invited, or outside it");
  eq([await week(OUTSIDER), await week(INVITEE)], [[], []], "group week: nor does either read it");
  eq(/permission denied/.test(String(await week(null, "anon"))), true, "group week: nor anyone signed out");
  const hidden = await log(HIDER, bench);
  await log(HIDER, bench);
  eq([await week(ME), await week(HIDER)], [[[3, 3000]], [[3, 3000]]], "group week: Share My Wins off counts none of theirs, to them or anyone");
  await db.query(
    `insert into public.shared_wins (user_id, id, kind, payload, workout_id, earned_at, group_id) values ($1, $2, 'session', '{}'::jsonb, $3, now(), $4)`,
    [HIDER, `session:${hidden}:${G}`, hidden, G]);
  eq(await week(ME), [[4, 4000]], "group week: ...but the one they shared there by hand does");
  await log(BLOCKER, bench);
  eq(await week(ME), [[5, 5000]], "group week: another member's");
  await db.query(`insert into public.blocks (blocker_id, blocked_id, name) values ($1, $2, 'Them')`, [BLOCKER, ME]);
  const blocked = [await week(ME), await week(OWNER)];
  await db.query(`delete from public.blocks where blocker_id = $1`, [BLOCKER]);
  await db.query(`insert into public.blocks (blocker_id, blocked_id, name) values ($1, $2, 'Them')`, [ME, BLOCKER]);
  eq([...blocked, await week(ME)], [[[4, 4000]], [[5, 5000]], [[4, 4000]]], "group week: never across a block either way, the rest of the group's as it was");
  await db.query(`delete from public.blocks where blocker_id = $1`, [ME]);
  await clear();

  // The app's own volume.
  noteAssistedCustoms("own", [
    { id: "cx_help", name: "Band Pull-Up", muscles: ["Back"], assisted: true },
    { id: "cx_load", name: "Assisted Dip", muscles: ["Chest"] }, // given a catalogue name, loaded
    { name: "Old Helper", muscles: ["Back"], assisted: true },   // made before ids
  ]);
  noteAssistedCustoms("carried", [{ id: "cx_trainers", name: "Machine Chin", muscles: ["Back"], assisted: true }]);
  for (const [localId, name, assisted] of [["cx_help", "Band Pull-Up", true], ["cx_load", "Assisted Dip", false], [null, "Old Helper", true]] as const) {
    await db.query(`insert into public.custom_exercises (user_id, local_id, name, muscles, assisted) values ($1, $2, $3, '{Back}', $4)`, [ME, localId, name, assisted]);
  }
  await db.query(
    `insert into public.programs (user_id, name, total_weeks, status, start_date, training_days, cycle_days, cycle_pattern, workouts)
     values ($1, 'From my trainer', 8, 'active', current_date, 1, 2, '{Pull,Rest}', $2::jsonb)`,
    [ME, JSON.stringify({ "0:Pull": [{ id: "e1", name: "Machine Chin", customId: "cx_trainers", sets: [], customDetails: { id: "cx_trainers", name: "Machine Chin", muscles: ["Back"], assisted: true } }] })]);
  const cases: [string, Lift[]][] = [
    ["working sets done", [lift("Squat", [set("140", "5"), set("142.5", "3"), set("61.23496995", "8")])]],
    ["a warm-up and a set not done", [lift("Squat", [set("60", "10", { type: "warmup" }), set("140", "5", { done: false }), set("140", "4")])]],
    ["a drop set and one to failure", [lift("Curl", [set("20", "8", { failure: true }), set("12", "10", { drop: true })])]],
    ["no weight, no reps, half reps, zero", [lift("Pull-Up", [set("", "12"), set("50", ""), set("40", "7.5"), set("0", "10"), set(".5", "10")])]],
    ["what isn't a number", [lift("Squat", [set("heavy", "5"), set("-20", "5"), set("80kg", "5"), set(" 70 ", "5")])]],
    ["a timed hold with a weight", [lift("Plank", [set("20", "60")], { isIsometric: true }), lift("Row", [set("60", "10")])]],
    ["the catalogue's assisted lifts", [lift("Assisted Pull-Up", [set("30", "8")]), lift(" assisted dip ", [set("20", "8")]), lift("Dip", [set("20", "8")])]],
    ["an assisted custom exercise", [lift("Band Pull-Up", [set("30", "8")], { customId: "cx_help" })]],
    ["a loaded one given an assisted lift's name", [lift("Assisted Dip", [set("30", "8")], { customId: "cx_load" })]],
    ["an assisted one from before ids", [lift("Old Helper", [set("30", "8")])]],
    ["an assisted one a trainer's program carries", [lift("Machine Chin", [set("30", "8")], { customId: "cx_trainers" })]],
    ["one nobody knows any more", [lift("Deleted Thing", [set("30", "8")], { customId: "cx_gone" })]],
    ["no exercises", []],
  ];
  let total = 0;
  for (const [label, exercises] of cases) {
    const before = total;
    total += computeWorkoutTonnage({ id: "x", date: "2026-12-11", completedAt: new Date().toISOString(), workoutName: "x", durationSeconds: 0, exercises });
    await log(ME, exercises);
    const got = await week(ME);
    eq(typeof got === "string" ? got : Math.round((got[0][1] - before) * 100) / 100, Math.round((total - before) * 100) / 100, `group week: weighed as the app weighs it, ${label}`);
    total = typeof got === "string" ? total : got[0][1];
  }
  await clear();
  const assisted = EXERCISES.filter(e => e.assisted).flatMap(e => [e.name, ...(e.formerNames ?? [])]);
  for (const name of assisted) await log(OWNER, [lift(name, [set("30", "8")])]);
  eq([assisted.length > 0, await week(ME)], [true, [[assisted.length, 0]]],
    "group week: every catalogue exercise marked assisted is in the migration's list, so its help counts no weight");
  await clear();

  // Whatever a phone put in its backup.
  for (const junk of [null, 5, "x", {}, [null, 5, "x"], [{}], [{ name: "Squat" }], [{ name: "Squat", sets: {} }], [{ name: "Squat", sets: [null, 1, "x", {}] }],
    [{ name: "Squat", sets: [{ type: "working", done: true, weight: "9".repeat(400), reps: "9".repeat(400) }] }],
    [{ name: 5, customId: {}, sets: [{ type: "working", done: true, weight: {}, reps: [] }] }]]) {
    await log(OWNER, junk);
  }
  const junked = await week(ME);
  eq(Array.isArray(junked) && junked[0][0] === 11 && Number.isFinite(junked[0][1]), true, `group week: something that isn't a workout never breaks the group's read (${junked})`);
  await clear();

  // Anon's grant, which Supabase gives every new function, taken back.
  const fn = "public.get_group_week(uuid)";
  await db.exec(`grant execute on function ${fn} to anon`);
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0080"))!));
  eq((await db.query(
    `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
    { anon: false, authed: true }, "group week: the signed-in API's, never anon's (the migration run again)");
  noteAssistedCustoms("own", []);
  noteAssistedCustoms("carried", []);
  await as(null);
}

/**
 * Muting by kind and by person or group (0068). Group chats and programs in
 * groups have switches of their own, which a phone that has never sent them
 * (build 60 and before) is asked the old switch for, every phone still told
 * the old category's name; and someone mutes a person they know, or a group
 * they're in, through set_notification_mute() alone, after which nothing from
 * them is pushed to whoever muted them: their messages (one to one or in a
 * group), the programs and reviews they send or send back, the group's chat
 * and what's sent through it. Nobody reads another's mutes, or asks is_muted,
 * and mutes go with the account or group.
 */
async function notificationMutes(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const ME = "a1a1a1a1-0000-4000-8000-0000000000a1";       // gym user: does the muting
  const TRAINER = "a2a2a2a2-0000-4000-8000-0000000000a2";  // my trainer, connected; owns the group
  const PEER = "a3a3a3a3-0000-4000-8000-0000000000a3";     // gym user, in the group with me, not connected
  const STRANGER = "a4a4a4a4-0000-4000-8000-0000000000a4"; // trainer account I don't know
  const NOBODY = "a5a5a5a5-0000-4000-8000-0000000000a5";   // no such account
  for (const [id, type] of [[ME, "user"], [TRAINER, "pt"], [PEER, "user"], [STRANGER, "pt"]] as const) {
    await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);
    await db.query(`update public.profiles set account_type = $2, name = $3 where id = $1`, [id, type, `M ${id.slice(-2)}`]);
    await db.query(`insert into public.push_tokens (user_id, token) values ($1, $2)`, [id, `tok-${id}`]);
  }
  await db.query(`insert into public.connections (requester_id, addressee_id, status) values ($1, $2, 'accepted')`, [ME, TRAINER]);
  const groupOf = async (owner: string, name: string, members: string[]) => {
    const id = (await db.query<{ id: string }>(`insert into public.groups (owner_id, name) values ($1, $2) returning id`, [owner, name])).rows[0].id;
    for (const uid of [owner, ...members]) {
      await db.query(`insert into public.group_members (group_id, user_id, accepted_at) values ($1, $2, now())`, [id, uid]);
    }
    return id;
  };
  const gMine = await groupOf(TRAINER, "Mutes", [ME, PEER]);
  const gTheirs = await groupOf(STRANGER, "Not mine", []);

  /** As an API role: the rows, how many changed, or the error. */
  const run = async (role: "authenticated" | "anon", uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, changed: r.affectedRows ?? 0, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], changed: 0, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const mute = async (uid: string | null, person: string | null, group: string | null, muted = true) =>
    (await run("authenticated", uid, `select public.set_notification_mute($1, $2, $3)`, [person, group, muted])).error;
  const mineSeen = async (uid: string) =>
    (await run("authenticated", uid, `select muted_user, muted_group from public.notification_mutes order by muted_user nulls last`)).rows;
  /** Who a push went to since the last call, by account, and what each said it was. */
  const pushed = async () => {
    const rows = (await db.query<{ to: string; category: string }>(
      `select e->>'to' as to, e->'data'->>'category' as category from public._pushes p, jsonb_array_elements(p.body) e`)).rows;
    await db.query(`delete from public._pushes`);
    return rows.map(r => ({ to: r.to.replace(/^tok-/, ""), category: r.category }));
  };
  const pushedTo = async () => new Set((await pushed()).map(p => p.to));
  const message = (from: string, to: string) =>
    db.query(`insert into public.messages (sender_id, recipient_id, body) values ($1, $2, 'hi')`, [from, to]);
  const groupMessage = async (from: string, groupId: string) => {
    await as(from);
    await db.query(`insert into public.group_messages (group_id, sender_id, body) values ($1, $2, 'hi all')`, [groupId, from]);
  };
  let shareKey = 0;
  const share = async (from: string, to: string, groupId: string | null, kind: "share" | "review" = "share") =>
    (await db.query<{ id: string }>(
      `insert into public.shared_programs (sender_id, recipient_id, kind, sender_program_id, program_name, snapshot, sent_key, group_id)
       values ($1, $2, $3, 'p_mute', 'Block', '{"name":"Block"}'::jsonb, $4, $5) returning id`,
      [from, to, kind, `mute-${++shareKey}`, groupId])).rows[0].id;
  await pushed();

  // Who may mute whom.
  eq(await mute(ME, TRAINER, null), null, "mutes: I mute someone I'm connected with");
  eq(await mute(ME, PEER, null), null, "mutes: ...and someone in a group with me, connected or not");
  eq(await mute(ME, null, gMine), null, "mutes: ...and a group I'm in");
  eq(await mute(ME, TRAINER, null), null, "mutes: muting again is harmless");
  eq(/not someone you know/.test((await mute(ME, STRANGER, null)) ?? ""), true, "mutes: not someone I don't know");
  eq((await mute(ME, NOBODY, null)) === (await mute(ME, STRANGER, null)), true,
    "mutes: ...the same refusal for no account at all, so a call can't find out who has one");
  eq(/not a group you are in/.test((await mute(ME, null, gTheirs)) ?? ""), true, "mutes: not a group I'm not in");
  eq(/not yourself/.test((await mute(ME, ME, null)) ?? ""), true, "mutes: not myself");
  eq(/one person or one group/.test((await mute(ME, TRAINER, gMine)) ?? ""), true, "mutes: one person or one group at a time");
  eq(/not authenticated/.test((await mute(null, TRAINER, null)) ?? ""), true, "mutes: nobody signed out");
  eq(/permission denied/.test((await run("anon", null, `select public.set_notification_mute($1, null, true)`, [TRAINER])).error ?? ""), true,
    "mutes: ...nor the signed-out role at all");
  const fn = "public.set_notification_mute(uuid, uuid, boolean)";
  await db.exec(`grant execute on function ${fn} to anon`);
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0068"))!));
  eq((await db.query<{ anon: boolean; authed: boolean }>(
    `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
    { anon: false, authed: true }, "mutes: given Supabase's grant to anon, the migration (run again) takes it back");

  // Only mine, and only through the function.
  eq(await mineSeen(ME), [{ muted_user: TRAINER, muted_group: null }, { muted_user: PEER, muted_group: null }, { muted_user: null, muted_group: gMine }],
    "mutes: I see who and what I've muted, once each");
  eq([(await mineSeen(TRAINER)).length, (await mineSeen(PEER)).length], [0, 0], "mutes: nobody else sees them, the people muted included");
  eq(/row-level security/.test((await run("authenticated", PEER,
    `insert into public.notification_mutes (user_id, muted_user) values (auth.uid(), $1)`, [ME])).error ?? ""), true,
    "mutes: nobody writes one past the function");
  eq((await run("authenticated", TRAINER, `delete from public.notification_mutes`)).changed, 0, "mutes: nor takes someone's away");
  eq((await run("authenticated", ME, `update public.notification_mutes set muted_user = $1`, [STRANGER])).changed, 0, "mutes: nor changes one");
  for (const role of ["anon", "authenticated"] as const) {
    eq(/permission denied/.test((await run(role, ME, `select public.is_muted($1, $2, null)`, [ME, TRAINER])).error ?? ""), true,
      `mutes: as ${role}, nobody asks whether someone has muted someone`);
  }

  // Nothing from a muted person or group reaches me; everyone else's goes on.
  await message(TRAINER, ME);
  eq([...await pushedTo()], [], "mutes: a muted person's message doesn't notify me");
  await message(ME, TRAINER);
  eq([...await pushedTo()], [TRAINER], "mutes: one way: mine still notifies them");
  await groupMessage(PEER, gMine);
  eq([...await pushedTo()], [TRAINER], "mutes: a muted person's group message notifies everyone but me");
  await share(TRAINER, ME, null);
  await share(TRAINER, ME, gMine);
  await share(TRAINER, PEER, gMine);
  eq([...await pushedTo()], [PEER], "mutes: nor a program they send me, straight or through a group");
  await mute(ME, TRAINER, null, false);
  await message(TRAINER, ME);
  eq([...await pushedTo()], [ME], "mutes: unmuted, their messages notify me again");
  await groupMessage(TRAINER, gMine);
  eq([...await pushedTo()], [PEER], "mutes: a muted group's chat doesn't notify me, whoever writes");
  await share(TRAINER, ME, gMine);
  eq([...await pushedTo()], [], "mutes: ...nor a program sent through it");
  await share(TRAINER, ME, null);
  eq([...await pushedTo()], [ME], "mutes: ...but the same trainer's program sent straight to me does");
  const review = await share(ME, TRAINER, null, "review");
  await pushed();
  await mute(ME, TRAINER, null);
  await as(TRAINER);
  await db.query(`select public.return_shared_review($1, $2)`, [review, "Looks good"]);
  eq([...await pushedTo()], [], "mutes: a review a muted trainer sends back doesn't notify me");
  await mute(ME, TRAINER, null, false);
  await mute(ME, null, gMine, false);
  await mute(ME, PEER, null, false);

  // The new switches, and a phone from before them.
  const tokenSays = (categories: Record<string, boolean>) =>
    db.query(`update public.push_tokens set categories = $2::jsonb where user_id = $1`, [ME, JSON.stringify(categories)]);
  await tokenSays({ coachMessages: true, groupMessages: false, programShared: true, groupPrograms: true });
  await groupMessage(PEER, gMine);
  await message(TRAINER, ME);
  eq((await pushed()).filter(p => p.to === ME).length, 1, "switches: group chats off, one to one messages still notify");
  await tokenSays({ coachMessages: true, groupMessages: true, programShared: true, groupPrograms: false });
  await share(TRAINER, ME, gMine);
  await share(TRAINER, ME, null);
  eq((await pushed()).filter(p => p.to === ME).length, 1, "switches: programs in groups off, programs sent straight still notify");
  await tokenSays({ coachMessages: false, programShared: false });
  await groupMessage(PEER, gMine);
  await share(TRAINER, ME, gMine);
  eq((await pushed()).some(p => p.to === ME), false, "switches: a phone from before them (no new switches) keeps group chats and programs under its old ones");
  await tokenSays({ coachMessages: true, programShared: true });
  await groupMessage(PEER, gMine);
  await share(TRAINER, ME, gMine);
  eq((await pushed()).filter(p => p.to === ME).map(p => p.category), ["coachMessages", "programShared"],
    "switches: ...and gets them as before, each called by the old name it knows");
  await tokenSays({});
  await groupMessage(PEER, gMine);
  eq((await pushed()).filter(p => p.to === ME).length, 1, "switches: a phone that's said nothing gets them");

  // Mutes go with the account muted, and with the group.
  await mute(ME, PEER, null);
  await mute(ME, null, gMine);
  await db.query(`delete from public.groups where id = $1`, [gMine]);
  await db.query(`delete from auth.users where id = $1`, [PEER]);
  eq(await mineSeen(ME), [], "mutes: a deleted account's and a deleted group's mutes go with them");
  await as(null);
}

/**
 * Reports from the app (0065): an account sends its own error reports, bug
 * reports and feature requests through send_app_report(), and nobody signed
 * out does; nobody reads or writes the table through the API, the sender
 * included; the text is capped; each account gets 10 bug reports and feature
 * requests a day (refused past it, with report_limit) and 20 error reports
 * (dropped without a word past it); and they go with the account.
 */
async function appReports(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const ME = "91919191-0000-4000-8000-000000000091";
  const YOU = "90909090-0000-4000-8000-000000000090";
  for (const id of [ME, YOU]) await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);

  /** As an API role: the rows, how many changed, or the error. */
  const run = async (role: "authenticated" | "anon", uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, changed: r.affectedRows ?? 0, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], changed: 0, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const send = (uid: string | null, kind: string, message: string, detail: string | null = null, screen: string | null = null) =>
    run("authenticated", uid, `select public.send_app_report($1, $2, $3, $4, '2.13.7 (61)', 'ios 26.1') as kept`, [kind, message, detail, screen]);
  type Kept = { kind: string; message: string; detail: string | null; screen: string | null; app_version: string | null; device: string | null };
  const kept = async (uid: string) => (await db.query<Kept>(
    `select kind, message, detail, screen, app_version, device from public.app_reports where user_id = $1 order by id`, [uid])).rows;

  // Sent, and kept as the account that sent it.
  const bug = await send(ME, "bug", "  The timer froze  ", "Start a workout\nlock the phone", "report-bug");
  eq([bug.error, bug.rows[0]?.kept], [null, true], "reports: a bug report is sent");
  eq(await kept(ME), [{ kind: "bug", message: "The timer froze", detail: "Start a workout\nlock the phone", screen: "report-bug", app_version: "2.13.7 (61)", device: "ios 26.1" }],
    "reports: ...and kept as the account that sent it, trimmed");
  eq((await send(ME, "feature", "Dark mode for the timer")).error, null, "reports: a feature request is sent");
  eq((await send(ME, "crash", "TypeError: x is not a function", "source: screen", "(tabs)/workout")).rows[0]?.kept, true,
    "reports: an error report is sent");

  // Who may.
  eq(/permission denied/.test((await run("anon", null, `select public.send_app_report('bug', 'spam')`)).error ?? ""), true,
    "reports: nobody signed out sends one");
  eq(/not authenticated/.test((await send(null, "bug", "x")).error ?? ""), true, "reports: ...nor the API role with no account");
  // Supabase grants every new function to anon; the migration takes it back.
  const fn = "public.send_app_report(text, text, text, text, text, text)";
  await db.exec(`grant execute on function ${fn} to anon`);
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0065"))!));
  eq((await db.query<{ anon: boolean; authed: boolean }>(
    `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
    { anon: false, authed: true }, "reports: given Supabase's grant to anon, the migration (run again) takes it back");
  eq(/no such kind/.test((await send(ME, "praise", "x")).error ?? ""), true, "reports: only crash, bug or feature");
  eq(/nothing to send/.test((await send(ME, "bug", "   ")).error ?? ""), true, "reports: never an empty one");

  // Nobody reads or writes the table through the API, the sender included.
  eq((await run("authenticated", ME, `select * from public.app_reports`)).rows.length, 0, "reports: the sender doesn't read them back");
  eq(/row-level security/.test((await run("authenticated", ME,
    `insert into public.app_reports (user_id, kind, message) values (auth.uid(), 'bug', 'direct')`)).error ?? ""), true,
    "reports: nor writes one past the function");
  eq((await run("authenticated", ME, `update public.app_reports set message = 'changed'`)).changed, 0, "reports: nor changes one");
  eq((await run("authenticated", ME, `delete from public.app_reports`)).changed, 0, "reports: nor deletes one");

  // Capped.
  await send(YOU, "crash", "m".repeat(5000), "d".repeat(20000), "s".repeat(300));
  const [big] = await kept(YOU);
  eq([big.message.length, big.detail?.length, big.screen?.length], [4000, 16000, 200], "reports: the text is capped");

  // So many a day: 10 bug reports and feature requests together, 20 errors.
  for (let i = (await kept(ME)).filter(r => r.kind !== "crash").length; i < 10; i++) await send(ME, i % 2 ? "bug" : "feature", `note ${i}`);
  eq(/report_limit/.test((await send(ME, "bug", "the eleventh")).error ?? ""), true,
    "reports: the day's eleventh bug report or idea is refused, and says why");
  eq((await send(ME, "crash", "still told")).rows[0]?.kept, true, "reports: ...an error report still goes (counted apart)");
  for (let i = (await kept(ME)).filter(r => r.kind === "crash").length; i < 20; i++) await send(ME, "crash", `error ${i}`);
  const overflow = await send(ME, "crash", "the twenty-first");
  eq([overflow.error, overflow.rows[0]?.kept], [null, false], "reports: the day's twenty-first error report is dropped without an error");
  eq((await kept(ME)).filter(r => r.kind === "crash").length, 20, "reports: ...and isn't kept");
  eq((await send(YOU, "bug", "mine")).error, null, "reports: another account's day is its own");
  await db.query(`update public.app_reports set created_at = now() - interval '25 hours' where user_id = $1`, [ME]);
  eq((await send(ME, "bug", "a new day")).error, null, "reports: a day later, they go again");

  // They go with the account.
  await as(null);
  await db.query(`delete from auth.users where id = $1`, [ME]);
  eq((await kept(ME)).length, 0, "reports: deleting the account deletes its reports");
  eq((await kept(YOU)).length, 2, "reports: ...and nobody else's");
}

/**
 * The AI's limits (0060, 0061): only the Edge Function (service_role) starts
 * and finishes a call; nothing goes to the model until the account has agreed
 * to the AI; each account gets so many of each feature a day, so many calls a
 * minute, and calls costing up to its tier's daily and monthly caps; everyone
 * together stops at the daily budget; the kill switch and the block list stop
 * it outright; a failed call is taken back, a finished one can't be changed;
 * an account reads its own usage and what it has left (and why not), nobody
 * else's, and writes none of it. It goes with the account.
 */
async function aiLimits(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const ME = "95959595-0000-4000-8000-000000000095";
  const YOU = "94949494-0000-4000-8000-000000000094";
  const SPENDER = "93939393-0000-4000-8000-000000000093";
  const NEWBIE = "92929292-0000-4000-8000-000000000092";
  for (const id of [ME, YOU, SPENDER, NEWBIE]) await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);

  /** As a role (the app is `authenticated`, the Edge Function `service_role`): the rows, or the error. */
  const run = async (role: "authenticated" | "service_role", uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec(`set role ${role}`);
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, changed: r.affectedRows ?? 0, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], changed: 0, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const agree = (uid: string, version = 1) =>
    run("authenticated", uid, `select public.record_agreement('ai', $1, null)`, [version]).then(r => r.error);
  const begin = async (user: string, feature: string) => {
    const r = await run("service_role", null, `select public.ai_begin($1::uuid, $2) as id`, [user, feature]);
    return r.error ? { id: null, error: r.error } : { id: Number(r.rows[0]?.id), error: null };
  };
  const finishCall = (id: number, ok: boolean, cost = 0) =>
    run("service_role", null, `select public.ai_finish($1, $2, 'claude-sonnet-5-5', 100, 50, $3)`, [id, ok, cost]).then(r => r.error);
  /** Starts a call and finishes it costing `cost` (micro-USD); the refusal, or null. */
  const spend = async (user: string, feature: string, cost: number) => {
    const call = await begin(user, feature);
    if (call.error) return call.error;
    return finishCall(call.id!, true, cost);
  };
  const usageRows = async (uid: string) => (await db.query<{ feature: string; cost_micros: string; finished_at: string | null }>(
    `select feature, cost_micros::text as cost_micros, finished_at::text as finished_at from public.ai_usage where user_id = $1 order by id`, [uid])).rows;
  /** Moves this account's calls back in time, as if made `ago` earlier. */
  const age = (uid: string, ago: string) => db.query(`update public.ai_usage set started_at = started_at - $2::interval where user_id = $1`, [uid, ago]);
  type Left = { per_day: number; used: number; remaining: number; status: string | null };
  const remaining = async (uid: string | null) => {
    const r = await run("authenticated", uid, `select feature, per_day, used, remaining, status from public.ai_remaining()`);
    return { error: r.error, by: Object.fromEntries(r.rows.map(x => [x.feature as string, x])) as Record<string, Left> };
  };
  const statuses = async (uid: string) => Object.values((await remaining(uid)).by).map(x => x.status);
  const refusedWith = async (user: string, feature: string, code: string) => new RegExp(code).test((await begin(user, feature)).error ?? "");

  // Only the Edge Function starts or finishes a call.
  const appBegin = await run("authenticated", ME, `select public.ai_begin($1::uuid, 'chat')`, [ME]);
  eq(/permission denied/.test(appBegin.error ?? ""), true, "ai: the app can't start a call itself (no free calls, no spending someone else's)");
  const appFinish = await run("authenticated", ME, `select public.ai_finish(1, true, 'x', 1, 1, 999999999)`);
  eq(/permission denied/.test(appFinish.error ?? ""), true, "ai: ...nor finish one (no made-up cost setting off everyone's budget)");
  const appTier = await run("authenticated", ME, `select public.ai_tier_of($1::uuid)`, [ME]);
  eq(/permission denied/.test(appTier.error ?? ""), true, "ai: ...nor ask anyone's tier");

  // Nothing goes to the model before the account agrees (0061).
  eq(await refusedWith(NEWBIE, "chat", "ai_consent"), true, "ai: an account that hasn't agreed to the AI is refused");
  eq(await statuses(NEWBIE), ["ai_consent", "ai_consent", "ai_consent", "ai_consent"], "ai: ...and the app is told why, for every feature");
  eq(await agree(NEWBIE), null, "ai: it agrees (record_agreement, document 'ai')...");
  eq((await begin(NEWBIE, "chat")).error, null, "ai: ...and is let through");
  await db.query(`update public.ai_settings set consent_version = 2`);
  eq(await refusedWith(NEWBIE, "chat", "ai_consent"), true, "ai: a new version of the agreement is asked for again");
  eq(await agree(NEWBIE, 2), null, "ai: ...agreed to...");
  eq((await begin(NEWBIE, "chat")).error, null, "ai: ...and let through");
  await db.query(`update public.ai_settings set consent_version = 1`);
  for (const id of [ME, YOU, SPENDER]) eq(await agree(id), null, "ai: the other accounts agree");

  // A call is counted when it starts, and finishing records what it used.
  const first = await begin(ME, "chat");
  eq([first.error, Number.isFinite(first.id)], [null, true], "ai: the function starts a call for an account");
  eq(await finishCall(first.id!, true, 1234), null, "ai: ...and finishes it with what it used");
  eq((await usageRows(ME)).map(r => [r.feature, r.cost_micros, r.finished_at !== null]), [["chat", "1234", true]], "ai: ...kept with the feature, cost and finish");
  eq(await finishCall(first.id!, true, 0), null, "ai: finishing it again...");
  eq((await usageRows(ME))[0]?.cost_micros, "1234", "ai: ...changes nothing");
  eq(await finishCall(first.id!, false), null, "ai: nor can a finished call be taken back...");
  eq((await usageRows(ME)).length, 1, "ai: ...it still counts");

  // A failed call is taken back.
  const failed = await begin(ME, "chat");
  eq(await finishCall(failed.id!, false), null, "ai: a call that failed on our side...");
  eq((await usageRows(ME)).length, 1, "ai: ...isn't counted");

  // Calls per feature per day (free: 3 programs).
  for (let i = 0; i < 3; i++) eq((await begin(ME, "program")).error, null, `ai: program ${i + 1} of 3 today`);
  eq(await refusedWith(ME, "program", "ai_daily_limit"), true, "ai: a 4th program in 24 hours is refused");
  eq((await begin(ME, "chat")).error, null, "ai: ...while chat, a feature of its own, still goes");
  const left = await remaining(ME);
  eq([left.error, left.by.program?.remaining, left.by.program?.used, left.by.program?.status], [null, 0, 3, "ai_daily_limit"],
    "ai: the app reads what's left of each feature, and why there's none");
  eq([left.by.chat?.remaining, left.by.chat?.per_day, left.by.chat?.status], [28, 30, null], "ai: ...and what's left of the others");
  eq(Object.keys(left.by).sort(), ["chat", "insight", "interview", "program"], "ai: ...for every feature");

  // Questions a minute (10, 0062): chat, interview and insight together; a
  // program build neither counts nor waits on them. ME has asked 2 questions
  // this minute (its 3 programs don't count).
  for (let i = 3; i <= 10; i++) eq((await begin(ME, i % 2 ? "chat" : "insight")).error, null, `ai: question ${i} in a minute goes`);
  eq(await refusedWith(ME, "interview", "ai_rate_limit"), true, "ai: an 11th question in the same minute is refused, whatever the feature");
  await age(ME, "2 minutes");
  eq((await begin(ME, "chat")).error, null, "ai: ...and a minute on it goes");
  eq(await refusedWith(ME, "program", "ai_daily_limit"), true, "ai: the day's programs are still used up a few minutes on");
  await age(ME, "24 hours");
  eq((await begin(ME, "program")).error, null, "ai: ...and come back 24 hours after (a rolling day, nobody's midnight)");
  eq((await remaining(ME)).by.program?.remaining, 2, "ai: ...as the app is told");

  // Another account has its own limits.
  eq((await begin(YOU, "program")).error, null, "ai: another account's limits are its own");
  // The Program Builder answered fast, then Build my program at once (user
  // report, 2026-11-14: the build was turned away as too many questions).
  for (let i = 0; i < 10; i++) eq((await begin(YOU, "interview")).error, null, `ai: interview answer ${i + 1} in a minute`);
  eq(await refusedWith(YOU, "interview", "ai_rate_limit"), true, "ai: answering faster still meets the minute's limit...");
  eq((await begin(YOU, "program")).error, null, "ai: ...but building the program it led to goes straight away");
  const pace = (await db.query<{ n: number }>(`select per_minute as n from public.ai_settings`)).rows[0]?.n;
  eq(pace, 10, "ai: 10 questions a minute (0062)");
  await age(YOU, "2 minutes");

  // What one account's calls may cost (free: $1 a day, $4 in 30 days; 0061).
  await age(ME, "31 days");
  eq(await spend(ME, "chat", 999_999), null, "ai: calls costing just under a dollar today...");
  eq((await begin(ME, "chat")).error, null, "ai: ...leave the account able to ask");
  await age(ME, "2 minutes");
  eq(await spend(ME, "chat", 1), null, "ai: one more cent's worth reaches the dollar...");
  eq(await refusedWith(ME, "chat", "ai_daily_limit"), true, "ai: ...and the account is refused for the day, though it has questions left");
  eq(await statuses(ME), ["ai_daily_limit", "ai_daily_limit", "ai_daily_limit", "ai_daily_limit"], "ai: ...every feature, as the app is told");
  eq((await begin(YOU, "chat")).error, null, "ai: ...nobody else is");
  for (let day = 2; day <= 4; day++) {
    await age(ME, "25 hours");
    eq(await spend(ME, "chat", 1_000_000), null, `ai: a dollar's worth on day ${day} goes (a new day)`);
  }
  await age(ME, "25 hours");
  eq(await refusedWith(ME, "chat", "ai_monthly_limit"), true, "ai: four dollars in 30 days, and the account is refused for the month");
  eq((await remaining(ME)).by.chat?.status, "ai_monthly_limit", "ai: ...as the app is told");
  await age(ME, "30 days");
  eq((await begin(ME, "chat")).error, null, "ai: ...until those calls are 30 days old");
  const tierCaps = (await db.query<{ daily: string; monthly: string }>(
    `select daily_cost_micros::text as daily, monthly_cost_micros::text as monthly from public.ai_tiers where tier = 'free'`)).rows[0];
  await db.query(`delete from public.ai_tiers where tier = 'free'`);
  await age(ME, "2 minutes");
  eq(await refusedWith(ME, "chat", "ai_daily_limit"), true, "ai: a tier with no caps gets nothing (fails closed, never unlimited)");
  await db.query(`insert into public.ai_tiers (tier, daily_cost_micros, monthly_cost_micros) values ('free', $1, $2)`, [tierCaps?.daily, tierCaps?.monthly]);

  // Everyone together stops at the budget ($3 a day while it's tested; 0061).
  const budget = (await db.query<{ b: string }>(`select daily_budget_micros::text as b from public.ai_settings`)).rows[0]?.b;
  eq(budget, "3000000", "ai: everyone's daily budget is $3 while it's tested");
  eq(await spend(SPENDER, "chat", 3_000_000), null, "ai: one account spends the day's budget...");
  eq(await refusedWith(ME, "chat", "ai_budget"), true, "ai: ...which stops everyone, not only who spent it");
  eq((await remaining(ME)).by.chat?.status, "ai_budget", "ai: ...as the app is told");
  await age(SPENDER, "25 hours");
  eq((await begin(ME, "chat")).error, null, "ai: ...until it's 24 hours old");

  // The block list and the kill switch.
  await db.query(`insert into public.ai_blocked_users (user_id, reason) values ($1, 'test')`, [ME]);
  eq(await refusedWith(ME, "chat", "ai_blocked"), true, "ai: a blocked account is refused");
  eq((await remaining(ME)).by.chat?.status, "ai_blocked", "ai: ...and the app is told it's off for them");
  eq((await begin(YOU, "chat")).error, null, "ai: ...nobody else is");
  await db.query(`delete from public.ai_blocked_users where user_id = $1`, [ME]);
  await db.query(`update public.ai_settings set enabled = false`);
  eq(await refusedWith(YOU, "chat", "ai_disabled"), true, "ai: the kill switch stops everyone");
  eq((await remaining(YOU)).by.chat?.status, "ai_disabled", "ai: ...and the app is told");
  await db.query(`update public.ai_settings set enabled = true`);
  eq((await begin(YOU, "chat")).error, null, "ai: ...until it's back on");
  eq(/no such feature/.test((await begin(ME, "essay")).error ?? ""), true, "ai: only the app's features");

  // Through the API: own usage only, and no writes.
  const mine = await run("authenticated", ME, `select feature from public.ai_usage`);
  eq([mine.error, mine.rows.length > 0, mine.rows.length === (await usageRows(ME)).length], [null, true, true], "ai: an account reads its own usage");
  const yours = await run("authenticated", YOU, `select 1 from public.ai_usage where user_id = $1`, [ME]);
  eq(yours.rows.length, 0, "ai: ...and nobody else's");
  const forged = await run("authenticated", ME, `insert into public.ai_usage (user_id, feature) values ($1, 'chat')`, [YOU]);
  eq(/row-level security/.test(forged.error ?? ""), true, "ai: nobody writes usage straight in");
  const wiped = await run("authenticated", ME, `delete from public.ai_usage where user_id = $1`, [ME]);
  eq([wiped.error, wiped.changed], [null, 0], "ai: ...nor deletes their own to get their day back");
  const raised = await run("authenticated", ME, `update public.ai_limits set per_day = 9999`);
  eq([raised.error, raised.changed], [null, 0], "ai: ...nor raises their limits");
  const richer = await run("authenticated", ME, `update public.ai_tiers set monthly_cost_micros = 999999999`);
  eq([richer.error, richer.changed], [null, 0], "ai: ...nor their caps");
  const unread = await run("authenticated", ME, `select 1 from public.ai_tiers`);
  eq(unread.rows.length, 0, "ai: ...nor reads them");
  const switched = await run("authenticated", ME, `update public.ai_settings set daily_budget_micros = 0`);
  eq([switched.error, switched.changed], [null, 0], "ai: ...nor touches the settings");
  const unblocked = await run("authenticated", ME, `select 1 from public.ai_blocked_users`);
  eq(unblocked.rows.length, 0, "ai: ...nor reads the block list");
  eq(/not authenticated/.test((await remaining(null)).error ?? ""), true, "ai: what's left is never asked signed out");

  await as(null);
  await db.query(`delete from auth.users where id = $1`, [ME]);
  eq((await usageRows(ME)).length, 0, "ai: usage goes with the account");
  eq((await usageRows(YOU)).length > 0, true, "ai: ...and only that account's");
}

/**
 * Who agreed to what (0059): an account records its own agreement to the
 * Terms or the community guidelines through record_agreement, which keeps the
 * first and the server's own time; a phone can't record one in the future, one
 * for nothing, or one signed out; and through the API nobody writes, changes or
 * takes back a record, or reads anyone else's. It goes with the account.
 */
async function agreementRecords(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const ME = "97979797-0000-4000-8000-000000000097";
  const YOU = "96969696-0000-4000-8000-000000000096";
  for (const id of [ME, YOU]) await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);

  /** Through the API role, as the app is: the rows, how many changed, or the error. */
  const api = async (uid: string | null, sql: string, params: unknown[] = []) => {
    await as(uid);
    await db.exec("set role authenticated");
    try {
      const r = await db.query<Record<string, unknown>>(sql, params);
      return { rows: r.rows, changed: r.affectedRows ?? 0, error: null as string | null };
    } catch (e) {
      return { rows: [] as Record<string, unknown>[], changed: 0, error: (e as Error).message };
    } finally {
      await db.exec("reset role");
    }
  };
  const record = (uid: string | null, document: string, version: number, agreedAt: string | null) =>
    api(uid, `select public.record_agreement($1, $2, $3::timestamptz)`, [document, version, agreedAt]).then(r => r.error);
  type Kept = { document: string; version: number; agreed_at: string; recorded_at: string };
  const keptFor = async (uid: string) => (await db.query<Kept>(
    `select document, version, agreed_at::text as agreed_at, recorded_at::text as recorded_at
       from public.agreements where user_id = $1 order by document, version`, [uid])).rows;
  const iso = (t: string | undefined) => (t ? new Date(t).toISOString() : null);

  // In the past by any clock this runs on: a time ahead of the server's is
  // clamped to it (checked below).
  const tapped = "2026-01-12T09:30:00.000Z";
  eq(await record(ME, "terms", 1, tapped), null, "agreements: an account records accepting the Terms, through the API");
  const [terms] = await keptFor(ME);
  eq([terms?.document, terms?.version, iso(terms?.agreed_at)], ["terms", 1, tapped],
    "agreements: which document, which version, and when the phone says they agreed");
  eq(typeof terms?.recorded_at === "string", true, "agreements: ...and when the server heard, by its own clock");
  eq(await record(ME, "terms", 1, "2026-02-20T09:30:00.000Z"), null, "agreements: agreeing again (another phone) is fine...");
  eq(iso((await keptFor(ME))[0]?.agreed_at), tapped, "agreements: ...and the first is kept");
  eq(await record(ME, "community", 1, "2999-01-01T00:00:00.000Z"), null, "agreements: a phone with its clock far ahead records...");
  const ahead = (await keptFor(ME)).find(r => r.document === "community");
  eq(iso(ahead?.agreed_at), iso(ahead?.recorded_at), "agreements: ...no later than the server heard it");
  eq(await record(ME, "community", 2, null), null, "agreements: a phone that sends no time...");
  const untimed = (await keptFor(ME)).find(r => r.document === "community" && r.version === 2);
  eq(iso(untimed?.agreed_at), iso(untimed?.recorded_at), "agreements: ...is recorded at the server's");
  eq(/no such document/.test((await record(ME, "privacy", 1, tapped)) ?? ""), true, "agreements: only the Terms, the guidelines and the AI");
  eq(await record(YOU, "ai", 1, tapped), null, "agreements: sharing training with the AI is recorded too (0060)");
  await db.query(`delete from public.agreements where user_id = $1`, [YOU]);
  eq(/no such version/.test((await record(ME, "terms", 0, tapped)) ?? ""), true, "agreements: only a real version");
  eq(/not authenticated/.test((await record(null, "terms", 1, tapped)) ?? ""), true, "agreements: never signed out");

  eq(await record(YOU, "community", 1, tapped), null, "agreements: another account records its own");
  eq((await keptFor(YOU)).map(r => r.document), ["community"], "agreements: ...as itself, whatever it sends (there's no one else to name)");
  eq((await keptFor(ME)).length, 3, "agreements: ...and mine are as they were");

  const mineRead = await api(ME, `select document from public.agreements where user_id = $1`, [ME]);
  eq([mineRead.error, mineRead.rows.length], [null, 3], "agreements: an account reads its own records");
  const yoursRead = await api(YOU, `select document from public.agreements where user_id = $1`, [ME]);
  eq(yoursRead.rows.length, 0, "agreements: ...and nobody else's");
  const write = await api(ME, `insert into public.agreements (user_id, document, version, agreed_at, recorded_at)
    values ($1, 'terms', 9, now(), '2020-01-01')`, [ME]);
  eq(/row-level security/.test(write.error ?? ""), true, "agreements: nobody writes one straight in (no backdating)");
  const change = await api(ME, `update public.agreements set agreed_at = '2020-01-01' where user_id = $1`, [ME]);
  eq([change.error, change.changed], [null, 0], "agreements: nor changes one");
  const takeBack = await api(ME, `delete from public.agreements where user_id = $1`, [ME]);
  eq([takeBack.error, takeBack.changed], [null, 0], "agreements: nor takes one back");
  eq((await keptFor(ME)).length, 3, "agreements: ...all still there");

  await as(null);
  await db.query(`delete from auth.users where id = $1`, [ME]);
  eq((await keptFor(ME)).length, 0, "agreements: they go with the account, as the Privacy Policy says");
  eq((await keptFor(YOU)).length, 1, "agreements: ...and only that account's");
}

/**
 * Backups from two phones on one account (0057): a backup moves the version on
 * and is refused when it's sent from an older one, an app from before it is
 * let through, the deletions travel, the whole backup reads back in one go with
 * its version, and what goes up comes back hashing the same, so the merge
 * (utils/syncMerge.ts) never takes a trip through the database for a change.
 */
async function twoPhones(db: PGlite, as: (uid: string | null) => Promise<unknown>) {
  const OWNER = "99999999-0000-4000-8000-000000000099";
  const OTHER = "98989898-0000-4000-8000-000000000098";
  for (const id of [OWNER, OTHER]) await db.query(`insert into auth.users (id, email) values ($1::uuid, $2)`, [id, `${id}@example.com`]);

  /** `saved` left out is a phone that sends none (an app from before 0066). */
  type Sent = { programs?: SavedProgram[]; workouts?: CompletedWorkout[]; journal?: JournalEntry[]; custom?: CustomExercise[]; saved?: SavedWorkout[] };
  /** A backup as lib/cloud.ts sends one; the new version, or the error. */
  const send = async (uid: string, s: Sent, opts: { base?: number | null; device?: string | null; deleted?: unknown[] | null; changedAt?: string | null } = {}) => {
    await as(uid);
    const p = toReplaceUserDataPayload(s.programs ?? [], s.workouts ?? [], s.journal ?? [], s.custom ?? [], uid, s.saved);
    try {
      const { rows } = await db.query<{ v: number }>(
        `select public.replace_user_data(p_programs => $1::jsonb, p_workouts => $2::jsonb, p_journal => $3::jsonb, p_custom => $4::jsonb,
           p_base_version => $5::bigint, p_device => $6, p_deleted => $7::jsonb, p_changed_at => $8::timestamptz, p_saved => $9::jsonb)::int as v`,
        [JSON.stringify(p.p_programs), JSON.stringify(p.p_workouts), JSON.stringify(p.p_journal), JSON.stringify(p.p_custom),
          opts.base === undefined ? null : opts.base, opts.device ?? null,
          opts.deleted === undefined || opts.deleted === null ? null : JSON.stringify(opts.deleted), opts.changedAt ?? null,
          p.p_saved === undefined ? null : JSON.stringify(p.p_saved)],
      );
      return rows[0].v;
    } catch (e) {
      return (e as Error).message;
    }
  };
  /** An app from before 0057: the four lists alone. */
  const sendOld = async (uid: string, s: Sent) => {
    await as(uid);
    const p = toReplaceUserDataPayload(s.programs ?? [], s.workouts ?? [], s.journal ?? [], s.custom ?? [], uid);
    await db.query(`select public.replace_user_data(p_programs => $1::jsonb, p_workouts => $2::jsonb, p_journal => $3::jsonb, p_custom => $4::jsonb)`,
      [JSON.stringify(p.p_programs), JSON.stringify(p.p_workouts), JSON.stringify(p.p_journal), JSON.stringify(p.p_custom)]);
  };
  /** The whole backup as lib/cloud.ts reads it (get_my_backup). */
  const readBack = async (uid: string) => {
    await as(uid);
    const j = (await db.query<{ j: MyBackupPayload }>(`select public.get_my_backup() as j`)).rows[0].j;
    const { programs, workouts } = snapshotFromRows(j.programs, j.workouts);
    return {
      ...j,
      snap: { programs, workouts, journal: journalFromRows(j.journal), custom: j.custom.map(customFromRow), saved: (j.saved ?? []).map(savedFromRow) },
    };
  };

  const empty = await readBack(OWNER);
  eq([empty.version, empty.device, empty.deleted, empty.snap.workouts.length], [0, null, [], 0],
    "two phones: an account that never backed up is at version 0, with nothing");

  const everything: Sent = {
    programs: [fullProgram, bareProgram],
    workouts: [fullWorkout, oldBlockWorkout, freeWorkout, legacyWorkout],
    journal: [fullEntry],
    custom: [fullCustom, recreated, stepless],
    saved: [fullSaved, bareSaved],
  };
  eq(await send(OWNER, everything, { base: 0, device: "phone-a", changedAt: "2026-11-07T08:00:00.000Z" }), 1,
    "two phones: the first backup, on top of version 0, makes version 1");
  const first = await readBack(OWNER);
  eq([first.version, first.device, Date.parse(first.changed_at ?? "")], [1, "phone-a", Date.parse("2026-11-07T08:00:00.000Z")],
    "two phones: the backup says which phone sent it and when its last change was");

  // What goes up comes back the same, item by item, as the merge hashes it:
  // otherwise every trip through the database would read as a change.
  const sentSnap = {
    programs: everything.programs!, workouts: everything.workouts!, journal: everything.journal!, custom: everything.custom!, saved: everything.saved!,
  };
  eq(sameBase(baseOf(first.snap), baseOf(sentSnap)), true, "two phones: a backup read back hashes as it was sent, every field filled in");
  for (const kind of ["programs", "workouts", "journal", "custom", "saved"] as const) {
    const sentBase = baseOf(sentSnap)[kind];
    const backBase = baseOf(first.snap)[kind];
    for (const key of Object.keys(sentBase)) {
      eq(backBase[key]?.h, sentBase[key].h, `two phones: ${kind} ${key} hashes the same after the trip`);
    }
  }
  eq(first.snap.programs.map(p => p.id), [fullProgram.id, bareProgram.id], "two phones: programs read back in the phone's order");
  eq(first.snap.custom.map(c => c.id ?? c.name), [fullCustom.id, recreated.id, stepless.name], "two phones: and custom exercises");
  eq(first.snap.workouts.map(w => w.id).sort(), everything.workouts!.map(w => w.id).sort(), "two phones: every session under its own id");

  // Saved workouts (0066): every field back as it went up, under its own id.
  const pushA = first.snap.saved.find(s => s.id === fullSaved.id);
  if (pushA) sameFields("saved workout with every field", pushA, fullSaved);
  else failures.push("✗ saved workouts: one didn't come back under its own id");
  const emptySaved = first.snap.saved.find(s => s.id === bareSaved.id);
  if (emptySaved) sameFields("saved workout with no exercises", emptySaved, bareSaved);
  else failures.push("✗ saved workouts: one with no exercises didn't come back");

  // A second backup from the same version is the other phone's, refused.
  eq(await send(OWNER, { ...everything, workouts: [freeWorkout] }, { base: 1, device: "phone-a" }), 2,
    "two phones: a backup on top of the latest goes through");
  const stale = await send(OWNER, { programs: [bareProgram] }, { base: 1, device: "phone-b" });
  eq(typeof stale === "string" && /stale backup/.test(stale), true, "two phones: one on top of an older version is refused");
  const after = await readBack(OWNER);
  eq([after.version, after.device, after.snap.workouts.map(w => w.id), after.snap.programs.length], [2, "phone-a", [freeWorkout.id], 2],
    "two phones: and changes nothing");

  // Deletions travel with a backup, and stay when one doesn't say.
  const tomb = [{ k: "workouts", id: "workout_9", key: "2026-09-01|0|Push", at: "2026-11-07T09:00:00.000Z" }];
  eq(await send(OWNER, { programs: [bareProgram] }, { base: 2, device: "phone-b", deleted: tomb }), 3, "two phones: a backup with its deletions");
  eq((await readBack(OWNER)).deleted, tomb, "two phones: the deletions are kept with the backup");
  eq(await send(OWNER, { programs: [bareProgram] }, { base: 3, device: "phone-b" }), 4, "two phones: one without any");
  eq((await readBack(OWNER)).deleted, tomb, "two phones: leaves the ones known");

  // An app from before 0057 can't merge: let through as it always was, the
  // version moved on so the new app notices, its deletions kept.
  await sendOld(OWNER, { workouts: [legacyWorkout] });
  const old = await readBack(OWNER);
  eq([old.version, old.device, old.deleted.length, old.snap.workouts.length], [5, null, 1, 1],
    "two phones: an older app's backup goes through, moves the version on, says no phone, keeps the deletions");

  // Only the account itself reads it, and nobody writes it but the backup.
  await db.exec(`grant usage on schema public to authenticated; grant select on all tables in schema public to authenticated;`);
  const readAs = async (uid: string) => {
    await as(uid);
    await db.exec("set role authenticated");
    try {
      return (await db.query<{ version: number }>(`select version::int as version from public.backup_state where user_id = $1`, [OWNER])).rows;
    } finally {
      await db.exec("reset role");
    }
  };
  eq((await readAs(OWNER)).map(r => r.version), [5], "two phones: the account reads its own backup's version");
  eq((await readAs(OTHER)).length, 0, "two phones: another account doesn't");
  await as(OWNER);
  await db.exec("set role authenticated");
  try {
    const { affectedRows } = await db.query(`update public.backup_state set version = 99 where user_id = $1`, [OWNER]);
    eq(affectedRows ?? 0, 0, "two phones: nobody moves the version but a backup");
  } catch {
    passed += 1;
  } finally {
    await db.exec("reset role");
  }

  // ── Saved workouts (0066) ──
  // Every backup since the first sent none of them (as an app from before
  // them, or from before 0057, sends none): they stay as they were.
  eq((await readBack(OWNER)).snap.saved.map(s => s.id), [fullSaved.id, bareSaved.id],
    "saved workouts: a backup that sends none of them (an app from before them) leaves them as they are");
  // The owner reads their own rows; nobody writes them but the backup.
  const savedRowsAs = async (uid: string) => {
    await as(uid);
    await db.exec("set role authenticated");
    try {
      return (await db.query<{ local_id: string }>(`select local_id from public.saved_workouts where user_id = $1`, [OWNER])).rows;
    } finally {
      await db.exec("reset role");
    }
  };
  eq((await savedRowsAs(OWNER)).length, 2, "saved workouts: the account reads its own");
  eq((await savedRowsAs(OTHER)).length, 0, "saved workouts: another account doesn't");
  await as(OWNER);
  await db.exec("set role authenticated");
  try {
    await db.query(`insert into public.saved_workouts (user_id, local_id, name) values ($1, 'sw_x', 'Sneaky')`, [OWNER]);
    failures.push("✗ saved workouts: a row written straight through the API got in");
  } catch {
    passed += 1;
  } finally {
    await db.exec("reset role");
  }
  // Signed out, neither backup function answers, Supabase's own grant to anon
  // included: the migration (run again over it) takes it back.
  const backupFns = ["public.get_my_backup()", "public.replace_user_data(jsonb, jsonb, jsonb, jsonb, bigint, text, jsonb, timestamptz, jsonb)"];
  for (const fn of backupFns) await db.exec(`grant execute on function ${fn} to anon`);
  await db.exec(readMigration(migrationFiles().find(f => f.startsWith("0066"))!));
  for (const fn of backupFns) {
    eq((await db.query<{ anon: boolean; authed: boolean }>(
      `select has_function_privilege('anon', '${fn}', 'execute') as anon, has_function_privilege('authenticated', '${fn}', 'execute') as authed`)).rows[0],
      { anon: false, authed: true }, `saved workouts: ${fn.split("(")[0]} is the signed-in phone's alone`);
  }
  eq((await readBack(OWNER)).snap.saved.length, 2, "saved workouts: the migration run again leaves them as they are");
  // A phone that sends them sends them all: an empty list empties them.
  const at = (await readBack(OWNER)).version;
  eq(await send(OWNER, { ...everything, saved: [] }, { base: at, device: "phone-a" }), at + 1, "saved workouts: a backup sending an empty list");
  eq((await readBack(OWNER)).snap.saved.length, 0, "saved workouts: ...empties them");
  eq(await send(OWNER, { ...everything, saved: [fullSaved] }, { base: at + 1, device: "phone-a" }), at + 2, "saved workouts: and one sending one");
  eq((await readBack(OWNER)).snap.saved.map(s => s.name), [fullSaved.name], "saved workouts: ...keeps that one");

  await as(null);
  await db.query(`delete from auth.users where id = $1`, [OWNER]);
  eq((await db.query(`select 1 from public.backup_state where user_id = $1`, [OWNER])).rows.length, 0,
    "two phones: the backup's state goes with the account");
  eq((await db.query(`select 1 from public.saved_workouts where user_id = $1`, [OWNER])).rows.length, 0,
    "saved workouts: they go with the account");
}

async function finish(db: PGlite) {
  await db.close();
  if (failures.length) {
    console.log(failures.join("\n"));
    console.log(`\n${passed} passed, ${failures.length} failed`);
    process.exitCode = 1;
    return;
  }
  console.log(`${passed} passed, 0 failed`);
}

main().catch(e => {
  console.error(e);
  process.exitCode = 1;
});
