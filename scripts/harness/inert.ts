// The app's backup scheduler and reminders made to do nothing, for a script
// that loads a module saving sessions (utils/programFinish.ts, which
// utils/importStore.ts uses): the real ones load react-native and Supabase,
// and neither decides anything a script checks. IMPORT THIS before the app's
// modules, after ./app.ts.

import { stubModule } from "./app";

stubModule({ file: "lib/syncManager.ts" }, {
  scheduleCloudPush: () => {},
  flushCloudPush: () => {},
  pushOwedBackup: async () => {},
});
stubModule({ file: "utils/notificationScheduler.ts" }, {
  resyncScheduledNotifications: () => {},
  // A program ending by itself earns its achievement (utils/programFinish.ts).
  notifyAchievement: () => {},
});
