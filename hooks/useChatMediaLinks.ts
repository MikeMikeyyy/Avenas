// hooks/useChatMediaLinks.ts
//
// The signed links a chat's photos and videos are drawn through (0074;
// lib/chatMedia.ts): every file the thread's messages carry (a photo, a
// video's first frame), in one call, made again as the thread's files change
// and each time it comes into view (a link lasts an hour; the image cache
// keeps a file by its path, so a fresh link to it loads nothing again). A
// message still sending draws from the files on this phone and needs none.

import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { chatMediaLinks } from "../lib/chatMedia";
import type { MessageAttachment } from "../constants/chat";

export function useChatMediaLinks(messages: { attachment?: MessageAttachment }[]): Map<string, string> {
  const [links, setLinks] = useState<Map<string, string>>(() => new Map());
  const readSeq = useRef(0);
  // What the thread draws: a photo itself, a video's first frame (the video
  // gets its own link as it's opened).
  const key = messages
    .flatMap(m => {
      const a = m.attachment;
      // A voice message gets its link as it's played (lib/voicePlayback.ts).
      if (!a || a.kind === "program" || a.kind === "voice" || a.local) return [];
      const shown = a.kind === "video" ? a.thumb : a.path;
      return shown ? [shown] : [];
    })
    .join("\n");

  const load = useCallback(async () => {
    if (!key) return;
    const seq = ++readSeq.current;
    try {
      const got = await chatMediaLinks(key.split("\n"));
      if (seq === readSeq.current) setLinks(got);
    } catch (e) {
      // Offline: what's cached still shows; the next focus asks again.
      if (__DEV__) console.warn("[avenas] chat media links", e);
    }
  }, [key]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  return links;
}
