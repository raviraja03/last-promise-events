import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { startDevelopmentSession } from "@/app/actions/auth";
import { Alert, Button } from "@/components/ui";
import { safeRedirectPath } from "@/lib/auth/redirect";
import { getSession } from "@/lib/auth/session";
import { getServerEnv } from "@/lib/server-env";

import standalone from "../../standalone.module.css";
import { LoginForm } from "./LoginForm";
import styles from "./login.module.css";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  await connection();
  const params = await searchParams;
  const next = safeRedirectPath(params.next);
  if (await getSession()) redirect(next);
  const { ADMIN_AUTH_MODE } = getServerEnv();

  return (
    <main className={standalone.standalone}>
      <div className={standalone.panel}>
        <p className={styles.eyebrow}>LAST PROMISE · Staff</p>
        <h1 className={styles.title}>Sign in to admin</h1>

        {ADMIN_AUTH_MODE === "development-placeholder" ? (
          <>
            <div className={styles.form}>
              <Alert tone="danger" title="Development placeholder: not authentication">
                <p>This local build has no staff authentication API yet.</p>
                <ul className={styles.devList}>
                  <li>No credentials are checked.</li>
                  <li>It is refused in production builds and deployments.</li>
                  <li>Never use it with real customer data.</li>
                </ul>
              </Alert>
              <form action={startDevelopmentSession}>
                <input type="hidden" name="next" value={next} />
                <Button type="submit" variant="secondary" fullWidth>
                  Continue as Development User
                </Button>
              </form>
            </div>
          </>
        ) : (
          <>
            <p className={styles.lead}>Use your LAST PROMISE staff account.</p>
            {params.changed === "1" ? (
              <div className={styles.form}>
                <Alert tone="info">
                  Your password was changed and every session was signed out. Sign in again.
                </Alert>
              </div>
            ) : null}
            <LoginForm next={next} />
            <p className={styles.lead}>
              <Link href="/forgot-password">Forgotten your password?</Link>
            </p>
          </>
        )}

        <p className={styles.footnote}>Authorised LAST PROMISE staff only.</p>
      </div>
    </main>
  );
}
