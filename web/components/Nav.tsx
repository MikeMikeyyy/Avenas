import Image from "next/image";
import Link from "next/link";
import { APP_STORE_URL } from "@/lib/site";
import styles from "./Nav.module.css";

const LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#trainers", label: "For Trainers" },
  { href: "/support", label: "Support" },
];

/** The floating glass bar along the top of every page. */
export default function Nav() {
  return (
    <header className={styles.outer}>
      <nav className={`glass ${styles.bar}`} aria-label="Main">
        <Link href="/" className={styles.brand}>
          <Image src="/logo.png" alt="" width={34} height={34} priority />
          <span>Avenas</span>
        </Link>
        <ul className={styles.links}>
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href}>{l.label}</Link>
            </li>
          ))}
        </ul>
        <a className={`btn btn-ink ${styles.cta}`} href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
          Get the app
        </a>
      </nav>
    </header>
  );
}
