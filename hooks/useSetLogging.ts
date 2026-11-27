// hooks/useSetLogging.ts
//
// Settings' set logging switches (utils/setLoggingStore.ts): Log Effort, which
// way it reads (RPE or RIR), Rate Every Set and Drop Sets. Read as the screen
// comes into view, so a change in Settings shows on the way back; the defaults
// (Log Effort off, RPE, Rate Every Set and Drop Sets on) until the read lands.

import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";

import { DEFAULT_SET_LOGGING, loadSetLogging, type SetLogging } from "../utils/setLoggingStore";

export function useSetLogging(): SetLogging {
  const [logging, setLogging] = useState<SetLogging>(DEFAULT_SET_LOGGING);
  useFocusEffect(useCallback(() => {
    let alive = true;
    loadSetLogging()
      .then(next => {
        if (!alive) return;
        // Only when it changed, so a screen doesn't redraw on every visit.
        setLogging(prev => (prev.effort === next.effort && prev.scale === next.scale && prev.drops === next.drops && prev.every === next.every ? prev : next));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []));
  return logging;
}
