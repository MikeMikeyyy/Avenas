// The website's fixed facts about the app.

/** Avenas' App Store ID, the same as APP_STORE_ID in lib/appConfig.ts (that
 *  file can't be shared: it loads the app's Supabase client). It never changes. */
export const APP_STORE_ID = "6760699751";
export const APP_STORE_URL = `https://apps.apple.com/app/id${APP_STORE_ID}`;

/** The address the app gives for support (constants/community.ts). */
export const SUPPORT_EMAIL = "support@avenas.com";

export const SITE_NAME = "Avenas";
export const SITE_DESCRIPTION =
  "Your workouts, programs and progress, all in one beautifully simple place. A workout tracker for iPhone, with a trainer or on your own.";
