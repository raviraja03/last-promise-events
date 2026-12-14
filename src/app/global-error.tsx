"use client";

import "./globals.css";

// Replaces the root layout when it fails, so it must render its own <html> and <body>.
// Kept dependency-free (no fonts, icons or Link) so it still renders if those are the cause.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : undefined;

  return (
    <html lang="en">
      <body>
        <title>Something Went Wrong | Last Promise Events</title>
        <main className="flex min-h-screen items-center justify-center bg-[#080808] px-6 py-20 text-center text-[#F8F5EF]">
          <div className="max-w-xl" role="alert">
            <p className="mb-5 text-xs uppercase tracking-[0.2em] text-[#D6AD60]">Last Promise Events</p>
            <h1 className="text-4xl font-light md:text-6xl">Something Went Wrong.</h1>
            <p className="mt-6 text-sm leading-8 text-[#F8F5EF]/65">
              Please try again in a moment. If the problem continues, email us at{" "}
              <a href="mailto:hello@lastpromiseevents.com" className="text-[#D6AD60] underline underline-offset-4">hello@lastpromiseevents.com</a>.
            </p>
            {digest && <p className="mt-4 font-mono text-[10px] tracking-wider text-[#F8F5EF]/60">Reference: {digest}</p>}
            <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
              <button
                type="button"
                onClick={() => retry()}
                className="border border-[#D6AD60] px-7 py-4 text-xs uppercase tracking-widest transition hover:bg-[#D6AD60] hover:text-[#080808]"
              >
                Try Again
              </button>
              {/* Full page load on purpose: the client router may be what failed. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="px-7 py-4 text-xs uppercase tracking-widest text-[#F8F5EF]/75 hover:text-[#D6AD60]">
                Return Home
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
