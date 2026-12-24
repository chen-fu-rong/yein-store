"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ArrowRight, LockKeyhole, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/providers/cart-provider";
import { formatMMK, isCloudinaryUrl } from "@/lib/studio-pricing";

export default function CartPage() {
  const { items, subtotal, updateQuantity, removeItem } = useCart();
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <main className="min-h-[75vh] min-w-0 bg-paper px-4 py-6 text-ink sm:px-6 sm:py-10 lg:px-8">
      <div className="mx-auto max-w-6xl min-w-0">
        <div className="mb-6 flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-brass-strong">
              Shopping Bag
            </p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-[-0.035em] text-ink sm:text-4xl">
              Your cart
            </h1>
            <p className="mt-1 font-mono text-xs text-ink-soft">
              {itemCount} {itemCount === 1 ? "ITEM" : "ITEMS"}
            </p>
          </div>
          {items.length > 0 ? (
            <Link
              href="/store"
              className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-soft transition hover:border-brass/50 hover:text-ink"
            >
              <ArrowLeft size={13} aria-hidden="true" /> Continue shopping
            </Link>
          ) : null}
        </div>

        {items.length === 0 ? (
          <div className="cad-frame rounded-xl border border-line bg-surface p-10 text-center sm:p-14">
            <div className="mx-auto grid size-12 place-items-center rounded-lg border border-line-strong bg-paper text-brass">
              <ShoppingBag size={22} aria-hidden="true" />
            </div>
            <p className="mt-4 font-display text-lg font-semibold text-ink">Your cart is empty</p>
            <p className="mt-1.5 text-sm text-ink-soft">
              Explore ready-made prints or estimate a custom 3D print job.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
              <Button asChild variant="accent">
                <Link href="/store">Browse Store</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/#quote-calculator-title">Get a Quote</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
            <div className="space-y-3">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="flex min-w-0 gap-3.5 rounded-xl border border-line bg-surface p-3.5 sm:gap-4 sm:p-4"
                >
                  <div className="relative size-20 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted sm:size-24">
                    {isCloudinaryUrl(item.image_url) ? (
                      <Image
                        src={item.image_url}
                        alt={item.name}
                        fill
                        sizes="96px"
                        className="object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                      <div className="min-w-0">
                        <p className="break-words font-display text-sm font-semibold leading-snug text-ink sm:text-base">
                          {item.name}
                        </p>
                        <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-soft">
                          {formatMMK(item.price)} each
                        </p>
                      </div>
                      <p className="shrink-0 font-mono text-sm font-bold tabular-nums text-brass-strong">
                        {formatMMK(item.price * item.quantity)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper p-0.5">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.name} quantity`}
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          className="grid size-8 place-items-center rounded-md text-ink-soft transition hover:bg-surface-elevated hover:text-ink"
                        >
                          <Minus size={14} aria-hidden="true" />
                        </button>
                        <span className="min-w-7 text-center font-mono text-xs font-bold tabular-nums text-ink">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.name} quantity`}
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          className="grid size-8 place-items-center rounded-md text-ink-soft transition hover:bg-surface-elevated hover:text-ink"
                        >
                          <Plus size={14} aria-hidden="true" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-transparent px-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-soft transition hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300"
                      >
                        <Trash2 size={12} aria-hidden="true" /> Remove
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            <aside className="cad-frame rounded-xl border border-line-strong bg-surface p-5 lg:sticky lg:top-20">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-brass-strong">
                Summary
              </p>
              <h2 className="mt-1 font-display text-lg font-bold text-ink">Order Summary</h2>
              <dl className="mt-4 space-y-2.5 border-y border-line py-4 text-sm">
                <div className="flex items-center justify-between gap-4 text-ink-soft">
                  <dt>Subtotal</dt>
                  <dd className="font-mono tabular-nums text-ink">{formatMMK(subtotal)}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 text-ink-soft">
                  <dt>Courier fee</dt>
                  <dd className="font-mono text-xs text-ink-soft">Paid on arrival</dd>
                </div>
              </dl>
              <div className="mt-4 flex items-center justify-between gap-4">
                <span className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-ink">
                  Total
                </span>
                <span className="font-mono text-xl font-bold tabular-nums text-brass-strong">
                  {formatMMK(subtotal)}
                </span>
              </div>
              <p className="mt-2 text-xs leading-5 text-ink-soft">
                Upload your KPay / WavePay payment slip on the next step to confirm your order.
              </p>

              <Button asChild variant="accent" size="lg" className="mt-5 w-full font-mono text-xs uppercase tracking-[0.1em]">
                <Link href="/checkout">
                  Proceed to Checkout
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </Button>
              <p className="mt-3.5 flex items-center justify-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                <LockKeyhole size={11} aria-hidden="true" />
                Guest checkout · Pickup / Delivery
              </p>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
