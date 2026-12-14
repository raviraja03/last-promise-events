"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, RotateCcw } from "lucide-react";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  // In production, server errors reach the client with only a generic message and a digest.
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : undefined;

  useEffect(() => {
    console.error(JSON.stringify({ event: "client_error_boundary", digest: digest ?? null }));
  }, [digest]);

  return (
    <main id="main-content" className="flex min-h-screen items-center justify-center bg-[#080808] px-6 py-20 text-center text-[#F8F5EF]">
      <div className="max-w-xl" role="alert">
        <p className="mb-5 font-heading text-xs uppercase tracking-[0.2em] text-[#D6AD60]">
          Something Went Wrong
        </p>

        <h1 className="font-heading text-4xl font-light md:text-6xl">
          We Couldn&apos;t Load This Page.
        </h1>

        <p className="mt-6 font-body text-sm leading-8 text-[#F8F5EF]/65">
          Please try again in a moment. If the problem continues, email us at{" "}
          <a href="mailto:hello@lastpromiseevents.com" className="text-[#D6AD60] underline underline-offset-4">hello@lastpromiseevents.com</a>.
        </p>

        {digest && <p className="mt-4 font-mono text-[10px] tracking-wider text-[#F8F5EF]/60">Reference: {digest}</p>}

        <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex items-center gap-3 border border-[#D6AD60] px-7 py-4 text-xs uppercase tracking-widest transition hover:bg-[#D6AD60] hover:text-[#080808] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D6AD60]"
          >
            <RotateCcw size={17} />
            Try Again
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-3 px-7 py-4 text-xs uppercase tracking-widest text-[#F8F5EF]/75 transition hover:text-[#D6AD60] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D6AD60]"
          >
            <ArrowLeft size={17} />
            Return Home
          </Link>
        </div>
      </div>
    </main>
  );
}
