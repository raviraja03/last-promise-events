import type { ReactNode } from "react";

import standalone from "../standalone.module.css";
import styles from "./login/login.module.css";

/** The frame shared by the sign-in, MFA, password and invitation pages (outside the admin shell). */
export function AuthPanel({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: ReactNode;
  children: ReactNode;
}) {
  return (
    <main className={standalone.standalone}>
      <div className={standalone.panel}>
        <p className={styles.eyebrow}>LAST PROMISE · Staff</p>
        <h1 className={styles.title}>{title}</h1>
        {lead ? <p className={styles.lead}>{lead}</p> : null}
        <div className={styles.form}>{children}</div>
        <p className={styles.footnote}>Authorised LAST PROMISE staff only.</p>
      </div>
    </main>
  );
}
