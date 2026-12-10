"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ClipboardCheck, MessageCircle, Send, Users, type LucideIcon } from "lucide-react";
import PhoneFrame, { ScreenContent } from "@/components/PhoneFrame";
import { SCREENS, type Screen } from "@/lib/screens";
import styles from "./TrainerShowcase.module.css";

const ITEMS: { icon: LucideIcon; title: string; body: string; screen: Screen }[] = [
  { icon: Send, title: "Send programs", body: "To one client, a few, or a whole group at once.", screen: SCREENS.trainerSend },
  {
    icon: ClipboardCheck,
    title: "Review programs",
    body: "Clients send the programs they build for you to check.",
    screen: SCREENS.trainerReview,
  },
  { icon: Users, title: "Groups", body: "Train people together and follow their Group Activity.", screen: SCREENS.trainerGroup },
  { icon: MessageCircle, title: "Messages", body: "Chat one to one or with a whole group.", screen: SCREENS.trainerChat },
];

/**
 * The For Trainers panel: its words (`children`), the four things a trainer
 * does as buttons, and a phone showing the one picked.
 *
 * The picked item's stretch of the rail beside them fills green; when it's
 * full the next is picked, so the phone tours all four. The fill is a CSS
 * animation (transform only, see globals.css) and its end moves things on: it
 * runs only while the panel is on screen, pauses while the pointer is over it
 * or a button has focus, and never runs with Reduce Motion, where the
 * buttons alone change it. A click ends the tour: the one picked stays, its
 * stretch full (a fill restarting under the pointer stayed empty, so nothing
 * showed which was picked).
 */
export default function TrainerShowcase({ children }: { children: ReactNode }) {
  const [picked, setPicked] = useState(0);
  const [onScreen, setOnScreen] = useState(false);
  /** Touring until someone picks one: then it stays on theirs, its rail full. */
  const [touring, setTouring] = useState(true);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const seen = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting), { threshold: 0.35 });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  return (
    <div ref={panel} className={`glass reveal ${styles.panel}`} data-playing={onScreen || undefined}>
      <div className={styles.text}>
        {children}
        <div className={styles.list} role="tablist" aria-label="What trainers can do" aria-orientation="vertical">
          {ITEMS.map(({ icon: Icon, title, body }, i) => (
            <button
              key={title}
              type="button"
              role="tab"
              id={`trainer-tab-${i}`}
              aria-selected={i === picked}
              aria-controls="trainer-phone"
              className={`${styles.item} ${i === picked ? styles.picked : ""}`}
              onClick={() => {
                setPicked(i);
                setTouring(false);
              }}
            >
              <span className={styles.rail} aria-hidden>
                {i === picked && (
                  <span
                    className={`${styles.fill} ${touring ? "" : styles.full}`}
                    onAnimationEnd={() => setPicked((p) => (p + 1) % ITEMS.length)}
                  />
                )}
              </span>
              <Icon size={20} strokeWidth={1.5} className={styles.icon} aria-hidden />
              <span className={styles.words}>
                <b>{title}</b>
                <span>{body}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className={styles.art}>
        <PhoneFrame>
          <div id="trainer-phone" role="tabpanel" aria-labelledby={`trainer-tab-${picked}`} className={styles.screens}>
            {ITEMS.map(({ title, screen }, i) => (
              <div key={title} className={`${styles.layer} ${i === picked ? styles.shown : ""}`} aria-hidden={i !== picked}>
                <ScreenContent screen={screen} />
              </div>
            ))}
          </div>
        </PhoneFrame>
      </div>
    </div>
  );
}
