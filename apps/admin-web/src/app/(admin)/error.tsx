"use client";

import { Button, ButtonLink, ErrorState } from "@/components/ui";

/**
 * Error boundary for admin pages: the shell stays usable. Only the digest (a server-log reference) is shown;
 * the error message and stack never reach staff screens.
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      reference={error.digest}
      actions={
        <>
          <Button onClick={() => reset()}>Try again</Button>
          <ButtonLink href="/">Go to the dashboard</ButtonLink>
        </>
      }
    />
  );
}
