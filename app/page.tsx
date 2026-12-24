import type { Metadata } from "next";
import { createPublicClient } from "@/lib/supabase/server";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowUpRight, Layers, Palette, Timer } from "lucide-react";
import { PrintQuoteCalculator } from "@/components/print-quote-calculator";
import { BrandLogo } from "@/components/brand-logo";
import { Badge } from "@/components/ui/badge";
import { formatMMK, isCloudinaryUrl } from "@/lib/studio-pricing";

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

function StockTag({ stock }: { stock: number }) {
  return stock > 0 ? (
    <Badge tone="emerald">
      <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-400" />
      In Stock · {stock}
    </Badge>
  ) : (
    <Badge tone="brass">Pre-order</Badge>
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
      {/* HERO — Precision CAD frame */}
      <section className="studio-grid-dark border-b border-line">
        <div className="mx-auto grid min-w-0 max-w-7xl items-center gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-20">
          <div className="min-w-0 lg:col-span-5">
            <div className="mb-5 inline-flex items-center gap-2 rounded-md border border-brass/30 bg-brass-soft px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-brass-strong">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-brass" />
              YGN · Additive Fabrication Lab
            </div>
            <h1 className="max-w-xl text-4xl font-bold leading-[1.03] tracking-[-0.04em] text-ink sm:text-5xl xl:text-6xl">
              Everyday objects, fabricated layer by layer.
            </h1>
            <p className="mt-5 max-w-md text-sm leading-6 text-ink-soft sm:text-base">
              Ready-made precision prints and custom multi-color FDM production, dialed to 0.16&nbsp;mm tolerances in Yangon.
            </p>
            <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <Link
                href="/store"
                className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brass px-5 font-mono text-xs font-bold uppercase tracking-[0.1em] text-night transition hover:bg-brass-bright"
              >
                Explore Store
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
              <Link
                href="/#quote-calculator-title"
                className="inline-flex h-11 items-center justify-center rounded-lg border border-line-strong bg-surface px-5 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-ink transition hover:border-ink/40 hover:bg-surface-elevated"
              >
                Custom Print Quote
              </Link>
            </div>

            <dl className="mt-9 grid max-w-md grid-cols-3 divide-x divide-line rounded-lg border border-line bg-surface">
              {[
                { icon: Layers, value: "0.16 mm", label: "Layer Height" },
                { icon: Palette, value: "4-Color", label: "AMS Multi" },
                { icon: Timer, value: "24–48h", label: "Dispatch" },
              ].map(({ icon: Icon, value, label }) => (
                <div key={label} className="p-3">
                  <Icon size={13} className="text-brass" aria-hidden="true" />
                  <dd className="mt-1.5 font-mono text-xs font-bold tabular-nums text-ink">
                    {value}
                  </dd>
                  <dt className="mt-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-ink-soft">
                    {label}
                  </dt>
                </div>
              ))}
            </dl>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <Link
              href="/store"
              className="cad-frame group block min-w-0 overflow-hidden rounded-xl border border-line-strong bg-surface p-2 transition hover:border-brass/60"
            >
              {featuredProduct && isCloudinaryUrl(featuredProduct.image_url) ? (
                <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-surface-muted sm:aspect-[16/10]">
                  <Image
                    src={featuredProduct.image_url}
                    alt={featuredProduct.name}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 58vw"
                    className="object-cover transition duration-500 group-hover:scale-[1.02]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-night/95 via-night/20 to-transparent" />
                  <div className="absolute left-3 top-3">
                    <StockTag stock={featuredProduct.stock} />
                  </div>
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 sm:p-6">
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-brass-strong">
                        Featured // Ready-made
                      </p>
                      <h2 className="mt-1 truncate text-xl font-bold tracking-[-0.03em] text-cream sm:text-3xl">
                        {featuredProduct.name}
                      </h2>
                    </div>
                    <span className="shrink-0 rounded-md border border-cream/20 bg-night/90 px-3 py-1.5 font-mono text-xs font-bold tabular-nums text-cream backdrop-blur">
                      {formatMMK(featuredProduct.price)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="dark-surface studio-grid flex aspect-[4/3] flex-col justify-between rounded-lg bg-night p-6 text-cream sm:aspect-[16/10] sm:p-8">
                  <div className="flex items-center justify-between gap-4">
                    <Badge tone="brass">Yangon · FDM Studio</Badge>
                    <BrandLogo className="size-9 rounded-md" />
                  </div>
                  <div>
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-brass-strong">
                      Custom Fabrication
                    </p>
                    <p className="mt-2 max-w-sm text-3xl font-bold leading-tight tracking-[-0.035em] text-cream sm:text-4xl">
                      From digital model to finished part.
                    </p>
                  </div>
                </div>
              )}
            </Link>

            {secondaryProducts.length > 0 ? (
              <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                {secondaryProducts.map((product) => (
                  <Link
                    key={product.id}
                    href="/store"
                    className="group flex items-center gap-3 rounded-lg border border-line bg-surface p-2 transition hover:border-line-strong hover:bg-surface-elevated"
                  >
                    <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-surface-muted">
                      {isCloudinaryUrl(product.image_url) ? (
                        <Image
                          src={product.image_url}
                          alt={product.name}
                          fill
                          sizes="64px"
                          className="object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{product.name}</p>
                      <p className="mt-0.5 font-mono text-xs font-medium tabular-nums text-brass-strong">
                        {formatMMK(product.price)}
                      </p>
                    </div>
                    <ArrowUpRight size={14} className="mr-1 shrink-0 text-ink-soft transition group-hover:text-brass" />
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* CATALOG PREVIEW */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-brass-strong">
              01 // Collection
            </p>
            <h2 className="mt-1.5 text-3xl font-bold tracking-[-0.03em] text-ink sm:text-4xl">
              Featured objects
            </h2>
          </div>
          <Link
            href="/store"
            className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-ink-soft transition hover:text-brass-strong"
          >
            View Store
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>

        {productList.length === 0 ? (
          <div
            role={catalogUnavailable ? "status" : undefined}
            className="rounded-xl border border-line bg-surface p-10 text-center"
          >
            {catalogUnavailable ? (
              <>
                <p className="font-medium text-ink">The product catalog is temporarily unavailable.</p>
                <p className="mt-2 text-sm text-ink-soft">Please try again in a little while.</p>
              </>
            ) : (
              <p className="text-sm text-ink-soft">New pieces are on the way. Check back soon.</p>
            )}
          </div>
        ) : productList.length <= 2 ? (
          <div className="grid min-w-0 gap-4">
            {productList.map((product) => (
              <article
                key={product.id}
                className="cad-frame grid min-w-0 overflow-hidden rounded-xl border border-line-strong bg-surface lg:grid-cols-2"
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
                <div className="flex min-w-0 flex-col items-start justify-center p-6 sm:p-8">
                  <StockTag stock={product.stock} />
                  <h3 className="mt-4 text-2xl font-bold tracking-[-0.03em] text-ink sm:text-3xl">
                    {product.name}
                  </h3>
                  <p className="mt-2.5 max-w-lg text-sm leading-6 text-ink-soft">
                    {product.description || "A precision-printed object fabricated in Yangon."}
                  </p>
                  <p className="mt-5 font-mono text-lg font-bold tabular-nums text-brass-strong">
                    {formatMMK(product.price)}
                  </p>
                  <Link
                    href="/store"
                    className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-ink px-4 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-paper transition hover:bg-brass hover:text-night"
                  >
                    Open in Store
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {productList.map((product) => (
              <Link
                href="/store"
                key={product.id}
                className="group min-w-0 overflow-hidden rounded-xl border border-line bg-surface transition hover:border-line-strong hover:bg-surface-elevated"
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
                  <div className="absolute left-2.5 top-2.5">
                    <StockTag stock={product.stock} />
                  </div>
                </div>
                <div className="border-t border-line p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="min-w-0 truncate font-display text-sm font-semibold text-ink">
                      {product.name}
                    </h3>
                    <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-brass-strong">
                      {formatMMK(product.price)}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-ink-soft">
                    {product.description || "Precision 3D printed piece."}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* PROCESS — 3-step telemetry strip */}
      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16 lg:px-8">
        <div className="overflow-hidden rounded-xl border border-line-strong bg-night">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-brass-strong">
              02 // Production Pipeline
            </p>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">
              3 Stages
            </span>
          </div>
          <div className="grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
            {[
              [
                "STEP 01",
                "Select or send STL/3MF",
                "Pick a ready-made piece or send your model with filament & color preferences.",
              ],
              [
                "STEP 02",
                "Precision FDM printing",
                "Sliced, calibrated, and printed in small batches with multi-color AMS capability.",
              ],
              [
                "STEP 03",
                "KPay verify & dispatch",
                "Confirm via KPay/WavePay slip, track your receipt, and receive via pickup or courier.",
              ],
            ].map(([step, title, description]) => (
              <article key={step} className="p-5 sm:p-6">
                <p className="font-mono text-[10px] font-bold tracking-[0.18em] text-brass-strong">
                  {step}
                </p>
                <h3 className="mt-2.5 text-lg font-semibold tracking-[-0.02em] text-cream">
                  {title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-ink-soft">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* QUOTE CALCULATOR */}
      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 sm:pb-20 lg:px-8">
        <PrintQuoteCalculator />
      </section>
    </main>
  );
}
