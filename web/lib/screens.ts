// The app screenshots the site shows. Until one is added it draws a placeholder
// in its place.
//
// To add one: put the PNG in web/public/screens/ (a straight iPhone
// screenshot, portrait) and set its `src` to "/screens/<file name>".

export type Screen = { label: string; src: string | null };

export const SCREENS = {
  /** Hero, front phone: the Workout tab with today's workout. */
  workout: { label: "Today's workout", src: null },
  /** Hero, back phone: the Home tab. */
  home: { label: "Home", src: null },
  /** Logging: a workout part way through, sets ticked with last time beside them. */
  sets: { label: "Logging sets", src: null },
  /** Programs: a program's week, or the Program Builder. */
  programs: { label: "Programs", src: null },
  /** Progress: a lift's chart with its PRs. */
  progress: { label: "Progress", src: null },
  /** For trainers, one per item beside the phone (components/TrainerShowcase.tsx): */
  /** sending a program: the send sheet, people and groups ticked. */
  trainerSend: { label: "Sending a program", src: null },
  /** a program a client sent for review, open to check. */
  trainerReview: { label: "Reviewing a program", src: null },
  /** a group's page with its Group Activity. */
  trainerGroup: { label: "A group's Group Activity", src: null },
  /** a chat, one to one or a group's. */
  trainerChat: { label: "Messages", src: null },
} satisfies Record<string, Screen>;
