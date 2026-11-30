import type { Metadata } from "next";
import { ChevronDown, Mail } from "lucide-react";
import { HELP_FAQ_SECTIONS } from "@app/constants/helpFaq";
import PageTransition from "@/components/PageTransition";
import { SUPPORT_EMAIL } from "@/lib/site";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Support" };

/** The app's Help & FAQ (constants/helpFaq.ts), each answer opening in place,
 *  and how to reach us. */
export default function Support() {
  return (
    <PageTransition>
      <section className={`wrap ${styles.page}`}>
        <header className={styles.head}>
          <h1>Help & Support</h1>
          <p className="lead">Answers to common questions about Avenas. Can’t find yours? Get in touch.</p>
        </header>

        <a className={`glass ${styles.contact}`} href={`mailto:${SUPPORT_EMAIL}`}>
          <span className={styles.contactIcon}>
            <Mail size={20} strokeWidth={1.5} />
          </span>
          <span>
            <b>Email us</b>
            <span>{SUPPORT_EMAIL}</span>
          </span>
          <span className={styles.contactHint}>In the app, you can also use Report a Bug in Settings.</span>
        </a>

        {HELP_FAQ_SECTIONS.map((section) => (
          <div key={section.title} className={styles.group}>
            <h2 className="eyebrow">
              <span className="dot" />
              {section.title}
            </h2>
            <div className={`glass ${styles.panel}`}>
              {section.items.map((item) => (
                <details key={item.q} className={styles.item}>
                  <summary>
                    <span>{item.q}</span>
                    <ChevronDown size={18} strokeWidth={1.5} className={styles.chev} aria-hidden />
                  </summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        ))}
      </section>
    </PageTransition>
  );
}
