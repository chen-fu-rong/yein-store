"use client";

import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/providers/cart-provider";
import { ArrowLeft, Minus, Plus, ShoppingBag, LockKeyhole } from "lucide-react";

function formatMMK(value: number) {
  return `${new Intl.NumberFormat("en-US").format(value)} MMK`;
}

function isCloudinaryUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

export default function CartPage() {
  const { items, subtotal, updateQuantity, removeItem } = useCart();
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <main className="min-h-screen min-w-0 bg-paper px-4 py-8 text-ink sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl min-w-0">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brass-strong">
              Shopping bag
            </p>
            <h1 className="mt-2 text-4xl font-bold tracking-[-0.04em] text-ink sm:text-5xl">
              Your bag
            </h1>
            <p className="mt-2 text-sm text-ink-soft">
              {itemCount} {itemCount === 1 ? "item" : "items"} in your bag.
            </p>
          </div>
          {items.length > 0 ? (
            <Link
              href="/store"
              className="inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-sm font-medium text-ink-soft transition hover:text-ink"
            >
              <ArrowLeft size={15} aria-hidden="true" /> Continue shopping
            </Link>
          ) : null}
        </div>

        {items.length === 0 ? (
          <div className="rounded-3xl border border-line bg-surface p-10 text-center sm:p-14">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-line bg-paper text-brass">
              <ShoppingBag size={24} aria-hidden="true" />
            </div>
            <p className="mt-5 font-display text-xl font-semibold text-ink">Your cart is empty</p>
            <p className="mt-2 text-sm text-ink-soft">
              Discover ready-made pieces or request a custom 3D print.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button asChild>
                <Link href="/store">Browse Store</Link>
              </Button>
              <Link
                href="/#quote-calculator-title"
                className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-5 text-sm font-semibold text-ink transition hover:bg-surface-muted"
              >
                Get a Quote
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.4fr_0.8fr] lg:items-start">
            <div className="space-y-4">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="flex min-w-0 gap-4 rounded-2xl border border-line bg-surface p-4 sm:p-5"
                >
                  <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-surface-muted ring-1 ring-line sm:h-28 sm:w-28">
                    {isCloudinaryUrl(item.image_url) ? (
                      <Image
                        src={item.image_url}
                        alt={item.name}
                        fill
                        sizes="112px"
                        className="object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-base font-semibold text-ink">{item.name}</p>
                        <p className="mt-1 text-sm tabular-nums text-ink-soft">
                          {formatMMK(item.price)}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold tabular-nums text-ink">
                        {formatMMK(item.price * item.quantity)}
                      </p>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="inline-flex items-center gap-1 rounded-full border border-line bg-paper p-1 text-ink">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.name} quantity`}
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          className="grid size-10 place-items-center rounded-full text-ink-soft transition hover:bg-surface-muted hover:text-ink"
                        >
                          <Minus size={16} aria-hidden="true" />
                        </button>
                        <span className="w-8 text-center text-sm font-medium tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.name} quantity`}
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          className="grid size-10 place-items-center rounded-full text-ink-soft transition hover:bg-surface-muted hover:text-ink"
                        >
                          <Plus size={16} aria-hidden="true" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        className="inline-flex min-h-10 items-center rounded-full px-3 py-1 text-sm text-ink-soft transition hover:bg-rose-500/10 hover:text-rose-300"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            <aside className="rounded-3xl border border-line bg-surface p-5 shadow-[0_18px_45px_-35px_rgba(27,23,20,0.4)] sm:p-6 lg:sticky lg:top-24">
              <h2 className="text-lg font-semibold text-ink">Order summary</h2>
              <div className="mt-5 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-4 text-ink-soft">
                  <span>Subtotal</span>
                  <span className="tabular-nums text-ink">{formatMMK(subtotal)}</span>
                </div>
                <div className="flex items-center justify-between gap-4 text-ink-soft">
                  <span>Delivery</span>
                  <span className="text-ink">Calculated at checkout</span>
                </div>
              </div>
              <div className="mt-5 border-t border-line pt-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-base font-semibold text-ink">Total</span>
                  <span className="font-display text-xl font-semibold tabular-nums text-ink">
                    {formatMMK(subtotal)}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-5 text-ink-soft">
                  Payment is confirmed after you upload your KPay slip on the checkout page.
                </p>
              </div>
              <Link href="/checkout" className="mt-6 block">
                <Button className="w-full">Proceed to Checkout</Button>
              </Link>
              <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-ink-soft">
                <LockKeyhole size={12} aria-hidden="true" />
                Secure checkout · Delivery / pickup
              </p>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
