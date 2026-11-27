import { View, Text, StyleSheet, ScrollView } from "react-native";
import { BlurView } from "expo-blur";
import MaskedView from "../components/MaskedView";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scrollEndPadding } from "../constants/floatingBars";
import { useFloatingBarsReach } from "../hooks/useFloatingBars";
import NeuCard from "../components/NeuCard";
import { useTheme } from "../contexts/ThemeContext";
import { APP_LIGHT, APP_DARK, FontFamily } from "../constants/theme";
import BackButton, { BACK_TOP, BACK_SIZE } from "../components/BackButton";

const TP = APP_LIGHT.tp;

// Every statement here was checked against what the app and its database
// actually do (supabase/migrations, lib/cloud.ts, lib/push.ts, app.json). When a
// feature starts collecting, sharing or keeping something new, this has to
// change with it. No em dashes in the copy.
const SECTIONS: { heading: string; body: string }[] = [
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
      "Messages and sharing: messages you send to your connections and groups, programs you share or send for review, and the groups you create or join.\n\n" +
      "Reports: if you report a person or a message, the reason you give and a copy of the reported message.\n\n" +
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
      "People you connect with, and members of groups you join, can see your name, profile photo and account type, the messages you send them and any programs you share with them. They can see when you were last active only if Show Activity Status is on.\n\n" +
      "Members of groups you join can also see your wins in the group's Recent Wins: your personal records (the exercise and the weight or reps), your workout and streak milestones and the programs you finish, for 30 days, unless you turn off Share My Wins in Privacy & Security.\n\n" +
      "Trainers you connect with can also see your training data: your programs, workout history, journal entries and custom exercises, so they can follow your progress and coach you. Being in the same group doesn't share it, apart from your wins. It stops as soon as either of you removes the connection or blocks the other. Nobody else can see your training data.\n\n" +
      "Your profile photo is stored so it can be shown in the app, which means anyone who has its web link can view it.",
  },
  {
    heading: "7. Service Providers",
    body:
      "We rely on a small number of providers to run Avenas. Supabase hosts our database, sign in and file storage. Expo delivers push notifications, which pass through Apple to reach your phone. Apple and Google provide sign in if you choose to use them.\n\n" +
      "Anthropic provides the AI behind Insights and the Program Builder. Only after you agree to it, each question you ask is sent to Anthropic with the conversation so far and a summary of your training: your programs, the workouts you've logged and the exercises in them. The Program Builder also sends what you told it when it last built you a program, like your experience and any injuries, so it doesn't ask again. We never send it your name, email, photos, journal or messages.\n\n" +
      "Push notifications for messages include the sender's name and the start of the message. Each provider handles information under its own privacy policy.",
  },
  {
    heading: "8. How Long We Keep It",
    body: "We keep your information for as long as you have an account. When you delete your account, your profile, profile photo, training data, messages, connections, shared programs, the groups you own, the record of what you agreed to and the error reports, bug reports and ideas sent from your account are permanently deleted, along with any reports you've made. A report someone else made about you, including any message it quotes, is kept so we can act on it.\n\n" +
      "Your Insights and Program Builder conversations, and what the Program Builder remembers about you, stay on your phone. We keep a record of each AI request (when it was made, what kind it was and what it cost, never what you asked) so we can limit how much the AI is used, and it's deleted with your account.",
  },
  {
    heading: "9. Your Choices",
    body: "You can view and change your training data, name, email, photo and account type in the app at any time. You can turn off Show Activity Status and Share My Wins in Privacy & Security, choose which notifications you get in Notifications, mute people and groups from their pages, block people and remove connections. You can delete your account and all of its data with Delete Account in Settings. For a copy of your data or any other privacy request, contact us.",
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

export default function PrivacyPolicyScreen() {
  const insets = useSafeAreaInsets();
  // How far up the workout bar reaches, so the page scrolls clear of it.
  const barsReach = useFloatingBarsReach();
  const { isDark } = useTheme();
  const t = isDark ? APP_DARK : APP_LIGHT;

  return (
    <View style={[styles.root, { backgroundColor: t.bg }]}>
      <BackButton />

      <View pointerEvents="none" style={[styles.topGradient, { top: 0, height: insets.top + 10 }]}>
        <MaskedView style={StyleSheet.absoluteFill} maskElement={
          <LinearGradient
            colors={["black", "rgba(0, 0, 0, 0.8)", "rgba(0, 0, 0, 0.65)", "rgba(0, 0, 0, 0.5)", "rgba(0, 0, 0, 0.4)", "rgba(0, 0, 0, 0.3)", "rgba(0, 0, 0, 0.25)", "rgba(0, 0, 0, 0.1)", "transparent"]}
            locations={[0, 0.5, 0.6, 0.7, 0.75, 0.85, 0.9, 0.95, 1]}
            style={StyleSheet.absoluteFill}
          />
        }>
          <BlurView intensity={40} tint={isDark ? "dark" : "light"} style={StyleSheet.absoluteFill} />
        </MaskedView>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scroll, { paddingTop: insets.top + BACK_TOP, paddingBottom: scrollEndPadding(insets.bottom + 40, barsReach) }]}
      >
        <View style={styles.header}>
          <View style={{ width: 40 }} />
          <Text style={[styles.title, { color: t.tp }]}>Privacy Policy</Text>
          <View style={{ width: 40 }} />
        </View>

        <Text style={[styles.updated, { color: t.ts }]}>Last updated: November 2026</Text>

        <NeuCard dark={isDark} style={styles.card}>
          {SECTIONS.map((s, i) => (
            <View key={s.heading}>
              {i > 0 && <View style={[styles.divider, { backgroundColor: t.div }]} />}
              <View style={styles.section}>
                <Text style={[styles.heading, { color: t.tp }]}>{s.heading}</Text>
                <Text style={[styles.body, { color: t.tp }]}>{s.body}</Text>
              </View>
            </View>
          ))}
        </NeuCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root:         { flex: 1 },
  topGradient:  { position: "absolute", left: 0, right: 0, zIndex: 5 },
  scroll:       { paddingHorizontal: 20 },
  header:       { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12, height: BACK_SIZE },
  title:        { fontFamily: FontFamily.bold, fontSize: 18, color: TP },
  updated:      { fontFamily: FontFamily.regular, fontSize: 13, textAlign: "center", marginBottom: 20 },
  card:         { borderRadius: 18, marginBottom: 24 },
  section:      { paddingHorizontal: 18, paddingVertical: 18 },
  heading:      { fontFamily: FontFamily.bold, fontSize: 15, marginBottom: 8 },
  body:         { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 21 },
  divider:      { height: 1, marginHorizontal: 16 },
});
