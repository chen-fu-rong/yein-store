import Link from "next/link";
import Image from "next/image";
import { PrintQuoteCalculator } from "@/components/print-quote-calculator";
import { createClient } from "@/lib/supabase/server";

type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  image_url: string | null;
};

const formatPrice = (value: number) =>
  `${new Intl.NumberFormat("en-US").format(value)} MMK`;

function isCloudinaryUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

export default async function Home() {
  const supabase = await createClient();
  let productList: Product[] = [];
  let catalogUnavailable = !supabase;

  if (supabase) {
    const { data: products, error } = await supabase
      .from("products")
      .select("id, name, description, price, stock, image_url")
      .order("name", { ascending: true })
      .limit(6);

    if (error) {
      console.warn("Unable to fetch storefront products:", error.message);
      catalogUnavailable = true;
    }

    productList = (products ?? []) as Product[];
  }
  const featuredProduct = productList[0];

  return (
    <main className="bg-white">
      <section className="bg-slate-950 text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-6 py-14 sm:py-20 lg:grid-cols-2 lg:gap-16 lg:py-24">
          <div>
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.22em] text-slate-400">
              3D printing studio · Yangon
            </p>
            <h1 className="max-w-xl text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
              Thoughtful prints, made for you.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">
              Discover ready-made pieces or bring your own idea to life with custom 3D printing.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/store"
                className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-slate-200"
              >
                Browse Store
              </Link>
              <Link
                href="/#quote-calculator-title"
                className="rounded-xl border border-slate-600 px-5 py-3 text-sm font-semibold text-white transition hover:border-slate-400 hover:bg-white/5"
              >
                Get Print Quote
              </Link>
            </div>
          </div>
          <Link href="/store" className="group relative block min-w-0 overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-slate-800 to-slate-900 p-5 shadow-2xl sm:p-7">
            {featuredProduct && isCloudinaryUrl(featuredProduct.image_url) ? (
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-slate-800">
                <Image
                  src={featuredProduct.image_url}
                  alt={featuredProduct.name}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  className="object-cover transition duration-500 group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-5 sm:p-6">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-300">Featured piece</p>
                    <h2 className="mt-1 truncate text-xl font-bold text-white sm:text-2xl">{featuredProduct.name}</h2>
                  </div>
                  <span className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-950">
                    {formatPrice(featuredProduct.price)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex aspect-[4/3] flex-col justify-between rounded-2xl bg-[radial-gradient(circle_at_70%_30%,rgba(129,140,248,.34),transparent_35%),linear-gradient(135deg,#1e293b,#0f172a)] p-6 sm:p-8">
                <span className="w-fit rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200">
                  Made with care in Yangon
                </span>
                <div>
                  <p className="text-sm text-slate-300">Custom fabrication</p>
                  <p className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">From an idea to a finished print.</p>
                </div>
              </div>
            )}
          </Link>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-16 sm:py-20">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">The store</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              Featured pieces
            </h2>
          </div>
          <Link href="/store" className="text-sm font-semibold text-slate-700 hover:text-slate-950">
            View all in Store →
          </Link>
        </div>

        {productList.length === 0 ? (
          <div
            role={catalogUnavailable ? "status" : undefined}
            className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center"
          >
            {catalogUnavailable ? (
              <>
                <p className="font-medium text-slate-800">The product catalog is temporarily unavailable.</p>
                <p className="mt-2 text-sm text-slate-500">
                  We could not connect to the storefront database. Please try again in a little while.
                </p>
              </>
            ) : (
              <p className="text-slate-600">New pieces are on the way. Check back soon.</p>
            )}
          </div>
        ) : (
          <div className={`mx-auto grid min-w-0 gap-5 ${productList.length === 1 ? "max-w-xl grid-cols-1" : productList.length === 2 ? "max-w-4xl sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
            {productList.map((product) => (
              <Link
                href="/store"
                key={product.id}
                className="group overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:shadow-lg"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
                  {isCloudinaryUrl(product.image_url) ? (
                    <Image
                      src={product.image_url}
                      alt={product.name}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-500">
                      No image
                    </div>
                  )}
                </div>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold text-slate-950">{product.name}</h3>
                    <span className="shrink-0 text-sm font-bold tabular-nums text-slate-900">
                      {formatPrice(product.price)}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-slate-600">
                    {product.description || "A thoughtfully designed 3D printed piece."}
                  </p>
                  <p className={`mt-4 text-xs font-semibold ${product.stock > 0 ? "text-emerald-700" : "text-rose-700"}`}>
                    {product.stock > 0 ? `In Stock: ${product.stock} left` : "Out of Stock"}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="bg-slate-50 px-6 py-16 sm:py-20">
        <div className="mx-auto max-w-5xl">
          <PrintQuoteCalculator />
        </div>
      </section>

    </main>
  );
}
