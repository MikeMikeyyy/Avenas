import styles from "./Backdrop.module.css";

/** The page behind the glass: grey-white with soft washes of the brand's
 *  green and aqua for the frosted panels to frost. Still on purpose: anything
 *  moving under the glass makes every panel on screen blur again each frame
 *  (hovering lagged on a 359Hz screen while it drifted). */
export default function Backdrop() {
  return (
    <div className={styles.backdrop} aria-hidden>
      <div className={styles.grain} />
    </div>
  );
}
