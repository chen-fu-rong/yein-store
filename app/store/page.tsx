import { createClient } from "@/lib/supabase/server";
import StoreProductCard from "@/components/store-product-card";
import Link from "next/link";

export const dynamic = "force-dynamic";

type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  image_url: string | null;
};

export default async function StorePage() {
  const supabase = await createClient();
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
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link href="/" className="text-sm font-medium text-zinc-400 hover:text-white">
              ← Home
            </Link>
            <h1 className="mt-3 text-5xl font-bold tracking-[-0.03em] text-white sm:text-6xl">Store</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-zinc-400">
              Explore ready-made pieces from Yein Studio, crafted in Yangon.
            </p>
          </div>
          <Link href="/#quote-calculator-title" className="text-sm font-semibold text-zinc-300 hover:text-white">
            Need a custom print? Get a quote →
          </Link>
        </header>
        {unavailable ? (
          <p role="alert" className="rounded-2xl border border-white/10 bg-[#111114] p-5 text-sm text-amber-300">
            The store catalog is temporarily unavailable. Please try again shortly.
          </p>
        ) : products.length === 0 ? (
          <p className="rounded-3xl border border-white/10 bg-[#111114] p-10 text-center text-zinc-400">
            No ready-made items are available yet.
          </p>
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
