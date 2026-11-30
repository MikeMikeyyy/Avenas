import Image from "next/image";
import Link from "next/link";
import { SUPPORT_EMAIL } from "@/lib/site";
import styles from "./Footer.module.css";

export default function Footer() {
  return (
    <footer className="wrap">
      <div className={`glass ${styles.footer}`}>
        <div className={styles.brand}>
          <Image src="/logo.png" alt="" width={30} height={30} className={styles.logo} />
          Avenas
        </div>
        <nav className={styles.links} aria-label="Footer">
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms of Service</Link>
          <Link href="/support">Support</Link>
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        </nav>
        <p className={styles.fine}>© Avenas</p>
      </div>
    </footer>
  );
}
