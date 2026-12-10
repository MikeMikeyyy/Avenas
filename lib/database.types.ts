// Row shapes for the Phase 1 tables, hand-written to match
// supabase/migrations/0001_init.sql. If the schema changes, regenerate with
// `supabase gen types typescript --project-id <ref>` and reconcile.
//
// `*Insert` = the payload we send on create (id + created_at/updated_at are
// database-managed and omitted).

export type ProfileRow = {
  id: string;
  name: string | null;
  email: string | null;
  /** Where the user wants to be reached, when that differs from the login
   *  identifier — set by Apple "Hide My Email" accounts, whose auth email is an
   *  unreachable relay address (migration 0017). Null when unset. */
  contact_email: string | null;
  account_type: "user" | "pt";
  unit: "kg" | "lb";
  theme: string;
  avatar_url: string | null;
  connect_code: string | null;
  last_active_at: string | null;
  /** Whether connections may see last_active_at (migration 0009). When false,
   *  get_my_connections returns this account's last_active_at as NULL. */
  share_activity: boolean;
  /** Whether this account's wins (shared_wins cards) show in its groups'
   *  Group Activity (migration 0070). When false, get_group_activity returns
   *  none of them; a workout shared to a group by hand still shows (0079). */
  share_wins: boolean;
  flame_preference: string | null;
  streak: Record<string, unknown>;
  onboarding_complete: boolean;
  terms_accepted: number | null;
  created_at: string;
  updated_at: string;
};

// ── connections (account-to-account; migration 0006) ──────────────────────────
export type ConnectionRow = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted" | "declined";
  created_at: string;
  responded_at: string | null;
};

// Row shape returned by the get_my_connections() RPC — the counterpart's SAFE
// profile fields plus the relationship direction (see 0006).
export type ConnectionWithProfile = {
  connection_id: string;
  other_id: string;
  name: string | null;
  avatar_url: string | null;
  account_type: "user" | "pt";
  last_active_at: string | null;
  status: "pending" | "accepted" | "declined";
  direction: "accepted" | "incoming" | "outgoing";
};

// ── chat (account-to-account messages; migration 0011) ────────────────────────
export type MessageRow = {
  id: string;
  sender_id: string;
  recipient_id: string;
  /** Empty once deleted (migration 0031). */
  body: string;
  created_at: string;
  /** The sender deleted it (migration 0031, via delete_message). Null = live.
   *  Optional because a row from before 0031 is applied has no such column. */
  deleted_at?: string | null;
  /** Who reacted with what, user id → emoji (0072, via react_to_message).
   *  Optional until 0072 is applied. */
  reactions?: Record<string, string> | null;
  /** The message this one answers, in the same conversation (0072). */
  reply_to?: string | null;
  /** What it carries beside its words (0073): a program sent with it. Read
   *  through utils/chatPrograms.ts attachmentOf, never trusted as typed. */
  attachment?: unknown;
};

/** One of an account's hidden messages (0072): reported or hidden for good
 *  ("hidden"), deleted for them with Undo ("deleted"), or deleted and then
 *  undone, shown again ("undone"; 0078). */
export type HiddenMessageRow = {
  user_id: string;
  message_id: string;
  hidden_at: string;
  kind: "hidden" | "deleted" | "undone";
};

/** Per-peer "last read" stamp for the caller — drives the unread badges. */
export type ChatReadRow = {
  user_id: string;
  peer_id: string;
  last_read_at: string;
};

// ── groups + group chat (migration 0016) ──────────────────────────────────────
export type GroupRow = {
  id: string;
  owner_id: string;
  name: string;
  /** Public URL of the group photo (migration 0030). Null = no photo; screens
   *  fall back to the people icon. Owner-writable, like the name. */
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
};

export type GroupMemberRow = {
  group_id: string;
  user_id: string;
  added_at: string;
  /** Owner-only writable (migration 0022). The OWNER is not represented here —
   *  they're groups.owner_id. */
  role: "member" | "trainer";
  /** When the invitee accepted (migration 0027). Null means invited but not yet
   *  in the group: is_group_member() returns false for them, so they're out of
   *  the thread, the roster and the read stamps until they answer. */
  accepted_at: string | null;
};

export type GroupMessageRow = {
  id: string;
  group_id: string;
  sender_id: string;
  /** Empty once deleted (migration 0031). */
  body: string;
  created_at: string;
  /** The sender deleted it (migration 0031, via delete_group_message). */
  deleted_at?: string | null;
  /** Who reacted with what (0072, via react_to_group_message). */
  reactions?: Record<string, string> | null;
  /** The message this one answers, in the same group (0072). */
  reply_to?: string | null;
  /** What it carries beside its words (0073). See MessageRow.attachment. */
  attachment?: unknown;
};

/** Per-group "last read" stamp for the caller — drives the group unread badge. */
export type GroupReadRow = {
  user_id: string;
  group_id: string;
  last_read_at: string;
};

/** Row shape returned by get_group_members() — SAFE display fields only. Group
 *  members are generally not connected to each other, so this RPC is the only
 *  way they can resolve one another's name + photo. */
export type GroupMemberWithProfile = {
  user_id: string;
  name: string | null;
  avatar_url: string | null;
  is_owner: boolean;
  role: "member" | "trainer";
  /** False while an invite is outstanding (migration 0027). Pending members are
   *  still listed: the owner needs to see who hasn't answered, and a group
   *  program send reads this roster — it goes to everyone invited. */
  accepted: boolean;
  /** Their account type (migration 0063): who may ask them to connect from
   *  the group, and whether they can be made one of its trainers. Absent from
   *  a database without 0063. */
  account_type?: "user" | "pt";
  /** Where the caller stands with them (0063). 'requested' includes a request
   *  of the caller's they declined, which reads the same to the caller. Null
   *  for nothing, and for the caller. Absent from a database without 0063. */
  connection?: "connected" | "requested" | "incoming" | null;
  /** Who sent their invite, while it's unanswered (migration 0071): the
   *  owner's for one of theirs. Null once they've joined. Absent from a
   *  database without 0071. */
  invited_by?: string | null;
};

/** Row shape returned by get_my_group_invites() — the ONLY thing a pending
 *  invitee can read about a group they haven't joined, and exactly what the
 *  invite card renders (migration 0027). */
export type GroupInviteRow = {
  group_id: string;
  name: string;
  /** The group's photo (migration 0030) — the invite card shows the group, so
   *  it travels with the rest of what an invitee may know about it. */
  avatar_url: string | null;
  owner_id: string;
  owner_name: string | null;
  owner_avatar: string | null;
  /** Accepted members only, so the card doesn't count other pending invitees. */
  member_count: number;
  invited_at: string;
  /** Who sent the invite (migration 0071): one of the group's trainers, or
   *  the owner. Absent from a database without 0071. */
  inviter_id?: string;
  inviter_name?: string | null;
  inviter_avatar?: string | null;
};

export type ProgramRow = {
  /** Minted afresh by every backup: never the program's id in the app. */
  id: string;
  user_id: string;
  /** The app's own id for the program (migration 0044): a restore reads it
   *  back as the program's id (mappers.snapshotFromRows). Null on a row from
   *  an app before it, which then keeps the row's id. */
  local_id: string | null;
  /** A received copy's origin, "<sender uid>|<sender program id>" (migration
   *  0044). See SavedProgram.shareOrigin. */
  share_origin: string | null;
  name: string;
  total_weeks: number;
  current_week: number;
  status: "active" | "completed" | "paused" | "created";
  start_date: string | null;      // YYYY-MM-DD
  completed_date: string | null;  // YYYY-MM-DD
  cycle_offset: number | null;
  /** Date an ACTIVE program was put on hold ("YYYY-MM-DD"), or null when
   *  running. Unrelated to status = 'paused', which means not active at all
   *  (migration 0019). */
  paused_at: string | null;
  /** Archived from My Programs on this date ("YYYY-MM-DD"), or null when it's
   *  in the list (migration 0037). See SavedProgram.archivedAt. */
  archived_at: string | null;
  training_days: number;
  cycle_days: number;
  cycle_pattern: string[];
  /** Stable per-slot ids, parallel to cycle_pattern (migration 0023). Empty for
   *  a program written before the column existed; the client's positional
   *  fallback covers those. See SavedProgram.dayIds. */
  day_ids: string[];
  /** Dates ("YYYY-MM-DD") marked as rest, overriding the cycle (migration
   *  0025). Empty for a program written before the column existed, which is
   *  also what "nothing skipped" looks like. See SavedProgram.skippedDates. */
  skipped_dates: string[];
  /** The subset of skipped_dates that also delays the cycle by a day from that
   *  date onward (migration 0025). See SavedProgram.pushedDates. */
  pushed_dates: string[];
  /** Rest days spent to bring the schedule forward a day — the mirror of
   *  pushed_dates, and how a push is paid back (migration 0029). Not a subset
   *  of skipped_dates: a pulled date still schedules something. Empty for a
   *  program written before the column existed, which is also what "nothing
   *  spent" looks like. See SavedProgram.pulledDates. */
  pulled_dates: string[];
  /** The holds this run came back from (migration 0043), oldest first; null
   *  for none, and on a row written before the column. See SavedProgram.holds. */
  holds: { from: string; to: string; shift: number; offsetShift: number }[] | null;
  /** The program's earlier runs (migration 0047), oldest first; null for none,
   *  and on a row written before the column. See SavedProgram.runs. */
  runs: unknown[] | null;
  /** The cycles this run ran with before its days were changed (migration
   *  0077), oldest first; null for none, and on a row written before the
   *  column. See SavedProgram.cycles. */
  cycles: unknown[] | null;
  workouts: Record<string, unknown>;  // WorkoutMap — Exercise[] per "idx:Name" key
  extra_workouts: string[];
  created_at: string;
  updated_at: string;
};

export type WorkoutRow = {
  /** Minted afresh by every backup: the session's id only on a row from an
   *  app before 0057 (no local_id). */
  id: string;
  user_id: string;
  /** The app's own id for the session (migration 0057), read back as its id
   *  (mappers.workoutFromRow), so two phones know a session by one id. Null on
   *  a row from an app before it. */
  local_id: string | null;
  program_id: string | null;      // program uuid, or null for a free workout
  /** With program_id null: true for a LEGACY record (programId absent, the
   *  program is inferred from day name + dates), false for a free workout
   *  (programId ""). The cloud stored those identically before migration 0033.
   *  See CompletedWorkout.programId. */
  program_unknown: boolean;
  date: string;                   // YYYY-MM-DD
  completed_at: string;           // ISO timestamp
  workout_name: string;
  /** Which cycle slot of program_id this session was performed on (migration
   *  0023). Null for a free workout and for records logged before the column
   *  existed. See CompletedWorkout.dayId. */
  day_id: string | null;
  duration_seconds: number;
  exercises: unknown[];           // CompletedExercise[]
  session_notes: string | null;
  /** The program day as the session was set up from it (migration 0046), or
   *  null. See CompletedWorkout.plan. */
  plan: unknown[] | null;         // PlannedExercise[]
  /** The name of the deleted program this session was logged under
   *  (migration 0052), or null. See CompletedWorkout.programName. */
  program_name: string | null;
  /** The saved workout a custom workout was begun from or saved as
   *  (migration 0067), or null. See CompletedWorkout.savedId. */
  saved_id: string | null;
  created_at: string;
  updated_at: string;
};

export type JournalRow = {
  id: string;
  user_id: string;
  /** The entry's own id (migration 0057), as WorkoutRow.local_id. */
  local_id: string | null;
  title: string;
  body: string;
  created_at: string;             // ISO timestamp
  updated_at: string;
};

export type CustomExerciseRow = {
  id: string;
  user_id: string;
  /** The exercise's own id (migration 0048), which program days and sessions
   *  record as customId. Null for one made before ids, known by its name. */
  local_id: string | null;
  name: string;
  muscles: string[];
  image_uri: string | null;
  video_uri: string | null;
  description: string | null;
  steps: string[] | null;
  muted: boolean;
  /** Its weight is help, not load (migration 0058): CustomExercise.assisted.
   *  Absent from a server before 0058, which the mapper reads as not assisted. */
  assisted: boolean;
  /** What it's loaded with plates on (migration 0069): CustomExercise.plates,
   *  null for not loaded with plates. Absent from a server before 0069. */
  plates?: string | null;
  /** "YYYY-MM-DD" it was deleted (migration 0048): kept, hidden, for the
   *  sessions logged with it. Null while it's live. See CustomExercise.deletedAt. */
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

/** A saved workout (migration 0066; SavedWorkout in constants/programs.ts). */
export type SavedWorkoutRow = {
  id: string;
  user_id: string;
  /** Its own id (SavedWorkout.id), which the merge knows it by. */
  local_id: string;
  name: string;
  /** Exercise[]: a program day's exercises, set rows with no numbers. */
  exercises: unknown[];
  created_at: string;
  updated_at: string;
};

// ── shared programs (cross-account sharing; migration 0013) ───────────────────
export type SharedProgramRow = {
  id: string;
  sender_id: string;
  recipient_id: string;
  kind: "share" | "review";
  /** The sender's local @avenas/programs id — round-trips so batch grouping
   *  (programId|sentAtISO) and review apply-in-place keep working. */
  sender_program_id: string;
  program_name: string;
  snapshot: Record<string, unknown>;          // SavedProgram (canonical kg)
  sent_key: string;                           // sender's client-side sentAtISO
  /** Group this share was sent to, or null for a direct send (migration 0026).
   *  A group send writes one row per member; this is what ties them together.
   *  Nulled rather than cascaded when a group is deleted — the shares stay
   *  valid, they just stop being attributed. See SharedProgram.groupId. */
  group_id: string | null;
  sent_at: string;
  last_edited_at: string | null;
  accepted_at: string | null;
  deleted_by_recipient_at: string | null;
  returned_at: string | null;
  /** The trainer's comments on the version sent back, or null. Written only by
   *  the return_shared_review RPC, with that version (migration 0054). */
  trainer_comments: string | null;
  /** What the client was SENT BACK: the copy they view and accept. Written only
   *  by the return_shared_review RPC (migration 0034). Rows reviewed before 0034
   *  and not yet sent back hold the trainer's working copy here instead. */
  returned_snapshot: Record<string, unknown> | null;
  /** A review's working copy: the trainer's builder edits not yet sent back
   *  (migration 0034). Null once sent, and absent from the row until 0034 is
   *  applied. */
  draft_snapshot?: Record<string, unknown> | null;
  /** A group coach marked this review dealt with (migration 0028). Null = still
   *  in the group's queue. Only meaningful with a group_id; written through the
   *  set_group_review_completed RPC, never as a column patch, so the sender
   *  can't close their own review. */
  completed_at: string | null;
  /** Taken off the list of whoever the row is work for (migration 0037): a
   *  share by its sender or a group trainer, which hides it from its
   *  recipients too; a review by its trainer(s), which the person who asked
   *  never sees. Written only through the set_share_archived RPC, and absent
   *  from the row until 0037 is applied. */
  archived_at?: string | null;
  /** A review's trainer's message to the person who asked, left as they
   *  removed it without sending it back (migration 0053). Written only through
   *  the set_review_removal_note RPC, and absent from the row until 0053 is
   *  applied. */
  removal_note?: string | null;
};

// ── push tokens (server-sent notifications; migration 0012) ───────────────────
// Written only through the register_push_token RPC (see lib/push.ts); the row
// shape here is for reads/deletes.
export type PushTokenRow = {
  user_id: string;
  token: string;
  platform: string;
  /** Effective push-category switches, e.g. { coachMessages: boolean }. A
   *  missing key counts as enabled server-side. */
  categories: Record<string, boolean>;
  updated_at: string;
};

// ── notification mutes (migration 0068) ──────────────────────────────────────
// A person or a group someone has muted: the push triggers skip them. Read
// (one's own rows only) for the muted bells; written only through the
// set_notification_mute RPC (lib/notificationMutes.ts).
export type NotificationMuteRow = {
  id: string;
  /** Who muted. */
  user_id: string;
  /** One of these two is set. */
  muted_user: string | null;
  muted_group: string | null;
  created_at: string;
};

// ── backup state (one row per account; migration 0057) ───────────────────────
// Written only by replace_user_data; read through get_my_backup, or on its own
// for the quick "has another phone backed up?" check (lib/cloud.ts).
export type BackupStateRow = {
  user_id: string;
  /** Moved on by one by every backup. A phone sends the one it last saw, and
   *  the backup is refused when another has landed since. */
  version: number;
  /** The install that sent the last backup (utils/syncLocal.ts deviceId), or
   *  null when it came from an app before 0057. */
  device: string | null;
  /** When that phone's last change was made (ISO), which decides a change made
   *  on both phones. */
  changed_at: string | null;
  backed_up_at: string;
  /** Every deletion known, so one made on a phone reaches the other. */
  deleted: unknown[];
};

/** What get_my_backup returns: the whole backup, with the version it's at. */
export type MyBackupPayload = {
  version: number;
  device: string | null;
  changed_at: string | null;
  backed_up_at: string | null;
  deleted: unknown[];
  programs: ProgramRow[];
  workouts: WorkoutRow[];
  journal: JournalRow[];
  custom: CustomExerciseRow[];
  /** Absent from a server before 0066: none. */
  saved?: SavedWorkoutRow[];
};

type Insert<T> = Omit<T, "id" | "created_at" | "updated_at">;

export type ProgramInsert = Insert<ProgramRow>;
export type WorkoutInsert = Insert<WorkoutRow>;
// Journal keeps created_at — it's the entry's real creation time (app data), not
// a DB-managed timestamp.
export type JournalInsert = Omit<JournalRow, "id" | "updated_at">;
export type CustomExerciseInsert = Insert<CustomExerciseRow>;
// Keeps its times: they're the saved workout's own (when it was saved, when it
// last changed), which the merge and the Custom Workout sheet read.
export type SavedWorkoutInsert = Omit<SavedWorkoutRow, "id">;
