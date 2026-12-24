"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Check, Eye, MessageCircle, Minus, Plus, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { useCart } from "@/components/providers/cart-provider";
import { useToast } from "@/components/ui/toast";
import { STUDIO_CONTACT, formatMMK, isCloudinaryUrl } from "@/lib/studio-pricing";

export type StoreProduct = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  image_url: string | null;
};

export default function StoreProductCard({ product }: { product: StoreProduct }) {
  const router = useRouter();
  const { items, addItem } = useCart();
  const { toast } = useToast();
  const inStock = product.stock > 0;
  const [quantity, setQuantity] = useState(inStock ? 1 : 0);
  const [addedFlash, setAddedFlash] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);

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
    setAddedFlash(true);
    toast(`Added ${quantity} × ${product.name} to cart`, "success");
    window.setTimeout(() => setAddedFlash(false), 1600);
  }

  return (
    <>
      <article className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface transition hover:border-line-strong">
        <div className="relative aspect-[4/3] overflow-hidden bg-surface-muted">
          {isCloudinaryUrl(product.image_url) ? (
            <Image
              src={product.image_url}
              alt={product.name}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover transition duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="grid h-full place-items-center font-mono text-xs uppercase tracking-[0.12em] text-ink-faint">
              No image
            </div>
          )}
          <div className="absolute left-2.5 top-2.5">
            {inStock ? (
              <Badge tone="emerald">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-400" />
                In Stock · {product.stock}
              </Badge>
            ) : (
              <Badge tone="brass">Pre-order</Badge>
            )}
          </div>
          <button
            type="button"
            onClick={() => setDetailOpen(true)}
            aria-label={`Inspect ${product.name} details`}
            className="absolute bottom-2.5 right-2.5 inline-flex h-8 items-center gap-1.5 rounded-md border border-cream/20 bg-night/85 px-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-cream backdrop-blur transition hover:border-brass hover:text-brass-strong"
          >
            <Eye size={12} aria-hidden="true" /> Specs
          </button>
        </div>

        <div className="flex flex-1 flex-col gap-3 border-t border-line p-4">
          <div className="flex items-start justify-between gap-3">
            <button
              type="button"
              onClick={() => setDetailOpen(true)}
              className="min-w-0 text-left"
            >
              <h2 className="font-display text-base font-semibold leading-snug tracking-[-0.02em] text-ink transition hover:text-brass-strong">
                {product.name}
              </h2>
            </button>
            <p className="shrink-0 font-mono text-sm font-bold tabular-nums text-brass-strong">
              {formatMMK(product.price)}
            </p>
          </div>
          <p className="line-clamp-2 min-h-10 whitespace-pre-wrap text-xs leading-5 text-ink-soft">
            {product.description || "A precision 3D printed piece from Yein Studio."}
          </p>

          <div className="mt-auto space-y-2.5 pt-2">
            {inStock ? (
              <>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-paper p-1.5 pl-3">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                    Qty
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Decrease ${product.name} quantity`}
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                      className="grid size-8 place-items-center rounded-md border border-line bg-surface text-ink transition hover:border-line-strong hover:bg-surface-elevated disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Minus size={14} aria-hidden="true" />
                    </button>
                    <output
                      aria-live="polite"
                      className="min-w-7 text-center font-mono text-xs font-bold tabular-nums text-ink"
                    >
                      {quantity}
                    </output>
                    <button
                      type="button"
                      aria-label={`Increase ${product.name} quantity`}
                      disabled={quantity >= Math.min(product.stock, 99)}
                      onClick={() => setQuantity((current) => Math.min(product.stock, current + 1))}
                      className="grid size-8 place-items-center rounded-md border border-line bg-surface text-ink transition hover:border-line-strong hover:bg-surface-elevated disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <Plus size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!canAdd}
                    onClick={addProductToCart}
                    className="h-10 font-mono text-[11px] uppercase tracking-[0.08em]"
                  >
                    {addedFlash ? (
                      <>
                        <Check size={13} className="text-emerald-400" /> Added
                      </>
                    ) : cartQuantity >= product.stock ? (
                      "Max in bag"
                    ) : (
                      <>
                        <ShoppingCart size={13} /> Add
                      </>
                    )}
                  </Button>
                  <Button
                    variant="accent"
                    size="sm"
                    disabled={!canAdd}
                    onClick={() => {
                      addProductToCart();
                      router.push("/checkout");
                    }}
                    className="h-10 font-mono text-[11px] uppercase tracking-[0.08em]"
                  >
                    Buy now
                  </Button>
                </div>
              </>
            ) : (
              <a
                href={`${STUDIO_CONTACT.telegramUrl}?text=${encodeURIComponent(`Hi Yein Studio, I would like to pre-order ${product.name}. Please share availability and payment details.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-paper transition hover:bg-brass hover:text-night"
              >
                <MessageCircle size={14} aria-hidden="true" />
                Pre-order via Telegram
              </a>
            )}
          </div>
        </div>
      </article>

      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        eyebrow="Product Specification"
        title={product.name}
        maxWidthClass="max-w-2xl"
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-line bg-surface-muted sm:aspect-square">
            {isCloudinaryUrl(product.image_url) ? (
              <Image
                src={product.image_url}
                alt={product.name}
                fill
                sizes="(max-width: 640px) 100vw, 320px"
                className="object-cover"
              />
            ) : (
              <div className="grid h-full place-items-center font-mono text-xs text-ink-faint">
                No image
              </div>
            )}
          </div>
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-2">
              {inStock ? (
                <Badge tone="emerald">In Stock · {product.stock} units</Badge>
              ) : (
                <Badge tone="brass">Pre-order</Badge>
              )}
              <span className="font-mono text-lg font-bold tabular-nums text-brass-strong">
                {formatMMK(product.price)}
              </span>
            </div>
            <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-ink-soft">
              {product.description || "A precision 3D printed piece crafted by Yein Studio in Yangon."}
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-2 border-t border-line pt-4 font-mono text-[11px]">
              <div className="rounded-md border border-line bg-paper p-2.5">
                <dt className="text-ink-faint">Process</dt>
                <dd className="mt-0.5 font-semibold text-ink">FDM 0.16 mm</dd>
              </div>
              <div className="rounded-md border border-line bg-paper p-2.5">
                <dt className="text-ink-faint">Dispatch</dt>
                <dd className="mt-0.5 font-semibold text-ink">24–48 hrs</dd>
              </div>
            </dl>
            <div className="mt-auto flex flex-col gap-2 pt-5">
              {inStock ? (
                <>
                  <Button
                    variant="accent"
                    disabled={!canAdd}
                    onClick={() => {
                      addProductToCart();
                      setDetailOpen(false);
                      router.push("/checkout");
                    }}
                    className="w-full font-mono text-xs uppercase tracking-[0.1em]"
                  >
                    Buy Now · {formatMMK(product.price * quantity)}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!canAdd}
                    onClick={addProductToCart}
                    className="w-full font-mono text-xs uppercase tracking-[0.1em]"
                  >
                    {addedFlash ? "Added to Cart ✓" : "Add to Cart"}
                  </Button>
                </>
              ) : (
                <a
                  href={`${STUDIO_CONTACT.telegramUrl}?text=${encodeURIComponent(`Hi Yein Studio, I would like to pre-order ${product.name}.`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brass font-mono text-xs font-bold uppercase tracking-[0.1em] text-night hover:bg-brass-bright"
                >
                  <MessageCircle size={14} /> Pre-order via Telegram
                </a>
              )}
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
