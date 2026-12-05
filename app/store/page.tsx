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
    <main className="min-h-screen min-w-0 px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Link href="/" className="text-sm font-medium text-[#817b71] hover:text-[#141311]">
              ← Home
            </Link>
            <h1 className="mt-3 font-display text-5xl tracking-tight text-[#141311] sm:text-6xl">Store</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#6c6860]">
              Explore ready-made pieces from Yein Studio, crafted in Yangon.
            </p>
          </div>
          <Link href="/#quote-calculator-title" className="text-sm font-semibold text-[#514d46] hover:text-[#a25330]">
            Need a custom print? Get a quote →
          </Link>
        </header>
        {unavailable ? (
          <p role="alert" className="glass-card rounded-2xl p-5 text-sm text-[#8b4b2c]">
            The store catalog is temporarily unavailable. Please try again shortly.
          </p>
        ) : products.length === 0 ? (
          <p className="glass-card rounded-3xl p-10 text-center text-[#6c6860]">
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
