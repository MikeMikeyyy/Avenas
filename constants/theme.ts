// constants/theme.ts
// Update these values once design direction is confirmed
// Share Pinterest/reference images with Claude in Antigravity and say
// "update the theme file based on these"

// ─── Cards ────────────────────────────────────────────────────────────────────
// The card (NeuCard) on each theme's page: white on Porcelain's pale cool page,
// charcoal on Graphite's near-black one (user picks, 2026-10-28, from the Light
// Mode Whites and Dark Mode Home canvases; tried on Home, then app-wide). They
// replaced a grey-blue neumorphic card (#f2f4f8 on #e8ecf3) and a navy one
// (#252840 on #1B1E2C).
export const NEU_BG      = "#FFFFFF";
export const NEU_BG_DARK = "#1C1D21";
// A light card's two shadows: a cool shade down and to the right, softer and
// wider than the old #a3afc0, and a white glow up and to the left. A dark card
// casts plain black, and a faint white edge does the glow's job.
export const CARD_SHADE      = "#8896AF";
export const CARD_GLOW       = "#FFFFFF";
export const CARD_SHADE_DARK = "#000000";
export const CARD_EDGE_DARK  = "rgba(255,255,255,0.06)";

// ─── App-wide light / dark palette ────────────────────────────────────────────
// Import these in every screen instead of redefining LIGHT/DARK locally.
//
// Porcelain (light): a pale cool page, and greys dark enough to read on its
// white cards: ts is 5.4:1 on the card and 4.7:1 on the page (the old #8896A7
// was under 3:1 on its grey card).
export const APP_LIGHT = {
  bg:   "#EDF1F6",
  tp:   "#1E2738",  // text primary
  ts:   "#5E6B82",  // text secondary
  icon: "#2C3446",
  div:  "#E4E8EF",  // divider
  ctrl: "#ffffff",  // floating control surface — see the note on APP_DARK.ctrl
  cardCtrl: "#F7F9FC",  // a button inside a card — see the note on APP_DARK.cardCtrl
  nav:  "#ffffff",  // floating tab bar — see the note on APP_DARK.nav
  navEdge: "rgba(0,0,0,0.06)",
  field: "rgba(0,0,0,0.04)",  // a search field on the page — see the note on APP_DARK.field
  sheetLine: "rgba(30,39,56,0.2)",  // a line between rows on a sheet — see the note on APP_DARK.sheetLine
  quietCtrl: "rgba(30,39,56,0.1)",  // a grey button on the page — see the note on APP_DARK.quietCtrl
  glassCtrl: "rgba(30,39,56,0.24)",  // a grey glass button on a glass bar — see the note on APP_DARK.glassCtrl
} as const;

// Graphite (dark): a near-black page under charcoal cards, neutral rather than
// the navy it replaced, and lighter greys: ts is 6.3:1 on the card (the old
// #6B7396 was about 3:1 on the navy card).
export const APP_DARK = {
  bg:   "#111214",
  tp:   "#F3F4F6",
  ts:   "#9A9EA8",
  icon: "#D1D4DA",
  // Dividers, hairlines, chart gridlines and the quiet control fills.
  //
  // A TRANSLUCENT WHITE, not a solid navy. It used to be #252840, which is
  // exactly the card colour (NEU_BG_DARK) and a hair off the page bg, so
  // anything drawn with it vanished in dark mode: every card divider, the
  // Progress charts' axis and dashed gridlines, the timer's tab track. Four
  // components had already worked around it with a local translucent white
  // (SegmentedControl's TRACK_DARK still names the problem). An overlay lifts
  // off whatever dark surface it sits on, so one token now works everywhere.
  //
  // 0.10 over Graphite's charcoal card lands about as far from it as light
  // mode's #E4E8EF does from white, so a hairline carries the same weight in
  // both themes (it was 0.14 over the old navy card).
  div:  "rgba(255,255,255,0.10)",
  // Background for floating chrome (back / plus / chat / jump buttons, timer
  // pills) — anything round that sits ON the page rather than in a card.
  // Slightly stronger than div: these are things you press.
  ctrl: "rgba(255,255,255,0.12)",
  // A button INSIDE a card (cardButton, constants/buttons.ts), with a div
  // hairline round it and no shadow (user pick, 2026-10-29, option D of the
  // Buttons on Cards canvas). Light mode's ctrl is white, the card's own colour,
  // so a white button on a card showed only as its faint shadow; light mode's
  // cardCtrl is a step off the white instead. Here ctrl already lifts off the
  // charcoal card, so cardCtrl is the same.
  cardCtrl: "rgba(255,255,255,0.12)",
  // The floating tab bar. A rung ABOVE the cards rather than level with them:
  // it used NEU_BG_DARK (#252840), which is the card colour and only ~6% off
  // the page bg, so the bar melted into the background. Solid rather than
  // translucent like ctrl, because content scrolls underneath it and there's no
  // blur behind the fallback bar to hide it.
  nav:  "#2A2B30",
  // Hairline that defines the bar's edge. Does most of the work in dark mode,
  // where a drop shadow is close to invisible.
  navEdge: "rgba(255,255,255,0.10)",
  // A search field laid on the page (components/SearchField.tsx): a faint tint
  // of whatever is under it, the faded look, quieter than ctrl so it reads as
  // a place to type rather than a button (user decision, 2026-10-22).
  field: "rgba(255,255,255,0.06)",
  // A line between rows on a sheet (the reorder sheet's exercises, the exercise
  // picker's, the program picker's programs, a Workout Summary's days):
  // stronger than div, which is pitched for a solid card and all but vanished
  // on a glass sheet (user report, 2026-10-30: the lines between exercises had
  // gone). Made stronger again (user request, 2026-11-06: lines between the
  // programs to send and the days of a program, for clarity, where the last
  // weight read as none): light mode's is the ink at 20%, so it shows on glass
  // and page alike.
  sheetLine: "rgba(255,255,255,0.22)",
  // A grey button on the page, flat, a step back from the white control pills:
  // for a rare action at the foot of a list (Remove a trainer was one till it
  // went clear glass, 2026-12-23). Light mode's is the ink at 10%, a grey
  // darker than the page (div is all but the page's own colour there); here
  // it's ctrl's, which is already a grey. No shadow: through a see-through
  // fill it reads as a smudge.
  quietCtrl: "rgba(255,255,255,0.12)",
  // The grey behind a glass button that stands on glass (the workout bar's
  // −15s, +15s, pause and discard): over twice quietCtrl, which under clear
  // glass was the bar's own colour (user report, 2026-12-17: "hard to see them
  // when they are the same colour as the background").
  glassCtrl: "rgba(255,255,255,0.26)",
} as const;

// ─── Brand accent ─────────────────────────────────────────────────────────────
// The single source for the app's green accent — import this, never hardcode.
// #61F2BD since 2026-12-23: #1DECA0 taken 30% of the way to white (user pick B
// of three steps tried on Home's program bars, "i want to make that colour of
// green a little lighter", then "update all our greens to this colour",
// "also the ticks everywhere"). Where it's written as rgba it's (97,242,189).
// Words on a light card keep accentTextColor's deep green (ACCT_INK), and
// small marks on white ACCT_DEEP.
export const ACCT = "#61F2BD";

// The app icon's tile (assets/images/icon.png, the Vivid one; the user's own
// numbers, 2026-12-08: `linear-gradient(135deg, #5EE08F 0%, #3AA7E3 100%)`):
// green at the top left into blue at the bottom right, so on a square it runs
// corner to corner (`start` and `end`, as a LinearGradient takes them). The
// AI's badge is a small one of it (components/AiBadge.tsx), and the Program
// Builder's build buttons are filled with it. `glow` is the colour halfway
// along, for what glows round it.
//
// Dark takes those numbers as they are. On light they looked "very dark and
// dull" on the phone (user report, the same day: "only in light mode"): beside
// a white card the same colours read duller than on near-black, and the glow,
// a mid teal where the flat green's was a light mint, lay round the badge as a
// murky ring. So light has its own: each stop pushed out to the most saturated
// version of itself the phone draws, as ORB_GRADS's are (the same numbers read
// as Display P3, clipped to sRGB, which is what a wide-colour monitor shows
// them as: #00E487 into #00AAE9), then taken 50% of the way to white (user
// requests, the same day: still "too dark" on light, "a little more faded and
// vibrant", so 30%; then "a tiny bit paler so it seems nicer and smoother",
// so 38%; then, beside the green glass buttons, "really dark mainly in light
// mode", so 50%, picked on the phone from paler, more vivid and a white shine,
// 2026-12-18), which leaves its green end lighter than the flat green was. The
// glow is at `glowShare` of its strength, lighter than at 38% (0.75), so the
// white round it is no darker than the badge. The white mark is fainter on it
// than on the flat green's 1.5:1 (about 1.3:1 at the green end, 1.5:1 at the
// blue): it was picked seeing that.
//
// `ink` is the gradient as WORDS: the name beside the badge at the top of the
// AI's chats (components/GradientText.tsx; user request, the same day: the
// name's dark green, ACCT_INK, "doesnt really match next to our new icon
// colour"). On dark, the icon's own numbers. On a light pill those are far too
// pale to read, so each pushed stop is taken down, its hue kept, to where it
// reads at 3.5:1 on white: lighter than ACCT_INK's 5.4:1, which was the
// complaint, and enough for a page's name in semibold beside its mark. It is
// not for small or plain-weight words: those stay accentTextColor.
//
// `line` is the gradient as a LINE round something, in both themes: the app
// tour's round the open page's button in the tab bar (components/tour/
// TourSpotlight.tsx). It's the pushed stops as they come, the most
// saturated, since a thin line between a button and the page loses the paler
// pairs.
export const ICON_GRADIENT = {
  start: { x: 0, y: 0 },
  end: { x: 1, y: 1 },
  line: ["#00E487", "#00AAE9"] as const,
  dark:  { colors: ["#5EE08F", "#3AA7E3"] as const, glow: "#4CC4B9", glowShare: 1, ink: ["#5EE08F", "#3AA7E3"] as const },
  light: { colors: ["#80F2C3", "#80D5F4"] as const, glow: "#80E3DC", glowShare: 0.6, ink: ["#009D5C", "#0093CA"] as const },
} as const;

/** The app icon's gradient for the theme: its colours, what glows round it, and it as words. */
export function iconGradient(isDark: boolean) {
  return isDark ? ICON_GRADIENT.dark : ICON_GRADIENT.light;
}

// The app's green BUTTON: the one a page or a pop-up is for (Accept, Send, Save,
// an add), in the app icon's green going to light blue, corner to corner like
// the AI's badges (user request, 2026-12-17: every green button glassy, with
// "some nice light blue to match our app icon design"). GlassButton's `brand`
// draws it behind clear glass (components/GlassButton.tsx), SheetPill's
// `primary` through that. Picked on the phone from several: dark is the badge's
// own pair ("perfect"). On light the badge's was liked, its white words a
// little hard to read, so each end is taken a fifth of the way to the gradient's
// ink (from the badge's light colours as they were then, 38% to white; the badge
// went paler on 2026-12-18 and the buttons stayed), where white reads at 1.7:1 and 2.1:1 from the badge's 1.5:1 and 1.9:1.
// `glow` is what glows round it where there's no glass.
//
// A button only. A tick, a dot, a chart, a switch, a picked chip stays ACCT.
export const GREEN_BUTTON = {
  dark:  { colors: ["#5EE08F", "#3AA7E3"] as const, glow: "#4CC4B9" },
  light: { colors: ["#4EDEA3", "#4EBFE9"] as const, glow: "#4ECFC6" },
} as const;

/** The green button's two colours for the theme, and its glow. */
export function greenButton(isDark: boolean) {
  return isDark ? GREEN_BUTTON.dark : GREEN_BUTTON.light;
}

// The exercise illustrations' own studio backdrop, top to bottom (sampled from
// their corners). Laid behind an illustration fitted whole into a square, so
// the space beside it reads as more of the same studio. Same in both themes:
// it's the picture's background, not the app's.
export const EXERCISE_STUDIO = ["#08090c", "#111317"] as const;

// Deeper green for small text/lines that sit over aurora-tinted LIGHT
// backgrounds — ACCT itself washes out over the mint glow. Dark mode keeps ACCT.
export const ACCT_DEEP = "#0c9f6e";

// The accent's WORDS on a light card: the Progress charts' gains ("▲ 9.4%"),
// the tapped bar's total, the radar's ▲, the reps on a Sets block. ACCT as
// text reads at about 1.5:1 on a light card (user decision, 2026-10-14:
// "nicer"). #09A271 since 2026-12-23, 3.3:1 on white (user pick B of six tried
// on the Journal's Your Training sentence, after #067A54 and then #0F865F read
// as "dark swampy green"): brighter, nearer ACCT, picked knowing it's under
// the 4.5:1 small words usually take. Dark mode keeps ACCT, and the marks (bars,
// lines, dots, fills, glows) stay ACCT in both themes. Not while comparing two
// programs: there the green program's numbers are ACCT, its dot's own green
// (user decision, the same day), all but the reps on its pale Sets blocks.
export const ACCT_INK = "#09A271";

/** The accent for text: ACCT_INK on a light card, ACCT on a dark one. */
export function accentTextColor(isDark: boolean): string {
  return isDark ? ACCT : ACCT_INK;
}

/** The tab bar's icons and labels: black or white, in the app's own bar and
 *  in the copy of either bar that narrows into its button
 *  (components/TabBarStandIn.tsx). Apple's own are its label colour, which is
 *  the same. */
export function tabInk(isDark: boolean): string {
  return isDark ? "#FFFFFF" : "#000000";
}

/** The highlight behind the open tab, in the app's own bar and in the copy of
 *  either. On light it's Apple's own to the eye (measured off its bar: about
 *  7% black); on dark it's the app's bar's, Apple's not measured there. */
export function tabHighlight(isDark: boolean): string {
  return isDark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.07)";
}

/** `color` laid over `base` at `alpha` (0 to 1), as one solid colour (both
 *  "#rrggbb"): a wash marking a row, which anything hollow drawn on it (a
 *  ring's fill, hiding the line through it) must match exactly. */
export function washOver(base: string, color: string, alpha: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  const mixed = [0, 1, 2].map(i => Math.round(ch(base, i) + (ch(color, i) - ch(base, i)) * alpha));
  return `#${mixed.map(v => v.toString(16).padStart(2, "0")).join("")}`;
}

// ─── Danger ───────────────────────────────────────────────────────────────────
// Two reds, split by job. Import them, never hardcode a red literal.
//
// DANGER: warnings and moderation. An error state ("Couldn't back up"), a
// warning hint, the block/report steps.
export const DANGER = "#E5484D";

// DANGER_BRIGHT: anything that deletes, removes or discards. The filled
// buttons (remove a set, delete a sent program, a danger SheetPill) and the
// trash icons and red "Delete" / "Remove" / "Discard" labels, so a delete looks
// the same on every screen. Fills pair with haloGlow() (constants/buttons.ts)
// rather than a drop shadow; the centred glow is what makes them one family.
// There were three reds for this before (#FF4D4F, #E53935, #ef4444).
export const DANGER_BRIGHT = "#FF4D4F";

// DANGER as words on a light card, where DANGER itself is too pale for small
// text (a review's "Not reviewed" pill, a tile's line): 5.9:1 on a white card,
// 4.9:1 on DANGER's own pale tint.
export const DANGER_INK = "#B8323A";

/** The warning red for text: DANGER_INK on a light card, DANGER on a dark one. */
export function dangerTextColor(isDark: boolean): string {
  return isDark ? DANGER : DANGER_INK;
}

// ─── Drop sets ────────────────────────────────────────────────────────────────
// A drop set's D (utils/setMarks.ts; canvas pick, 2026-11-26): a soft violet,
// apart from the warm-up orange, the accent green and the failure red. The
// violet as words on a light card is too pale, so DROP_INK there (6.5:1 on
// white); DROP_VIOLET on a dark one.
export const DROP_VIOLET = "#B9A6FF";
export const DROP_INK = "#5B3FD0";

/** A drop set's D, and words about one: DROP_INK on light, DROP_VIOLET on dark. */
export function dropTextColor(isDark: boolean): string {
  return isDark ? DROP_VIOLET : DROP_INK;
}

// ─── Favourites ───────────────────────────────────────────────────────────────
// The star on a pinned group. A true yellow gold — the old #FFC24B carried
// enough blue to read dull and muddy next to the brand green. Still distinct
// from the yellow-orange WARMUP_ORANGE and the deeper PAUSED_ORANGE so the
// three never read as the same state.
//
// Dark mode gets its own value rather than reusing the light one: a fully
// saturated gold vibrates against a dark navy card, so GOLD_DARK is lifted in
// lightness and pulled back in saturation. Render both through
// <FavouriteStar /> (components/FavouriteStar.tsx), which also carries the
// glow — deliberately softer on dark, where a bloom on a dark ground reads far
// stronger than the same values do on light.
export const GOLD      = "#FFC61F";
export const GOLD_DARK = "#FFD35C";
// The light that passes over a gold record on the exercise chart every few
// seconds (a glint up the bar or block, a sparkle on the dot): white, in both
// themes, at the strengths the chart gives it.
export const GOLD_SHINE = "#FFFFFF";
// The shimmer that passes through the logo on the first welcome page every few
// seconds (components/onboarding/mockups/WelcomeMockup.tsx): white, in both
// themes, at the strength the shimmer gives it.
export const LOGO_SHINE = "#FFFFFF";

// ─── Group roles ──────────────────────────────────────────────────────────────
// Badges beside a member's name on a group page. The OWNER keeps the brand
// green (they created the group); trainers and members get their own hues so
// the three are tellable apart at a glance, in both themes.
export const ROLE_OWNER   = ACCT;
export const ROLE_TRAINER = "#A78BFA";  // soft violet
export const ROLE_MEMBER  = "#60A5FA";  // soft blue
// The trainer and member badges' WORDS on a light card, where the soft hues
// above read at about 2.5:1 (these, 5:1 and more). Dark mode keeps the hues;
// the owner's words are accentTextColor. Fills stay the hues at 22 alpha.
export const ROLE_TRAINER_INK = "#6B4FD8";
export const ROLE_MEMBER_INK  = "#2563C9";

/** A role badge's colour: its fill, laid on at 22 alpha. */
export function roleColor(role: "owner" | "trainer" | "member"): string {
  if (role === "owner") return ROLE_OWNER;
  return role === "trainer" ? ROLE_TRAINER : ROLE_MEMBER;
}

/** A role badge's words: the deeper ink on a light card. */
export function roleTextColor(role: "owner" | "trainer" | "member", isDark: boolean): string {
  if (role === "owner") return accentTextColor(isDark);
  if (role === "trainer") return isDark ? ROLE_TRAINER : ROLE_TRAINER_INK;
  return isDark ? ROLE_MEMBER : ROLE_MEMBER_INK;
}

// ─── Group chat ───────────────────────────────────────────────────────────────
// A group's chat on its page: the Group Chat tile's icon and circle, and its
// "3 new messages". The aurora orchid, so it reads apart from the page's green
// Send button and its Programs tile (user decision, 2026-10-22: green was
// overused there). Marks are CHAT_ORCHID (AURORA.orchid on dark); words are
// CHAT_ORCHID_INK on a light card (5.7:1), lifted on dark.
export const CHAT_ORCHID          = "#D94FEA";
export const CHAT_ORCHID_DARK     = "#F18BFF";
export const CHAT_ORCHID_INK      = "#A3289B";
export const CHAT_ORCHID_INK_DARK = "#F5A8FF";

/** A group chat's marks: its icon and circle. */
export function chatOrchid(isDark: boolean): string {
  return isDark ? CHAT_ORCHID_DARK : CHAT_ORCHID;
}

/** A group chat's words. */
export function chatOrchidText(isDark: boolean): string {
  return isDark ? CHAT_ORCHID_INK_DARK : CHAT_ORCHID_INK;
}

// ─── Group board ──────────────────────────────────────────────────────────────
// A group's board on its page: what a post is (PROGRAM, POLL), when a program
// starts, and the weeks of it gone, the poll's answer that's mine and how far
// each one has got. The aurora's sky, as it's drawn on the canvas its layout
// was picked from (2026-12-13), so it reads apart from the page's green Join
// and its chat's orchid. Marks are BOARD_SKY (AVATAR_HUES' sky tint); words are
// BOARD_SKY_INK on a light card (6.1:1), lifted on dark.
export const BOARD_SKY          = "#38C8F2";
export const BOARD_SKY_INK      = "#0A6A8A";
export const BOARD_SKY_INK_DARK = "#6FDCFF";

/** The board's words, and the small icons beside them. */
export function boardSkyText(isDark: boolean): string {
  return isDark ? BOARD_SKY_INK_DARK : BOARD_SKY_INK;
}

// ─── Last time's note ─────────────────────────────────────────────────────────
// The card over an exercise's notes box holding the note from last time
// (components/ExerciseNotesField.tsx; user pick, 2026-12-20, of four looks
// tried on the phone, in the sky: as a grey placeholder at the card's foot it
// blended in and was forgotten). A pale wash of the sky, a dot of it beside
// "Last time", the words in the board's sky ink, the note in the page's own.
// The wash is the sky laid over the card's own colour, solid, so the session's
// card on the page (the Workout tab's "Last session") is the same colour as
// an exercise's on its card.
export const PREV_NOTE_SHARE      = 0.10;  // of BOARD_SKY over the card
export const PREV_NOTE_SHARE_DARK = 0.15;  // stronger on the charcoal card

/** Last time's note's card: its wash, its dot and its words. */
export function prevNoteColors(isDark: boolean): { wash: string; mark: string; ink: string } {
  return {
    wash: isDark ? washOver(NEU_BG_DARK, BOARD_SKY, PREV_NOTE_SHARE_DARK) : washOver(NEU_BG, BOARD_SKY, PREV_NOTE_SHARE),
    mark: BOARD_SKY,
    ink: boardSkyText(isDark),
  };
}

// ─── A person's or group's own colour ─────────────────────────────────────────
// What stands in for a photo (components/Avatar.tsx, trainer/GroupAvatar.tsx):
// a pale circle in one of these, with the initials or the group's people icon
// in the same colour, deeper. Each person and group gets one colour, picked
// from their id, and keeps it everywhere they're drawn, so a list of people
// without photos isn't all green (user request, 2026-10-28: the soft tint, over
// orb-like gradients). `tint` is laid on at 18% on light and 16% on dark; `ink`
// reads at 4.8:1 or more on it over a light card or page, `inkDark` at 6.4:1
// or more over a dark one.
export const AVATAR_HUES = [
  { tint: "#1DECA0", ink: "#05704C", inkDark: "#1DECA0" }, // mint
  { tint: "#38C8F2", ink: "#0A6A8A", inkDark: "#6FDCFF" }, // sky
  { tint: "#2F86FF", ink: "#1A5BC4", inkDark: "#82B8FF" }, // ocean blue
  { tint: "#7D87FF", ink: "#3F49C2", inkDark: "#A7AEFF" }, // periwinkle
  { tint: "#A27BF5", ink: "#6236C9", inkDark: "#C3ABFF" }, // violet
  { tint: "#E35DF0", ink: "#9A1FA3", inkDark: "#F29BFA" }, // orchid
  { tint: "#FF6F9E", ink: "#B21F57", inkDark: "#FF9FC1" }, // rose
  { tint: "#FF9461", ink: "#A2461A", inkDark: "#FFB48E" }, // peach
] as const;

/** A 32-bit hash with every character of the key stirred into every bit of it
 *  (FNV-1a, then murmur3's finaliser). The colour is read off its low bits,
 *  and the djb2 it replaced left those as the key's character sum (user
 *  report, 2026-10-29: the colours went in the same order), so ids a character
 *  apart walked through the hues one after another. */
function mixedHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** The colour a person or group is drawn in without a photo: the circle and
 *  what's on it. Keyed by their id (a person's user id, a group's id), so the
 *  same one comes out on every page; no key is the mint. People and groups are
 *  mixed apart (`kind`), so the two never share one pattern. */
export function avatarColors(
  key: string | undefined, isDark: boolean, kind: "person" | "group" = "person",
): { bg: string; ink: string; tint: string } {
  const hue = AVATAR_HUES[key ? mixedHash(`${kind}:${key}`) % AVATAR_HUES.length : 0];
  return { bg: `${hue.tint}${isDark ? "29" : "2E"}`, ink: isDark ? hue.inkDark : hue.ink, tint: hue.tint };
}

// ─── Your own circle on Home's glass ──────────────────────────────────────────
// What stands in for your photo in the glass pill at Home's top right
// (components/StreakProfilePill.tsx): a very faint grey circle with your
// initials on it (user request, 2026-12-08, after Bevel's pastel blue one: "a
// very faint pastel grey circle inside with our initial letters inside"). The
// ink at a few percent on light and white at a few on dark, see-through, so it
// takes the light of the glass under it rather than standing on it as a disc
// of its own colour. The user's pick the same day, of three tried on the pill
// on the phone (A, the faintest: the ink at 5%, white at 8%. B: the ink at 9%,
// white at 13%. C: a solid pastel grey that kept its colour whatever was under
// the glass): B on light ("do B"). Dark had the fainter A for a while ("for
// dark mode can you use A"), then, the three tried again in dark, B too ("use
// B in dark mode as well"). Each theme's was picked on its own, by eye. The
// initials on it are the secondary grey (`ts`), a deeper tone of the same, as
// Bevel's are a deeper blue on its blue.
export const SELF_CIRCLE = { light: "rgba(30,39,56,0.09)", dark: "rgba(255,255,255,0.13)" } as const;

/** The faint grey circle your initials sit on, on Home's glass pill. */
export function selfCircle(isDark: boolean): string {
  return isDark ? SELF_CIRCLE.dark : SELF_CIRCLE.light;
}

// ─── Warmups ──────────────────────────────────────────────────────────────────
// A warmup set: its row's accent on the Workout tab, and its dots beside the
// working sets' green (the timer's up-next card; the lock screen card draws
// the same colour in targets/workout-widget/index.swift). Several screens
// still keep their own copy of this value.
export const WARMUP_ORANGE = "#ffbf0f";

// ─── Plates ───────────────────────────────────────────────────────────────────
// The plate calculator's plates (components/PlateBar.tsx), in the competition
// colours lifters know (canvas pick, 2026-11-26): red 25, blue 20, yellow 15,
// green 10, white 5, then the change plates. Pounds take the colours of the
// kilo plates they stand in for (55 lb ≈ 25 kg). The same in both themes:
// they're the plates' own colours. Each plate has a t.sheetLine edge, so the
// white one shows on a light sheet and the dark one on a dark sheet.
export const PLATE_COLORS: Record<"kg" | "lb", Record<string, string>> = {
  kg: { "25": "#D9483F", "20": "#2E6BD1", "15": "#E3B23C", "10": "#3E9E5C", "5": "#E6E8EC", "2.5": "#3A3D44", "1.25": "#B7BCC6", "0.5": "#7C828C" },
  lb: { "55": "#D9483F", "45": "#2E6BD1", "35": "#E3B23C", "25": "#3E9E5C", "10": "#E6E8EC", "5": "#3A3D44", "2.5": "#B7BCC6", "1.25": "#7C828C" },
};
/** The bar's steel, top to bottom, and its collars. */
export const PLATE_BAR_STEEL = ["#D5D9E0", "#8A9099"] as const;
export const PLATE_COLLAR = "#A3A9B3";

// ─── Paused ───────────────────────────────────────────────────────────────────
// A program on hold: the "Paused" badge and the Pause action. Deliberately a
// deeper orange than the bright yellow-orange WARMUP_ORANGE (#ffbf0f) that
// "Make Inactive" uses, so the two read as different actions at a glance.
export const PAUSED_ORANGE = "#FF9500";

// ─── Awaiting review ──────────────────────────────────────────────────────────
// A program sent for review that no trainer has sent back yet: its status pill
// on every trainer page and group page (text in this, fill at 22 alpha). The
// same orange as Paused on purpose: both mean "waiting, not done", where green
// means it's back or accepted. It was a grey pill, the same as a plain label,
// so a request still waiting on a trainer didn't stand out from one that
// wasn't.
export const AWAITING_ORANGE = PAUSED_ORANGE;

// ─── Replaced session ─────────────────────────────────────────────────────────
// A dot on a workout card's session track (components/SessionTrack.tsx) whose
// day came round and was trained with something ELSE: a custom workout, or
// another day picked with Change Workout Day. Grey is kept for a day with nothing
// logged at all. Orange because it's the app's "not quite done" colour: the
// user trained, just not this workout.
export const REPLACED_ORANGE = PAUSED_ORANGE;

// ─── Change cues ──────────────────────────────────────────────────────────────
// The quiet line under an exercise that was moved, swapped, added or skipped
// (components/ChangeCue.tsx, utils/exerciseChanges.ts). A grey held to 4.5:1
// because this line is information (5.2 on the light card, 6 on the dark). It
// was a shade darker than the text-secondary greys when those read at about
// 3:1; since Porcelain and Graphite it sits about level with them.
export const CUE_INK      = "#5F6E83";
export const CUE_INK_DARK = "#959AA5";
// The replaced orange's WORDS ("Instead of Push", "Instead of Cable Fly",
// "Last session: Pec Deck instead"), deepened for a light card, where
// REPLACED_ORANGE as text reads at 2:1 (this, 4.7:1). Dark mode keeps
// REPLACED_ORANGE itself. Dots and glows stay REPLACED_ORANGE in both themes:
// they're marks, not text (user decision, 2026-10-14).
export const REPLACED_ORANGE_INK = "#A65800";

/** The replaced orange for text: REPLACED_ORANGE_INK on a light card. */
export function replacedTextColor(isDark: boolean): string {
  return isDark ? REPLACED_ORANGE : REPLACED_ORANGE_INK;
}

// ─── Comparing two programs ───────────────────────────────────────────────────
// The Progress page compares the program picked at the top (green, ACCT) with a
// finished one: periwinkle (user pick, 2026-10-14, of three blues on the
// Program Compare canvas). The marks (lines, bars, rings, the radar's shape)
// are COMPARE_BLUE, lifted on dark; its words are COMPARE_BLUE_INK on a light
// card, 5.8:1, lighter again on dark. Its dots are rings, so the two programs
// read apart without colour.
export const COMPARE_BLUE          = "#7C83F7";
export const COMPARE_BLUE_DARK     = "#969CFA";
export const COMPARE_BLUE_INK      = "#4A4FC9";
export const COMPARE_BLUE_INK_DARK = "#ABB0FB";

/** The compared program's marks: lines, bars, rings, fills. */
export function compareBlue(isDark: boolean): string {
  return isDark ? COMPARE_BLUE_DARK : COMPARE_BLUE;
}

/** The compared program's words and numbers. */
export function compareBlueText(isDark: boolean): string {
  return isDark ? COMPARE_BLUE_INK_DARK : COMPARE_BLUE_INK;
}

// ─── Aurora (soft pastel gradient system) ─────────────────────────────────────
// Bubbly pastel accents built around the brand green, with an aqua and a blush
// counterpoint. Base colors are full-strength; surfaces fade them via gradient
// stop opacity so the same hex works in light and dark mode.
export const AURORA = {
  mint:  ACCT,
  aqua:  "#45c4f5",
  blush: "#ff9ec2",
  // ── Page lead glows ────────────────────────────────────────────────────────
  // Each is derived from its orb's DEEP stop by the same shift that produced
  // `blush` from the old pink orb: same hue, lightened ~8%. They exist as their
  // own tokens rather than replacing `mint`/`aqua`/`blush`, because those three
  // are still doing duty as counter-glows on other pages and in the Home mix —
  // repointing them would move backdrops that aren't part of this change.
  orchid:  "#F18BFF",  // journal family  — from the first blush orb's #ed64ff
  sky:     "#70E2FF",  // My Programs     — from the first aqua orb's  #47daff
  seafoam: "#56F5C5",  // New Program     — from the first green orb's #2ff3b8
} as const;

// Gradient orbs, a white icon on a saturated gradient. Home's quick actions
// were these until 2026-11-05 (now ORB_PASTELS, below); the Journal's empty
// page still draws View Journal's. `glow` doubles as the shadow color. New
// Program sky to mint, My Programs an ocean blue, View Journal periwinkle to
// orchid (user picks, 2026-10-28, from the Light Mode Whites canvas). The
// canvas's own values (#70E2FF to #1DECA0, #4BE1F2 to #1E88F5, #8F96F9 to
// #E06AF0) looked very dull on the phone (user report, the same day): a
// wide-colour monitor shows them more saturated than an iPhone, which draws
// them exactly. So each stop here is that colour pushed out to the most
// saturated version of itself the phone draws (the same numbers read as
// Display P3, clipped to sRGB).
export const ORB_GRADS = {
  green: { colors: ["#2EE5FF", "#00F099"] as const, glow: "#10DDBD" },
  aqua:  { colors: ["#00E5F5", "#008AFD"] as const, glow: "#0AA6F7" },
  blush: { colors: ["#8D96FF", "#F161F7"] as const, glow: "#B56EF8" },
} as const;

// Home's quick-action orbs as pastel bubbles (user pick, 2026-11-05, option E
// of the Home Quick Actions canvas, after "something feels off" with the
// gradients above): a pale wash of each colour, solid, with the icon in its
// deep tone and the glow in the full colour. Canvas colours: mint #3DF2B0
// (its icon #008F6E), sky #5AB8FF (#1F5FE0), lilac #C29BFF (#6E3DE0). The wash
// runs from 28% of the colour over white to 55%. Written out as solid
// colours: the glow View under the gradient is filled solid, so iOS draws the
// glow from the circle's outline at full strength (a translucent fill falls
// back to a weaker shadow drawn offscreen). Every value is pushed for the
// phone as ORB_GRADS' were. The icons read at 3:1 or more on both ends of
// their bubble; New Program's is the lowest, 3.1:1 at its deep end.
//
// Dark's bubble has more of the colour in it than light's (user pick,
// 2026-12-08, from three looks tried side by side on the phone, under Home's
// real buttons: "tossing up with A and B so lets do B", the brighter of two
// richer pastels, over the full colour). A pastel is the colour thinned with
// white. On a white card that reads as a soft tint of the card; on a dark one
// there's nothing for it to tint, and light's own wash sat there as "thick
// solid pale buttons", its colours not "aligned" with light's. With the card
// mixed in to quieten them (0.86 of the bubble over it) the sky and lilac
// came out near grey: "the pastal is just not hitting the same as in light
// mode". So dark's wash runs from ORB_ON_DARK's `from` to its `to` of the
// colour over white, where light's runs from 0.28 to 0.55, solid as light's
// is, and its icon is the deep tone a little deeper (`icon` of itself over
// the card), which reads on its bubble at 3.7:1 or more. Dark had a look of
// its own before all this: a deep wash of the colour over the card (48% to
// 28% over NEU_BG_DARK) with a light icon, a faint white rim and the orbs'
// bigger glow, which read as "translucent" with "too much of a glow effect".
// What else is dark's own: no rim (ORB_PASTEL_EDGE) and a fainter glow
// (ORB_PASTEL_GLOW).
const ORB_ON_DARK = { from: 0.45, to: 0.7, icon: 0.85 } as const;

/** One of Home's pastel orbs: light's bubble and icon as given, dark's worked
 *  out from the full colour, which is also what glows round both. */
function pastelOrb(light: readonly [string, string], ink: string, colour: string) {
  return {
    light: { colors: light, ink },
    dark: {
      colors: [washOver(NEU_BG, colour, ORB_ON_DARK.from), washOver(NEU_BG, colour, ORB_ON_DARK.to)] as const,
      ink: washOver(NEU_BG_DARK, ink, ORB_ON_DARK.icon),
    },
    glow: colour,
  };
}

export const ORB_PASTELS = {
  green: pastelOrb(["#BBFDE8", "#6DFBD2"], "#00926C", "#00F6AB"),
  aqua:  pastelOrb(["#CBECFF", "#95DAFF"], "#0061E8", "#24BBFF"),
  blush: pastelOrb(["#F0E3FF", "#E1C7FF"], "#763AE9", "#C999FF"),
};

// A pastel orb's rim. On light it's all but white, the card's own colour, so
// it isn't seen as a line: it goes into the card and the bubble ends softly a
// point in from its glow. On dark there's none: white round a pale bubble on
// charcoal is a line (as dark's old 0.22 white was round its dark bubble), and
// the card's colour there leaves a hairline of the bubble showing outside it,
// where the two edges are smoothed together. So dark's bubble is the plain
// disc, a point wider than light's looks.
export const ORB_PASTEL_EDGE = { light: "rgba(255,255,255,0.9)", dark: "transparent" } as const;

// A pastel orb's glow: how strong it is. The same glow lights a charcoal card
// far more than it tints a white one. Light's 0.4 turns the white under a
// bubble into the bubble's own pale end, so it reads as a soft edge; laid on
// the dark card as strong, it's a lit ring. 0.18 is where the card changes by
// as much as the white does (the colour difference, OKLab, under and beside a
// bubble: mint matches at 0.18, sky at 0.23, lilac at 0.17), and dark was
// that for an hour: the user wanted "a tiny bit more glow" (2026-12-08), so
// 0.24, which happens to be the app's usual dark share of light's
// (DARK_GLOW_SCALE). Its size is the same on both (6pt, 3pt down,
// app/(tabs)/home.tsx).
export const ORB_PASTEL_GLOW = { light: 0.4, dark: 0.24 } as const;
// On iOS 26 and later the orbs are glass, the pastel behind clear glass, and
// their glow is two thirds of the bubble's (user pick B1, 2026-12-23, after
// glass with none and with the bubble's own; components/QuickActionOrb.tsx).
export const ORB_GLASS_GLOW = { light: 0.27, dark: 0.16 } as const;

// ─── The timer and the rest ───────────────────────────────────────────────────
// The Workout tab's timer ring, the rest pop-up's ring and the workout bar's
// rest line: the aurora sky into the brand mint (user decision, 2026-10-15,
// the Workout Timer canvas).
export const TIMER_GRADIENT = [AURORA.sky, ACCT] as const;

/** The timer dial's quiet marks: the ring's track and the ticks not yet lit.
 *  Lit ticks are the accent on dark, and on light the page's dark text colour
 *  (user request, 2026-12-17: they were ACCT_DEEP, "not dark green"). */
// `face` is the dial's face, top left to bottom right: lit from the top left
// as a raised card is, so it reads as a smooth raised circle (user request,
// 2026-11-21: the inset face cast a dark shadow up-left and a white glow
// down-right the light page swallowed). It stands further off the page than
// a card (the same day: at a card's depth it blended into the page): brighter
// than the page where the light falls, `rim` the light catching its top-left
// edge, and `faceShadows` a wide soft shadow with a tight one at its foot
// (and in light mode the white glow up-left), iOS's shadow props, one layer
// each (components/WorkoutTimerScreen.tsx DialFace).
export type DialShadow = {
  shadowColor: string;
  shadowOffset: { width: number; height: number };
  shadowOpacity: number;
  shadowRadius: number;
};
export function timerDialInk(isDark: boolean): {
  track: string; tickOff: string; tickOn: string;
  face: readonly [string, string]; rim: number; faceShadows: DialShadow[];
} {
  return isDark
    ? {
        track: "rgba(255,255,255,0.08)", tickOff: "rgba(255,255,255,0.18)", tickOn: ACCT,
        face: ["#2B2C33", "#17181C"],
        rim: 0.2,
        faceShadows: [
          { shadowColor: CARD_SHADE_DARK, shadowOffset: { width: 0, height: 18 }, shadowOpacity: 0.85, shadowRadius: 26 },
          { shadowColor: CARD_SHADE_DARK, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.6, shadowRadius: 5 },
        ],
      }
    : {
        track: "rgba(136,150,175,0.28)", tickOff: "rgba(94,107,130,0.45)", tickOn: APP_LIGHT.tp,
        face: ["#FFFFFF", "#E2E8F0"],
        rim: 1,
        faceShadows: [
          { shadowColor: CARD_SHADE, shadowOffset: { width: 10, height: 18 }, shadowOpacity: 0.42, shadowRadius: 24 },
          { shadowColor: CARD_SHADE, shadowOffset: { width: 3, height: 4 }, shadowOpacity: 0.22, shadowRadius: 4 },
          { shadowColor: CARD_GLOW, shadowOffset: { width: -8, height: -8 }, shadowOpacity: 1, shadowRadius: 10 },
        ],
      };
}


// ─── Bubble pill ──────────────────────────────────────────────────────────────
// Small floating pill controls that sit on cards (the SegmentedControl thumb,
// Settings' unit switch): white with a soft drop shadow. DropdownPicker's
// buttons used this too; they're now the app's pill button on `ctrl`, matching
// the sheet they open.
export const BUBBLE_LIGHT = "#FFFFFF";

// ─── Set inputs ───────────────────────────────────────────────────────────────
// A set's weight and reps boxes on dark (the Workout tab, Log Workout, Workout
// Detail, the program builder): a step above the card, ringed in white. Light
// mode gives them the card's button look instead (setInputSurface in
// constants/buttons.ts, which draws them all). They were a lifted navy
// (#343759).
export const SET_INPUT_DARK = "#2C2D33";
export const SET_INPUT_RING_DARK = "rgba(255,255,255,0.45)";

// ─── Tips ─────────────────────────────────────────────────────────────────────
// A first-time tip inside a card (the program builder's warm-up tip): the
// accent washed over the card, solid rather than translucent, so the pointer
// drawn half under the tip's edge is exactly its colour where the two overlap.
export function tipFill(isDark: boolean): string {
  return washOver(isDark ? NEU_BG_DARK : NEU_BG, ACCT, isDark ? 0.14 : 0.12);
}

// ─── A logged session's times ─────────────────────────────────────────────────
// The green section they stand in with their tick (components/LoggedSection.tsx):
// the Workout tab's once today's is done, and a workout's page in the Journal's.
// The accent laid faintly over the page, with an edge of it.
export function loggedColors(isDark: boolean): { fill: string; edge: string } {
  return { fill: isDark ? "rgba(97,242,189,0.08)" : "rgba(97,242,189,0.07)", edge: `${ACCT}40` };
}

// ─── The Journal's calendar ───────────────────────────────────────────────────
// The month on the Journal, and on a trainer's view of a client's (user pick,
// 2026-10-30, option C of the Journal Calendar canvas). Days trained back to
// back share one band: the accent washed over the card, solid, with a faint
// accent edge so it holds its shape on white. Days missed back to back share
// one dashed outline (the user's ask, the same day: joined as the trained days
// are), in a grey that still shows on the white card. Today's accent ring wears
// a pale halo of the accent until it's trained.
export function journalCalendarInk(isDark: boolean): { run: string; runEdge: string; missed: string; halo: string } {
  return isDark
    ? { run: washOver(NEU_BG_DARK, ACCT, 0.18), runEdge: "rgba(97,242,189,0.28)", missed: "rgba(255,255,255,0.30)", halo: "rgba(97,242,189,0.16)" }
    : { run: washOver(NEU_BG, ACCT, 0.2), runEdge: "rgba(97,242,189,0.45)", missed: "#A7B1BF", halo: "rgba(97,242,189,0.14)" };
}

// ─── The Journal's Your Training card ─────────────────────────────────────────
// Its weekly bars (components/journal/JournalTrainingCard.tsx; user pick,
// 2026-11-19, option E of the Journal Training Card canvas). A trained week is
// ACCT. A week off is a short stub in a quiet grey, never red: a week off is
// nothing to be told off for. This week's workouts still to come are the
// calendar's pale halo with its faint edge, so a week under way never reads as
// a short one.
export function trainingStripInk(isDark: boolean): { off: string; ahead: string; aheadEdge: string } {
  return isDark
    ? { off: "rgba(255,255,255,0.16)", ahead: "rgba(97,242,189,0.16)", aheadEdge: "rgba(97,242,189,0.28)" }
    : { off: "rgba(94,107,130,0.22)", ahead: "rgba(97,242,189,0.14)", aheadEdge: "rgba(97,242,189,0.45)" };
}

// ─── Switch ───────────────────────────────────────────────────────────────────
// Off-state track for the iOS Switches in LIGHT mode (Settings, the Workout
// tab's Focus Mode). APP_LIGHT.div (#D8DCE0) is too pale against a white card
// to read as a control; this is a clearly darker grey. Dark mode uses t.div
// (already visible). Pass it as `trackColor.false` and nothing else, so the
// switch keeps iOS's own look.
export const SWITCH_TRACK_LIGHT = "#C4CAD3";

// ─── Settings tiles ───────────────────────────────────────────────────────────
// Each setting's icon sits white on a small coloured tile (components/
// SettingsTile.tsx; user request, 2026-12-09: the black icons "had no
// identity", and Bevel's Settings in "almost identical colours"). The colours
// are Bevel's, measured off the user's screenshots of its dark Settings page
// (PC captures, 0.82 pixels a point, no colour profile, so read as sRGB). Each
// tile is lightest at its top right and deepest at its bottom left, and its
// middle stays near the light end (its two other corners matched each other on
// every tile, nearer the top right's colour than the bottom left's), so it's
// three stops along that diagonal: each corner sampled 4px in, the light and
// deep stops worked out to the corners from there. Bevel's: teal (Account),
// lavender (Appearance, Shortcuts), orange (Notifications), amber
// (Customization), emerald (Language), sky (Integrations, Rate in the App
// Store), pink (Data Sources), blue (Advanced Settings), indigo (What's New),
// lime (Getting Started), yellow (Knowledge Base), red (Report a Bug), green
// (Request a Feature), grey (Terms, Privacy Policy). The same in both themes,
// as iOS's own Settings tiles are: the screenshots were dark mode only.
export const SETTINGS_TILES = {
  teal:     ["#8DD9D4", "#82D4CE", "#67C5BF"],
  lavender: ["#C1B4FE", "#BAABFE", "#AA94FD"],
  orange:   ["#FFBB96", "#FDAF82", "#FA8B4F"],
  amber:    ["#FFD18E", "#FDC876", "#FFAD39"],
  emerald:  ["#4FBF8A", "#41B97F", "#16A961"],
  sky:      ["#91D7FD", "#84D0FC", "#67C5FB"],
  pink:     ["#FFB1D4", "#FDA2C9", "#F975AD"],
  blue:     ["#88B8FE", "#7AADFC", "#62A0FE"],
  indigo:   ["#848AF3", "#7B7FED", "#6066E0"],
  lime:     ["#A3EE45", "#98E339", "#7CC71E"],
  yellow:   ["#FFD546", "#FDD238", "#F4C516"],
  red:      ["#FB857F", "#FC7064", "#FC331B"],
  green:    ["#54E66B", "#48DA5F", "#24B83B"],
  grey:     ["#7A7C80", "#74767B", "#63656C"],
} as const;

export type SettingsTileColor = keyof typeof SETTINGS_TILES;

/** A settings tile's shape, as Bevel's measure: 29pt square (24px at 0.82),
 *  corners about 7pt, the white icon about half its side (12 to 14px), and its
 *  gradient top right to bottom left. */
export const SETTINGS_TILE = {
  size: 29,
  radius: 7,
  icon: 17,
  start: { x: 1, y: 0 },
  end: { x: 0, y: 1 },
  locations: [0, 0.5, 1] as const,
} as const;

// ─── Slate button ─────────────────────────────────────────────────────────────
// Dark slate-black for primary non-accent buttons (light mode bg).
// Off-white counterpart used in dark mode.
//
// Home's Start Workout button is the one exception: BTN_SLATE in both themes,
// its words ON_FILL (user pick, 2026-12-08, option F of six looks tried on the
// real button on the phone: the off-white pill "just does not fit in on this
// dark page"). On dark it lies flat with a `div` hairline round it, where
// light's casts BTN_SLATE_SHADE (app/(tabs)/home.tsx StartPill).
export const BTN_SLATE      = "#53545f";  // light mode: deep slate black
export const BTN_SLATE_DARK = APP_DARK.tp; // dark mode: app's existing off-white
// What a slate pill casts on a light page, laid on at pillGlow's own strength
// (constants/buttons.ts). Home's Start Workout button takes it from here; the
// other slate buttons still write it out.
export const BTN_SLATE_SHADE = "rgba(0,0,0,0.45)";
// Words and icons on a filled button (ACCT, DANGER_BRIGHT, BTN_SLATE), in
// both themes. On the off-white BTN_SLATE_DARK they're APP_DARK.bg instead.
export const ON_FILL = "#ffffff";

// ─── A button that's off ─────────────────────────────────────────────────────
// One with nothing to do yet, or that can't work offline (Filter sessions' "No
// sessions to show", the builder's Next before the program has a name). Its
// colour fades to this share and its words stay whole, or they can't be read
// (user report, 2026-12-18: "that greyed out white text is so hard to read").
// They faded with it: white at 40% on the pale colour left was 1.1 to 1 on
// light. Whole, white is only 1.2 there, the colour being near white itself,
// so on light they go to the app's dark ink (7 to 11 to 1), and on dark, where
// it fades to something dark, they're white (5 to 10). On a plain white or grey
// button they're the app's grey (`ts`), which says off there.
export const OFF_FILL = 0.4;

/** What a button's filled with (#rrggbb, or an rgba() of the theme's) once it's off. */
export function offFill(fill: string): string {
  const rgba = /^rgba\((.+),\s*([\d.]+)\)$/.exec(fill);
  if (rgba) return `rgba(${rgba[1]},${+(Number(rgba[2]) * OFF_FILL).toFixed(3)})`;
  return `${fill}${Math.round(OFF_FILL * 255).toString(16).padStart(2, "0")}`;
}

/** Words and icons on a filled button, on or off. */
export function fillInk(fill: string, isDark: boolean, off = false): string {
  if (off) return isDark ? ON_FILL : APP_LIGHT.tp;
  return fill === BTN_SLATE_DARK ? APP_DARK.bg : ON_FILL;
}

// Behind a chat's photo or video opened full screen (components/trainer/
// MediaViewer.tsx), in both themes: black, as every photo viewer's, so the
// picture is all there is. Its words and icons are ON_FILL.
export const MEDIA_BACKDROP = "#000000";
// Over a photo or video in the thread, under what's drawn on it (a video's
// play mark and length, one still sending): dark enough for ON_FILL to read
// on any picture.
export const MEDIA_SCRIM = "rgba(0,0,0,0.45)";

// ─── The workout story ────────────────────────────────────────────────────────
// The pages swiped through after Finish, and a workout shared to a group as
// its members open it from Group Activity (components/story; user pick B of
// the "Workout Complete Redesign" canvas, 2026-12-10): dark in both themes,
// white words on a near-black page lit by two glows of its own colours each
// (STORY_GLOWS), gains in gold, its Done the one white button.
export const STORY = {
  base: "#0B0E13",
  /** The base with none of it showing: where a fade into it starts. */
  baseClear: "rgba(11,14,19,0)",
  ink: "#FFFFFF",
  soft: "rgba(255,255,255,0.74)",
  gain: GOLD_DARK,
  line: "rgba(255,255,255,0.14)",
  barOn: "#FFFFFF",
  barIdle: "rgba(255,255,255,0.28)",
  tile: "rgba(255,255,255,0.07)",
  tileEdge: "rgba(255,255,255,0.08)",
  pill: "rgba(255,255,255,0.16)",
  pillEdge: "rgba(255,255,255,0.18)",
  done: "#FFFFFF",
  doneInk: "#111214",
  radarGrid: "rgba(255,255,255,0.2)",
  radarLine: AURORA.sky,
  radarFill: "rgba(112,226,255,0.3)",
  track: "rgba(255,255,255,0.14)",
} as const;

/** A story page's glows: where each sits (fractions of the page across and
 *  down), how far it reaches (a fraction of the way to the page's farthest
 *  corner, as a CSS radial-gradient's stop), its colour and its strength. */
export type StoryGlow = { x: number; y: number; reach: number; color: string; opacity: number };
export const STORY_GLOWS: Record<"overview" | "records" | "exercises" | "muscles", readonly StoryGlow[]> = {
  overview: [
    { x: 0.12, y: 0.08, reach: 0.52, color: ACCT, opacity: 0.55 },
    { x: 0.92, y: 0.7, reach: 0.55, color: "#3AA7E3", opacity: 0.55 },
  ],
  records: [
    { x: 0.5, y: 0.16, reach: 0.48, color: GOLD, opacity: 0.55 },
    { x: 0.08, y: 0.92, reach: 0.5, color: "#FF9500", opacity: 0.32 },
  ],
  exercises: [
    { x: 0.88, y: 0.1, reach: 0.5, color: "#A27BF5", opacity: 0.55 },
    { x: 0.06, y: 0.78, reach: 0.5, color: "#E35DF0", opacity: 0.32 },
  ],
  muscles: [
    { x: 0.18, y: 0.16, reach: 0.5, color: AURORA.aqua, opacity: 0.5 },
    { x: 0.92, y: 0.84, reach: 0.52, color: "#2F86FF", opacity: 0.45 },
  ],
};

// ─── The pages after Finish ───────────────────────────────────────────────────
// What opens once a workout's finished (components/summary; user pick, the
// "Workout Complete Redesign" canvas's first row and its A pages, 2026-12-10):
// the app's own page in light and dark, the celebrations playing over its
// first. The story above is what a group sees of a workout shared to it.
// A stat's tile is the page's colour inside its card; the accent and gold
// are washed on for a chip or a mark's circle; the page dots are the ink at
// a share, the open one solid.
export const SUMMARY = {
  light: {
    tile: APP_LIGHT.bg,
    wash: "rgba(97,242,189,0.16)",
    goldWash: "rgba(255,198,31,0.18)",
    tickHalo: "rgba(97,242,189,0.14)",
    dotOn: "#53545F",
    dotIdle: "rgba(30,39,56,0.1)",
    radarFill: "rgba(97,242,189,0.28)",
    /** The page with none of it showing: where the fade under the buttons starts. */
    bgClear: "rgba(237,241,246,0)",
  },
  dark: {
    tile: APP_DARK.bg,
    wash: "rgba(97,242,189,0.16)",
    goldWash: "rgba(255,211,92,0.16)",
    tickHalo: "rgba(97,242,189,0.14)",
    dotOn: "#F3F4F6",
    dotIdle: "rgba(255,255,255,0.12)",
    radarFill: "rgba(97,242,189,0.28)",
    bgClear: "rgba(17,18,20,0)",
  },
} as const;

export function summaryInk(isDark: boolean) {
  return isDark ? SUMMARY.dark : SUMMARY.light;
}

// The celebrations a story opens with (components/celebrations; user picks,
// 2026-12-10): the party colours of the confetti, streamers and sparkles, the
// golds of Gold Rush, the ripple's rings and each firework's colour and its
// lighter core.
export const CELEBRATION = {
  party: [ACCT, AURORA.aqua, GOLD, "#FF5300", "#A27BF5", "#FF6F9E", "#2F86FF"],
  sparkle: [GOLD, ACCT, AURORA.aqua, "#A27BF5", "#FF6F9E"],
  gold: [GOLD, GOLD_DARK, "#F5C84C", "#FFE58A", "#E8A800", "#FFB800"],
  ripple: [ACCT, AURORA.aqua, "#5EE08F", "#3AA7E3"],
  fireworks: [[ACCT, "#C9FFEA"], [AURORA.aqua, "#DDF5FF"], [GOLD, "#FFF0BF"], [AURORA.orchid, "#FFE0FF"], [ACCT, "#FFFFFF"]],
  /** On a light page, where the pale cores vanish: each core a deeper shade
   *  of its colour, the last burst's crackle green. */
  fireworksOnLight: [[ACCT, ACCT_DEEP], [AURORA.aqua, "#1F8FC4"], [GOLD, "#E8A800"], [AURORA.orchid, "#C24BD6"], [ACCT, ACCT_DEEP]],
} as const;

// ─── The app tour ─────────────────────────────────────────────────────────────
// Its pop-ups over the dimmed pages (components/tour; the draft canvas approved
// 2026-12-11, "follow our current app design colours and have a glassy effect").
// Each step's round orb is one of Home's pastel bubbles in the colour of the
// part of the app it's about, and that colour glows softly behind the pop-up's
// glass: green and aqua and lilac are Home's own three, the rest made as they
// are, Progress in its compare blue, the Trainer tab in the chat orchid.
export const TOUR_ORBS = {
  green: ORB_PASTELS.green,
  aqua:  ORB_PASTELS.aqua,
  lilac: ORB_PASTELS.blush,
  blue:  pastelOrb(["#E2E4FF", "#C0C4FF"], COMPARE_BLUE_INK, COMPARE_BLUE),
  pink:  pastelOrb(["#FBE3FF", "#F3C2FF"], CHAT_ORCHID_INK, "#E682F5"),
  gold:  pastelOrb(["#FFF1C4", "#FFDC7D"], "#8A5A00", "#FFC63C"),
};

// What else the tour is drawn in. The dim is deeper than a sheet's
// (SHEET_DIM): it has to set off the one thing lit. `glow` is how strongly a
// step's colour lies behind the glass; `card` a picture of the app inside a
// pop-up; `tip` a tip, with the `bulb`; `segment` a step still to come;
// `quiet`, `faint` and `rest` the greys in the pictures.
export const TOUR = {
  light: {
    dim: "rgba(16,22,36,0.46)",
    glow: 0.5,
    body: "#4A566B",
    card: "rgba(255,255,255,0.93)",
    cardEdge: "rgba(255,255,255,0.85)",
    cardShade: { shadowColor: "#6E7D98", shadowOpacity: 0.2 },
    tip: "rgba(255,250,235,0.86)",
    tipEdge: "rgba(255,255,255,0.95)",
    bulb: "#D98A00",
    segment: "rgba(30,39,56,0.13)",
    quiet: "rgba(30,39,56,0.07)",
    faint: "rgba(30,39,56,0.5)",
    rest: "#BCC3D1",
  },
  dark: {
    dim: "rgba(0,0,0,0.52)",
    glow: 0.42,
    body: "#C2C6CE",
    card: "rgba(22,23,27,0.72)",
    cardEdge: CARD_EDGE_DARK,
    cardShade: { shadowColor: CARD_SHADE_DARK, shadowOpacity: 0.3 },
    tip: "rgba(255,191,15,0.14)",
    tipEdge: "rgba(255,205,80,0.2)",
    bulb: GOLD,
    segment: "rgba(255,255,255,0.16)",
    quiet: "rgba(255,255,255,0.09)",
    faint: "rgba(243,244,246,0.5)",
    rest: "#44474F",
  },
} as const;

export function tourInk(isDark: boolean) {
  return isDark ? TOUR.dark : TOUR.light;
}

/** The round tick on the tour's last pop-up: the accent, lit from its top
 *  left. */
export const TOUR_TICK = ["#7DF7CF", ACCT] as const;

// ─── Legacy colours (pre-design-token era) ────────────────────────────────────
export const Colors = {
  // Main backgrounds
  background: '#000000',        // Main screen background — update me
  backgroundSecondary: '#111111', // Cards, panels behind glass — update me
  surface: '#1A1A1A',           // Elevated surfaces — update me

  // Brand colours
  primary: '#FFFFFF',           // Primary action colour — update me
  primaryMuted: '#CCCCCC',      // Softer version of primary — update me
  accent: '#FFFFFF',            // Accent / highlight colour — update me

  // Text
  textPrimary: '#FFFFFF',       // Main text — update me
  textSecondary: '#999999',     // Subtext, labels — update me
  textMuted: '#555555',         // Placeholder, disabled — update me

  // Feedback
  success: '#34C759',           // iOS green — fine to keep
  error: '#FF3B30',             // iOS red — fine to keep
  warning: '#FF9500',           // iOS orange — fine to keep

  // Glass fallback (used on Android / iOS < 26)
  glassFallback: 'rgba(255,255,255,0.12)',
  glassFallbackDark: 'rgba(0,0,0,0.4)',
};

export const FontFamily = {
  regular: 'Nunito_400Regular',
  semibold: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
};
