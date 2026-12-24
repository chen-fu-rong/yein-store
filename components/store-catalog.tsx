"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Search, SlidersHorizontal } from "lucide-react";
import StoreProductCard, { type StoreProduct } from "@/components/store-product-card";

type AvailabilityFilter = "all" | "in_stock" | "preorder";
type SortOrder = "name" | "price_asc" | "price_desc";

export function StoreCatalog({ products }: { products: StoreProduct[] }) {
  const [query, setQuery] = useState("");
  const [availability, setAvailability] = useState<AvailabilityFilter>("all");
  const [sort, setSort] = useState<SortOrder>("name");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter((product) => {
      if (availability === "in_stock" && product.stock <= 0) return false;
      if (availability === "preorder" && product.stock > 0) return false;
      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        (product.description ?? "").toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (sort === "price_asc") return a.price - b.price;
      if (sort === "price_desc") return b.price - a.price;
      return a.name.localeCompare(b.name);
    });
  }, [availability, products, query, sort]);

  const isCompactCatalog = filtered.length <= 2 && query.trim() === "" && availability === "all";

  return (
    <div className="space-y-5">
      {/* Control bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 md:flex-row md:items-center md:justify-between">
        <label className="flex h-10 flex-1 items-center gap-2 rounded-lg border border-line-strong bg-paper px-3 md:max-w-sm">
          <Search size={14} className="shrink-0 text-ink-faint" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search pieces…"
            className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-ink-faint"
          />
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-line bg-paper p-0.5" role="group" aria-label="Availability filter">
            {(
              [
                { id: "all", label: "All" },
                { id: "in_stock", label: "In Stock" },
                { id: "preorder", label: "Pre-order" },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={availability === option.id}
                onClick={() => setAvailability(option.id)}
                className={`rounded-md px-2.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] transition ${
                  availability === option.id
                    ? "bg-brass text-night"
                    : "text-ink-soft hover:text-ink"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-paper px-2.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-soft">
            <SlidersHorizontal size={12} aria-hidden="true" />
            <span className="sr-only">Sort products</span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value as SortOrder)}
              className="bg-transparent font-mono text-[11px] font-semibold text-ink outline-none"
            >
              <option value="name">A–Z</option>
              <option value="price_asc">Price ↑</option>
              <option value="price_desc">Price ↓</option>
            </select>
          </label>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center">
          <p className="font-display text-base font-semibold text-ink">No matching objects</p>
          <p className="mt-1.5 text-xs text-ink-soft">Try clearing your search or switching availability filters.</p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setAvailability("all");
            }}
            className="mt-4 inline-flex h-9 items-center rounded-lg border border-line-strong bg-paper px-3.5 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-ink hover:border-brass"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div
          className={`grid gap-4 ${
            isCompactCatalog
              ? "grid-cols-1 sm:grid-cols-2"
              : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
          }`}
        >
          {filtered.map((product) => (
            <StoreProductCard key={product.id} product={product} />
          ))}

          {isCompactCatalog ? (
            <Link
              href="/#quote-calculator-title"
              className="cad-frame studio-grid flex min-h-72 flex-col justify-between rounded-xl border border-dashed border-line-strong bg-night p-6 transition hover:border-brass"
            >
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-brass-strong">
                  Custom Print Service
                </p>
                <h2 className="mt-3 text-2xl font-bold tracking-[-0.03em] text-cream">
                  Need something bespoke?
                </h2>
                <p className="mt-2 max-w-sm text-sm leading-6 text-ink-soft">
                  Calculate an instant estimate from your STL/3MF weight and print time, or message us directly for multi-color AMS orders.
                </p>
                <dl className="mt-6 grid grid-cols-3 divide-x divide-line rounded-lg border border-line bg-surface/80 font-mono text-[10px]">
                  <div className="p-2.5">
                    <dt className="text-ink-faint">Layer</dt>
                    <dd className="mt-0.5 font-bold text-ink">0.16 mm</dd>
                  </div>
                  <div className="p-2.5">
                    <dt className="text-ink-faint">Multi</dt>
                    <dd className="mt-0.5 font-bold text-ink">4-Color</dd>
                  </div>
                  <div className="p-2.5">
                    <dt className="text-ink-faint">Lead</dt>
                    <dd className="mt-0.5 font-bold text-ink">24–48h</dd>
                  </div>
                </dl>
              </div>
              <span className="mt-6 inline-flex w-fit items-center gap-1.5 rounded-lg bg-brass px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.1em] text-night">
                Open Quote Estimator
                <ArrowUpRight size={14} aria-hidden="true" />
              </span>
            </Link>
          ) : null}
        </div>
      )}
    </div>
  );
}
