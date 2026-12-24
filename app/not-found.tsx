import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-[70vh] place-items-center bg-paper px-4 py-16 text-ink sm:px-6">
      <div className="mx-auto w-full max-w-2xl rounded-3xl border border-line bg-surface p-8 text-center shadow-[0_24px_60px_-45px_rgba(27,23,20,0.45)] sm:p-12">
        <p className="font-display text-[11px] font-semibold uppercase tracking-[0.22em] text-brass-strong">
          404
        </p>
        <h1 className="mt-3 text-4xl font-bold tracking-[-0.04em] text-ink sm:text-5xl">
          This page could not be found
        </h1>
        <p className="mt-4 text-sm leading-6 text-ink-soft sm:text-base">
          The page may have moved, or the link may be incorrect.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 text-sm font-semibold text-paper transition hover:bg-ink/90"
          >
            Go Home
          </Link>
          <Link
            href="/store"
            className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink transition hover:bg-surface-muted"
          >
            Browse Store
          </Link>
        </div>
      </div>
    </main>
  );
}
