import type { Metadata } from "next";
import { createPublicClient } from "@/lib/supabase/server";
import Link from "next/link";
import Image from "next/image";
import { PrintQuoteCalculator } from "@/components/print-quote-calculator";

export const revalidate = 60;

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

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

function StockBadge({ stock }: { stock: number }) {
  return stock > 0 ? (
    <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium tabular-nums text-zinc-300">
      In Stock · {stock} left
    </span>
  ) : (
    <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-3 py-1.5 text-xs font-medium tabular-nums text-amber-300">
      Pre-order
    </span>
  );
}

export default async function Home() {
  const supabase = createPublicClient();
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
  const secondaryProducts = productList.slice(1, 3);

  return (
    <main className="min-w-0 bg-[#09090b] text-[#fafafa]">
      <section className="mx-auto grid min-w-0 max-w-7xl items-center gap-8 px-5 py-10 sm:px-8 sm:py-16 lg:grid-cols-12 lg:gap-12 lg:px-10 lg:py-24">
        <div className="min-w-0 lg:col-span-5">
          <p className="mb-5 text-xs font-semibold tracking-[0.2em] text-amber-400">
            YANGON · 3D FABRICATION STUDIO
          </p>
          <h1 className="max-w-xl text-4xl font-bold leading-[1.02] tracking-[-0.035em] text-white sm:text-6xl lg:text-6xl xl:text-7xl">
            Everyday objects, sculpted layer by layer.
          </h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-zinc-400 sm:text-lg">
            Thoughtful ready-made pieces and precise custom prints, made with care.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <Link href="/store" className="inline-flex min-h-12 items-center justify-center rounded-full bg-white px-6 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200">
              Explore Store
            </Link>
            <Link href="/#quote-calculator-title" className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/15 bg-white/5 px-6 text-sm font-semibold text-white transition hover:bg-white/10">
              Get a Custom Quote
            </Link>
          </div>
          <div className="mt-10 grid max-w-md grid-cols-3 gap-3 border-t border-white/10 pt-5">
            {[
              ["0.16 mm", "Fine Detail"],
              ["4-Color AMS", "Multicolor"],
              ["24–48h", "Dispatch"],
            ].map(([value, label]) => (
              <div key={label}>
                <p className="text-sm font-semibold tabular-nums text-white">{value}</p>
                <p className="mt-1 text-xs leading-4 text-zinc-500">{label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="min-w-0 lg:col-span-7">
          <Link href="/store" className="group relative block min-w-0 overflow-hidden rounded-3xl border border-white/10 bg-[#111114]">
            {featuredProduct && isCloudinaryUrl(featuredProduct.image_url) ? (
              <div className="relative aspect-[4/3] overflow-hidden bg-[#18181b] sm:aspect-[16/10]">
                <Image src={featuredProduct.image_url} alt={featuredProduct.name} fill priority sizes="(max-width: 1024px) 100vw, 58vw" className="object-cover transition duration-700 group-hover:scale-[1.03]" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 border-t border-white/10 bg-black/50 p-4 backdrop-blur-md sm:p-6">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold tracking-[0.16em] text-zinc-300">FEATURED OBJECT</p>
                    <h2 className="mt-1 truncate text-2xl font-bold tracking-[-0.03em] text-white sm:text-3xl">{featuredProduct.name}</h2>
                  </div>
                  <span className="shrink-0 rounded-full bg-white px-3 py-2 text-xs font-semibold tabular-nums text-zinc-950">{formatPrice(featuredProduct.price)}</span>
                </div>
              </div>
            ) : (
              <div className="flex aspect-[4/3] flex-col justify-between bg-[#111114] p-6 sm:aspect-[16/10] sm:p-9">
                <span className="w-fit rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs text-zinc-300">MADE WITH CARE IN YANGON</span>
                <div>
                  <p className="text-xs tracking-wider text-amber-400">CUSTOM FABRICATION</p>
                  <p className="mt-2 max-w-sm text-4xl font-bold leading-tight tracking-[-0.03em] text-white sm:text-5xl">From an idea to a finished print.</p>
                </div>
              </div>
            )}
          </Link>
          {secondaryProducts.length > 0 && (
            <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 min-[420px]:grid-cols-2">
              {secondaryProducts.map((product) => (
                <Link key={product.id} href="/store" className="group relative min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#111114]">
                  <div className="relative aspect-[16/9] bg-[#18181b]">
                    {isCloudinaryUrl(product.image_url) ? (
                      <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 640px) 50vw, 28vw" className="object-cover transition duration-500 group-hover:scale-[1.04]" />
                    ) : null}
                    <span className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full border border-white/15 bg-black/65 px-3 py-1.5 text-xs text-white backdrop-blur">{product.name}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20 lg:px-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-amber-400">THE COLLECTION</p>
            <h2 className="mt-2 text-4xl font-bold tracking-[-0.03em] text-white sm:text-5xl">Featured objects</h2>
          </div>
          <Link href="/store" className="text-sm font-semibold text-zinc-300 transition hover:text-white">View all in Store →</Link>
        </div>

        {productList.length === 0 ? (
          <div role={catalogUnavailable ? "status" : undefined} className="rounded-3xl border border-white/10 bg-[#111114] p-10 text-center">
            {catalogUnavailable ? (
              <>
                <p className="font-medium text-zinc-200">The product catalog is temporarily unavailable.</p>
                <p className="mt-2 text-sm text-zinc-500">Please try again in a little while.</p>
              </>
            ) : <p className="text-zinc-400">New pieces are on the way. Check back soon.</p>}
          </div>
        ) : productList.length <= 2 ? (
          <div className="grid min-w-0 gap-5">
            {productList.map((product) => (
              <article key={product.id} className="grid min-w-0 overflow-hidden rounded-3xl border border-white/10 bg-[#111114] lg:grid-cols-2">
                <Link href="/store" className="relative block min-w-0 overflow-hidden bg-[#18181b]">
                  <div className="relative aspect-[4/3] h-full min-h-56 lg:aspect-auto">
                    {isCloudinaryUrl(product.image_url) ? <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 1024px) 100vw, 50vw" className="object-cover transition duration-500 hover:scale-[1.02]" /> : null}
                  </div>
                </Link>
                <div className="flex min-w-0 flex-col items-start justify-center p-6 sm:p-9">
                  <StockBadge stock={product.stock} />
                  <h3 className="mt-5 text-3xl font-bold tracking-[-0.03em] text-white sm:text-4xl">{product.name}</h3>
                  <p className="mt-3 max-w-lg text-sm leading-6 text-zinc-400">{product.description || "A thoughtfully designed 3D printed piece."}</p>
                  <p className="mt-6 text-lg font-semibold tabular-nums text-white">{formatPrice(product.price)}</p>
                  <Link href="/store" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-white px-5 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200">Explore the Store</Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="grid min-w-0 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {productList.map((product) => (
              <Link href="/store" key={product.id} className="group min-w-0 overflow-hidden rounded-3xl border border-white/10 bg-[#111114] transition hover:border-white/20">
                <div className="relative aspect-[4/3] overflow-hidden bg-[#18181b]">
                  {isCloudinaryUrl(product.image_url) ? <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover transition duration-500 group-hover:scale-[1.03]" /> : null}
                  <div className="absolute left-3 top-3"><StockBadge stock={product.stock} /></div>
                </div>
                <div className="p-5">
                  <h3 className="truncate font-semibold text-white">{product.name}</h3>
                  <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-zinc-400">{product.description || "A thoughtfully designed 3D printed piece."}</p>
                  <p className="mt-4 text-sm font-semibold tabular-nums text-white">{formatPrice(product.price)}</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16 lg:px-10">
        <div className="mb-7">
          <p className="text-xs font-semibold tracking-[0.2em] text-amber-400">MADE WITH INTENTION</p>
          <h2 className="mt-2 text-4xl font-bold tracking-[-0.03em] text-white sm:text-5xl">A considered process</h2>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ["01", "Choose or send a file", "Select a ready-made object or share your model for a custom quote."],
            ["02", "Precision printing", "We prepare your design and print it with care, layer by layer."],
            ["03", "Easy KPay & delivery", "Confirm payment and arrange pickup or delivery."],
          ].map(([number, title, description]) => (
            <article key={number} className="rounded-3xl border border-white/10 bg-[#111114] p-6 sm:p-7">
              <p className="text-xs font-semibold text-amber-400">{number}.</p>
              <h3 className="mt-4 text-xl font-semibold tracking-[-0.02em] text-white">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-zinc-400">{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 sm:py-16">
        <PrintQuoteCalculator />
      </section>
    </main>
  );
}
