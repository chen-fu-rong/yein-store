import { createPublicClient } from "@/lib/supabase/server";
import StoreProductCard from "@/components/store-product-card";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

export const revalidate = 60;

export const metadata = {
  title: "Store",
  description:
    "Browse ready-made 3D printed pieces from Yein Studio. Thoughtfully designed objects crafted in Myanmar.",
  alternates: {
    canonical: "/store",
  },
  openGraph: {
    title: "Store | Yein Studio",
    description:
      "Browse ready-made 3D printed pieces from Yein Studio, crafted in Myanmar.",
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
      "Browse ready-made 3D printed pieces from Yein Studio, crafted in Myanmar.",
    images: ["/opengraph-image"],
  },
} as const;

type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  image_url: string | null;
};

export default async function StorePage() {
  const supabase = createPublicClient();
  let products: Product[] = [];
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
      products = (data ?? []) as Product[];
    }
  }

  return (
    <main className="min-w-0 bg-paper px-4 py-8 text-ink sm:px-6 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <header className="studio-grid mb-8 overflow-hidden rounded-3xl border border-line bg-surface p-5 sm:mb-10 sm:p-8 lg:p-10">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-full pr-3 text-sm font-medium text-ink-soft transition hover:text-ink"
          >
            <span className="grid size-9 place-items-center rounded-full border border-line bg-paper text-ink">
              <ArrowLeft size={16} aria-hidden="true" />
            </span>
            Home
          </Link>
          <div className="mt-5 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brass-strong">
                Ready-made collection
              </p>
              <h1 className="mt-3 text-5xl font-bold tracking-[-0.045em] text-ink sm:text-6xl">
                Store
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-ink-soft sm:text-base">
                Explore ready-made pieces from Yein Studio, crafted with care.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex min-h-11 items-center rounded-full border border-line bg-paper px-4 text-sm text-ink-soft">
                <span className="font-semibold tabular-nums text-ink">{products.length}</span>
                <span className="ml-1.5">{products.length === 1 ? "item" : "items"}</span>
              </div>
              <Link
                href="/#quote-calculator-title"
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper shadow-sm transition hover:bg-ink/90"
              >
                Get a custom quote
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </header>

        {unavailable ? (
          <div role="alert" className="rounded-3xl border border-brass/30 bg-brass-soft p-8 text-center">
            <p className="font-medium text-brass-strong">The store catalog is temporarily unavailable.</p>
            <p className="mt-2 text-sm text-brass-strong/80">Please try again shortly.</p>
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-3xl border border-line bg-surface p-12 text-center">
            <p className="text-lg font-display font-semibold text-ink">
              No ready-made items are available yet.
            </p>
            <p className="mt-2 text-sm text-ink-soft">
              New pieces are on the way. You can still request a custom print.
            </p>
            <Link
              href="/#quote-calculator-title"
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition hover:bg-ink/90"
            >
              Request a custom quote
              <ArrowUpRight size={15} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <StoreProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
