import type { ReactNode } from "react";
import { CircleAlert, Inbox, ShieldX } from "lucide-react";

import styles from "./ui.module.css";

/** Nothing to show yet: an empty list, or a section not yet built. */
export function EmptyState({
  title,
  description,
  meta,
  icon,
  actions,
}: {
  title: string;
  description?: string;
  meta?: string;
  icon?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={styles.state}>
      <span className={styles.stateIcon} aria-hidden="true">
        {icon ?? <Inbox size={22} />}
      </span>
      <h2 className={styles.stateTitle}>{title}</h2>
      {description ? <p className={styles.stateText}>{description}</p> : null}
      {meta ? <p className={styles.stateMeta}>{meta}</p> : null}
      {actions ? <div className={styles.stateActions}>{actions}</div> : null}
    </div>
  );
}

/** Something failed. Shows a reference (never a stack trace or internal message) and optional actions. */
export function ErrorState({
  title = "Something went wrong",
  description = "The page could not be loaded. Try again; if it keeps happening, report the reference below.",
  reference,
  actions,
}: {
  title?: string;
  description?: string;
  reference?: string;
  actions?: ReactNode;
}) {
  return (
    <div className={styles.state} role="alert">
      <span className={`${styles.stateIcon} ${styles.stateIconDanger}`} aria-hidden="true">
        <CircleAlert size={22} />
      </span>
      <h2 className={styles.stateTitle}>{title}</h2>
      <p className={styles.stateText}>{description}</p>
      {reference ? <p className={styles.stateMeta}>Reference: {reference}</p> : null}
      {actions ? <div className={styles.stateActions}>{actions}</div> : null}
    </div>
  );
}

/** The signed-in user lacks the permission for this page (UI gating; the API enforces it too). */
export function AccessDeniedState({ permission }: { permission?: string }) {
  return (
    <div className={styles.state} role="alert">
      <span className={`${styles.stateIcon} ${styles.stateIconDanger}`} aria-hidden="true">
        <ShieldX size={22} />
      </span>
      <h2 className={styles.stateTitle}>You do not have access to this page</h2>
      <p className={styles.stateText}>Ask a Super Admin to review your role if you need it.</p>
      {permission ? <p className={styles.stateMeta}>Required permission: {permission}</p> : null}
    </div>
  );
}

/** Skeleton placeholder while a page streams in. */
export function LoadingState({ label = "Loading…" }: { label?: string }) {
  return (
    <div className={styles.loading} aria-busy="true">
      <p role="status" className="visually-hidden">
        {label}
      </p>
      <span className={`${styles.skeleton} ${styles.h16} ${styles.w30}`} />
      <span className={`${styles.skeleton} ${styles.h28} ${styles.w50}`} />
      <div className={styles.loadingRow}>
        <span className={`${styles.skeleton} ${styles.h96}`} />
        <span className={`${styles.skeleton} ${styles.h96}`} />
        <span className={`${styles.skeleton} ${styles.h96}`} />
      </div>
      <span className={`${styles.skeleton} ${styles.h240}`} />
    </div>
  );
}
