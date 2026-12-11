import { Ionicons } from "@expo/vector-icons";

/** A program's mark, everywhere programs are: Home's My Programs button, the
 *  Trainer tab, groups and chats (dots and lines). */
export default function ProgramsIcon({ size = 24, color = "#000" }: { size?: number; color?: string }) {
  return <Ionicons name="list-outline" size={size} color={color} />;
}
