"use client";

import Link from "next/link";
import { LogOut, ShieldCheck } from "lucide-react";

import { signOut } from "@/app/actions/auth";
import { Badge } from "@/components/ui";

import styles from "./shell.module.css";
import { usePopover } from "./usePopover";

export type ShellUser = { name: string; email: string; roleLabel: string; isDevPlaceholder: boolean };

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?"
  );
}

export function UserMenu({ user }: { user: ShellUser }) {
  const { open, rootRef, panelId, triggerProps } = usePopover();
  return (
    <div ref={rootRef} className={styles.popoverRoot}>
      <button
        type="button"
        className={styles.userButton}
        aria-label={`Account menu for ${user.name}`}
        {...triggerProps}
      >
        <span className={styles.avatar} aria-hidden="true">
          {initials(user.name)}
        </span>
        <span className={styles.userName}>{user.name}</span>
      </button>
      {open ? (
        <div id={panelId} className={styles.popover} role="region" aria-label="Account">
          <div className={styles.userDetails}>
            <p>
              <strong>{user.name}</strong>
            </p>
            <p className={styles.userEmail}>{user.email}</p>
            <p>
              <Badge tone={user.isDevPlaceholder ? "warning" : "accent"}>{user.roleLabel}</Badge>
            </p>
          </div>
          <ul className={styles.menuList}>
            {user.isDevPlaceholder ? null : (
              <li>
                <Link href="/account/security" className={styles.menuItem}>
                  <ShieldCheck size={16} aria-hidden="true" /> Account security
                </Link>
              </li>
            )}
            <li>
              <form action={signOut}>
                <button type="submit" className={styles.menuItem}>
                  <LogOut size={16} aria-hidden="true" /> Sign out
                </button>
              </form>
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}
