"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, TriangleAlert, X } from "lucide-react";

import { activeHrefFor, type NavGroup } from "@/config/navigation";

import { Breadcrumbs } from "./Breadcrumbs";
import { NavIcon } from "./NavIcon";
import { NotificationsMenu } from "./NotificationsMenu";
import styles from "./shell.module.css";
import { UserMenu, type ShellUser } from "./UserMenu";

/**
 * The authenticated admin frame: sidebar navigation, header (breadcrumbs, notifications, user menu) and
 * content. `navigation` arrives already filtered by the user's permissions on the server.
 */
export function AdminShell({
  navigation,
  user,
  children,
}: {
  navigation: NavGroup[];
  user: ShellUser;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const activeHref = activeHrefFor(pathname, navigation);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  // Close the drawer after navigating.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setDrawerOpen(false);
  }

  useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setDrawerOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  return (
    <div className={`${styles.shell} ${user.isDevPlaceholder ? styles.hasDevBanner : ""}`}>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      {user.isDevPlaceholder ? (
        <p className={styles.devBanner} role="note">
          <TriangleAlert size={16} aria-hidden="true" />
          Development placeholder session: no credentials were checked. Not for real data or deployment.
        </p>
      ) : null}

      <aside
        id="admin-sidebar"
        className={`${styles.sidebar} ${drawerOpen ? styles.sidebarOpen : ""}`}
        aria-label="Admin sections"
      >
        <div className={styles.brand}>
          <Link href="/" className={styles.brandLink}>
            LAST PROMISE <span className={styles.brandAccent}>/ ADMIN</span>
          </Link>
          <button
            type="button"
            className={styles.closeButton}
            aria-label="Close navigation"
            onClick={() => {
              setDrawerOpen(false);
              menuButtonRef.current?.focus();
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <nav className={styles.nav} aria-label="Primary">
          {navigation.map((group) => (
            <div key={group.id} className={styles.navGroup}>
              <p className={styles.navGroupLabel}>
                <NavIcon name={group.icon} size={14} />
                {group.label}
              </p>
              <ul className={styles.navList}>
                {group.items.map((item) => {
                  const active = item.href === activeHref;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={`${styles.navLink} ${active ? styles.navLinkActive : ""}`}
                        aria-current={active ? "page" : undefined}
                      >
                        <span>{item.label}</span>
                        <span className={styles.navPhase}>P{group.phase}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <p className={styles.sidebarFooter}>Release 1 · admin foundation</p>
      </aside>

      {drawerOpen ? (
        <button
          type="button"
          className={styles.backdrop}
          aria-label="Close navigation"
          tabIndex={-1}
          onClick={() => setDrawerOpen(false)}
        />
      ) : null}

      <div className={styles.main}>
        <header className={styles.header}>
          <button
            ref={menuButtonRef}
            type="button"
            className={styles.menuButton}
            aria-label="Open navigation"
            aria-controls="admin-sidebar"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <div className={styles.headerTitle}>
            <Breadcrumbs />
          </div>
          <div className={styles.headerActions}>
            <NotificationsMenu />
            <UserMenu user={user} />
          </div>
        </header>
        <main id="main-content" className={styles.content} tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
