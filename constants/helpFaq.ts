// constants/helpFaq.ts
//
// Help & FAQ, as text alone: the app's page (app/help-faq.tsx) and the
// website's Support page (web/) both show it. Plain data, no imports.

// Every answer names things exactly as the app labels them (buttons, Settings
// rows, tab names), so someone can follow it without guessing. When a label or
// flow changes, the matching answer here has to change with it.
//
// Copy rule: no em dashes. Use a period, a comma or "like" instead.
export const HELP_FAQ_SECTIONS: { title: string; items: { q: string; a: string }[] }[] = [
  {
    title: "Getting Started",
    items: [
      {
        q: "How do I create a program?",
        a: "On Home, tap New Program. Give it a name, set how many weeks it runs and how many days are in the cycle, then mark each day as Training or Rest and name your workouts. Add exercises to each workout day and tap Create Program. Choose Set as Active to start following it straight away.",
      },
      {
        q: "How do I switch to a different program?",
        a: "Open My Programs from Home and tap the program you want, then choose Make Active Program. It starts from today. Only one program can be active at a time, so the one you were following is set aside.",
      },
      {
        q: "How do I start today's workout?",
        a: "Open the Workout tab, where today's workout from your active program is ready to go. Tap Start at the top to begin timing the session, tick off each set as you finish it, and tap Complete Workout when you're done.",
      },
      {
        q: "Can I work out without a program?",
        a: "Yes. Start a Custom Workout from the Workout tab (if you have an active program, tap + at the bottom right, then Workout Options), give it a name and add exercises as you go. With an active program, you can also choose to add that workout to it.",
      },
    ],
  },
  {
    title: "Workouts",
    items: [
      {
        q: "How do I do a different workout today?",
        a: "On the Workout tab, tap + at the bottom right, then Workout Options and Change Workout Day. Pick any day from your active program or one of your other programs, or choose Rest Day. If today's workout is already under way, you're asked first, since changing the day deletes what you've logged in it.",
      },
      {
        q: "How do I log a workout I forgot to record?",
        a: "On Home, tap View Journal. Tap the day on the calendar and choose the workout you did, then fill in your sets. Tapping a day that already has a workout opens that workout instead.",
      },
      {
        q: "How do the timer and stopwatch work?",
        a: "Tap the timer icon at the top right of the Workout tab. The Timer counts down: tap the time to type your own, or use -15s and +15s, then tap Start. The Stopwatch counts up from zero.",
      },
      {
        q: "What is Focus Mode?",
        a: "Focus Mode shows one exercise at a time, with buttons to move to the previous or next one. Turn it on or off from + at the bottom right of the Workout tab, under Workout Options, or with Workout Focus Mode in Settings. You can switch part-way through a workout.",
      },
      {
        q: "What does Auto-Fill Sets do?",
        a: "When Auto-Fill Sets is on in Settings, typing a weight or number of reps on the Workout tab copies it into the sets below that you haven't ticked yet. Sets you've already ticked are never changed.",
      },
      {
        q: "How do I favourite an exercise?",
        a: "When adding exercises, tap the star on an exercise's picture. Your favourites appear at the top of the list, and the star filter beside the muscle groups shows only your favourites.",
      },
      {
        q: "Can I add my own exercises?",
        a: "Yes. When adding exercises, tap Create Custom Exercise. It's saved alongside the built-in exercises, ready for next time.",
      },
    ],
  },
  {
    title: "Schedule & Rest Days",
    items: [
      {
        q: "I can't train today. What are my options?",
        a: "Tap the day in This Week's Schedule on Home, or choose Rest Day under Change Workout Day on the Workout tab. Make Rest Day skips that workout and keeps the rest of your week as planned. Move to Tomorrow pushes it back a day, and your next rest day takes up the change so your program still finishes on time. Tap the day on Home again to undo either one.",
      },
      {
        q: "I missed a workout. Can I make it a rest day?",
        a: "Yes. Tap it in This Week's Schedule on Home and choose Make Rest Day, or, for any earlier date, tap it on the Journal calendar and choose Rest Day. Nothing else in your program changes, and tapping the day again lets you undo it. Days you've already trained can't be changed.",
      },
      {
        q: "How do I pause my program?",
        a: "Open My Programs, tap your active program and choose Pause Program. Nothing is scheduled and the weeks stop counting until you tap Resume Program, which is also on the Workout tab. When you resume, you can carry on from where you paused or pick up with today's workout. If a week goes by with no workouts logged, Avenas pauses your program for you.",
      },
      {
        q: "My program is on the wrong day. How do I fix it?",
        a: "Open My Programs, tap your active program and choose Set Workout Date, then pick which day of the cycle today should be. Any workouts you moved to another day are reset at the same time.",
      },
    ],
  },
  {
    title: "Progress & Streaks",
    items: [
      {
        q: "What does the Progress tab show?",
        a: "The chart at the top shows your volume, reps or workout time over the range you pick. Tap a bar to see its total. Below it, Strength shows how each muscle group is progressing, and tapping an exercise charts it over time.",
      },
      {
        q: "How does my streak work?",
        a: "Your streak counts the days you open Avenas. Days with no workout scheduled, like rest days or while your program is paused, never break it. You can miss opening the app on one workout day and keep your streak, but a second missed workout day starts it again.",
      },
    ],
  },
  {
    title: "Trainers & Groups",
    items: [
      {
        q: "How do I connect with my trainer?",
        a: "On the Trainer tab, tap Connect a Trainer. Share your code or QR code, or scan or type in theirs. You're linked once they accept the request.",
      },
      {
        q: "How do I get feedback on a program?",
        a: "Tap Send a Program for Review at the top of the Trainer tab, or tap the program in My Programs and choose Send to Trainer. When they send it back, it appears under From Your Trainer. Tap Accept to use their version.",
      },
      {
        q: "What are groups?",
        a: "Trainers can put clients into a group to message everyone at once and send one program to the whole group. If you're invited to a group, the invite appears on your Trainer tab. Once you join, you can open the group's Programs and tap Send a Program for Review to have a trainer in the group look over one of yours.",
      },
      {
        q: "What is a group's Board?",
        a: "It's on the group's page, where its owner and trainers post messages, programs and polls for everyone in the group. Tap Join on a program to get your own copy in My Programs and choose when to start it, or tap View to look through it first. Not for you? Tap Decline: whoever posted it and the group's owner and trainers see that you declined, and Join stays there if you change your mind (tap Declined to undo it). If you've finished that program before, you get a new copy to start again and the finished one stays as it is. Tap an answer to vote in a poll, or View on one that's a program to look through it before you vote. If the group stops a program you're doing, your copy stays yours, and when the next one is posted you can tap Keep Going or Switch. The group can see who's doing a program (tap the faces for the list) and who picked each answer in a poll. Tap Joined on one you've joined to start it, open it in My Programs or say you're not doing it. Saying so, making another program active or making it inactive takes you off that list; start your copy again and you're back on it. Owners and trainers tap + next to Board to post something, and ··· on a program to cancel it for the group. A trainer pins and unpins their own posts; only the group's owner can pin over someone else's. Up to 3 polls can run at a time.",
      },
      {
        q: "Can I delete a message I sent?",
        a: "Yes, in any chat or group chat. Tap your message and choose Delete message. It's removed for everyone, and the chat shows that a message was deleted in its place. Tap someone else's message to report it.",
      },
      {
        q: "How do I switch between Gym User and Trainer?",
        a: "In Settings, open Profile, choose Gym User or Trainer under Account Type and tap Save changes. Switching from Trainer back to Gym User deletes your clients, groups and sent programs and disconnects you from your clients, so you'll be asked to confirm first. Everyone you're connected with gets a note on their Trainer tab saying you're no longer a trainer.",
      },
    ],
  },
  {
    title: "Account & Data",
    items: [
      {
        q: "Is my data backed up?",
        a: "Yes, while you're signed in. Your programs, workout history, journal and custom exercises back up to your account automatically, and come back when you sign in on another device. A few preferences, like favourite exercises and notification settings, stay on this device.",
      },
      {
        q: "How do I switch between kg and lbs?",
        a: "Use Units in Settings. Weights you've already logged are converted, so only the unit you see changes.",
      },
      {
        q: "How do I choose which notifications I get?",
        a: "Open Notifications in Settings to turn each kind on or off, like workout reminders, streak reminders, messages and group chats, and to set the time of your workout reminder. To mute one person or group, open their page and tap Mute notifications in the ⋯ menu (or the bell on your trainer's card). A bell with a line through it shows next to anyone you've muted.",
      },
      {
        q: "How do I delete my account?",
        a: "Tap Delete Account at the bottom of Settings. This permanently deletes your account and all of your data, and it can't be undone.",
      },
    ],
  },
];
