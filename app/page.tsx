import type { Metadata } from "next";
import { createPublicClient } from "@/lib/supabase/server";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { PrintQuoteCalculator } from "@/components/print-quote-calculator";
import { BrandLogo } from "@/components/brand-logo";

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
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface/95 px-3 py-1.5 text-xs font-medium tabular-nums text-ink-soft shadow-sm backdrop-blur">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-600" />
      In Stock · {stock} left
    </span>
  ) : (
    <span className="rounded-full border border-brass/30 bg-brass-soft px-3 py-1.5 text-xs font-semibold tabular-nums text-brass-strong">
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
    <main className="min-w-0 bg-paper text-ink">
      <section className="studio-grid border-b border-line">
        <div className="mx-auto grid min-w-0 max-w-7xl items-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-12 lg:gap-12 lg:px-10 lg:py-24">
          <div className="min-w-0 lg:col-span-5">
            <p className="mb-5 flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-brass-strong">
              <span aria-hidden="true" className="h-px w-7 bg-brass" />
              Yangon · 3D fabrication studio
            </p>
            <h1 className="max-w-xl text-4xl font-bold leading-[1.02] tracking-[-0.045em] text-ink sm:text-6xl xl:text-7xl">
              Everyday objects, sculpted layer by layer.
            </h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-ink-soft sm:text-lg">
              Thoughtful ready-made pieces and precise custom prints, made with care.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
              <Link
                href="/store"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-paper shadow-sm transition hover:bg-ink/90"
              >
                Explore Store
                <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
              <Link
                href="/#quote-calculator-title"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-line-strong bg-surface px-6 text-sm font-semibold text-ink transition hover:border-ink/30 hover:bg-surface-muted"
              >
                Get a Custom Quote
              </Link>
            </div>
            <div className="mt-10 grid max-w-md grid-cols-3 gap-3 border-t border-line pt-5">
              {[
                ["0.16 mm", "Fine Detail"],
                ["4-Color AMS", "Multicolor"],
                ["24–48h", "Dispatch"],
              ].map(([value, label]) => (
                <div key={label}>
                  <p className="font-display text-sm font-semibold tabular-nums text-ink">{value}</p>
                  <p className="mt-1 text-xs leading-4 text-ink-soft">{label}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <Link
              href="/store"
              className="group relative block min-w-0 overflow-hidden rounded-3xl border border-line bg-surface p-1.5 shadow-[0_20px_50px_-30px_rgba(27,23,20,0.35)]"
            >
              {featuredProduct && isCloudinaryUrl(featuredProduct.image_url) ? (
                <div className="relative aspect-[4/3] overflow-hidden rounded-[1.15rem] bg-surface-muted sm:aspect-[16/10]">
                  <Image
                    src={featuredProduct.image_url}
                    alt={featuredProduct.name}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 58vw"
                    className="object-cover transition duration-700 group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-night/90 via-night/25 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-5 sm:p-7">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-brass-bright">
                        Featured object
                      </p>
                      <h2 className="mt-1 truncate text-2xl font-bold tracking-[-0.03em] text-cream sm:text-3xl">
                        {featuredProduct.name}
                      </h2>
                    </div>
                    <span className="shrink-0 rounded-full bg-cream px-3.5 py-2 text-xs font-semibold tabular-nums text-night shadow-sm">
                      {formatPrice(featuredProduct.price)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="dark-surface studio-grid-dark flex aspect-[4/3] flex-col justify-between rounded-[1.15rem] bg-night p-6 text-cream sm:aspect-[16/10] sm:p-9">
                  <div className="flex items-center justify-between gap-4">
                    <span className="w-fit rounded-full border border-cream/15 bg-cream/[0.06] px-4 py-2 text-[11px] font-medium uppercase tracking-[0.14em] text-cream/80">
                      Made with care in Yangon
                    </span>
                    <BrandLogo className="size-10 rounded-xl" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brass-bright">
                      Custom fabrication
                    </p>
                    <p className="mt-2 max-w-sm text-4xl font-bold leading-tight tracking-[-0.035em] text-cream sm:text-5xl">
                      From an idea to a finished print.
                    </p>
                  </div>
                </div>
              )}
            </Link>
            {secondaryProducts.length > 0 && (
              <div className="mt-4 grid min-w-0 grid-cols-1 gap-4 min-[420px]:grid-cols-2">
                {secondaryProducts.map((product) => (
                  <Link
                    key={product.id}
                    href="/store"
                    className="group relative min-w-0 overflow-hidden rounded-2xl border border-line bg-surface p-1.5"
                  >
                    <div className="relative aspect-[16/9] overflow-hidden rounded-xl bg-surface-muted">
                      {isCloudinaryUrl(product.image_url) ? (
                        <Image
                          src={product.image_url}
                          alt={product.name}
                          fill
                          sizes="(max-width: 640px) 50vw, 28vw"
                          className="object-cover transition duration-500 group-hover:scale-[1.04]"
                        />
                      ) : null}
                      <span className="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full border border-line bg-surface/95 px-3 py-1.5 text-xs font-medium text-ink shadow-sm backdrop-blur">
                        {product.name}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-20 lg:px-10">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brass-strong">
              The collection
            </p>
            <h2 className="mt-2 text-4xl font-bold tracking-[-0.035em] text-ink sm:text-5xl">
              Featured objects
            </h2>
          </div>
          <Link
            href="/store"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft transition hover:text-ink"
          >
            View all in Store
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>

        {productList.length === 0 ? (
          <div
            role={catalogUnavailable ? "status" : undefined}
            className="rounded-3xl border border-line bg-surface p-10 text-center"
          >
            {catalogUnavailable ? (
              <>
                <p className="font-medium text-ink">The product catalog is temporarily unavailable.</p>
                <p className="mt-2 text-sm text-ink-soft">Please try again in a little while.</p>
              </>
            ) : (
              <p className="text-ink-soft">New pieces are on the way. Check back soon.</p>
            )}
          </div>
        ) : productList.length <= 2 ? (
          <div className="grid min-w-0 gap-5">
            {productList.map((product) => (
              <article
                key={product.id}
                className="grid min-w-0 overflow-hidden rounded-3xl border border-line bg-surface lg:grid-cols-2"
              >
                <Link href="/store" className="relative block min-w-0 overflow-hidden bg-surface-muted">
                  <div className="relative aspect-[4/3] h-full min-h-56 lg:aspect-auto">
                    {isCloudinaryUrl(product.image_url) ? (
                      <Image
                        src={product.image_url}
                        alt={product.name}
                        fill
                        sizes="(max-width: 1024px) 100vw, 50vw"
                        className="object-cover transition duration-500 hover:scale-[1.02]"
                      />
                    ) : null}
                  </div>
                </Link>
                <div className="flex min-w-0 flex-col items-start justify-center p-6 sm:p-9">
                  <StockBadge stock={product.stock} />
                  <h3 className="mt-5 text-3xl font-bold tracking-[-0.03em] text-ink sm:text-4xl">
                    {product.name}
                  </h3>
                  <p className="mt-3 max-w-lg text-sm leading-6 text-ink-soft">
                    {product.description || "A thoughtfully designed 3D printed piece."}
                  </p>
                  <p className="mt-6 text-lg font-semibold tabular-nums text-ink">
                    {formatPrice(product.price)}
                  </p>
                  <Link
                    href="/store"
                    className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-paper transition hover:bg-ink/90"
                  >
                    Explore the Store
                    <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="grid min-w-0 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {productList.map((product) => (
              <Link
                href="/store"
                key={product.id}
                className="group min-w-0 overflow-hidden rounded-3xl border border-line bg-surface transition duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_18px_40px_-28px_rgba(27,23,20,0.4)]"
              >
                <div className="relative aspect-[4/3] overflow-hidden bg-surface-muted">
                  {isCloudinaryUrl(product.image_url) ? (
                    <Image
                      src={product.image_url}
                      alt={product.name}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="object-cover transition duration-500 group-hover:scale-[1.03]"
                    />
                  ) : null}
                  <div className="absolute left-3 top-3">
                    <StockBadge stock={product.stock} />
                  </div>
                </div>
                <div className="p-5">
                  <h3 className="truncate font-display font-semibold text-ink">{product.name}</h3>
                  <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-ink-soft">
                    {product.description || "A thoughtfully designed 3D printed piece."}
                  </p>
                  <p className="mt-4 text-sm font-semibold tabular-nums text-ink">
                    {formatPrice(product.price)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-12 sm:px-8 sm:pb-16 lg:px-10">
        <div className="dark-surface studio-grid-dark overflow-hidden rounded-3xl bg-night px-6 py-10 text-cream sm:px-10 sm:py-14">
          <div className="mb-8 max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brass-bright">
              Made with intention
            </p>
            <h2 className="mt-2 text-4xl font-bold tracking-[-0.035em] text-cream sm:text-5xl">
              A considered process
            </h2>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              [
                "01",
                "Choose or send a file",
                "Select a ready-made object or share your model for a custom quote.",
              ],
              [
                "02",
                "Precision printing",
                "We prepare your design and print it with care, layer by layer.",
              ],
              [
                "03",
                "Easy KPay & delivery",
                "Confirm payment and arrange pickup or delivery.",
              ],
            ].map(([number, title, description]) => (
              <article
                key={number}
                className="rounded-2xl border border-cream/15 bg-cream/[0.045] p-6 sm:p-7"
              >
                <p className="font-display text-xs font-semibold tracking-[0.14em] text-brass-bright">
                  {number}.
                </p>
                <h3 className="mt-4 text-xl font-semibold tracking-[-0.02em] text-cream">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-cream/70">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-16 sm:px-6 sm:pb-20">
        <PrintQuoteCalculator />
      </section>
    </main>
  );
}
