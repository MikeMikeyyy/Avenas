// constants/legal.ts
//
// The Privacy Policy and Terms of Service, as text alone: the app's pages
// (app/privacy-policy.tsx, app/terms-of-service.tsx) and the website (web/)
// both show these, so the two never say different things. Plain data, no
// imports: the website reads this file as it is.

/** When the text below last changed, shown at its top. */
export const PRIVACY_UPDATED = "December 2026";

// Every statement here was checked against what the app and its database
// actually do (supabase/migrations, lib/cloud.ts, lib/push.ts, app.json). When a
// feature starts collecting, sharing or keeping something new, this has to
// change with it. No em dashes in the copy.
export const PRIVACY_SECTIONS: { heading: string; body: string }[] = [
  {
    heading: "1. About This Policy",
    body: "This policy explains what information Avenas collects, how it's used, who can see it and the choices you have. It applies to the Avenas app and the account you create in it.",
  },
  {
    heading: "2. Information You Give Us",
    body:
      "Account details: your name, email address and password, or the name and email Apple or Google share with us when you sign in with them. If you use Hide My Email with Apple, you can also add a contact email.\n\n" +
      "Profile: your profile photo if you add one, whether you use Avenas as a Gym User or a Trainer, and your preferred weight unit.\n\n" +
      "Training data: your programs, workout history, journal entries and custom exercises, including the weights, reps, dates and notes you record.\n\n" +
      "Messages and sharing: messages you send to your connections and groups, programs you share or send for review, workouts you share to a group, what you post on a group's Board, the programs you join or decline and the polls you answer there, and the groups you create or join.\n\n" +
      "Reports: if you report a person, a message or a post on a group's Board, the reason you give and a copy of the reported message or post.\n\n" +
      "Bug reports and ideas: what you write in Report a Bug or Request a Feature, with your app and iOS version, kept with your account so we can look into it and follow up.\n\n" +
      "Agreements: when you accept the Terms of Service or the Community Guidelines, we record which version you accepted and when, so we can show that you agreed to them.",
  },
  {
    heading: "3. Information Collected Automatically",
    body:
      "Activity status: while you use the app, we record when you were last active. People you're connected with can only see it if Show Activity Status is on in Privacy & Security.\n\n" +
      "Notifications: if you allow push notifications, we store your device's push token, which kinds of notifications you want and the people and groups you've muted, so we only deliver the ones you want.\n\n" +
      "Error reports: when something in the app goes wrong, it sends us a note of the error: what failed, on which screen, and your app and iOS version, with your account so we can look into it. The note is about the error itself, not your training data or messages.\n\n" +
      "Technical information: like most online services, our service providers may process technical details such as your IP address when the app connects to them.\n\n" +
      "We don't use analytics or advertising tools, we don't track you across other apps or websites, and we don't collect your location.",
  },
  {
    heading: "4. Information That Stays on Your Device",
    body: "Some things never leave your phone: photos and videos you add to custom exercises, your favourite exercises, your display settings and reminders, workouts you haven't finished yet, and your streak. The camera is only used to scan connect codes and to take photos for custom exercises.\n\n" +
      "If you use voice typing in a chat, the microphone is only on while the mic button is lit. Your iPhone turns what you say into text with Apple's speech recognition, on the phone itself where it can. The recording is never sent to us or kept; only the text you choose to send is.",
  },
  {
    heading: "5. How We Use Your Information",
    body:
      "We use your information to run your account and back up your training data, so it's there when you sign in on another device. It powers features like your history, previous set values, progress charts and reminders. It lets you connect with trainers, clients and groups, and delivers your messages, shared programs and notifications. We also use it to keep the community safe, including reviewing reports and preventing abuse such as spam connection requests.\n\n" +
      "If you use Insights or the Program Builder, we use your questions and a summary of your training to answer them with AI, once you've agreed to it (see Service Providers).\n\n" +
      "We use error reports, bug reports and ideas only to fix problems and improve Avenas.\n\n" +
      "We never sell your information or use it for advertising.",
  },
  {
    heading: "6. What Other People Can See",
    body:
      "People you connect with, and members of groups you join, can see your name, profile photo and account type, the messages you send them and any programs you share with them. They can see when you were last active only if Show Activity Status is on. While it's on, members of your groups can also see the name of the program you're running.\n\n" +
      "Everyone in a group can see what its owner and trainers post on its Board: messages, programs and polls. If you join a program there, the group can see that you're doing it, whether Show Activity Status is on or off. If you answer a poll, the group can see which answer you picked. If you decline a program there, whoever posted it and the group's owner and trainers can see that you declined it; the rest of the group can't.\n\n" +
      "Members of groups you join can also see your wins in the group's Group Activity: your personal records (the exercise and the weight or reps), your workout and streak milestones and the programs you finish, for 30 days. Group Activity also shows the group's totals for the last 7 days: how many workouts its members logged and how much weight they lifted between them. Every workout you log counts toward those totals, which don't say whose workouts they are or what's in them. If you turn off Share My Wins in Privacy & Security, your wins don't show and only workouts you share to the group count toward its totals.\n\n" +
      "When you share a finished workout to a group, its members can see it in the group's Group Activity for 30 days: the workout's name, how long it took, the weight you moved, your sets, your exercises and their best sets, your records and the muscles you worked. It goes only to the groups you pick, whether Share My Wins is on or off, and you can remove it at any time. Your notes and photos are never shared.\n\n" +
      "Trainers you connect with can also see your training data: your programs, workout history, journal entries and custom exercises, so they can follow your progress and coach you. Being in the same group doesn't share it, apart from what's listed above: the program you're running, the programs you join on its Board, your wins, the workouts you share there and the group's totals. It stops as soon as either of you removes the connection or blocks the other. Nobody else can see your training data.\n\n" +
      "Your profile photo is stored so it can be shown in the app, which means anyone who has its web link can view it.",
  },
  {
    heading: "7. Service Providers",
    body:
      "We rely on a small number of providers to run Avenas. Supabase hosts our database, sign in and file storage. Expo delivers push notifications, which pass through Apple to reach your phone. Apple and Google provide sign in if you choose to use them.\n\n" +
      "Anthropic provides the AI behind Insights and the Program Builder. Only after you agree to it, each question you ask is sent to Anthropic with the conversation so far and a summary of your training: your programs, the workouts you've logged and the exercises in them. The Program Builder also sends what you told it when it last built you a program, like your experience and any injuries, so it doesn't ask again. We never send it your name, email, photos, journal or messages.\n\n" +
      "Push notifications for messages, and for posts on a group's Board, include the sender's name and the start of what they wrote. Each provider handles information under its own privacy policy.",
  },
  {
    heading: "8. How Long We Keep It",
    body: "We keep your information for as long as you have an account. When you delete your account, your profile, profile photo, training data, messages, connections, shared programs, what you've posted, joined, declined and answered on a group's Board, the groups you own, the record of what you agreed to and the error reports, bug reports and ideas sent from your account are permanently deleted, along with any reports you've made. A report someone else made about you, including any message or post it quotes, is kept so we can act on it.\n\n" +
      "Your Insights and Program Builder conversations, and what the Program Builder remembers about you, stay on your phone. We keep a record of each AI request (when it was made, what kind it was and what it cost, never what you asked) so we can limit how much the AI is used, and it's deleted with your account.",
  },
  {
    heading: "9. Your Choices",
    body: "You can view and change your training data, name, email, photo and account type in the app at any time. You can turn off Show Activity Status and Share My Wins in Privacy & Security, remove a workout you've shared from a group's Group Activity, leave a program you joined, undo declining one, or take back your answer to an open poll on a group's Board, choose which notifications you get in Notifications, mute people and groups from their pages, block people and remove connections. You can delete your account and all of its data with Delete Account in Settings. For a copy of your data or any other privacy request, contact us.",
  },
  {
    heading: "10. Security",
    body: "Your data travels over encrypted connections, and our database only lets your training data be reached by your own account and by trainers you're connected with. No system is completely secure, so please use a strong password and keep your phone locked.",
  },
  {
    heading: "11. Children",
    body: "Avenas isn't intended for children under 13, and we don't knowingly collect information from them. If you think a child has given us information, contact us and we'll delete it.",
  },
  {
    heading: "12. Changes to This Policy",
    body: "We may update this policy as Avenas changes. The date at the top of this page shows when it was last updated, and if a change is significant we'll let you know in the app.",
  },
  {
    heading: "13. Contact",
    body: "Questions or requests about your privacy? Email privacy@avenas.com.",
  },
];

/** When the text below last changed, shown at its top. */
export const TERMS_UPDATED = "September 2026";

// Written to match the app as it ships: accounts with cloud backup, trainer and
// group features, and the zero-tolerance community rules users also accept in
// constants/community.ts (Apple Guideline 1.2), which section 6 must agree with.
// Bump TERMS_VERSION (constants/onboarding.ts) after a material change: new
// sign-ups accept and record the new version, but nothing asks existing
// accounts again yet (see the note there). No em dashes in the copy.
export const TERMS_SECTIONS: { heading: string; body: string }[] = [
  {
    heading: "1. Agreement",
    body: "These Terms are an agreement between you and Avenas. By creating an account or using the app, you agree to them and to our Privacy Policy. If you don't agree, please don't use Avenas.",
  },
  {
    heading: "2. Who Can Use Avenas",
    body: "You must be at least 13 years old to use Avenas. If you're under the age of adulthood where you live, you need permission from a parent or guardian.",
  },
  {
    heading: "3. Your Account",
    body: "You're responsible for your account and for keeping your sign in details secure. Keep your details accurate, and contact us if you think someone else has used your account. You can delete your account at any time with Delete Account in Settings.",
  },
  {
    heading: "4. Using the App",
    body: "Avenas is for tracking your own training and, if you choose, working with trainers, clients and groups. Please don't misuse it. That includes breaking the law, trying to access other people's accounts or data, interfering with how the app works, sending spam or unwanted connection requests, or copying or reselling the app.",
  },
  {
    heading: "5. Your Content",
    body: "You own the programs, workouts, journal entries, custom exercises, messages and photos you create. You give Avenas permission to store, back up and display that content only as needed to run the app for you, including showing it to the people you choose to share it with. You're responsible for what you share and for having the right to share it.",
  },
  {
    heading: "6. Community Rules",
    body: "Messaging, groups and program sharing connect you with other people, so our Community Guidelines apply whenever you use them. There is zero tolerance for objectionable content or abusive behaviour. You can report or block anyone, and we review every report and act within 24 hours. We may remove content and suspend or permanently remove accounts that break these rules.",
  },
  {
    heading: "7. Trainers and Clients",
    body: "Avenas connects people but doesn't employ, vet or endorse trainers. Any coaching relationship is between you and the other person, and trainers are responsible for the programs and advice they give. Use your own judgement before following a program from anyone.",
  },
  {
    heading: "8. Health and Safety",
    body: "Avenas doesn't give medical advice and isn't a substitute for a doctor or qualified professional. Check with one before starting a new exercise program, especially if you have an injury or health condition. Stop and get help if you feel pain, dizziness or discomfort while training. You train at your own risk.",
  },
  {
    heading: "9. Changes to the App",
    body: "We're always improving Avenas, so features may be added, changed or removed, and sometimes you'll need to update the app to keep using it. We aim to keep things running smoothly but can't promise the app will always be available or free of errors. We back up your training data while you're signed in, but please don't rely on Avenas as your only record.",
  },
  {
    heading: "10. Ending Your Use",
    body: "You can stop using Avenas and delete your account at any time. We may suspend or close accounts that break these Terms or the Community Guidelines, or when the law requires us to.",
  },
  {
    heading: "11. Disclaimers and Liability",
    body: "Avenas is provided “as is” and “as available”, without warranties of any kind. To the fullest extent the law allows, Avenas isn't liable for any injury, loss of data or indirect loss arising from your use of the app, or for anything another user says, shares or does. Nothing in these Terms limits rights you have under consumer law that can't be excluded.",
  },
  {
    heading: "12. Apple",
    body: "These Terms are between you and Avenas, not Apple. Apple isn't responsible for the app or its content, and your use of Avenas must also follow the App Store's usage rules.",
  },
  {
    heading: "13. Changes to These Terms",
    body: "We may update these Terms from time to time. The date at the top of this page shows the latest version, and if a change is significant we'll ask you to review it in the app. Continuing to use Avenas after an update means you accept the new Terms.",
  },
  {
    heading: "14. Contact",
    body: "Questions about these Terms? Email support@avenas.com.",
  },
];
