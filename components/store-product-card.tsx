"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/providers/cart-provider";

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
    <article className="glass-card min-w-0 overflow-hidden rounded-3xl">
      <div className="relative aspect-[4/3] bg-[#e6e1d7]">
        {isCloudinaryUrl(product.image_url) ? (
          <Image
            src={product.image_url}
            alt={product.name}
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover"
          />
        ) : (
          <div className="grid h-full place-items-center text-sm text-[#817b71]">
            Image unavailable
          </div>
        )}
      </div>

      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="font-display text-2xl text-[#24211d]">{product.name}</h2>
          <span
            className={`glass-pill rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold ${
              inStock ? "text-emerald-800" : "text-[#8b4b2c]"
            }`}
          >
            {inStock ? `In Stock: ${product.stock} left` : "Out of Stock"}
          </span>
        </div>
        <p className="min-h-12 whitespace-pre-wrap text-sm leading-6 text-[#6c6860]">
          {product.description || "A handcrafted 3D printed item."}
        </p>
        <p className="font-mono text-sm font-bold text-[#24211d]">{formatMMK(product.price)}</p>

        {inStock ? (
          <>
            <div className="glass-pill flex items-center justify-between gap-3 rounded-2xl p-3">
            <span className="text-sm font-medium text-[#514d46]">Quantity</span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label={`Decrease ${product.name} quantity`}
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                  className="glass-pill grid size-9 place-items-center rounded-full text-lg font-semibold text-[#514d46] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  −
                </button>
                <output aria-live="polite" className="min-w-6 text-center text-sm font-semibold text-[#24211d]">
                  {quantity}
                </output>
                <button
                  type="button"
                  aria-label={`Increase ${product.name} quantity`}
                  disabled={quantity >= Math.min(product.stock, 99)}
                  onClick={() => setQuantity((current) => Math.min(product.stock, current + 1))}
                  className="glass-pill grid size-9 place-items-center rounded-full text-lg font-semibold text-[#514d46] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  +
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Button
                variant="outline"
                disabled={!canAdd}
                onClick={addProductToCart}
                className="h-auto min-h-11 whitespace-normal rounded-full border-black/15 px-3 py-2.5 text-sm"
              >
                Add to Cart
              </Button>
              <Button
                disabled={!canAdd}
                onClick={() => {
                  addProductToCart();
                  router.push("/checkout");
                }}
                className="h-auto min-h-11 whitespace-normal rounded-full bg-[#141311] px-3 py-2.5 text-sm text-white hover:bg-[#35312b]"
              >
                Buy Now
              </Button>
            </div>
          </>
        ) : (
          <a
            href={`https://t.me/applingg?text=${encodeURIComponent(`မင်္ဂလာပါ၊ ${product.name} ကို စိတ်ဝင်စားပါတယ်။ ပြန်လည်ရရှိမည့်အချိန်ကို သိလိုပါတယ်။`)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-[#141311] px-4 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-[#35312b]"
          >
            Pre-order / Ask via Telegram
          </a>
        )}
      </div>
    </article>
  );
}
