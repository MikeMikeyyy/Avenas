import PageTransition from "./PageTransition";
import styles from "./LegalPage.module.css";

/** The Privacy Policy or the Terms, from the same text the app shows
 *  (constants/legal.ts): one glass panel, its sections split by hairlines. */
export default function LegalPage({
  title,
  updated,
  sections,
}: {
  title: string;
  updated: string;
  sections: readonly { heading: string; body: string }[];
}) {
  return (
    <PageTransition>
      <section className={`wrap ${styles.page}`}>
        <header className={styles.head}>
          <h1>{title}</h1>
          <p>Last updated: {updated}</p>
        </header>
        <div className={`glass ${styles.panel}`}>
          {sections.map((s) => (
            <article key={s.heading} className={styles.section}>
              <h2>{s.heading}</h2>
              {s.body.split("\n\n").map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </article>
          ))}
        </div>
      </section>
    </PageTransition>
  );
}
