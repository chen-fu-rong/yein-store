import { createPublicClient } from "@/lib/supabase/server";
import { StoreCatalog } from "@/components/store-catalog";
import type { StoreProduct } from "@/components/store-product-card";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

export const revalidate = 60;

export const metadata = {
  title: "Store",
  description:
    "Browse ready-made 3D printed pieces from Yein Studio. Precision objects fabricated in Myanmar.",
  alternates: {
    canonical: "/store",
  },
  openGraph: {
    title: "Store | Yein Studio",
    description:
      "Browse ready-made 3D printed pieces from Yein Studio, fabricated in Myanmar.",
    url: "/store",
    siteName: "Yein Studio",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Yein Studio 3D printing and custom prints",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Store | Yein Studio",
    description:
      "Browse ready-made 3D printed pieces from Yein Studio, fabricated in Myanmar.",
    images: ["/opengraph-image"],
  },
} as const;

export default async function StorePage() {
  const supabase = createPublicClient();
  let products: StoreProduct[] = [];
  let unavailable = !supabase;

  if (supabase) {
    const { data, error } = await supabase
      .from("products")
      .select("id, name, description, price, stock, image_url")
      .order("name", { ascending: true });

    if (error) {
      console.warn("Unable to load store inventory:", error.message);
      unavailable = true;
    } else {
      products = (data ?? []) as StoreProduct[];
    }
  }

  return (
    <main className="min-w-0 bg-paper px-4 py-6 text-ink sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-7xl">
        {/* Compact above-the-fold header */}
        <header className="studio-grid mb-6 flex flex-col gap-4 rounded-xl border border-line bg-surface p-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-soft transition hover:text-brass-strong"
            >
              <ArrowLeft size={12} aria-hidden="true" /> Home
            </Link>
            <h1 className="mt-2 text-3xl font-bold tracking-[-0.035em] text-ink sm:text-4xl">
              Store
            </h1>
            <p className="mt-1 text-sm text-ink-soft">
              Ready-made precision prints, stocked and dispatched from Yangon.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex h-9 items-center rounded-lg border border-line-strong bg-paper px-3 font-mono text-[11px] uppercase tracking-[0.1em] text-ink-soft">
              <span className="font-bold tabular-nums text-ink">{products.length}</span>
              <span className="ml-1.5">{products.length === 1 ? "SKU" : "SKUs"}</span>
            </div>
            <Link
              href="/#quote-calculator-title"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brass px-3.5 font-mono text-[11px] font-bold uppercase tracking-[0.1em] text-night transition hover:bg-brass-bright"
            >
              Custom Quote
              <ArrowUpRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </header>

        {unavailable ? (
          <div role="alert" className="rounded-xl border border-brass/35 bg-brass-soft p-8 text-center">
            <p className="font-medium text-brass-strong">The store catalog is temporarily unavailable.</p>
            <p className="mt-1.5 text-sm text-ink-soft">Please try again shortly.</p>
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-12 text-center">
            <p className="font-display text-lg font-semibold text-ink">
              No ready-made items are available yet.
            </p>
            <p className="mt-2 text-sm text-ink-soft">
              New pieces are on the way. You can still request a custom print.
            </p>
            <Link
              href="/#quote-calculator-title"
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-brass px-4 font-mono text-xs font-bold uppercase tracking-[0.1em] text-night transition hover:bg-brass-bright"
            >
              Request a custom quote
              <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <StoreCatalog products={products} />
        )}
      </div>
    </main>
  );
}
