import type { CSSProperties } from "react";
import {
  BookOpen,
  Calculator,
  Check,
  ChevronRight,
  CloudOff,
  Flame,
  FolderInput,
  LayoutGrid,
  Smartphone,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import AppStoreButton from "@/components/AppStoreButton";
import PageTransition from "@/components/PageTransition";
import PhoneFrame from "@/components/PhoneFrame";
import TrainerShowcase from "@/components/TrainerShowcase";
import { SCREENS, type Screen } from "@/lib/screens";
import styles from "./page.module.css";

// Copy rule, as in the app: no em dashes. Every claim here is something the
// app does today; the showcase titles are onboarding's (constants/onboarding.ts).

const SHOWCASE: { eyebrow: string; title: string; body: string; points: string[]; screen: Screen }[] = [
  {
    eyebrow: "Logging",
    title: "Every set, with last time beside it",
    body: "Tick sets off as you lift. Last time sits next to each one, and a trophy marks a new best.",
    points: ["A rest timer between sets", "Warm-ups, supersets and drop sets", "Effort as RPE or RIR, if you want it"],
    screen: SCREENS.sets,
  },
  {
    eyebrow: "Programs",
    title: "A program that lines up today",
    body: "Build your own, or tell the Program Builder your goal and your week and it writes one. Each day, the right workout is waiting.",
    points: ["Weeks and cycles that fit how you train", "Start a program now or on a day you pick", "Reuse days from your other programs"],
    screen: SCREENS.programs,
  },
  {
    eyebrow: "Progress",
    title: "Proof you're getting stronger",
    body: "Every lift gets its own chart and every record its trophy. Keep showing up and your streak grows.",
    points: ["A chart for every lift", "Trophies for weight PRs, medals for rep PRs", "Compare two programs side by side"],
    screen: SCREENS.progress,
  },
];

const MORE: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Sparkles, title: "Insights", body: "Ask about your training and get answers drawn from what you've logged." },
  { icon: BookOpen, title: "Journal", body: "Every session you've trained, ready to look back on or fix." },
  { icon: LayoutGrid, title: "Widgets", body: "Today's workout on your Home Screen and Lock Screen." },
  { icon: Calculator, title: "Plate calculator", body: "See which plates go on the bar, using the plates your gym has." },
  { icon: FolderInput, title: "Bring your history", body: "Import your workouts from another app and pick up where you left off." },
  { icon: CloudOff, title: "Works offline", body: "Log a whole workout with no signal. It backs up when you're back." },
  { icon: Flame, title: "Streaks", body: "Keep showing up and watch your streak and achievements grow." },
  { icon: Smartphone, title: "Backed up", body: "Your training is kept with your account and follows you to a new phone." },
];

/** A step in the hero's entrance: each waits a beat longer (page.module.css .rise). */
const step = (n: number) => ({ "--step": n }) as CSSProperties;
/** A place in a row that arrives one after another as it scrolls in (globals.css .reveal). */
const place = (n: number) => ({ "--i": n }) as CSSProperties;
/** A number the hero's card counts up to (page.module.css .count). */
const countTo = (n: number) => ({ "--to": n }) as CSSProperties;

export default function Home() {
  return (
    <PageTransition>
      {/* ── Hero ─────────────────────────────────────────────────────────── */}
      <section className={`wrap ${styles.hero}`}>
        <div className={styles.heroText}>
          <span className={`glass ${styles.chip} ${styles.rise}`} style={step(0)}>
            <span className={`dot ${styles.live}`} />
            Workout tracker for iPhone
          </span>
          <h1 className={styles.h1}>
            <span className={`${styles.line} ${styles.rise}`} style={step(1)}>
              Lift with a plan.
            </span>
            <span className={`${styles.line} ${styles.h1Soft} ${styles.rise}`} style={step(2)}>
              Watch it work.
            </span>
          </h1>
          <p className={`lead ${styles.rise}`} style={step(3)}>
            Your workouts, programs and progress, all in one beautifully simple place. With a trainer or on your own.
          </p>
          <div className={`${styles.ctaRow} ${styles.rise}`} style={step(4)}>
            <AppStoreButton />
            <a className="btn btn-pill" href="#features">
              See what’s inside
            </a>
          </div>
        </div>

        <div className={styles.heroArt} aria-hidden>
          <div className={styles.phoneBack}>
            <div className={`${styles.bob} ${styles.bobBack}`}>
              <PhoneFrame screen={SCREENS.home} />
            </div>
          </div>
          <div className={styles.phoneFront}>
            <div className={`${styles.bob} ${styles.bobFront}`}>
              <PhoneFrame screen={SCREENS.workout} priority />
            </div>
          </div>

          <div className={styles.floatInsight}>
            <div className={`glass ${styles.card} ${styles.cardA}`}>
              <div className={styles.cardHead}>
                <span>Insights</span>
                <ChevronRight size={16} strokeWidth={1.5} />
              </div>
              <p>
                Your bench is up <b>7.5 kg</b> since this program began.
              </p>
            </div>
          </div>

          <div className={styles.floatRecords}>
            <div className={`glass ${styles.card} ${styles.cardB}`}>
              <div className={styles.cardHead}>
                <span>This month</span>
                <ChevronRight size={16} strokeWidth={1.5} />
              </div>
              <div className={styles.stats}>
                <div>
                  <b>
                    <i className={styles.dotGreen} />
                    <span className={styles.count} style={countTo(4)} />
                  </b>
                  <span>Weight PRs</span>
                </div>
                <div>
                  <b>
                    <i className={styles.dotAqua} />
                    <span className={styles.count} style={countTo(3)} />
                  </b>
                  <span>Rep PRs</span>
                </div>
                <div>
                  <b>
                    <i className={styles.dotInk} />
                    <span className={styles.count} style={countTo(12)} />
                  </b>
                  <span>Workouts</span>
                </div>
              </div>
              <div className={styles.bar}>
                <span style={{ width: "72%" }} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Showcase ─────────────────────────────────────────────────────── */}
      <section id="features" className={`wrap section ${styles.showcase}`}>
        {SHOWCASE.map((s, i) => (
          <article key={s.title} className={`glass reveal ${styles.row} ${i % 2 ? styles.rowFlip : ""}`}>
            <div className={styles.rowText}>
              <span className="eyebrow">
                <span className="dot" />
                {s.eyebrow}
              </span>
              <h2 className="h2">{s.title}</h2>
              <p className="lead">{s.body}</p>
              <ul className={styles.points}>
                {s.points.map((p) => (
                  <li key={p}>
                    <span className={styles.tick}>
                      <Check size={14} strokeWidth={2} />
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
            </div>
            <div className={styles.rowArt}>
              <PhoneFrame screen={s.screen} />
            </div>
          </article>
        ))}
      </section>

      {/* ── More ─────────────────────────────────────────────────────────── */}
      <section className="wrap section">
        <div className={`reveal ${styles.sectionHead}`}>
          <span className="eyebrow">
            <span className="dot" />
            And plenty more
          </span>
          <h2 className="h2">Small things that make training easier</h2>
        </div>
        <div className={styles.grid}>
          {MORE.map(({ icon: Icon, title, body }, i) => (
            <div key={title} className={`glass reveal ${styles.tile}`} style={place(i % 4)}>
              <span className={styles.iconPill}>
                <Icon size={20} strokeWidth={1.5} />
              </span>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Trainers ─────────────────────────────────────────────────────── */}
      <section id="trainers" className="wrap section">
        <TrainerShowcase>
          <span className="eyebrow">
            <span className="dot" />
            For trainers
          </span>
          <h2 className="h2">Train with a trainer, or be one</h2>
          <p className="lead">
            Your trainer sends your programs, reviews the ones you build and messages you. Coaching? Pick Trainer when
            you sign up.
          </p>
        </TrainerShowcase>
      </section>

      {/* ── Last word ────────────────────────────────────────────────────── */}
      <section className="wrap section">
        <div className={`glass reveal ${styles.final}`}>
          <h2 className="h2">Your next workout is waiting</h2>
          <p className="lead">Download Avenas and start with a program of your own, or one written for you.</p>
          <AppStoreButton />
        </div>
      </section>
    </PageTransition>
  );
}
