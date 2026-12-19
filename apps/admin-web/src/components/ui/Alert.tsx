import type { ReactNode } from "react";
import { AlertTriangle, Info, OctagonAlert } from "lucide-react";

import styles from "./ui.module.css";

const tones = {
  info: { className: styles.alertInfo, Icon: Info, role: "status" },
  warning: { className: styles.alertWarning, Icon: AlertTriangle, role: "status" },
  danger: { className: styles.alertDanger, Icon: OctagonAlert, role: "alert" },
} as const;

export function Alert({
  tone = "info",
  title,
  children,
}: {
  tone?: keyof typeof tones;
  title?: string;
  children?: ReactNode;
}) {
  const { className, Icon, role } = tones[tone];
  return (
    <div role={role} className={`${styles.alert} ${className}`}>
      <Icon size={18} aria-hidden="true" />
      <div className={styles.alertBody}>
        {title ? <p className={styles.alertTitle}>{title}</p> : null}
        {children}
      </div>
    </div>
  );
}
