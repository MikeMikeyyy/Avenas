// constants/chat.ts
//
// Chat types + storage keys for the Trainer section. Real connections message
// through Supabase (migration 0011, lib/chat.ts); the AsyncStorage blob below
// only holds threads with local mock-roster contacts and pre-0011 leftovers.
// utils/chatStore.ts routes between the two per contact.

export const CHATS_KEY = "@avenas/chats";

/** Read receipts that drive the messages-list unread badges (green dot + bold). */
export const CHAT_READS_KEY = "@avenas/chat_reads";

/** How far each conversation has been seen on this phone, by account: owner id
 *  → ("p:" person id | "g:" group id) → the newest message on screen when it
 *  was read, in server time (utils/readMarks.ts). It clears a badge the moment
 *  a chat is read, wherever the count was kept, and stands in for a read the
 *  server hasn't taken yet. */
export const CHAT_SEEN_KEY = "@avenas/chat_seen";

// ─── Moderation (Apple Guideline 1.2 — Safety / User-Generated Content) ───────

/** Users the current account has blocked — hidden from the conversation list. */
export const BLOCKED_USERS_KEY = "@avenas/blocked_users";
/** On-device log of content/user reports (no backend yet; routed to Support). */
export const REPORTS_KEY = "@avenas/reports";
/** Message ids hidden for good: reported, or hidden before 0078 (an older
 *  Delete for you included), filtered out of every thread and preview. This
 *  phone's copy of the account's list on the server (hidden_messages, 0072),
 *  merged both ways as threads load (utils/messageHides.ts). */
export const HIDDEN_MESSAGES_KEY = "@avenas/hidden_messages";
/** Message ids deleted for this account (0078): each stays in its thread as
 *  "Message deleted for you", with Undo, and out of every preview. This
 *  phone's copy of the server's, which is the word for them. */
export const DELETED_FOR_ME_KEY = "@avenas/deleted_for_me";

export type ChatMessage = {
  id: string;
  /** true = sent by the current account; false = received from the contact. */
  mine: boolean;
  /** "" once deleted. */
  text: string;
  sentAtISO: string;
  /** Its sender deleted it (migration 0031). The thread keeps it in place as
   *  "Message deleted"; previews say so and it never counts as unread. */
  deleted?: boolean;
  /** Deleted for me (0078): the thread keeps it in place as "Message deleted
   *  for you", with Undo. Its words stay with it here, for Undo to show at
   *  once, and are never drawn. */
  deletedForMe?: boolean;
  /** The message this one answers (0072), as it stands: shown over it. */
  replyTo?: QuotedMessage | null;
  /** Who reacted with what (0072): user id → emoji, one each. */
  reactions?: Record<string, string>;
  /** What it carries beside its words (0073): a program sent with it; a
   *  photo or video (0074). */
  attachment?: MessageAttachment;
  /** Still on its way (a photo or video uploading, words not yet on the
   *  server): drawn, not yet sent. */
  sending?: boolean;
  /** The id a text message was drawn under while it sent from this phone
   *  (utils/chatSending.ts): its row in the thread keeps it once it's sent,
   *  so the row isn't remade as it lands. On this phone only, never saved. */
  localId?: string;
};

/** A program sent in a chat (0073), as its message carries it: the send it
 *  belongs to (its sender's program id and sent key, as every list batches a
 *  send), what the card says about the program, and the note sent with it.
 *  Its state (waiting, added, declined, reviewed) is the send's own, read by
 *  utils/trainerStore.ts loadChatPrograms. */
export type ProgramAttachment = {
  kind: "program";
  /** A program to use (a trainer's), or one sent for review (a client's). */
  mode: "share" | "review";
  programId: string;
  sentKey: string;
  name: string;
  weeks: number;
  days: number;
  cycleDays: number;
  note?: string;
};

/** A photo or video sent in a chat (0074): its files in the private
 *  chat-media bucket, in the conversation's folder and the sender's own,
 *  read through short-lived signed links (lib/chatMedia.ts). */
export type MediaAttachment = {
  kind: "image" | "video";
  /** The file: a JPEG, or the video itself. */
  path: string;
  /** A video's first frame, a JPEG beside it. */
  thumb?: string;
  width: number;
  height: number;
  /** A video's length. */
  durationMs?: number;
  note?: string;
  /** On its way: the files still on this phone, drawn while they upload.
   *  Never sent. */
  local?: { uri: string; thumb?: string };
};

/** A voice message (0076): its recording (AAC, .m4a) in the private
 *  chat-media bucket, in the conversation's folder and the sender's own, as a
 *  photo's, played through a signed link (lib/voicePlayback.ts). */
export type VoiceAttachment = {
  kind: "voice";
  path: string;
  /** How long it is: what its message shows before it's played. */
  durationMs: number;
  /** Never any words: a voice message has none to copy or put under it. */
  note?: undefined;
  /** On its way: the recording still on this phone, played while it
   *  uploads. Never sent. */
  local?: { uri: string };
};

/** What a message may carry beside its words. */
export type MessageAttachment = ProgramAttachment | MediaAttachment | VoiceAttachment;

/** A message as a reply quotes it (0072), in a chat with one person or a
 *  group's. */
export type QuotedMessage = {
  id: string;
  /** Mine, so the quote can say "you". */
  mine: boolean;
  /** Who wrote it: a group's quote names them. */
  senderId?: string;
  /** "" once deleted. */
  text: string;
  /** Its sender deleted it: the quote says so. */
  deleted?: boolean;
  /** Not for this account to see (deleted for them, reported, or from someone
   *  they've blocked): the quote says it's unavailable, never its words. */
  hidden?: boolean;
};

/** The reactions offered over a held message, in order; the + beside them
 *  opens the phone's own emoji keyboard for any other (lib/emojiKeyboard.ts). */
export const QUICK_REACTIONS = ["❤️", "😂", "😮", "😢", "😡", "👍"] as const;

/** All conversations in one blob: contactId → messages, oldest → newest. */
export type ChatThreads = Record<string, ChatMessage[]>;

/** Per-contact read receipts: contactId → ISO time the thread was last opened. */
export type ChatReads = Record<string, string>;

/** A person the user has blocked (kept with name so the Blocked list can render
 *  it even after the contact is gone from the active conversation list). */
export type BlockedUser = {
  id: string;
  name: string;
  initials: string;
  blockedAtISO: string;
  /** The server has this block (migration 0040). Absent on a block made
   *  offline or before 0040, which utils/moderation.ts:syncBlocks sends; one
   *  the server HAD and no longer has was lifted on another device. */
  onServer?: boolean;
};

/** Why something was reported. Mirrors the standard moderation reason set. */
export type ReportReason =
  | "Spam or scam"
  | "Harassment or bullying"
  | "Inappropriate or offensive"
  | "Inappropriate name or photo"
  | "Other";

export const REPORT_REASONS: ReportReason[] = [
  "Spam or scam",
  "Harassment or bullying",
  "Inappropriate or offensive",
  "Inappropriate name or photo",
  "Other",
];

/**
 * A logged report. Four kinds:
 *   'user'    — the person in general
 *   'message' — one message (text snapshotted, since the row can be deleted)
 *   'profile' — their display name and/or photo (both snapshotted, since they
 *               are live fields the reported account can change immediately)
 *   'post'    — one post or poll on a group's board (0081; its words
 *               snapshotted as a message's are, in the same two fields)
 */
export type Report = {
  id: string;
  kind: "user" | "message" | "profile" | "post";
  /** The reported person's contact id (the message author for message reports). */
  contactId: string;
  contactName: string;
  reason: ReportReason;
  /** Present for message reports, and for a board's post (its id and words). */
  messageId?: string;
  messageText?: string;
  /** Present for profile reports — what the reporter actually saw when they
   *  filed, so review doesn't depend on the account not having changed it. */
  reportedName?: string;
  reportedAvatarUrl?: string;
  createdAtISO: string;
  /** True while a report against a REAL account hasn't reached the server yet
   *  (filed offline). Retried on the next report submission — see
   *  utils/moderation.flushPendingReports. */
  pendingSync?: boolean;
};

/** A person you can message: clients/coaches for a trainer, trainers for a gym user. */
export type ChatContact = {
  id: string;
  name: string;
  initials: string;
  subtitle?: string;
  /** Profile photo URL (real connected accounts); initials fallback when absent. */
  photoUri?: string;
};

// 2-colour blend for SENT bubbles — on-brand teal → aqua. Close hues give a
// smooth, gradual transition (no hard line), rendered top-left → bottom-right
// with white text. (Tuple so it satisfies expo-linear-gradient's `colors` type.)
export const SENT_BUBBLE_GRADIENT = ["#1DECA0", "#19DCC4"] as const;

// A GROUP chat's sent bubbles (and its send button): the aurora orchid of the
// group page's Group Chat tile, into a deeper orchid that carries white words
// (user decision, 2026-10-22, the Chat Redesign canvas: orchid for groups,
// green kept for a chat with one person).
export const GROUP_SENT_BUBBLE_GRADIENT = ["#F18BFF", "#C944E6"] as const;

/** Which colour a thread's own messages take: a person's chat or a group's. */
export type ChatTone = "green" | "orchid";

/** The sent gradient for a thread's tone; its glow is the darker end. */
export function sentGradient(tone: ChatTone): readonly [string, string] {
  return tone === "orchid" ? GROUP_SENT_BUBBLE_GRADIENT : SENT_BUBBLE_GRADIENT;
}
