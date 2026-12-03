import type { Metadata } from "next";
import Image from "next/image";
import styles from "./launching-soon.module.css";

export const metadata: Metadata = {
  title: "Launching Soon | Last Promise Events",
  description:
    "A new era of extraordinary celebrations is on its way. Last Promise Events is launching soon.",
  alternates: { canonical: "/" },
};

function CrownMark() {
  return (
    <svg
      aria-hidden="true"
      className={styles.crown}
      viewBox="0 0 64 48"
      fill="none"
    >
      <path d="M8 15 19 25 31.5 7 45 25 56 15 50 39H14L8 15Z" />
      <path d="M14 44h36" />
      <circle cx="8" cy="12" r="2.5" />
      <circle cx="31.5" cy="5" r="2.5" />
      <circle cx="56" cy="12" r="2.5" />
    </svg>
  );
}

export default function HomePage() {
  return (
    <main className={styles.page}>
      <div className={styles.frame}>
        <header className={styles.header}>
          <a className={styles.wordmark} href="/" aria-label="Last Promise Events home">
            <Image
              src="/images/last-promise-logo.png"
              alt="Last Promise Events"
              width={2172}
              height={724}
              priority
              className={styles.logo}
            />
          </a>
          <span className={styles.headerNote}>A celebration of what’s to come</span>
        </header>

        <section className={styles.hero} aria-labelledby="launch-title">
          <div className={styles.artwork} aria-hidden="true">
            <div className={styles.outerRing} />
            <CrownMark />
          </div>

          <p className={styles.eyebrow}>The art of extraordinary occasions</p>
          <h1 id="launch-title" className={styles.title}>
            A new era of
            <br />
            <em>remarkable</em>
            <br />
            celebrations.
          </h1>
          <p className={styles.description}>
            <span>Last Promise Events</span> is preparing a new world of
            unforgettable celebrations. Our story begins soon.
          </p>
          <a className={styles.cta} href="mailto:hello@lastpromiseevents.com">
            Begin planning your celebration
            <span aria-hidden="true">↗</span>
          </a>
          <div className={styles.status}>
            <span className={styles.statusDot} />
            <span>Launching soon</span>
          </div>
        </section>

        <footer className={styles.footer}>
          <span>Where moments become legacies</span>
          <a href="mailto:hello@lastpromiseevents.com">hello@lastpromiseevents.com</a>
          <span className={styles.location}>India&nbsp; · &nbsp;Worldwide</span>
        </footer>
      </div>
    </main>
  );
}
