"use client";

import { Bell } from "lucide-react";

import styles from "./shell.module.css";
import { usePopover } from "./usePopover";

/** Placeholder: staff notifications are delivered by the notifications module (Phase 9). */
export function NotificationsMenu() {
  const { open, rootRef, panelId, triggerProps } = usePopover();
  return (
    <div ref={rootRef} className={styles.popoverRoot}>
      <button type="button" className={styles.iconButton} aria-label="Notifications" {...triggerProps}>
        <Bell size={18} aria-hidden="true" />
      </button>
      {open ? (
        <div id={panelId} className={styles.popover} role="region" aria-label="Notifications">
          <p className={styles.popoverHeader}>Notifications</p>
          <p className={styles.popoverBody}>
            No notifications. Staff alerts (assignments, approvals, failed payments) arrive with the
            notifications module in Phase 9.
          </p>
        </div>
      ) : null}
    </div>
  );
}
