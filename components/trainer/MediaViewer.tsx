// A chat's photo or video opened full screen (user request, 2026-12-02:
// "opened to fullscreen in the chat so people can review it"), over the whole
// thread, header included, on black.
//
//   a photo   pinch to zoom, up to 4 times (the iPhone's own zooming scroll
//             view, so it feels as Photos does), a double tap zooming in on
//             where it landed and out again, and a pull down from unzoomed
//             closing it;
//   a video   plays at once, with the phone's own controls.
//
// The X in the top right corner closes it, a GlassButton as every button that
// stays put over a page. Drawn over the thread inside the screen, never a
// Modal (each chat's one is its SimpleSheet). The black and the picture fade
// in on a layer of their own; the glass X isn't under it (glass draws wrongly
// under a fading parent).

import { useRef } from "react";
import { ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from "react-native";
import { Pressable } from "../Touchables";
import Reanimated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { useVideoPlayer, VideoView } from "expo-video";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";

import GlassButton from "../GlassButton";
import { BACK_SIZE } from "../BackButton";
import { MEDIA_BACKDROP, ON_FILL } from "../../constants/theme";
import type { MediaAttachment } from "../../constants/chat";

/** How far a photo zooms, and how far a double tap takes it. */
const MAX_ZOOM = 4;
const TAP_ZOOM = 2.5;
/** Two taps this close are a double tap. */
const DOUBLE_TAP_MS = 260;
/** Pulled down this far from unzoomed, it closes. */
const PULL_TO_CLOSE = 90;

function ViewerPhoto({ uri, cacheKey, onClose }: { uri: string; cacheKey?: string; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Read in handlers only: how far it's zoomed now, and the last tap's time.
  const zoom = useRef(1);
  const lastTap = useRef(0);

  const onTap = (x: number, y: number) => {
    const now = Date.now();
    if (now - lastTap.current > DOUBLE_TAP_MS) {
      lastTap.current = now;
      return;
    }
    lastTap.current = 0;
    if (zoom.current > 1.01) {
      scrollRef.current?.scrollResponderZoomTo({ x: 0, y: 0, width, height, animated: true });
    } else {
      const w = width / TAP_ZOOM;
      const h = height / TAP_ZOOM;
      scrollRef.current?.scrollResponderZoomTo({ x: x - w / 2, y: y - h / 2, width: w, height: h, animated: true });
    }
  };

  return (
    <ScrollView
      ref={scrollRef}
      style={StyleSheet.absoluteFill}
      contentContainerStyle={{ width, height }}
      maximumZoomScale={MAX_ZOOM}
      minimumZoomScale={1}
      centerContent
      bouncesZoom
      alwaysBounceVertical
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
      scrollEventThrottle={32}
      onScroll={e => { zoom.current = e.nativeEvent.zoomScale ?? 1; }}
      onScrollEndDrag={e => {
        if ((e.nativeEvent.zoomScale ?? 1) <= 1.01 && e.nativeEvent.contentOffset.y < -PULL_TO_CLOSE) onClose();
      }}
    >
      <Pressable onPress={e => onTap(e.nativeEvent.locationX, e.nativeEvent.locationY)} accessibilityRole="image" accessibilityLabel="Photo">
        <Image source={{ uri, cacheKey }} style={{ width, height }} contentFit="contain" />
      </Pressable>
    </ScrollView>
  );
}

function ViewerVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, p => { p.play(); });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls />;
}

export default function MediaViewer({ media, uri, onClose }: {
  media: MediaAttachment;
  /** The photo or the video itself: a signed link, or the file on this
   *  phone while it's still sending. */
  uri: string;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <StatusBar style="light" />
      <Reanimated.View entering={FadeIn.duration(180)} style={[StyleSheet.absoluteFill, { backgroundColor: MEDIA_BACKDROP }]}>
        {media.kind === "video"
          ? <ViewerVideo uri={uri} />
          : <ViewerPhoto uri={uri} cacheKey={media.local ? undefined : media.path} onClose={onClose} />}
      </Reanimated.View>
      <GlassButton
        onPress={onClose}
        size={BACK_SIZE}
        style={[styles.close, { top: insets.top + 8 }]}
        accessibilityLabel={media.kind === "video" ? "Close video" : "Close photo"}
      >
        <Ionicons name="close" size={22} color={ON_FILL} />
      </GlassButton>
    </View>
  );
}

const styles = StyleSheet.create({
  close: { position: "absolute", right: 16 },
});
