import { createPublicClient } from "@/lib/supabase/server";
import StoreProductCard from "@/components/store-product-card";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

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
    <main className="min-w-0 px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 overflow-hidden rounded-[2rem] border border-white/10 bg-[radial-gradient(circle_at_top_right,rgba(251,191,36,0.12),transparent_35%),linear-gradient(180deg,#141417_0%,#111114_100%)] p-5 sm:mb-10 sm:p-8">
          <Link href="/" className="inline-flex min-h-10 items-center gap-2 rounded-full pr-3 text-sm font-medium text-zinc-400 transition hover:text-white">
            <span className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/5">
              <ArrowLeft size={16} aria-hidden="true" />
            </span>
            Home
          </Link>
          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-xs font-semibold tracking-[0.2em] text-amber-400">READY-MADE COLLECTION</p>
              <h1 className="mt-3 text-5xl font-bold tracking-[-0.04em] text-white sm:text-6xl">Store</h1>
              <p className="mt-3 max-w-xl text-sm leading-6 text-zinc-400 sm:text-base">
                Explore ready-made pieces from Yein Studio, crafted with care.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-zinc-300">
                <span className="font-semibold tabular-nums text-white">{products.length}</span> {products.length === 1 ? "item" : "items"}
              </div>
              <Link
                href="/#quote-calculator-title"
                className="inline-flex min-h-11 items-center rounded-full bg-white px-5 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200"
              >
                Get a custom quote
              </Link>
            </div>
          </div>
        </header>

        {unavailable ? (
          <div role="alert" className="rounded-3xl border border-amber-500/20 bg-amber-500/10 p-8 text-center">
            <p className="font-medium text-amber-200">The store catalog is temporarily unavailable.</p>
            <p className="mt-2 text-sm text-amber-200/80">Please try again shortly.</p>
          </div>
        ) : products.length === 0 ? (
          <div className="rounded-3xl border border-white/10 bg-[#111114] p-12 text-center">
            <p className="text-lg font-medium text-white">No ready-made items are available yet.</p>
            <p className="mt-2 text-sm text-zinc-400">New pieces are on the way. You can still request a custom print.</p>
            <Link href="/#quote-calculator-title" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-white px-5 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200">
              Request a custom quote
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
