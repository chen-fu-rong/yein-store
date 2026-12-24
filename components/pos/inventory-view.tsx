"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatMMK, formatNumber, isCloudinaryUrl, normalizeSwatchHex } from "@/lib/studio-pricing";
import type { InventoryState, Product, Spool } from "@/components/pos/types";

type InventoryViewProps = {
  spools: Spool[];
  inventoryState: InventoryState;
  products: Product[];
  productsLoading: boolean;
  productsError: string;
  productForm: {
    name: string;
    description: string;
    price: string;
    stock: string;
    image_url: string;
  };
  setProductForm: React.Dispatch<
    React.SetStateAction<{
      name: string;
      description: string;
      price: string;
      stock: string;
      image_url: string;
    }>
  >;
  productBusy: boolean;
  busyProductId: string | null;
  inventoryMessageText: string;
  onCreateProduct: (event: FormEvent<HTMLFormElement>) => void;
  onChangeStock: (product: Product, stock: number) => void;
  onOpenEdit: (product: Product) => void;
  onDeleteProduct: (product: Product) => void;
};

export function InventoryView(props: InventoryViewProps) {
  const [showAddForm, setShowAddForm] = useState(false);

  return (
    <div className="space-y-5 print:hidden">
      {/* Filament Stock Cache */}
      <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-line pb-3">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-brass-strong">
              Spoolman // Live Cache
            </p>
            <h2 className="mt-0.5 font-display text-lg font-bold text-ink">Filament Stock</h2>
          </div>
          <Badge tone="neutral">{props.spools.length} spools</Badge>
        </div>

        {props.inventoryState === "fallback" ? (
          <p role="status" className="mb-3 rounded-lg border border-amber-500/35 bg-amber-500/10 p-2.5 text-xs text-amber-200">
            Live spool balances are unavailable. Showing fallback pricing defaults only.
          </p>
        ) : null}

        {props.spools.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong py-8 text-center font-mono text-xs text-ink-faint">
            No filament stock synced yet.
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {props.spools.map((spool) => {
              const remaining = spool.remainingGrams;
              const hasBalance = typeof remaining === "number";
              const pct = hasBalance
                ? Math.min(100, Math.max(0, (remaining / Math.max(spool.weightGrams, 1)) * 100))
                : 0;
              const lowStock = spool.isLowStock ?? (hasBalance && pct < 20);
              const rate = spool.priceMMK / Math.max(spool.weightGrams, 1);
              const swatch = normalizeSwatchHex(spool.name, spool.colorHex);
              return (
                <article
                  key={spool.id}
                  className="flex items-center gap-3 rounded-lg border border-line bg-paper p-3"
                >
                  <span
                    className="size-9 shrink-0 rounded-md border border-cream/30 shadow-inner"
                    style={{ backgroundColor: swatch }}
                    aria-label={`${spool.name} color`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-semibold text-ink">
                        <span className="mr-1.5 font-mono text-[10px] text-ink-faint">#{spool.id}</span>
                        {spool.name}
                      </p>
                      {lowStock ? <Badge tone="amber">Low</Badge> : null}
                    </div>
                    <p className="mt-0.5 font-mono text-[10px] tabular-nums text-ink-soft">
                      {hasBalance ? `${Math.round(remaining).toLocaleString()}g left` : "No balance"} ·{" "}
                      {formatNumber(rate, rate % 1 === 0 ? 0 : 1)} MMK/g
                    </p>
                    {hasBalance ? (
                      <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className={`h-full rounded-full ${lowStock ? "bg-amber-400" : "bg-brass"}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Full-width Ready-made Inventory (eliminates 1280px horizontal scroll) */}
      <section className="rounded-xl border border-line bg-surface p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-brass-strong">
              Ready-made Catalog
            </p>
            <h2 className="mt-0.5 font-display text-lg font-bold text-ink">
              Current Inventory ({props.products.length})
            </h2>
          </div>
          <Button
            type="button"
            variant={showAddForm ? "outline" : "accent"}
            size="sm"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="font-mono text-[11px] uppercase tracking-[0.08em]"
          >
            <Plus size={14} /> {showAddForm ? "Close Form" : "Add Product"}
          </Button>
        </div>

        {showAddForm ? (
          <form
            onSubmit={props.onCreateProduct}
            className="mb-5 grid gap-3 rounded-lg border border-brass/30 bg-paper p-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <label className="block sm:col-span-2">
              <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                Item Name
              </span>
              <input
                required
                maxLength={120}
                value={props.productForm.name}
                onChange={(e) => props.setProductForm((f) => ({ ...f, name: e.target.value }))}
                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-xs text-ink outline-none focus:border-brass"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                Price (MMK)
              </span>
              <input
                required
                type="number"
                min="0"
                step="1"
                value={props.productForm.price}
                onChange={(e) => props.setProductForm((f) => ({ ...f, price: e.target.value }))}
                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 font-mono text-xs tabular-nums text-ink outline-none focus:border-brass"
              />
            </label>
            <label className="block">
              <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                Initial Stock
              </span>
              <input
                required
                type="number"
                min="0"
                step="1"
                value={props.productForm.stock}
                onChange={(e) => props.setProductForm((f) => ({ ...f, stock: e.target.value }))}
                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 font-mono text-xs tabular-nums text-ink outline-none focus:border-brass"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                Description
              </span>
              <input
                required
                value={props.productForm.description}
                onChange={(e) => props.setProductForm((f) => ({ ...f, description: e.target.value }))}
                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-xs text-ink outline-none focus:border-brass"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                Cloudinary Image URL
              </span>
              <input
                required
                type="url"
                pattern="https://res\.cloudinary\.com/.+"
                placeholder="https://res.cloudinary.com/..."
                value={props.productForm.image_url}
                onChange={(e) => props.setProductForm((f) => ({ ...f, image_url: e.target.value }))}
                className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 font-mono text-xs text-ink outline-none focus:border-brass"
              />
            </label>
            <div className="flex items-center justify-end gap-2 sm:col-span-2 lg:col-span-4">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowAddForm(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="accent" size="sm" disabled={props.productBusy}>
                {props.productBusy ? "Saving…" : "Publish Product"}
              </Button>
            </div>
          </form>
        ) : null}

        {props.inventoryMessageText ? (
          <p role="status" className="mb-3 rounded-lg border border-line-strong bg-paper p-2.5 text-xs text-ink">
            {props.inventoryMessageText}
          </p>
        ) : null}
        {props.productsError ? (
          <p role="alert" className="mb-3 rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-200">
            {props.productsError}
          </p>
        ) : null}

        {props.productsLoading ? (
          <p className="py-8 text-center font-mono text-xs text-ink-faint">Loading inventory…</p>
        ) : props.products.length === 0 ? (
          <p className="py-8 text-center font-mono text-xs text-ink-faint">No products in inventory yet.</p>
        ) : (
          <>
            {/* Mobile cards */}
            <div className="space-y-2.5 md:hidden">
              {props.products.map((product) => (
                <article key={product.id} className="rounded-lg border border-line bg-paper p-3">
                  <div className="flex items-start gap-3">
                    <div className="relative size-14 shrink-0 overflow-hidden rounded-md border border-line bg-surface-muted">
                      {isCloudinaryUrl(product.image_url) ? (
                        <Image src={product.image_url} alt="" fill sizes="56px" className="object-cover" />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold text-ink">{product.name}</p>
                      <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-brass-strong">
                        {formatMMK(product.price)}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-2.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label={`Decrease ${product.name} stock`}
                        disabled={product.stock === 0 || props.busyProductId === product.id}
                        onClick={() => props.onChangeStock(product, product.stock - 1)}
                        className="grid size-8 place-items-center rounded border border-line-strong bg-surface text-ink disabled:opacity-35"
                      >
                        −
                      </button>
                      <span className="min-w-7 text-center font-mono text-xs font-bold tabular-nums text-ink">
                        {product.stock}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${product.name} stock`}
                        disabled={props.busyProductId === product.id}
                        onClick={() => props.onChangeStock(product, product.stock + 1)}
                        className="grid size-8 place-items-center rounded border border-line-strong bg-surface text-ink disabled:opacity-35"
                      >
                        +
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={props.busyProductId === product.id}
                        onClick={() => props.onOpenEdit(product)}
                        className="inline-flex h-8 items-center gap-1 rounded border border-line-strong bg-surface px-2.5 font-mono text-[10px] font-semibold text-ink"
                      >
                        <Pencil size={11} /> Edit
                      </button>
                      <button
                        type="button"
                        disabled={props.busyProductId === product.id}
                        onClick={() => props.onDeleteProduct(product)}
                        className="inline-flex h-8 items-center rounded border border-rose-500/30 bg-rose-500/10 px-2.5 text-rose-300"
                        aria-label={`Delete ${product.name}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {/* Desktop table — comfortably fits inside full width at 1280px */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-line font-mono text-[10px] uppercase tracking-[0.12em] text-ink-faint">
                  <tr>
                    <th className="pb-2.5 pr-4">Product</th>
                    <th className="pb-2.5 pr-4">Description</th>
                    <th className="pb-2.5 pr-4 text-right">Price</th>
                    <th className="pb-2.5 pr-4 text-center">Stock</th>
                    <th className="pb-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {props.products.map((product) => (
                    <tr key={product.id} className="transition hover:bg-paper/60">
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3">
                          <div className="relative size-11 shrink-0 overflow-hidden rounded-md border border-line bg-surface-muted">
                            {isCloudinaryUrl(product.image_url) ? (
                              <Image src={product.image_url} alt="" fill sizes="44px" className="object-cover" />
                            ) : null}
                          </div>
                          <span className="font-semibold text-ink">{product.name}</span>
                        </div>
                      </td>
                      <td className="max-w-xs truncate py-3 pr-4 text-ink-soft">
                        {product.description || "—"}
                      </td>
                      <td className="whitespace-nowrap py-3 pr-4 text-right font-mono font-bold tabular-nums text-brass-strong">
                        {formatMMK(product.price)}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Decrease ${product.name} stock`}
                            disabled={product.stock === 0 || props.busyProductId === product.id}
                            onClick={() => props.onChangeStock(product, product.stock - 1)}
                            className="grid size-7 place-items-center rounded border border-line-strong bg-paper text-ink hover:border-brass disabled:opacity-35"
                          >
                            −
                          </button>
                          <span className="min-w-7 text-center font-mono font-bold tabular-nums text-ink">
                            {product.stock}
                          </span>
                          <button
                            type="button"
                            aria-label={`Increase ${product.name} stock`}
                            disabled={props.busyProductId === product.id}
                            onClick={() => props.onChangeStock(product, product.stock + 1)}
                            className="grid size-7 place-items-center rounded border border-line-strong bg-paper text-ink hover:border-brass disabled:opacity-35"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={props.busyProductId === product.id}
                            onClick={() => props.onOpenEdit(product)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-line-strong bg-paper px-2.5 font-mono text-[10px] font-semibold text-ink hover:border-brass"
                          >
                            <Pencil size={11} /> Edit
                          </button>
                          <button
                            type="button"
                            disabled={props.busyProductId === product.id}
                            onClick={() => props.onDeleteProduct(product)}
                            aria-label={`Delete ${product.name}`}
                            className="inline-flex h-8 items-center rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 text-rose-300 hover:bg-rose-500/20"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
