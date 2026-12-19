import type { ReactNode } from "react";

import styles from "./ui.module.css";

const tones = {
  neutral: styles.badgeNeutral,
  accent: styles.badgeAccent,
  warning: styles.badgeWarning,
  danger: styles.badgeDanger,
  success: styles.badgeSuccess,
} as const;

export function Badge({ tone = "neutral", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`${styles.badge} ${tones[tone]}`}>{children}</span>;
}
