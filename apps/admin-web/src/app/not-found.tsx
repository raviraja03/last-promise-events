import { ButtonLink, EmptyState } from "@/components/ui";

import styles from "./standalone.module.css";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className={styles.standalone}>
      <div className={styles.panel}>
        <EmptyState
          title="Page not found"
          description="This admin page does not exist, or it has moved."
          meta="404"
          actions={<ButtonLink href="/">Go to the dashboard</ButtonLink>}
        />
      </div>
    </main>
  );
}
