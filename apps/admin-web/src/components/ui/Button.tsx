import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

import styles from "./ui.module.css";

type Variant = "primary" | "secondary" | "ghost" | "danger";

function classes(variant: Variant, fullWidth?: boolean, extra?: string) {
  return [styles.button, styles[variant], fullWidth ? styles.fullWidth : "", extra ?? ""]
    .filter(Boolean)
    .join(" ");
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  fullWidth?: boolean;
};

export function Button({
  variant = "primary",
  fullWidth,
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return <button type={type} className={classes(variant, fullWidth, className)} {...props} />;
}

export function ButtonLink({
  href,
  variant = "secondary",
  children,
}: {
  href: string;
  variant?: Variant;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={classes(variant)}>
      {children}
    </Link>
  );
}
