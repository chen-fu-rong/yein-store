"use client";

import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/providers/cart-provider";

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

  return (
    <main className="min-h-screen min-w-0 px-4 py-10 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-4xl min-w-0 rounded-3xl border border-white/10 bg-[#111114] p-5 sm:p-8">
        <h1 className="text-4xl font-bold tracking-[-0.03em] text-white sm:text-5xl">Your bag</h1>

        {items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-white/10 bg-[#18181b] p-10 text-center">
            <p className="text-zinc-400">Your cart is empty.</p>
            <Link href="/store" className="mt-4 inline-block">
              <Button>Continue shopping</Button>
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-8 space-y-4">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex min-w-0 flex-col justify-between gap-4 rounded-2xl border border-white/10 bg-[#18181b] p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    {isCloudinaryUrl(item.image_url) ? (
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg">
                        <Image src={item.image_url} alt={item.name} fill sizes="64px" className="object-cover" />
                      </div>
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-[#09090b] text-xs text-zinc-500">
                        No image
                      </div>
                    )}
                    <div>
                      <p className="truncate font-medium text-white">{item.name}</p>
                      <p className="text-sm tabular-nums text-zinc-400">{formatMMK(item.price)} each</p>
                    </div>
                  </div>

                  <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-end sm:gap-3">
                    <div className="flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-white/5 px-2 py-1">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.id, item.quantity - 1)}
                        className="h-7 w-7 text-lg"
                      >
                        −
                      </button>
                      <span className="min-w-6 text-center text-sm font-medium tabular-nums text-white">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                        className="h-7 w-7 text-lg"
                      >
                        +
                      </button>
                    </div>

                    <p className="w-20 shrink-0 text-right font-semibold tabular-nums text-white">
                      {formatMMK(item.price * item.quantity)}
                    </p>

                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="shrink-0 text-sm text-zinc-400 hover:text-white"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 flex items-center justify-between rounded-2xl border border-white/10 bg-[#18181b] p-4">
              <span className="text-lg font-semibold text-white">Subtotal</span>
              <span className="text-sm font-bold tabular-nums text-white">{formatMMK(subtotal)}</span>
            </div>

            <div className="mt-8 flex gap-3">
              <Link href="/store" className="flex-1">
                <Button variant="outline" className="w-full rounded-full border-white/15 bg-white/5 text-white hover:bg-white/10">
                  Continue shopping
                </Button>
              </Link>
              <Link href="/checkout" className="flex-1">
                <Button className="w-full rounded-full bg-white text-zinc-950 hover:bg-zinc-200">Checkout</Button>
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
