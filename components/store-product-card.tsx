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
    <article className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-line bg-surface transition duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_18px_40px_-28px_rgba(27,23,20,0.4)]">
      <div className="relative aspect-[4/3] overflow-hidden bg-surface-muted">
        {isCloudinaryUrl(product.image_url) ? (
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition duration-500 hover:scale-[1.025]"
          />
        ) : (
          <div className="grid h-full place-items-center text-sm text-ink-soft">
            Image unavailable
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="min-w-0 text-xl font-semibold tracking-[-0.02em] text-ink">{product.name}</h2>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums ${
              inStock
                ? "border-line bg-paper text-ink-soft"
                : "border-brass/30 bg-brass-soft text-brass-strong"
            }`}
          >
            {inStock ? `In stock · ${product.stock}` : "Pre-order"}
          </span>
        </div>
        <p className="min-h-12 whitespace-pre-wrap text-sm leading-6 text-ink-soft">
          {product.description || "A handcrafted 3D printed item."}
        </p>
        <p className="text-base font-semibold tabular-nums text-ink">{formatMMK(product.price)}</p>

        <div className="mt-auto space-y-3 pt-1">
          {inStock ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper p-2.5 pl-4">
                <span className="text-sm font-medium text-ink-soft">Quantity</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Decrease ${product.name} quantity`}
                    disabled={quantity <= 1}
                    onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                    className="grid size-11 place-items-center rounded-full border border-line bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus size={16} aria-hidden="true" />
                  </button>
                  <output aria-live="polite" className="min-w-7 text-center text-sm font-semibold tabular-nums text-ink">
                    {quantity}
                  </output>
                  <button
                    type="button"
                    aria-label={`Increase ${product.name} quantity`}
                    disabled={quantity >= Math.min(product.stock, 99)}
                    onClick={() => setQuantity((current) => Math.min(product.stock, current + 1))}
                    className="grid size-11 place-items-center rounded-full border border-line bg-surface text-ink transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40"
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
                  className="h-auto min-h-11 whitespace-normal px-3 py-2.5 text-sm"
                >
                  {cartQuantity >= product.stock ? "Max in bag" : "Add to cart"}
                </Button>
                <Button
                  disabled={!canAdd}
                  onClick={() => {
                    addProductToCart();
                    router.push("/checkout");
                  }}
                  className="h-auto min-h-11 whitespace-normal px-3 py-2.5 text-sm"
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
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 py-2.5 text-center text-sm font-semibold text-paper transition hover:bg-ink/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass/60 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
            >
              <MessageCircle size={17} aria-hidden="true" />
              Pre-order via Telegram
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
