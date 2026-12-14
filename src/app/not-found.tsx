import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

export const metadata: Metadata = {
  title: "Page Not Found | Last Promise Events",
};

export default function NotFound() {
  return (
    <main id="main-content" className="flex min-h-screen items-center justify-center bg-[#080808] px-6 py-20 text-center text-[#F8F5EF]">
      <div className="max-w-xl">
        <p className="mb-5 font-heading text-xs uppercase tracking-[0.2em] text-[#D6AD60]">
          Page Not Found
        </p>

        <h1 className="font-heading text-4xl font-light md:text-6xl">
          This Page Could Not Be Found.
        </h1>

        <p className="mt-6 font-body text-sm leading-8 text-[#F8F5EF]/65">
          The page you&apos;re looking for may have moved
          or is no longer available.
        </p>

        <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Link
            href="/"
            className="inline-flex items-center gap-3 border border-[#D6AD60] px-7 py-4 text-xs uppercase tracking-widest transition hover:bg-[#D6AD60] hover:text-[#080808] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D6AD60]"
          >
            <ArrowLeft size={17} />
            Return Home
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center gap-3 px-7 py-4 text-xs uppercase tracking-widest text-[#F8F5EF]/75 transition hover:text-[#D6AD60] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D6AD60]"
          >
            Plan Your Event
            <ArrowUpRight size={17} />
          </Link>
        </div>
      </div>
    </main>
  );
}
