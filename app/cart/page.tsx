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
    <main className="min-h-screen min-w-0 px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl min-w-0">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-amber-400">SHOPPING BAG</p>
            <h1 className="mt-2 text-4xl font-bold tracking-[-0.03em] text-white sm:text-5xl">Your bag</h1>
            <p className="mt-2 text-sm text-zinc-400">{itemCount} {itemCount === 1 ? "item" : "items"} in your bag.</p>
          </div>
          {items.length > 0 ? (
            <Link href="/store" className="text-sm font-medium text-zinc-300 transition hover:text-white">
              <span className="inline-flex items-center gap-2"><ArrowLeft size={15} aria-hidden="true" /> Continue shopping</span>
            </Link>
          ) : null}
        </div>

        {items.length === 0 ? (
          <div className="rounded-3xl border border-white/10 bg-[#111114] p-10 text-center sm:p-14">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-white/10 bg-white/5 text-zinc-300">
              <ShoppingBag size={24} aria-hidden="true" />
            </div>
            <p className="mt-5 text-xl font-semibold text-white">Your cart is empty</p>
            <p className="mt-2 text-sm text-zinc-400">Discover ready-made pieces or request a custom 3D print.</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button asChild>
                <Link href="/store">Browse Store</Link>
              </Button>
              <Link href="/#quote-calculator-title" className="inline-flex min-h-11 items-center rounded-full border border-white/15 bg-white/5 px-5 text-sm font-semibold text-white transition hover:bg-white/10">
                Get a Quote
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.4fr_0.8fr] lg:items-start">
            <div className="space-y-4">
              {items.map((item) => (
                <article key={item.id} className="flex min-w-0 gap-4 rounded-2xl border border-white/10 bg-[#111114] p-4 sm:p-5">
                  <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-[#18181b] ring-1 ring-white/10 sm:h-28 sm:w-28">
                    {isCloudinaryUrl(item.image_url) ? (
                      <Image src={item.image_url} alt={item.name} fill sizes="112px" className="object-cover" />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-base font-semibold text-white">{item.name}</p>
                        <p className="mt-1 text-sm tabular-nums text-zinc-400">{formatMMK(item.price)}</p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold tabular-nums text-white">{formatMMK(item.price * item.quantity)}</p>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-2 py-1.5 text-white">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.name} quantity`}
                          onClick={() => updateQuantity(item.id, item.quantity - 1)}
                          className="grid h-8 w-8 place-items-center rounded-full text-lg text-zinc-300 transition hover:bg-white/10 hover:text-white"
                        >
                          <Minus size={16} aria-hidden="true" />
                        </button>
                        <span className="w-8 text-center text-sm font-medium tabular-nums">{item.quantity}</span>
                        <button
                          type="button"
                          aria-label={`Increase ${item.name} quantity`}
                          onClick={() => updateQuantity(item.id, item.quantity + 1)}
                          className="grid h-8 w-8 place-items-center rounded-full text-lg text-zinc-300 transition hover:bg-white/10 hover:text-white"
                        >
                          <Plus size={16} aria-hidden="true" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        className="rounded-md px-1 py-1 text-sm text-zinc-400 transition hover:text-white"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            <aside className="rounded-3xl border border-white/10 bg-[#111114] p-5 sm:p-6 lg:sticky lg:top-24">
              <h2 className="text-lg font-semibold text-white">Order summary</h2>
              <div className="mt-5 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-4 text-zinc-400">
                  <span>Subtotal</span>
                  <span className="tabular-nums text-zinc-200">{formatMMK(subtotal)}</span>
                </div>
                <div className="flex items-center justify-between gap-4 text-zinc-400">
                  <span>Delivery</span>
                  <span className="text-zinc-200">Calculated at checkout</span>
                </div>
              </div>
              <div className="mt-5 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-base font-semibold text-white">Total</span>
                  <span className="text-xl font-semibold tabular-nums text-white">{formatMMK(subtotal)}</span>
                </div>
                <p className="mt-2 text-xs leading-5 text-zinc-500">Payment is confirmed after you upload your KPay slip on the checkout page.</p>
              </div>
              <Link href="/checkout" className="mt-6 block">
                <Button className="w-full">Proceed to Checkout</Button>
              </Link>
              <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-xs text-zinc-500">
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
