"use client";

import "./globals.css";

/**
 * Last-resort boundary for errors in the root layout. It replaces the whole document, so it is fully
 * self-contained. Shows only the error digest (a server log reference), never the message or stack.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en-IN">
      <body>
        <main className="global-error">
          <h1>Something went wrong</h1>
          <p>The admin application could not load. Try again; if it keeps happening, report the reference.</p>
          {error.digest ? <p className="global-error-ref">Reference: {error.digest}</p> : null}
          <button type="button" onClick={() => reset()}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
