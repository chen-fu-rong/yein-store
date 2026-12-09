export default function Loading() {
  return (
    <main className="mx-auto min-h-[60vh] w-full max-w-7xl px-4 py-10 sm:px-6 sm:py-14" aria-busy="true">
      <div className="space-y-6 animate-pulse">
        <div className="h-4 w-28 rounded-full bg-white/10" />
        <div className="h-12 w-full max-w-md rounded-2xl bg-white/10" />
        <div className="h-4 w-full max-w-xl rounded-full bg-white/10" />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="overflow-hidden rounded-3xl border border-white/10 bg-[#111114]">
              <div className="aspect-[4/3] bg-white/5" />
              <div className="space-y-3 p-5">
                <div className="h-4 w-2/3 rounded-full bg-white/10" />
                <div className="h-3 w-full rounded-full bg-white/10" />
                <div className="h-3 w-4/5 rounded-full bg-white/10" />
                <div className="h-4 w-1/3 rounded-full bg-white/10" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">Loading content</span>
    </main>
  );
}
