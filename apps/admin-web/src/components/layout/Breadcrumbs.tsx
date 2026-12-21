"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

import { breadcrumbsFor } from "@/config/navigation";

import styles from "./shell.module.css";

export function Breadcrumbs() {
  const crumbs = breadcrumbsFor(usePathname());
  return (
    <nav aria-label="Breadcrumb">
      <ol className={styles.crumbs}>
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <li key={`${crumb.label}-${index}`}>
              {index > 0 ? (
                <ChevronRight size={14} className={styles.crumbSeparator} aria-hidden="true" />
              ) : null}
              {last && !crumb.href ? (
                <span className={styles.crumbCurrent} aria-current="page">
                  {crumb.label}
                </span>
              ) : crumb.href ? (
                <Link href={crumb.href}>{crumb.label}</Link>
              ) : (
                <span>{crumb.label}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
