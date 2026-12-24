"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import {
  ArrowUpRight,
  Boxes,
  Clock3,
  FileBox,
  Minus,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  UserRound,
  Wallet,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  STUDIO_PRICING,
  formatMMK,
  formatNumber,
  isCloudinaryUrl,
  normalizeSwatchHex,
} from "@/lib/studio-pricing";
import {
  ORDER_SOURCES,
  getOrderSourceLabel,
  type CartLine,
  type InventoryState,
  type OrderSource,
  type Product,
  type QuotationStatus,
  type Spool,
} from "@/components/pos/types";

type RegisterViewProps = {
  addTab: "custom" | "products" | "manual";
  setAddTab: (tab: "custom" | "products" | "manual") => void;
  spools: Spool[];
  selectedSpoolId: number;
  setSelectedSpoolId: (id: number) => void;
  inventoryState: InventoryState;
  inventoryMessage: string;
  weight: string;
  setWeight: (v: string) => void;
  purgeGrams: string;
  setPurgeGrams: (v: string) => void;
  extraCostInput: string;
  setExtraCostInput: (v: string) => void;
  hours: string;
  setHours: (v: string) => void;
  minutes: string;
  setMinutes: (v: string) => void;
  materialCost: number;
  electricityCost: number;
  machineWearCost: number;
  finalPrice: number;
  onAddCustomPrint: (fileName: string) => void;
  products: Product[];
  productsLoading: boolean;
  productsError: string;
  productSearch: string;
  setProductSearch: (v: string) => void;
  onAddProduct: (product: Product) => void;
  manualItemName: string;
  setManualItemName: (v: string) => void;
  manualItemPrice: string;
  setManualItemPrice: (v: string) => void;
  manualItemExtraCost: string;
  setManualItemExtraCost: (v: string) => void;
  manualItemQuantity: string;
  setManualItemQuantity: (v: string) => void;
  manualItemNeedsPrinting: boolean;
  setManualItemNeedsPrinting: (v: boolean) => void;
  onAddManualItem: (event: FormEvent<HTMLFormElement>) => void;
  cart: CartLine[];
  onClearCart: () => void;
  onUpdateQuantity: (line: CartLine, quantity: number) => void;
  customerName: string;
  setCustomerName: (v: string) => void;
  customerPhone: string;
  setCustomerPhone: (v: string) => void;
  customerHandle: string;
  setCustomerHandle: (v: string) => void;
  customerAddress: string;
  setCustomerAddress: (v: string) => void;
  orderSource: OrderSource;
  setOrderSource: (v: OrderSource) => void;
  documentType: "QUOTATION" | "RECEIPT";
  setDocumentType: (v: "QUOTATION" | "RECEIPT") => void;
  quotationStatusInput: QuotationStatus;
  setQuotationStatusInput: (v: QuotationStatus) => void;
  discountInput: string;
  setDiscountInput: (v: string) => void;
  paymentMode: "full" | "deposit" | "custom";
  setPaymentMode: (v: "full" | "deposit" | "custom") => void;
  customPaidAmount: string;
  setCustomPaidAmount: (v: string) => void;
  cartTotal: number;
  appliedDiscount: number;
  netTotal: number;
  paidAmount: number;
  balanceDue: number;
  requestedAmountLabel: string;
  remainingAmountLabel: string;
  orderError: string;
  orderComplete: boolean;
  orderBusy: boolean;
  createdOrder: { id: string; code: string; receiptToken: string } | null;
  shareStatus: string;
  onCompleteOrder: () => void;
  onStartNewOrder: () => void;
  onCopyVoucherLink: () => void;
  onCopyCustomerMessage: () => void;
  onOpenOrdersBoard: () => void;
};

function CompactField({
  id,
  label,
  unit,
  value,
  onChange,
  step = "1",
  icon,
}: {
  id: string;
  label: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
  step?: string;
  icon: React.ReactNode;
}) {
  return (
    <label htmlFor={id} className="block">
      <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
        {label}
      </span>
      <span className="flex h-10 items-center gap-2 rounded-lg border border-line-strong bg-paper px-2.5 transition focus-within:border-brass focus-within:ring-1 focus-within:ring-brass/40">
        <span className="text-ink-faint">{icon}</span>
        <input
          id={id}
          type="number"
          min="0"
          step={step}
          inputMode="decimal"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-full min-w-0 flex-1 bg-transparent font-mono text-xs font-semibold tabular-nums text-ink outline-none"
        />
        <span className="shrink-0 font-mono text-[10px] text-ink-faint">{unit}</span>
      </span>
    </label>
  );
}

export function RegisterView(props: RegisterViewProps) {
  const [customFileName, setCustomFileName] = useState("");
  const selectedSpool = props.spools.find((s) => s.id === props.selectedSpoolId);
  const selectedSwatch = selectedSpool
    ? normalizeSwatchHex(selectedSpool.name, selectedSpool.colorHex)
    : "#CBD5E1";
  const filteredProducts = props.products.filter((product) =>
    product.name.toLowerCase().includes(props.productSearch.trim().toLowerCase()),
  );
  const cartCount = props.cart.reduce((count, item) => count + item.quantity, 0);

  function submitCustomPrint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customFileName.trim()) return;
    props.onAddCustomPrint(customFileName.trim());
    setCustomFileName("");
  }

  return (
    <>
      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[minmax(0,1fr)_400px] print:hidden">
        {/* LEFT COLUMN: Item Entry */}
        <section className="min-w-0 space-y-3">
          {/* Segmented Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface p-1">
            {(
              [
                { id: "products", label: "Ready-made", count: props.products.length },
                { id: "custom", label: "3D Print", count: props.spools.length },
                { id: "manual", label: "Manual", count: null },
              ] as const
            ).map((tab) => {
              const active = props.addTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => props.setAddTab(tab.id)}
                  aria-pressed={active}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-lg px-2 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] transition ${
                    active
                      ? "bg-brass text-night"
                      : "text-ink-soft hover:bg-surface-elevated hover:text-ink"
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                  {tab.count !== null ? (
                    <span
                      className={`hidden rounded px-1.5 py-0.5 text-[9px] tabular-nums sm:inline ${
                        active ? "bg-night/15 text-night" : "bg-paper text-ink-faint"
                      }`}
                    >
                      {tab.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {props.addTab === "products" ? (
            <section className="rounded-xl border border-line bg-surface p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                    Catalog // Live Inventory
                  </p>
                  <h2 className="mt-0.5 font-display text-base font-bold text-ink">
                    Ready-made Items
                  </h2>
                </div>
                <label className="flex h-9 w-full items-center gap-2 rounded-lg border border-line-strong bg-paper px-3 sm:w-56">
                  <Search size={14} className="shrink-0 text-ink-faint" />
                  <input
                    value={props.productSearch}
                    onChange={(event) => props.setProductSearch(event.target.value)}
                    placeholder="Search catalog…"
                    className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-ink-faint"
                  />
                </label>
              </div>

              {props.productsError ? (
                <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {props.productsError}
                </p>
              ) : props.productsLoading ? (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {Array.from({ length: 3 }).map((_, i) => (
                    <div key={i} className="h-44 animate-pulse rounded-lg border border-line bg-paper" />
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line-strong py-10 text-center text-xs text-ink-soft">
                  No matching products found.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredProducts.map((product) => {
                    const inCart = props.cart.find((item) => item.productId === product.id)?.quantity ?? 0;
                    const disabled = product.stock === 0 || inCart >= product.stock || props.orderComplete;
                    return (
                      <button
                        key={product.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => props.onAddProduct(product)}
                        className="group relative flex flex-col overflow-hidden rounded-lg border border-line bg-paper text-left transition hover:border-brass/70 disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        {inCart > 0 ? (
                          <span className="absolute right-2 top-2 z-10 rounded bg-brass px-1.5 py-0.5 font-mono text-[10px] font-bold text-night">
                            ×{inCart}
                          </span>
                        ) : null}
                        <div className="relative aspect-[16/10] w-full bg-surface-muted">
                          {isCloudinaryUrl(product.image_url) ? (
                            <Image
                              src={product.image_url}
                              alt={product.name}
                              fill
                              sizes="(max-width: 640px) 100vw, 240px"
                              className="object-cover transition duration-300 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="grid h-full place-items-center font-mono text-[10px] text-ink-faint">
                              NO IMAGE
                            </div>
                          )}
                        </div>
                        <div className="flex flex-1 flex-col gap-1.5 p-3">
                          <h3 className="text-sm font-semibold leading-snug text-ink">
                            {product.name}
                          </h3>
                          <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5 pt-1">
                            <span className="whitespace-nowrap font-mono text-xs font-bold tabular-nums text-brass-strong">
                              {formatMMK(product.price)}
                            </span>
                            <Badge tone={product.stock > 0 ? "emerald" : "rose"}>
                              {product.stock > 0 ? `${product.stock} left` : "Out"}
                            </Badge>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          ) : props.addTab === "custom" ? (
            <section className="rounded-xl border border-line bg-surface p-4">
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-brass-strong">
                    Bambuddy // Live Spool Pricing
                  </p>
                  <h2 className="mt-0.5 font-display text-base font-bold text-ink">
                    Custom 3D Print Calculator
                  </h2>
                </div>
                <span className="grid size-8 shrink-0 place-items-center rounded-md border border-brass/30 bg-brass-soft text-brass-strong">
                  <Sparkles size={15} />
                </span>
              </div>

              {/* Filament Selector */}
              <label htmlFor="filament-spool" className="block">
                <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  Filament Material
                </span>
                {props.inventoryState === "loading" ? (
                  <div className="grid h-10 items-center rounded-lg border border-line bg-paper px-3 font-mono text-xs text-ink-faint">
                    Loading Bambuddy materials…
                  </div>
                ) : (
                  <div className="relative flex h-10 items-center rounded-lg border border-line-strong bg-paper px-2.5 focus-within:border-brass focus-within:ring-1 focus-within:ring-brass/40">
                    <span
                      aria-hidden="true"
                      className="mr-2.5 size-3.5 shrink-0 rounded-sm border border-cream/30"
                      style={{ backgroundColor: selectedSwatch }}
                    />
                    <select
                      id="filament-spool"
                      value={props.selectedSpoolId}
                      onChange={(event) => props.setSelectedSpoolId(Number(event.target.value))}
                      className="h-full min-w-0 flex-1 bg-transparent pr-2 font-mono text-xs font-medium text-ink outline-none"
                    >
                      {props.spools.map((spool) => {
                        const rate = spool.weightGrams > 0 ? spool.priceMMK / spool.weightGrams : 0;
                        const rem = spool.remainingGrams !== undefined ? ` · ${Math.round(spool.remainingGrams)}g` : "";
                        return (
                          <option key={spool.id} value={spool.id}>
                            #{spool.id} {spool.name} · {formatNumber(rate, rate % 1 === 0 ? 0 : 1)} MMK/g{rem}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}
              </label>

              <p
                role={props.inventoryState === "fallback" ? "status" : undefined}
                className={`mt-1.5 font-mono text-[10px] ${
                  props.inventoryState === "fallback" ? "text-amber-300" : "text-ink-faint"
                }`}
              >
                {props.inventoryMessage}
                {selectedSpool?.isLowStock
                  ? ` · Low stock (${Math.round(selectedSpool.remainingGrams ?? 0)}g)`
                  : ""}
              </p>

              {/* Inputs Grid — compact 2 rows */}
              <div className="mt-3.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <CompactField
                  id="filament-weight"
                  label="Model Weight"
                  unit="g"
                  value={props.weight}
                  onChange={props.setWeight}
                  step="0.1"
                  icon={<Boxes size={13} />}
                />
                <CompactField
                  id="purge-weight"
                  label="Purge / Flush"
                  unit="g"
                  value={props.purgeGrams}
                  onChange={props.setPurgeGrams}
                  step="0.1"
                  icon={<Boxes size={13} />}
                />
                <CompactField
                  id="extra-parts-cost"
                  label="Extra / Parts"
                  unit="MMK"
                  value={props.extraCostInput}
                  onChange={props.setExtraCostInput}
                  icon={<Wallet size={13} />}
                />
                <CompactField
                  id="print-hours"
                  label="Time (Hours)"
                  unit="hr"
                  value={props.hours}
                  onChange={props.setHours}
                  icon={<Clock3 size={13} />}
                />
                <CompactField
                  id="print-minutes"
                  label="Time (Mins)"
                  unit="min"
                  value={props.minutes}
                  onChange={props.setMinutes}
                  icon={<Clock3 size={13} />}
                />
                <div className="flex flex-col justify-end rounded-lg border border-brass/30 bg-brass-soft px-3 py-1.5">
                  <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-brass-strong">
                    Quote Total
                  </span>
                  <span className="font-mono text-base font-bold tabular-nums text-cream">
                    {formatMMK(props.finalPrice)}
                  </span>
                </div>
              </div>

              <details className="mt-3 rounded-lg border border-line bg-paper px-3 py-2">
                <summary className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  Cost Breakdown ({STUDIO_PRICING.failRate}× buffer · {STUDIO_PRICING.profitMargin}× markup)
                </summary>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[11px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-faint">Material</dt>
                    <dd className="tabular-nums text-ink">{formatMMK(props.materialCost, 0)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-faint">Electricity</dt>
                    <dd className="tabular-nums text-ink">{formatMMK(props.electricityCost, 0)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-faint">Machine Wear</dt>
                    <dd className="tabular-nums text-ink">{formatMMK(props.machineWearCost, 0)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-faint">Setup Fee</dt>
                    <dd className="tabular-nums text-ink">{formatMMK(STUDIO_PRICING.setupFee)}</dd>
                  </div>
                </dl>
              </details>

              {/* Inline Add Quoted Print — visible together with the estimate */}
              <form
                onSubmit={submitCustomPrint}
                className="mt-3 flex flex-col gap-2 border-t border-line pt-3 sm:flex-row"
              >
                <label className="flex h-10 flex-1 items-center gap-2 rounded-lg border border-line-strong bg-paper px-3 focus-within:border-brass focus-within:ring-1 focus-within:ring-brass/40">
                  <FileBox size={14} className="shrink-0 text-ink-faint" />
                  <input
                    id="custom-print-name"
                    type="text"
                    required
                    value={customFileName}
                    onChange={(event) => setCustomFileName(event.target.value)}
                    placeholder="Model / part name (e.g. stand_v2.3mf)"
                    className="h-full min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-ink-faint"
                  />
                </label>
                <button
                  type="submit"
                  disabled={props.inventoryState === "loading" || props.spools.length === 0 || props.orderComplete}
                  className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brass px-4 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-night transition hover:bg-brass-bright disabled:opacity-45"
                >
                  <Plus size={14} /> Add to Ticket
                </button>
              </form>
            </section>
          ) : (
            <section className="rounded-xl border border-line bg-surface p-4">
              <div className="mb-3">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                  Quick Entry
                </p>
                <h2 className="mt-0.5 font-display text-base font-bold text-ink">
                  Manual Line Item
                </h2>
              </div>
              <form onSubmit={props.onAddManualItem} className="space-y-3">
                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                    Item Name
                  </span>
                  <input
                    required
                    maxLength={160}
                    value={props.manualItemName}
                    disabled={props.orderComplete}
                    onChange={(event) => props.setManualItemName(event.target.value)}
                    placeholder="e.g. LED keychain kit"
                    className="h-10 w-full rounded-lg border border-line-strong bg-paper px-3 text-xs text-ink outline-none focus:border-brass focus:ring-1 focus:ring-brass/40"
                  />
                </label>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <label className="block">
                    <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                      Price (MMK)
                    </span>
                    <input
                      required
                      type="number"
                      min="0"
                      step="1"
                      value={props.manualItemPrice}
                      disabled={props.orderComplete}
                      onChange={(event) => props.setManualItemPrice(event.target.value)}
                      className="h-10 w-full rounded-lg border border-line-strong bg-paper px-3 font-mono text-xs tabular-nums text-ink outline-none focus:border-brass focus:ring-1 focus:ring-brass/40"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                      Extra Cost (MMK)
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={props.manualItemExtraCost}
                      disabled={props.orderComplete}
                      onChange={(event) => props.setManualItemExtraCost(event.target.value)}
                      className="h-10 w-full rounded-lg border border-line-strong bg-paper px-3 font-mono text-xs tabular-nums text-ink outline-none focus:border-brass focus:ring-1 focus:ring-brass/40"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                      Qty
                    </span>
                    <input
                      required
                      type="number"
                      min="1"
                      step="1"
                      value={props.manualItemQuantity}
                      disabled={props.orderComplete}
                      onChange={(event) => props.setManualItemQuantity(event.target.value)}
                      className="h-10 w-full rounded-lg border border-line-strong bg-paper px-3 font-mono text-xs tabular-nums text-ink outline-none focus:border-brass focus:ring-1 focus:ring-brass/40"
                    />
                  </label>
                </div>
                <label className="flex items-start gap-2.5 rounded-lg border border-line bg-paper p-3 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={props.manualItemNeedsPrinting}
                    disabled={props.orderComplete}
                    onChange={(event) => props.setManualItemNeedsPrinting(event.target.checked)}
                    className="mt-0.5 size-4 rounded border-line-strong accent-brass"
                  />
                  <span>
                    <span className="block font-semibold">Needs 3D Printing</span>
                    <span className="text-[11px] text-ink-soft">Adds order to the print production queue.</span>
                  </span>
                </label>
                <button
                  type="submit"
                  disabled={props.orderComplete}
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-brass font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-night hover:bg-brass-bright disabled:opacity-45"
                >
                  <Plus size={14} /> Add Manual Item
                </button>
              </form>
            </section>
          )}
        </section>

        {/* RIGHT COLUMN: Sticky Ticket Checkout */}
        <section
          id="pos-checkout"
          className="cad-frame flex min-w-0 flex-col rounded-xl border border-line-strong bg-surface lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100dvh-5.5rem)]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="font-display text-sm font-bold uppercase tracking-[0.08em] text-ink">
                Current Ticket
              </h2>
              <Badge tone="brass">{cartCount}</Badge>
            </div>
            <button
              type="button"
              disabled={props.orderComplete || props.cart.length === 0}
              onClick={props.onClearCart}
              className="rounded px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-soft hover:bg-surface-elevated hover:text-rose-300 disabled:opacity-35"
            >
              Clear
            </button>
          </div>

          {/* Scrollable middle */}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {/* Cart Lines */}
            <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
              {props.cart.length === 0 ? (
                <p className="rounded-lg border border-dashed border-line-strong px-3 py-5 text-center font-mono text-[11px] text-ink-faint">
                  Ticket is empty
                </p>
              ) : (
                props.cart.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 rounded-lg border border-line bg-paper p-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{item.name}</p>
                      <p className="font-mono text-[10px] tabular-nums text-ink-soft">
                        {formatNumber(item.price)} · {item.kind === "custom" ? "3D" : item.kind === "manual" ? "Manual" : "Stock"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Decrease ${item.name} quantity`}
                        disabled={props.orderComplete}
                        onClick={() => props.onUpdateQuantity(item, item.quantity - 1)}
                        className="grid size-6 place-items-center rounded border border-line-strong bg-surface text-ink hover:border-brass disabled:opacity-40"
                      >
                        <Minus size={11} />
                      </button>
                      <span className="w-5 text-center font-mono text-[11px] font-bold tabular-nums text-ink">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${item.name} quantity`}
                        disabled={
                          props.orderComplete ||
                          (item.productId
                            ? (props.products.find((p) => p.id === item.productId)?.stock ?? 0) <= item.quantity
                            : false)
                        }
                        onClick={() => props.onUpdateQuantity(item, item.quantity + 1)}
                        className="grid size-6 place-items-center rounded border border-line-strong bg-surface text-ink hover:border-brass disabled:opacity-40"
                      >
                        <Plus size={11} />
                      </button>
                    </div>
                    <span className="whitespace-nowrap font-mono text-[11px] font-bold tabular-nums text-ink">
                      {formatNumber(item.price * item.quantity)}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      disabled={props.orderComplete}
                      onClick={() => props.onUpdateQuantity(item, 0)}
                      className="grid size-6 place-items-center rounded text-ink-faint hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-40"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))
              )}
            </div>

            {/* Customer */}
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  Customer *
                </span>
                <span className="flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-paper px-2.5 focus-within:border-brass">
                  <UserRound size={12} className="shrink-0 text-ink-faint" />
                  <input
                    required
                    value={props.customerName}
                    disabled={props.orderComplete}
                    onChange={(event) => props.setCustomerName(event.target.value)}
                    placeholder="Full name"
                    className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-ink-faint"
                  />
                </span>
              </label>
              <label className="block">
                <span className="mb-1 block font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  Phone
                </span>
                <input
                  type="tel"
                  value={props.customerPhone}
                  disabled={props.orderComplete}
                  onChange={(event) => props.setCustomerPhone(event.target.value)}
                  placeholder="09..."
                  className="h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 font-mono text-xs text-ink outline-none placeholder:text-ink-faint focus:border-brass"
                />
              </label>
            </div>

            {/* Source pills */}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Order source">
              {ORDER_SOURCES.map((source) => {
                const active = props.orderSource === source.value;
                return (
                  <button
                    key={source.value}
                    type="button"
                    aria-pressed={active}
                    disabled={props.orderComplete}
                    onClick={() => props.setOrderSource(source.value)}
                    className={`rounded-md border px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] transition ${
                      active
                        ? "border-brass bg-brass text-night"
                        : "border-line bg-paper text-ink-soft hover:border-line-strong hover:text-ink"
                    } disabled:opacity-50`}
                  >
                    {source.label}
                  </button>
                );
              })}
            </div>

            <details className="rounded-lg border border-line bg-paper px-2.5 py-2">
              <summary className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
                Handle &amp; Delivery Notes (optional)
              </summary>
              <div className="mt-2 space-y-2">
                <input
                  type="text"
                  maxLength={120}
                  value={props.customerHandle}
                  disabled={props.orderComplete}
                  onChange={(event) => props.setCustomerHandle(event.target.value)}
                  placeholder="@username or chat handle"
                  className="h-9 w-full rounded-md border border-line-strong bg-surface px-2.5 text-xs text-ink outline-none focus:border-brass"
                />
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={props.customerAddress}
                  disabled={props.orderComplete}
                  onChange={(event) => props.setCustomerAddress(event.target.value)}
                  placeholder="Address, township, courier notes"
                  className="w-full rounded-md border border-line-strong bg-surface p-2 text-xs text-ink outline-none focus:border-brass"
                />
              </div>
            </details>

            {/* Document & Discount */}
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  Document
                </span>
                <select
                  value={props.documentType}
                  disabled={props.orderComplete}
                  onChange={(event) => props.setDocumentType(event.target.value as "QUOTATION" | "RECEIPT")}
                  className="h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 text-xs font-semibold text-ink outline-none focus:border-brass"
                >
                  <option value="RECEIPT">Receipt</option>
                  <option value="QUOTATION">Quotation</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                  Discount (MMK)
                </span>
                <input
                  type="number"
                  min="0"
                  max={props.cartTotal}
                  step="1"
                  inputMode="numeric"
                  value={props.discountInput}
                  disabled={props.orderComplete}
                  onChange={(event) => props.setDiscountInput(event.target.value)}
                  className="h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 font-mono text-xs tabular-nums text-ink outline-none focus:border-brass"
                />
              </label>
              {props.documentType === "QUOTATION" ? (
                <label className="col-span-2 block">
                  <span className="mb-1 block font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                    Quotation Status
                  </span>
                  <select
                    value={props.quotationStatusInput}
                    disabled={props.orderComplete}
                    onChange={(event) => props.setQuotationStatusInput(event.target.value as QuotationStatus)}
                    className="h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 text-xs font-semibold text-ink outline-none focus:border-brass"
                  >
                    <option value="draft">Draft</option>
                    <option value="quoted">Quoted</option>
                    <option value="confirmed">Confirmed</option>
                  </select>
                </label>
              ) : null}
            </div>

            {/* Payment Mode */}
            <div className="space-y-1.5">
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Payment mode">
                {(
                  [
                    { value: "full", label: "Full" },
                    { value: "deposit", label: "50% Dep" },
                    { value: "custom", label: "Custom" },
                  ] as const
                ).map((mode) => {
                  const active = props.paymentMode === mode.value;
                  return (
                    <button
                      key={mode.value}
                      type="button"
                      aria-pressed={active}
                      disabled={props.orderComplete}
                      onClick={() => props.setPaymentMode(mode.value)}
                      className={`h-8 rounded-md border font-mono text-[10px] font-semibold uppercase tracking-[0.06em] transition ${
                        active
                          ? "border-brass bg-brass text-night"
                          : "border-line bg-paper text-ink-soft hover:border-line-strong hover:text-ink"
                      } disabled:opacity-50`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>
              {props.paymentMode === "custom" ? (
                <input
                  type="number"
                  min="0"
                  max={props.netTotal}
                  step="1"
                  inputMode="numeric"
                  placeholder={props.documentType === "QUOTATION" ? "Requested deposit (MMK)" : "Paid amount (MMK)"}
                  value={props.customPaidAmount}
                  disabled={props.orderComplete}
                  onChange={(event) => props.setCustomPaidAmount(event.target.value)}
                  className="h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 font-mono text-xs tabular-nums text-ink outline-none focus:border-brass"
                />
              ) : null}
            </div>

            {props.orderError ? (
              <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                {props.orderError}
              </p>
            ) : null}

            {props.orderComplete && props.createdOrder ? (
              <section className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3" aria-live="polite">
                <p className="text-xs font-bold text-emerald-200">
                  {props.documentType === "QUOTATION" ? "Quotation saved" : "Order saved"} ·{" "}
                  <span className="font-mono">{props.createdOrder.code}</span>
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-100/80">
                  {getOrderSourceLabel(props.orderSource)} · {formatMMK(props.netTotal)}
                </p>
                <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={props.onCopyVoucherLink}
                    className="rounded border border-emerald-500/30 bg-surface px-2 py-1.5 font-mono text-[10px] font-semibold text-emerald-200 hover:bg-surface-elevated"
                  >
                    Copy Link
                  </button>
                  <button
                    type="button"
                    onClick={props.onCopyCustomerMessage}
                    className="rounded border border-emerald-500/30 bg-surface px-2 py-1.5 font-mono text-[10px] font-semibold text-emerald-200 hover:bg-surface-elevated"
                  >
                    Copy Message
                  </button>
                  <a
                    href={`/receipt/${props.createdOrder.id}${props.createdOrder.receiptToken ? `?token=${encodeURIComponent(props.createdOrder.receiptToken)}` : ""}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded border border-emerald-500/30 bg-surface px-2 py-1.5 text-center font-mono text-[10px] font-semibold text-emerald-200 hover:bg-surface-elevated"
                  >
                    Open Voucher
                  </a>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded bg-emerald-600 px-2 py-1.5 font-mono text-[10px] font-semibold text-white hover:bg-emerald-500"
                  >
                    Print
                  </button>
                  <button
                    type="button"
                    onClick={props.onOpenOrdersBoard}
                    className="col-span-2 rounded border border-emerald-500/30 bg-emerald-500/15 px-2 py-1.5 font-mono text-[10px] font-semibold text-emerald-100 hover:bg-emerald-500/25"
                  >
                    Open Orders Board
                  </button>
                </div>
                {props.shareStatus ? (
                  <p role="status" className="mt-1.5 font-mono text-[10px] text-emerald-200">
                    {props.shareStatus}
                  </p>
                ) : null}
              </section>
            ) : null}
          </div>

          {/* Sticky Totals + Primary CTA */}
          <div className="shrink-0 space-y-2 border-t border-line bg-night px-4 py-3">
            <dl className="space-y-1 font-mono text-[11px]">
              <div className="flex justify-between text-ink-soft">
                <dt>Subtotal / Disc</dt>
                <dd className="tabular-nums">
                  {formatNumber(props.cartTotal)} / -{formatNumber(props.appliedDiscount)}
                </dd>
              </div>
              <div className="flex items-baseline justify-between text-ink">
                <dt className="text-xs font-bold uppercase tracking-[0.06em]">Net Total</dt>
                <dd className="text-lg font-bold tabular-nums text-brass-strong">
                  {formatMMK(props.netTotal)}
                </dd>
              </div>
              <div className="flex justify-between text-[10px]">
                <span className="text-ink-soft">
                  {props.requestedAmountLabel}:{" "}
                  <strong className="tabular-nums text-ink">{formatNumber(props.paidAmount)}</strong>
                </span>
                <span className={props.balanceDue > 0 ? "text-amber-300" : "text-emerald-300"}>
                  {props.remainingAmountLabel}:{" "}
                  <strong className="tabular-nums">{formatNumber(props.balanceDue)}</strong>
                </span>
              </div>
            </dl>
            <button
              type="button"
              onClick={props.onCompleteOrder}
              disabled={props.orderBusy || props.orderComplete || props.cart.length === 0}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-brass px-4 font-mono text-xs font-bold uppercase tracking-[0.1em] text-night transition hover:bg-brass-bright disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-ink-faint"
            >
              <Printer size={15} />
              {props.orderBusy
                ? "Saving…"
                : props.orderComplete
                  ? props.documentType === "QUOTATION"
                    ? "Quotation Ready"
                    : "Order Saved"
                  : props.documentType === "QUOTATION"
                    ? "Create Quotation"
                    : "Complete Order"}
            </button>
            {props.orderComplete ? (
              <button
                type="button"
                onClick={props.onStartNewOrder}
                className="h-9 w-full rounded-lg border border-line-strong bg-surface font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-ink hover:bg-surface-elevated"
              >
                Start New Order
              </button>
            ) : null}
          </div>
        </section>
      </div>

      {/* Mobile Floating Cart Pill */}
      {props.cart.length > 0 ? (
        <button
          type="button"
          onClick={() => document.getElementById("pos-checkout")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-3 right-3 z-30 flex h-12 items-center justify-between gap-3 rounded-lg border border-brass/50 bg-night px-4 text-left text-cream shadow-xl shadow-black/70 lg:hidden print:hidden"
        >
          <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em]">
            {cartCount} {cartCount === 1 ? "item" : "items"} in ticket
          </span>
          <span className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold tabular-nums text-brass-strong">
              {formatMMK(props.netTotal)}
            </span>
            <ArrowUpRight size={15} className="text-brass-strong" />
          </span>
        </button>
      ) : null}
    </>
  );
}
