// A group's photo, or the people icon when it has none (migration 0030).
//
// One component because a group appears in five places — the hub list, the gym
// user's list, the invite card, the group page's banner and its chat header —
// and a photo that showed up in some of them would read as a different group in
// the others. Without a photo it's the people icon on a pale circle in the
// group's own colour, picked from its id (constants/theme.ts avatarColors), so
// it's the same group colour in all five and a list of groups isn't all green
// (user request, 2026-10-28; it was the accent's tint for every group). On
// iOS 26 that circle is glass, its colour behind it (components/GlassOrb.tsx;
// user request, 2026-12-23: "even group icons that are pastel with no picture
// added, i want that glass"), so a row holding one fades its words as it's
// pressed, never the circle; in something that fades by its opacity it's
// `flat`.

import { StyleSheet } from "react-native";
import { Image } from "expo-image";

import GlassOrb from "../GlassOrb";
import PeopleIcon from "../icons/PeopleIcon";
import { avatarColors } from "../../constants/theme";
import { SUPABASE_URL } from "../../lib/supabase";
import { isShowablePhoto } from "../../utils/photoLinks";

export default function GroupAvatar({ uri, size, isDark, colorKey, flat = false, dimmed = false }: {
  uri?: string;
  size: number;
  isDark: boolean;
  /** The group's id: it picks the group's colour. */
  colorKey?: string;
  /** No glass: in something that fades by its opacity (the tour's pictures). */
  flat?: boolean;
  /** Can't be picked just now: its line fades round it, and this with it. */
  dimmed?: boolean;
}) {
  const radius = size / 2;

  // Only from this project's storage or this phone (utils/photoLinks.ts).
  if (isShowablePhoto(uri, SUPABASE_URL)) {
    return (
      <Image
        source={{ uri }}
        style={[{ width: size, height: size, borderRadius: radius }, dimmed && styles.dimmed]}
        contentFit="cover"
        transition={150}
      />
    );
  }

  const { bg, ink, tint } = avatarColors(colorKey, isDark, "group");
  return (
    <GlassOrb size={size} color={tint} fill={bg} flat={flat} dimmed={dimmed}>
      {/* Roughly half the circle, which is where the icon sat at every size
          these surfaces used before this component existed. */}
      <PeopleIcon size={Math.round(size * 0.53)} color={ink} />
    </GlassOrb>
  );
}

const styles = StyleSheet.create({
  dimmed: { opacity: 0.45 },
});
