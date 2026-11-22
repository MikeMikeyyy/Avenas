// The Program Builder: the AI asks about your goal, schedule and gym, then
// builds a program and opens it in the builder to check and save (user ask,
// 2026-11-13). From the Build with AI card on My Programs, or from Insights
// when a program was asked for there (Continue in Program Builder, its chat's
// id in `chat`: opened and answered). The chat is
// components/ai/AiChatScreen.tsx (docs/ARCHITECTURE.md "AI"), shared with
// Insights; its chats are its own (AI_BUILDER_CHATS_BY_ACCOUNT_KEY).

import { useLocalSearchParams } from "expo-router";

import AiChatScreen, { type AiChatConfig } from "../components/ai/AiChatScreen";
import BuilderMark from "../components/icons/BuilderMark";
import { AI_BUILDER_CHATS_BY_ACCOUNT_KEY } from "../constants/ai";

const BUILDER: AiChatConfig = {
  kind: "builder",
  name: "Program Builder",
  Mark: BuilderMark,
  intro: "Let's build you a program. I'll ask a few quick questions about your goal, your schedule and your gym, then build it for you to check and save. First up: what are you training for?",
  suggestions: ["Build muscle", "Get stronger", "Lose fat", "General fitness"],
  suggestOnlyAtStart: true,
  placeholder: "Type your answer…",
  waitingLines: ["Thinking…", "Looking at your training…", "Planning the next question…"],
  chatsKey: AI_BUILDER_CHATS_BY_ACCOUNT_KEY,
  // Someone it's built for before isn't asked it all again (user ask,
  // 2026-11-22), and can ask for a few kinds of program to pick from.
  returning: {
    intro: "Welcome back. I've kept what you told me last time, so this will be quick. What would you like from this program? If you're not sure, I can suggest a few options.",
    suggestions: ["Suggest some options", "Build muscle", "Get stronger", "Lose fat", "General fitness"],
  },
  handoverIntro: "Let's build you a program. I've brought over what you asked for in Insights, so I'll pick up from there.",
};

export default function ProgramBuilderScreen() {
  const { chat } = useLocalSearchParams<{ chat?: string }>();
  return <AiChatScreen config={BUILDER} openChatId={typeof chat === "string" ? chat : undefined} />;
}
