// constants/tabIcons.ts
//
// The tab bar's icons as drawings: a viewBox and the shapes in it, painted in
// one colour. The app's own bar draws them with react-native-svg
// (components/DrawnIcon.tsx). Apple's bar, which the app shows on iOS 26 and
// later (app/(tabs)/_layout.tsx), can only show images, so
// scripts/build-tab-icons.ts renders these same drawings into
// assets/images/tab-icons/. After changing a drawing, run
//
//   npx tsx scripts/build-tab-icons.ts
//
// or Apple's bar keeps showing the old icon.
//
// Plain data with no React Native in it, so the script can read it in Node.

/** A drawing in one colour: stroked at `stroke.width` (with round ends and
 *  corners when `round`), or filled when there's no `stroke`. */
export type IconDrawing = {
  viewBox: string;
  stroke?: { width: number; round?: boolean };
  paths: string[];
  circles?: { cx: number; cy: number; r: number }[];
};

/** The size a tab icon is drawn at, in points, in either bar. */
export const TAB_ICON_SIZE = 24;

export const HOME_ICON: IconDrawing = {
  viewBox: "0 0 256 256",
  paths: [
    "M219.31,108.68l-80-80a16,16,0,0,0-22.62,0l-80,80A15.87,15.87,0,0,0,32,120v96a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V160h32v56a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V120A15.87,15.87,0,0,0,219.31,108.68ZM208,208H160V152a8,8,0,0,0-8-8H104a8,8,0,0,0-8,8v56H48V120l80-80,80,80Z",
  ],
};

/** The app's one dumbbell, drawn everywhere by components/DumbbellIcon.tsx. */
export const DUMBBELL_ICON: IconDrawing = {
  viewBox: "0 0 24 24",
  stroke: { width: 1.5 },
  paths: [
    "M15.5 9L15.5 15C15.5 15.465 15.5 15.6975 15.5511 15.8882C15.6898 16.4059 16.0941 16.8102 16.6118 16.9489C16.8025 17 17.035 17 17.5 17C17.965 17 18.1975 17 18.3882 16.9489C18.9059 16.8102 19.3102 16.4059 19.4489 15.8882C19.5 15.6975 19.5 15.465 19.5 15V9C19.5 8.53501 19.5 8.30252 19.4489 8.11177C19.3102 7.59413 18.9059 7.18981 18.3882 7.05111C18.1975 7 17.965 7 17.5 7C17.035 7 16.8025 7 16.6118 7.05111C16.0941 7.18981 15.6898 7.59413 15.5511 8.11177C15.5 8.30252 15.5 8.53501 15.5 9Z",
    "M4.5 9L4.5 15C4.5 15.465 4.5 15.6975 4.55111 15.8882C4.68981 16.4059 5.09413 16.8102 5.61177 16.9489C5.80252 17 6.03501 17 6.5 17C6.96499 17 7.19748 17 7.38823 16.9489C7.90587 16.8102 8.31019 16.4059 8.44889 15.8882C8.5 15.6975 8.5 15.465 8.5 15V9C8.5 8.53501 8.5 8.30252 8.44889 8.11177C8.31019 7.59413 7.90587 7.18981 7.38823 7.05111C7.19748 7 6.96499 7 6.5 7C6.03501 7 5.80252 7 5.61177 7.05111C5.09413 7.18981 4.68981 7.59413 4.55111 8.11177C4.5 8.30252 4.5 8.53501 4.5 9Z",
    "M5 10H4C2.89543 10 2 10.8954 2 12C2 13.1046 2.89543 14 4 14H5M9 12H15M19 14H20C21.1046 14 22 13.1046 22 12C22 10.8954 21.1046 10 20 10H19",
  ],
};

export const PROGRESS_ICON: IconDrawing = {
  viewBox: "0 0 24 24",
  stroke: { width: 2, round: true },
  paths: ["M3 3v16a2 2 0 0 0 2 2h16", "M18 17V9", "M13 17V5", "M8 17v-3"],
};

export const USERS_ICON: IconDrawing = {
  viewBox: "0 0 24 24",
  stroke: { width: 2, round: true },
  paths: [
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",
    "M16 3.128a4 4 0 0 1 0 7.744",
    "M22 21v-2a4 4 0 0 0-3-3.87",
  ],
  circles: [{ cx: 9, cy: 7, r: 4 }],
};

/** The tabs in the bar's order, by route name, and the word under each. */
export const TAB_NAMES = ["home", "workout", "progress", "trainer-hub"] as const;
export type TabName = (typeof TAB_NAMES)[number];

export const TAB_LABELS: Record<string, string> = {
  home: "Home",
  workout: "Workout",
  progress: "Progress",
  "trainer-hub": "Trainer",
};

/** Each tab's icon, by its route name. The image files Apple's bar shows are
 *  named the same (assets/images/tab-icons/<route>.png). */
export const TAB_ICONS: Record<string, IconDrawing> = {
  home: HOME_ICON,
  workout: DUMBBELL_ICON,
  progress: PROGRESS_ICON,
  "trainer-hub": USERS_ICON,
};
