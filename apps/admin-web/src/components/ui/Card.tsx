import type { ReactNode } from "react";

import styles from "./ui.module.css";

export function Card({
  title,
  description,
  children,
  as: Tag = "section",
}: {
  title?: string;
  description?: string;
  children?: ReactNode;
  as?: "section" | "div" | "article";
}) {
  return (
    <Tag className={styles.card}>
      {title ? <h2 className={styles.cardTitle}>{title}</h2> : null}
      {description ? <p className={styles.cardDescription}>{description}</p> : null}
      {children}
    </Tag>
  );
}

export function CardGrid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}
