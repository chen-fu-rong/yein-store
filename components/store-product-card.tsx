"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/providers/cart-provider";
import { Minus, Plus, MessageCircle } from "lucide-react";

type StoreProduct = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  image_url: string | null;
};

function formatMMK(value: number) {
  return `${new Intl.NumberFormat("en-US").format(value)} MMK`;
}

function isCloudinaryUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

export default function StoreProductCard({ product }: { product: StoreProduct }) {
  const router = useRouter();
  const { items, addItem } = useCart();
  const inStock = product.stock > 0;
  const [quantity, setQuantity] = useState(inStock ? 1 : 0);
  const cartQuantity = items.find((item) => item.id === product.id)?.quantity ?? 0;
  const canAdd = inStock && cartQuantity + quantity <= product.stock && cartQuantity + quantity <= 99;

  function addProductToCart() {
    addItem(
      {
        id: product.id,
        name: product.name,
        price: Number(product.price),
        image_url: product.image_url,
      },
      quantity,
    );
  }

  return (
    <article className="min-w-0 overflow-hidden rounded-3xl border border-white/10 bg-[#111114] transition hover:border-white/20">
      <div className="relative aspect-[4/3] overflow-hidden bg-[#18181b]">
        {isCloudinaryUrl(product.image_url) ? (
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition duration-500 hover:scale-[1.025]"
          />
        ) : (
          <div className="grid h-full place-items-center text-sm text-zinc-500">
            Image unavailable
          </div>
        )}
      </div>

      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="min-w-0 text-xl font-semibold tracking-[-0.02em] text-white">{product.name}</h2>
          <span
            className={`rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums ${
              inStock
                ? "border-white/10 bg-white/5 text-zinc-300"
                : "border-amber-500/25 bg-amber-500/15 text-amber-300"
            }`}
          >
            {inStock ? `In stock · ${product.stock}` : "Pre-order"}
          </span>
        </div>
        <p className="min-h-12 whitespace-pre-wrap text-sm leading-6 text-zinc-400">
          {product.description || "A handcrafted 3D printed item."}
        </p>
        <p className="text-sm font-semibold tabular-nums text-white">{formatMMK(product.price)}</p>

        {inStock ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#18181b] p-3">
            <span className="text-sm font-medium text-zinc-300">Quantity</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label={`Decrease ${product.name} quantity`}
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                  className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/5 text-lg font-semibold text-white transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Minus size={16} aria-hidden="true" />
                </button>
                <output aria-live="polite" className="min-w-6 text-center text-sm font-semibold tabular-nums text-white">
                  {quantity}
                </output>
                <button
                  type="button"
                  aria-label={`Increase ${product.name} quantity`}
                  disabled={quantity >= Math.min(product.stock, 99)}
                  onClick={() => setQuantity((current) => Math.min(product.stock, current + 1))}
                  className="grid size-9 place-items-center rounded-full border border-white/10 bg-white/5 text-lg font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <Button
                variant="outline"
                disabled={!canAdd}
                onClick={addProductToCart}
                className="h-auto min-h-11 whitespace-normal rounded-full border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white hover:bg-white/10"
              >
                {cartQuantity >= product.stock ? "Max in bag" : "Add to cart"}
              </Button>
              <Button
                disabled={!canAdd}
                onClick={() => {
                  addProductToCart();
                  router.push("/checkout");
                }}
                className="h-auto min-h-11 whitespace-normal rounded-full bg-white px-3 py-2.5 text-sm text-zinc-950 hover:bg-zinc-200"
              >
                Buy now
              </Button>
            </div>
          </>
        ) : (
                    <a
            href={`https://t.me/applingg?text=${encodeURIComponent(`Hi Yein Studio, I would like to pre-order ${product.name}. Please share availability and payment details.`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-center text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
          >
            <MessageCircle size={17} aria-hidden="true" />
            Pre-order via Telegram
          </a>
        )}
      </div>
    </article>
  );
}
