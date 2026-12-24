export default function Loading() {
  return (
    <main className="mx-auto min-h-[60vh] w-full max-w-7xl bg-paper px-4 py-10 text-ink sm:px-6 sm:py-14" aria-busy="true">
      <div className="space-y-6 animate-pulse">
        <div className="h-3 w-28 rounded-full bg-line" />
        <div className="h-12 w-full max-w-md rounded-2xl bg-line" />
        <div className="h-4 w-full max-w-xl rounded-full bg-line" />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="overflow-hidden rounded-3xl border border-line bg-surface">
              <div className="aspect-[4/3] bg-surface-muted" />
              <div className="space-y-3 p-5">
                <div className="h-4 w-2/3 rounded-full bg-line" />
                <div className="h-3 w-full rounded-full bg-line" />
                <div className="h-3 w-4/5 rounded-full bg-line" />
                <div className="h-4 w-1/3 rounded-full bg-line" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">Loading content</span>
    </main>
  );
}
