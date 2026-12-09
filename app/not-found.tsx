import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-[70vh] px-4 py-16 sm:px-6">
      <div className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-[#111114] p-8 text-center sm:p-12">
        <p className="text-xs font-semibold tracking-[0.2em] text-amber-400">404</p>
        <h1 className="mt-3 text-4xl font-bold tracking-[-0.03em] text-white sm:text-5xl">
          This page could not be found
        </h1>
        <p className="mt-4 text-sm leading-6 text-zinc-400 sm:text-base">
          The page may have moved, or the link may be incorrect.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200"
          >
            Go Home
          </Link>
          <Link
            href="/store"
            className="inline-flex min-h-11 items-center rounded-full border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white transition hover:bg-white/10"
          >
            Browse Store
          </Link>
        </div>
      </div>
    </main>
  );
}
