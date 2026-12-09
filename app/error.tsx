"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Application error boundary caught:", error);
  }, [error]);

  return (
    <main className="min-h-[70vh] px-4 py-16 sm:px-6">
      <div className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-[#111114] p-8 text-center sm:p-12">
        <p className="text-xs font-semibold tracking-[0.2em] text-amber-400">SOMETHING WENT WRONG</p>
        <h1 className="mt-3 text-3xl font-bold tracking-[-0.03em] text-white sm:text-4xl">
          We couldn&apos;t load this page
        </h1>
        <p className="mt-4 text-sm leading-6 text-zinc-400 sm:text-base">
          Please try again. If the problem continues, contact Yein Studio and we&apos;ll help you.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200"
          >
            Try Again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-full border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white transition hover:bg-white/10"
          >
            Go Home
          </Link>
        </div>
      </div>
    </main>
  );
}
