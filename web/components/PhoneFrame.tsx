import type { ReactNode } from "react";
import Image from "next/image";
import type { Screen } from "@/lib/screens";
import styles from "./PhoneFrame.module.css";

/** One of the app's screenshots filling a phone's screen, or, until it's
 *  added (lib/screens.ts), a frosted placeholder naming the screen it waits for. */
export function ScreenContent({ screen, priority = false }: { screen: Screen; priority?: boolean }) {
  return screen.src ? (
    <Image
      src={screen.src}
      alt={`Avenas: ${screen.label}`}
      fill
      sizes="(max-width: 760px) 70vw, 320px"
      className={styles.shot}
      priority={priority}
    />
  ) : (
    <div className={styles.placeholder} role="img" aria-label={`Screenshot to come: ${screen.label}`}>
      <Image src="/logo.png" alt="" width={56} height={56} />
      <span>{screen.label}</span>
    </div>
  );
}

/** An iPhone drawn round a screen: one screenshot (`screen`), or anything
 *  else filling the screen (`children`, e.g. several screens fading). */
export default function PhoneFrame({
  screen,
  children,
  className,
  priority = false,
}: {
  screen?: Screen;
  children?: ReactNode;
  className?: string;
  priority?: boolean;
}) {
  return (
    <div className={`${styles.phone} ${className ?? ""}`}>
      <div className={styles.screen}>
        {children ?? (screen && <ScreenContent screen={screen} priority={priority} />)}
        <div className={styles.island} aria-hidden />
      </div>
    </div>
  );
}
