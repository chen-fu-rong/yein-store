"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { StudioVoucher, type StudioVoucherItem } from "@/components/studio-voucher";
import { notifyGoogleSheetsSync } from "@/lib/google-sheets-sync-client";
import { supabase } from "@/lib/supabase/client";
import { playOrderNotificationChime } from "@/lib/order-notifications";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Boxes,
  Check,
  ClipboardList,
  Copy,
  Clock3,
  FileBox,
  History,
  LogOut,
  Minus,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Printer,
  ShoppingCart,
  Sparkles,
  Search,
  Store,
  Trash2,
  UserRound,
  Wallet,
} from "lucide-react";

const PnlDashboard = dynamic(
  () => import("@/components/pos/pnl-dashboard").then((mod) => mod.PnlDashboard),
  {
    loading: () => (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
        Loading finance dashboard...
      </div>
    ),
  },
);

type OrderStatus = "Queued" | "Processing" | "Completed";
type OrderRawStatus = "pending" | "printing" | "packed" | "shipped" | "completed";
type OrderPaymentMethod = "pos" | "bank_transfer";
type OrderSource = "tiktok" | "telegram" | "viber" | "messenger" | "walk_in" | "website";

type OrderPayment = {
  id: string;
  amount: number;
  payment_type: string;
  note: string;
  recorded_at: string;
};

type QuotationStatus = "draft" | "quoted" | "confirmed" | "converted" | "cancelled" | "expired";

type OrderItem = {
  name: string;
  quantity: number;
  needs3DPrinting: boolean;
  productId: string | null;
  unitPrice: number;
};

type Order = {
  id: string;
  orderNumber: string;
  orderCode: string;
  customer: string;
  fileName: string;
  items: OrderItem[];
  price: number;
  paidAmount: number;
  balanceDue: number;
  actualCost: number;
  netProfit: number;
  status: OrderStatus;
  rawStatus: OrderRawStatus;
  paymentMethod: OrderPaymentMethod;
  createdAt: string;
  paymentSlipUrl: string | null;
  source: OrderSource;
  customerHandle: string;
  customerPhone: string;
  customerAddress: string;
  subtotal: number;
  discountAmount: number;
  documentType: "quotation" | "receipt";
  quotationStatus: QuotationStatus | null;
  quotationDeposit: number;
  paymentStatus: "pending" | "verified" | "rejected" | "deposit_paid";
  payments: OrderPayment[];
};

type Spool = {
  id: number;
  name: string;
  weightGrams: number;
  priceMMK: number;
  colorHex: string;
  remainingGrams?: number;
  isLowStock?: boolean;
};

type UnlinkedPrintRun = {
  id: string;
  filename: string;
  status: string;
  actual_grams: number;
  filament_cost: number;
  power_wear_cost: number;
  duration_sec: number;
  created_at: string;
};

type PrintRunHistoryItem = {
  id: string;
  order_id: string | null;
  order_code: string | null;
  order_customer: string | null;
  order_total: number | null;
  bambuddy_archive_id: number;
  bambuddy_run_id: number;
  filename: string;
  status: string;
  actual_grams: number;
  filament_cost: number;
  power_wear_cost: number;
  total_cost: number;
  duration_sec: number;
  synced_via: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  is_internal: boolean;
  exclude_from_pnl: boolean;
  estimated_profit: number | null;
  order_net_profit: number | null;
  order_actual_cost: number | null;
};

type SyncHealth = {
  last_synced_at: string;
  printer_online: boolean;
  last_archive_time: string | null;
};

// The sidecar syncs every five minutes; anything older than this is treated as stale
// so a dead sidecar never looks like a healthy printer.
const SYNC_STALE_MS = 20 * 60 * 1000;

type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  image_url: string | null;
};

type CartLine = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  kind: "custom" | "product" | "manual";
  productId?: string;
  image_url?: string | null;
  extraCost?: number;
  purgeGrams?: number;
  needs3DPrinting?: boolean;
  productionCost?: number;
};

type InventoryState = "loading" | "live" | "fallback";
type PosView = "register" | "orders" | "inventory" | "history" | "pnl";

const POS_VIEWS = [
  { id: "register", label: "New Sale", mobileLabel: "Sale", icon: ShoppingCart },
  { id: "orders", label: "Orders", mobileLabel: "Orders", icon: ClipboardList },
  { id: "inventory", label: "Inventory", mobileLabel: "Stock", icon: Package },
  { id: "history", label: "Print History", mobileLabel: "History", icon: History },
  { id: "pnl", label: "Finance (P&L)", mobileLabel: "P&L", icon: BarChart3 },
] as const;

const MATERIALS_API_URL = "/api/bambuddy/materials";
const MOCK_MATERIALS: Spool[] = [
  { id: 1, name: "Bambu PLA Black", weightGrams: 1000, priceMMK: 76000, colorHex: "#000000" },
];
const ELECTRICITY_PER_HOUR = 45;
const MACHINE_WEAR_PER_HOUR = 300;
const SETUP_FEE = 1000;
const FAIL_RATE = 1.1;
const PROFIT_MARGIN = 2;
const ORDER_SOURCES: { value: OrderSource; label: string }[] = [
  { value: "tiktok", label: "TikTok" },
  { value: "telegram", label: "Telegram" },
  { value: "viber", label: "Viber" },
  { value: "messenger", label: "Messenger" },
  { value: "walk_in", label: "Walk-in" },
];

function getOrderSourceLabel(source: OrderSource) {
  if (source === "walk_in") return "Walk-in";
  if (source === "website") return "Online store";
  return source.charAt(0).toUpperCase() + source.slice(1);
}

function getYangonDate(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Yangon",
  }).format(value);
}

function getQuotationNumber(value: Date) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value).replaceAll("-", "");
  return `QT-${date}`;
}

const statusStyles: Record<OrderStatus, { dot: string; badge: string }> = {
  Queued: {
    dot: "bg-amber-500",
    badge: "bg-amber-50 text-amber-700 ring-amber-200",
  },
  Processing: {
    dot: "bg-sky-500",
    badge: "bg-sky-50 text-sky-700 ring-sky-200",
  },
  Completed: {
    dot: "bg-emerald-500",
    badge: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  },
};

const rawStatusMeta: Record<OrderRawStatus, { label: string; dot: string; badge: string }> = {
  pending: { label: "New", dot: "bg-amber-500", badge: "bg-amber-50 text-amber-700 ring-amber-200" },
  printing: { label: "Printing", dot: "bg-sky-500", badge: "bg-sky-50 text-sky-700 ring-sky-200" },
  packed: { label: "Packed", dot: "bg-violet-500", badge: "bg-violet-50 text-violet-700 ring-violet-200" },
  shipped: { label: "Shipped", dot: "bg-indigo-500", badge: "bg-indigo-50 text-indigo-700 ring-indigo-200" },
  completed: { label: "Completed", dot: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
};

function formatMMK(amount: number, maximumFractionDigits = 0) {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits }).format(amount)} MMK`;
}

function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0m";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h <= 0) return m + "m";
  return m > 0 ? h + "h " + m + "m" : h + "h";
}

function formatYangonDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Yangon",
  }).format(date);
}

function toDateTimeLocalValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getPaymentStatusMeta(status: Order["paymentStatus"], paidAmount: number, total: number) {
  if (status === "verified" || (total > 0 && paidAmount >= total)) {
    return { label: "Paid in full", className: "bg-emerald-50 text-emerald-700 ring-emerald-200" };
  }
  if (status === "deposit_paid" || (paidAmount > 0 && paidAmount < total)) {
    return { label: "Half paid / deposit", className: "bg-amber-50 text-amber-800 ring-amber-200" };
  }
  if (status === "rejected") {
    return { label: "Payment rejected", className: "bg-rose-50 text-rose-700 ring-rose-200" };
  }
  return { label: "Not paid yet", className: "bg-slate-100 text-slate-700 ring-slate-200" };
}

function getQuotationStatusMeta(status: QuotationStatus | null) {
  switch (status) {
    case "draft": return { label: "Draft", className: "bg-slate-100 text-slate-700 ring-slate-200" };
    case "quoted": return { label: "Quoted", className: "bg-indigo-50 text-indigo-700 ring-indigo-200" };
    case "confirmed": return { label: "Confirmed", className: "bg-amber-50 text-amber-800 ring-amber-200" };
    case "converted": return { label: "Converted", className: "bg-emerald-50 text-emerald-700 ring-emerald-200" };
    case "cancelled": return { label: "Cancelled", className: "bg-rose-50 text-rose-700 ring-rose-200" };
    case "expired": return { label: "Expired", className: "bg-zinc-100 text-zinc-700 ring-zinc-200" };
    default: return null;
  }
}



function printRunStatusTone(status: string) {
  if (status === "completed") return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (status === "printing") return "bg-sky-50 text-sky-700 ring-sky-200";
  if (status === "failed") return "bg-rose-50 text-rose-700 ring-rose-200";
  if (status === "cancelled") return "bg-amber-50 text-amber-700 ring-amber-200";
  return "bg-slate-100 text-slate-700 ring-slate-200";
}

function getOrderWorkflowError(error: unknown, fallback: string) {
  const message =
    typeof error === "object" && error !== null && "message" in error && typeof error.message === "string"
      ? error.message
      : error instanceof Error
        ? error.message
        : fallback;
  const code =
    typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
      ? error.code
      : "";

  if (
    code === "PGRST202" ||
    /function .*?create_pos_order.*?(not found|schema cache)/i.test(message)
  ) {
    return "Apply the latest POS migrations, including 202610140004_pnl_deposit_extra_costs.sql and 202610140005_manual_platform_orders.sql, in Supabase.";
  }
  if (message.includes("INSUFFICIENT_STOCK")) {
    return "One or more products no longer have enough stock. Refresh inventory and review the cart.";
  }
  return message;
}

function numericValue(value: unknown) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function parseOrders(value: unknown): Order[] {
  if (!Array.isArray(value)) throw new Error("The order board returned an unexpected response.");

  return value.flatMap((entry): Order[] => {
    if (typeof entry !== "object" || entry === null) {
      throw new Error("The order board returned an invalid order.");
    }

    const order = entry as Record<string, unknown>;
    const rawStatus = order.status;
    if (
      rawStatus !== "pending" &&
      rawStatus !== "printing" &&
      rawStatus !== "packed" &&
      rawStatus !== "shipped" &&
      rawStatus !== "completed"
    ) {
      return [];
    }
    const status: OrderStatus =
      rawStatus === "pending" ? "Queued" : rawStatus === "printing" || rawStatus === "packed" ? "Processing" : "Completed";
    const total = numericValue(order.total);
    const paidAmount = numericValue(order.paid_amount);
    const balanceDue = numericValue(order.balance_due);
    const actualCost = numericValue(order.actual_cost);
    const netProfit = numericValue(order.net_profit);
    const subtotal = numericValue(order.subtotal);
    const discountAmount = numericValue(order.discount_amount);
    const source = ORDER_SOURCES.some((option) => option.value === order.order_source)
      ? order.order_source as OrderSource
      : order.order_source === "website"
        ? "website"
        : "walk_in";
    const items = Array.isArray(order.order_items) ? order.order_items : [];
    const paymentRows = Array.isArray(order.payments)
      ? order.payments
      : Array.isArray(order.order_payments)
        ? order.order_payments
        : [];

    if (
      typeof order.id !== "string" ||
      typeof order.order_number !== "string" ||
      typeof order.order_code !== "string" ||
      typeof order.customer_name !== "string" ||
      typeof order.created_at !== "string" ||
      total === null ||
      paidAmount === null ||
      balanceDue === null ||
      subtotal === null ||
      discountAmount === null
    ) {
      throw new Error("The order board returned an invalid order.");
    }

    const parsedItems = items.flatMap((item): OrderItem[] => {
      if (typeof item !== "object" || item === null || !("name" in item) || typeof item.name !== "string") {
        return [];
      }
      const quantity = "quantity" in item ? numericValue(item.quantity) : null;
      if (quantity === null || quantity < 1) return [];
      return [{
        name: item.name,
        quantity,
        needs3DPrinting: "needs_3d_printing" in item && item.needs_3d_printing === true,
        productId: "product_id" in item && typeof item.product_id === "string" ? item.product_id : null,
        unitPrice: "unit_price" in item ? numericValue(item.unit_price) ?? 0 : 0,
      }];
    });
    const fileName = parsedItems
      .map((item) => (item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name))
      .join(", ");

    const payments = paymentRows.flatMap((payment) => {
      if (typeof payment !== "object" || payment === null) return [];
      const p = payment as Record<string, unknown>;
      const amount = numericValue(p.amount);
      if (
        typeof p.id !== "string" ||
        amount === null ||
        typeof p.payment_type !== "string" ||
        typeof p.recorded_at !== "string"
      ) return [];
      return [{
        id: p.id,
        amount,
        payment_type: p.payment_type,
        note: typeof p.note === "string" ? p.note : "",
        recorded_at: p.recorded_at,
      }];
    });

    return [{
      id: order.id,
      orderNumber: order.order_number,
      orderCode: order.order_code,
      customer: order.customer_name || "Walk-in customer",
      fileName: fileName || "Order",
      items: parsedItems,
      price: total,
      paidAmount,
      balanceDue,
      actualCost: actualCost ?? 0,
      netProfit: netProfit ?? 0,
      status,
      rawStatus,
      paymentMethod: order.payment_method === "bank_transfer" ? "bank_transfer" : "pos",
      createdAt: order.created_at,
      paymentSlipUrl: typeof order.payment_slip_url === "string" ? order.payment_slip_url : null,
      source,
      customerHandle: typeof order.customer_handle === "string" ? order.customer_handle : "",
      customerPhone: typeof order.customer_phone === "string" ? order.customer_phone : "",
      customerAddress: typeof order.customer_address === "string" ? order.customer_address : "",
      subtotal,
      discountAmount,
      documentType: order.document_type === "quotation" ? "quotation" : "receipt",
      quotationStatus:
        order.quotation_status === "draft" ||
        order.quotation_status === "quoted" ||
        order.quotation_status === "confirmed" ||
        order.quotation_status === "converted" ||
        order.quotation_status === "cancelled" ||
        order.quotation_status === "expired"
          ? order.quotation_status
          : (order.document_type === "quotation" ? "quoted" : null),
      quotationDeposit: numericValue(order.quotation_deposit) ?? 0,
      paymentStatus:
        order.payment_status === "verified" || order.payment_status === "deposit_paid" || order.payment_status === "rejected"
          ? order.payment_status
          : "pending",
      payments,
    }];
  });
}

function parseUnlinkedPrintRuns(value: unknown): UnlinkedPrintRun[] {
  if (!Array.isArray(value)) throw new Error("The unlinked print list returned an unexpected response.");
  return value.map((entry) => {
    if (typeof entry !== "object" || entry === null) {
      throw new Error("The unlinked print list contains an invalid run.");
    }
    const run = entry as Record<string, unknown>;
    const actualGrams = numericValue(run.actual_grams);
    const filamentCost = numericValue(run.filament_cost);
    const powerWearCost = numericValue(run.power_wear_cost);
    const duration = numericValue(run.duration_sec);
    if (
      typeof run.id !== "string" ||
      typeof run.filename !== "string" ||
      typeof run.status !== "string" ||
      typeof run.created_at !== "string" ||
      actualGrams === null ||
      filamentCost === null ||
      powerWearCost === null ||
      duration === null
    ) {
      throw new Error("The unlinked print list contains an invalid run.");
    }
    return {
      id: run.id,
      filename: run.filename,
      status: run.status,
      actual_grams: actualGrams,
      filament_cost: filamentCost,
      power_wear_cost: powerWearCost,
      duration_sec: duration,
      created_at: run.created_at,
    };
  });
}

function isMaterial(value: unknown): value is Spool {
  if (!value || typeof value !== "object") return false;

  const material = value as Record<string, unknown>;

  return (
    typeof material.id === "number" &&
    Number.isFinite(material.id) &&
    typeof material.name === "string" &&
    material.name.trim().length > 0 &&
    typeof material.weightGrams === "number" &&
    Number.isFinite(material.weightGrams) &&
    material.weightGrams > 0 &&
    typeof material.priceMMK === "number" &&
    Number.isFinite(material.priceMMK) &&
    material.priceMMK >= 0 &&
    typeof material.colorHex === "string" &&
    /^#?[0-9a-fA-F]{6}$/.test(material.colorHex) &&
    (material.remainingGrams === undefined ||
      (typeof material.remainingGrams === "number" &&
        Number.isFinite(material.remainingGrams) &&
        material.remainingGrams >= 0)) &&
    (material.isLowStock === undefined || typeof material.isLowStock === "boolean")
  );
}

function getSpoolColor(colorHex: string) {
  return colorHex.startsWith("#") ? colorHex : `#${colorHex}`;
}

function isCloudinaryImage(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
}

function SectionHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">{eyebrow}</p>
      <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-900">{title}</h2>
      <p className="mt-1 text-sm leading-5 text-slate-500">{description}</p>
    </div>
  );
}

function NumberField({
  id,
  label,
  unit,
  value,
  onChange,
  min = "0",
  step = "1",
  icon,
}: {
  id: string;
  label: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  step?: string;
  icon: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-medium text-slate-700">
        {label}
      </label>
      <div className="flex h-12 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 shadow-sm transition focus-within:border-slate-400 focus-within:ring-4 focus-within:ring-slate-100">
        <span className="text-slate-400">{icon}</span>
        <input
          id={id}
          type="number"
          min={min}
          step={step}
          inputMode="decimal"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-full min-w-0 flex-1 bg-transparent text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400"
        />
        <span className="text-xs font-medium text-slate-400">{unit}</span>
      </div>
    </div>
  );
}

function PricingCalculator({
  spools,
  selectedSpoolId,
  inventoryState,
  inventoryMessage,
  weight,
  purgeGrams,
  extraCost,
  hours,
  minutes,
  materialCost,
  electricityCost,
  machineWearCost,
  finalPrice,
  onSpoolChange,
  onWeightChange,
  onPurgeGramsChange,
  onExtraCostChange,
  onHoursChange,
  onMinutesChange,
}: {
  spools: Spool[];
  selectedSpoolId: number;
  inventoryState: InventoryState;
  inventoryMessage: string;
  weight: string;
  purgeGrams: string;
  extraCost: string;
  hours: string;
  minutes: string;
  materialCost: number;
  electricityCost: number;
  machineWearCost: number;
  finalPrice: number;
  onSpoolChange: (id: number) => void;
  onWeightChange: (value: string) => void;
  onPurgeGramsChange: (value: string) => void;
  onExtraCostChange: (value: string) => void;
  onHoursChange: (value: string) => void;
  onMinutesChange: (value: string) => void;
}) {
  const selectedSpool = spools.find((spool) => spool.id === selectedSpoolId);

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <SectionHeading
          eyebrow="Bambuddy materials"
          title="Print price calculator"
          description="Choose a filament and enter the print requirements."
        />
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-50 text-violet-600">
          <Sparkles size={18} />
        </div>
      </div>

      <div className="mt-4">
        <label htmlFor="filament-spool" className="mb-2 block text-sm font-medium text-slate-700">
          Filament material
        </label>
        {inventoryState === "loading" ? (
          <select
            id="filament-spool"
            disabled
            className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-400"
          >
            <option>Loading Bambuddy materials...</option>
          </select>
        ) : spools.length > 0 ? (
          <div className="relative">
            <select
              id="filament-spool"
              value={selectedSpoolId}
              onChange={(event) => onSpoolChange(Number(event.target.value))}
              className="h-12 w-full appearance-none rounded-xl border border-slate-200 bg-white py-2 pl-10 pr-20 text-sm font-medium text-slate-800 shadow-sm outline-none transition focus:border-slate-400 focus:ring-4 focus:ring-slate-100"
            >
              {spools.map((spool) => (
                <option key={spool.id} value={spool.id}>
                  {spool.name} · {formatMMK(spool.priceMMK / spool.weightGrams, 2)} / g
                  {spool.remainingGrams !== undefined ? ` · ${Math.round(spool.remainingGrams)}g left` : ""}
                </option>
              ))}
            </select>
            <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center">
              <span
                aria-hidden="true"
                className="size-3.5 rounded-full border border-slate-300"
                style={{
                  backgroundColor: getSpoolColor(selectedSpool?.colorHex ?? "CBD5E1"),
                }}
              />
            </span>
            <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-xs text-slate-400">
              {formatMMK(
                selectedSpool
                  ? selectedSpool.priceMMK / selectedSpool.weightGrams
                  : 0,
                2,
              )}
              /g
            </span>
          </div>
        ) : (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
            No filament materials are available. Check the Bambuddy API response.
          </p>
        )}
        <p
          role={inventoryState === "fallback" ? "status" : undefined}
          className={`mt-2 text-xs ${inventoryState === "fallback" ? "text-amber-700" : "text-slate-400"}`}
        >
          {inventoryState === "loading" ? "Loading Bambuddy materials..." : inventoryMessage}
        </p>
        {selectedSpool?.isLowStock ? (
          <p role="status" className="mt-1 text-xs font-medium text-amber-700">
            Low spool stock: {Math.round(selectedSpool.remainingGrams ?? 0)}g remaining.
          </p>
        ) : null}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <NumberField
          id="filament-weight"
          label="Weight"
          unit="grams"
          value={weight}
          onChange={onWeightChange}
          step="0.1"
          icon={<Boxes size={17} />}
        />
        <NumberField
          id="purge-weight"
          label="Purge / Flush"
          unit="grams"
          value={purgeGrams}
          onChange={onPurgeGramsChange}
          step="0.1"
          icon={<Boxes size={17} />}
        />
        <NumberField
          id="extra-parts-cost"
          label="Extra Parts / Packaging"
          unit="MMK"
          value={extraCost}
          onChange={onExtraCostChange}
          step="1"
          icon={<Wallet size={17} />}
        />
        <NumberField
          id="print-hours"
          label="Print time (hours)"
          unit="hours"
          value={hours}
          onChange={onHoursChange}
          icon={<Clock3 size={17} />}
        />
        <NumberField
          id="print-minutes"
          label="Print time (minutes)"
          unit="minutes"
          value={minutes}
          onChange={onMinutesChange}
          min="0"
          step="1"
          icon={<Clock3 size={17} />}
        />
      </div>

      <details className="mt-4 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3.5">
        <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-slate-500">Cost breakdown</summary>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Material cost</dt>
            <dd className="font-medium text-slate-800">{formatMMK(materialCost, 2)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Extra parts / packaging</dt>
            <dd className="font-medium text-slate-800">{formatMMK(Number(extraCost) || 0, 2)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Electricity</dt>
            <dd className="font-medium text-slate-800">{formatMMK(electricityCost, 2)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Machine wear</dt>
            <dd className="font-medium text-slate-800">{formatMMK(machineWearCost, 2)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-slate-500">Setup fee</dt>
            <dd className="font-medium text-slate-800">{formatMMK(SETUP_FEE)}</dd>
          </div>
          <div className="border-t border-slate-200 pt-2.5 text-xs text-slate-400">
            Includes 10% failure buffer and 2Ã— markup
          </div>
        </dl>
      </details>

      <div className="mt-4 flex items-end justify-between gap-4 rounded-xl bg-slate-950 p-4 text-white">
        <div>
          <p className="text-xs font-medium text-slate-400">Final Estimated Price (MMK)</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{formatMMK(finalPrice)}</p>
        </div>
        <div className="mb-1 grid size-9 place-items-center rounded-lg bg-white/10 text-emerald-300">
          <Wallet size={17} />
        </div>
      </div>

    </section>
  );
}

function NewOrderForm({
  price,
  disabled,
  onAddCustomPrint,
}: {
  price: number;
  disabled: boolean;
  onAddCustomPrint: (fileName: string) => void;
}) {
  const [fileName, setFileName] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onAddCustomPrint(fileName.trim());
    setFileName("");
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <SectionHeading
          eyebrow="Custom print"
          title="Add a quoted print"
          description="Add the current calculator quote to this order."
        />
        <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
          <Plus size={19} />
        </div>
      </div>

      <form
        className="mt-4 space-y-3"
        onSubmit={handleSubmit}
      >
        <div>
          <label htmlFor="custom-print-name" className="mb-2 block text-sm font-medium text-slate-700">
            Print or model name
          </label>
          <div className="flex h-12 items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 shadow-sm transition focus-within:border-slate-400 focus-within:ring-4 focus-within:ring-slate-100">
            <FileBox size={17} className="shrink-0 text-slate-400" />
            <input
              id="custom-print-name"
              type="text"
              required
              value={fileName}
              onChange={(event) => setFileName(event.target.value)}
              placeholder="e.g. custom-part.stl"
              className="h-full min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
            />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
          <span className="text-sm text-slate-500">Order estimate</span>
          <span className="text-sm font-semibold text-slate-900">{formatMMK(price)}</span>
        </div>
        <button
          type="submit"
          disabled={disabled}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus size={17} />
          {disabled ? "Loading inventory..." : "Add custom print to cart"}
        </button>
      </form>
    </section>
  );
}

function OrderCard({
  order,
  onAdvanceStatus,
  onSaveStatus,
  onArchive,
  onCollectBalance,
  onSetQuotationStatus,
  onEdit,
  onDelete,
  onVerifyPayment,
  onRejectPayment,
  onOpenSlip,
}: {
  order: Order;
  onAdvanceStatus: (orderId: string) => Promise<void>;
  onSaveStatus: (orderId: string, status: OrderRawStatus) => Promise<boolean>;
  onArchive: (orderId: string) => void;
  onCollectBalance: (orderId: string) => void;
  onSetQuotationStatus: (orderId: string, status: QuotationStatus) => Promise<void>;
  onEdit: (order: Order) => void;
  onDelete: (order: Order) => Promise<void>;
  onVerifyPayment: (order: Order) => Promise<void>;
  onRejectPayment: (order: Order) => Promise<void>;
  onOpenSlip: (order: Order) => Promise<void>;
}) {
  const rawStyle = rawStatusMeta[order.rawStatus];
  const isOnline = order.paymentMethod === "bank_transfer";
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [statusDraft, setStatusDraft] = useState({
    orderId: order.id,
    baseStatus: order.rawStatus,
    status: order.rawStatus,
  });
  const [savingStatus, setSavingStatus] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const draftStatus =
    statusDraft.orderId === order.id && statusDraft.baseStatus === order.rawStatus
      ? statusDraft.status
      : order.rawStatus;
  const needsPrinting = order.items.some((item) => item.needs3DPrinting);
  const advanceLabel = isOnline
    ? order.rawStatus === "pending" || order.rawStatus === "printing"
      ? "Mark Packed"
      : order.rawStatus === "packed"
        ? "Mark Shipped"
        : order.rawStatus === "shipped"
          ? "Mark Completed"
          : null
    : order.rawStatus === "pending"
      ? needsPrinting
        ? "Start Printing"
        : "Mark Completed"
      : order.rawStatus === "printing"
        ? "Mark Completed"
        : null;

  async function runPaymentAction(action: (order: Order) => Promise<void>) {
    setPaymentBusy(true);
    setPaymentError("");
    try {
      await action(order);
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : "Payment action failed.");
    } finally {
      setPaymentBusy(false);
    }
  }

  async function copyOrderCode() {
    try {
      await navigator.clipboard.writeText(order.orderCode);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <article className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 truncate font-mono text-[11px] font-medium text-slate-400" title={order.orderNumber}>{order.orderNumber}</span>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${rawStyle.badge}`}>
          <span className={`size-1.5 rounded-full ${rawStyle.dot}`} />
          {rawStyle.label}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ring-1 ring-inset ${order.documentType === "quotation" ? "bg-indigo-50 text-indigo-700 ring-indigo-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200"}`}>
          {order.documentType === "quotation" ? "Quotation" : "Receipt"}
        </span>
        {order.documentType === "quotation" && getQuotationStatusMeta(order.quotationStatus) ? (
          <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ring-1 ring-inset ${getQuotationStatusMeta(order.quotationStatus)!.className}`}>
            {getQuotationStatusMeta(order.quotationStatus)!.label}
          </span>
        ) : null}
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ring-1 ring-inset ${getPaymentStatusMeta(order.paymentStatus, order.paidAmount, order.price).className}`}>
          {getPaymentStatusMeta(order.paymentStatus, order.paidAmount, order.price).label}
        </span>
        <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[10px] font-semibold text-sky-700 ring-1 ring-inset ring-sky-200">
          {getOrderSourceLabel(order.source)}
        </span>
        {order.customerHandle ? (
          <span className="text-[11px] text-slate-500">{order.customerHandle}</span>
        ) : null}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-violet-50 px-3 py-2">
        <span className="font-mono text-sm font-bold tracking-wide text-violet-900">{order.orderCode}</span>
        <button
          type="button"
          onClick={() => void copyOrderCode()}
          aria-label={`Copy ${order.orderCode} for the slicer filename`}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-violet-700 hover:bg-violet-100"
        >
          <Copy size={12} />
          {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : "Copy"}
        </button>
      </div>
      <div className="mt-4">
        <h3 className="truncate text-sm font-semibold text-slate-900">{order.customer}</h3>
        {order.items.length > 0 ? (
          <ul className="mt-2 space-y-1">
            {order.items.slice(0, 1).map((item, index) => (
              <li key={`${order.id}-${item.name}-${index}`} className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5">
                <span className="min-w-0 truncate text-xs text-slate-700">
                  {item.name}{item.quantity > 1 ? ` × ${item.quantity}` : ""}
                </span>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold ${item.needs3DPrinting ? "bg-violet-100 text-violet-700" : "bg-white text-slate-500 ring-1 ring-inset ring-slate-200"}`}>
                  {item.needs3DPrinting ? "3D print" : "Ready"}
                </span>
              </li>
            ))}
            {order.items.length > 1 ? (
              <li className="px-2.5 text-[10px] font-semibold text-slate-500">
                +{order.items.length - 1} more items
              </li>
            ) : null}
          </ul>
        ) : (
          <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-slate-500">
            <FileBox size={13} className="shrink-0 text-slate-400" />
            <span className="truncate">{order.fileName}</span>
          </p>
        )}
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
        <span className="text-xs text-slate-400">Total</span>
        <span className="text-sm font-semibold text-slate-900">{formatMMK(order.price)}</span>
      </div>
      {isOnline ? (
        order.paymentStatus === "pending" || order.paymentStatus === "rejected" ? (
          <div className={`mt-2 rounded-lg border p-2.5 ${order.paymentStatus === "rejected" ? "border-rose-200 bg-rose-50" : "border-amber-200 bg-amber-50"}`}>
            <p className={`text-[11px] font-semibold ${order.paymentStatus === "rejected" ? "text-rose-800" : "text-amber-900"}`}>
              {order.paymentStatus === "rejected" ? "Payment rejected" : "Payment awaiting verification"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {order.paymentSlipUrl ? (
                <button
                  type="button"
                  disabled={paymentBusy}
                  onClick={() => void runPaymentAction(onOpenSlip)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 disabled:opacity-50"
                >
                  View slip
                </button>
              ) : null}
              {order.paymentStatus === "pending" ? (
                <>
                  <button
                    type="button"
                    disabled={paymentBusy}
                    onClick={() => void runPaymentAction(onVerifyPayment)}
                    className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {paymentBusy ? "Working..." : "Verify payment"}
                  </button>
                  <button
                    type="button"
                    disabled={paymentBusy}
                    onClick={() => void runPaymentAction(onRejectPayment)}
                    className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </>
              ) : null}
            </div>
            {paymentError ? <p role="alert" className="mt-1.5 text-[10px] font-medium text-rose-700">{paymentError}</p> : null}
          </div>
        ) : (
          <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
            Fully paid
          </p>
        )
      ) : order.balanceDue > 0 ? (
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
            Balance: {formatMMK(order.balanceDue)}
          </span>
          <button
            type="button"
            onClick={() => onCollectBalance(order.id)}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
          >
            Record Payment
          </button>
        </div>
      ) : (
        <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
          Fully paid
        </p>
      )}
      {advanceLabel ? (
        <button
          type="button"
          onClick={() => void onAdvanceStatus(order.id)}
          className="mt-3 w-full rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-700"
        >
          {advanceLabel}
        </button>
      ) : null}
      {!isOnline && (order.documentType === "quotation" || order.status === "Completed") ? (
        <button
          type="button"
          onClick={() => onArchive(order.id)}
          className="mt-2 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Archive / Remove
        </button>
      ) : null}
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((current) => !current)}
        className="mt-3 flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
      >
        <span>{expanded ? "Hide details" : "Show details"}</span>
        <span aria-hidden="true">{expanded ? "−" : "+"}</span>
      </button>
      {expanded ? (
        <>
          {isOnline && (order.customerPhone || order.customerAddress) ? (
            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              {order.customerPhone ? <p>Phone: {order.customerPhone}</p> : null}
              {order.customerAddress ? <p className="mt-1 whitespace-pre-wrap">Address: {order.customerAddress}</p> : null}
            </div>
          ) : null}
          {order.customerHandle ? (
            <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              Handle: {order.customerHandle}
            </p>
          ) : null}
          <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
            <div className="flex items-center justify-between gap-2">
              <span>Paid</span>
              <span className="font-semibold text-slate-800">{formatMMK(order.paidAmount)}</span>
            </div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span>Balance</span>
              <span className={`font-semibold ${order.balanceDue > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                {formatMMK(order.balanceDue)}
              </span>
            </div>
            {order.documentType === "quotation" && order.quotationDeposit > 0 && order.paidAmount === 0 ? (
              <div className="mt-1 flex items-center justify-between gap-2 border-t border-slate-200 pt-1">
                <span>Deposit requested</span>
                <span className="font-semibold text-amber-700">{formatMMK(order.quotationDeposit)}</span>
              </div>
            ) : null}
          </div>
          {order.payments.length > 0 ? (
            <details className="mt-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <summary className="cursor-pointer text-[11px] font-semibold text-slate-700">
                Payment history ({order.payments.length})
              </summary>
              <div className="mt-2 space-y-1.5">
                {order.payments.slice(0, 4).map((payment) => (
                  <div key={payment.id} className="flex items-start justify-between gap-2 text-[10px] text-slate-500">
                    <span className="min-w-0">
                      <span className="font-medium text-slate-700">{payment.payment_type}</span>
                      <span className="block truncate">{formatYangonDateTime(payment.recorded_at)}</span>
                      {payment.note ? <span className="block truncate text-slate-400">{payment.note}</span> : null}
                    </span>
                    <span className="whitespace-nowrap font-semibold text-slate-700">{formatMMK(payment.amount)}</span>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
          {order.items.some((item) => item.needs3DPrinting) ? (
            <p className="mt-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-[10px] leading-4 text-violet-700">
              Slicer filename: {order.orderCode}_part.3mf
            </p>
          ) : null}
          {order.actualCost > 0 ? (
            <div className="mt-2 space-y-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
              <p className="flex justify-between gap-2 text-slate-500">
                <span>Actual cost</span>
                <span>{formatMMK(order.actualCost)}</span>
              </p>
              <p className="flex justify-between gap-2 font-semibold text-slate-700">
                <span>Net profit</span>
                <span>{formatMMK(order.netProfit)}</span>
              </p>
            </div>
          ) : null}
          {order.documentType === "quotation" ? (
            <label className="mt-2 block text-[11px] font-semibold text-slate-700">
              Quotation status
              <select
                value={order.quotationStatus ?? "quoted"}
                onChange={(event) => void onSetQuotationStatus(order.id, event.target.value as QuotationStatus)}
                className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700"
              >
                <option value="draft">Draft</option>
                <option value="quoted">Quoted</option>
                <option value="confirmed">Confirmed</option>
                <option value="converted">Converted</option>
                <option value="cancelled">Cancelled</option>
                <option value="expired">Expired</option>
              </select>
            </label>
          ) : null}
          <div className="mt-2 flex gap-2">
            <a
              href={`/api/admin/pos-voucher?orderId=${order.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <FileBox size={12} /> Voucher
            </a>
            <button
              type="button"
              onClick={() => onEdit(order)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Pencil size={12} /> Edit
            </button>
            <button
              type="button"
              onClick={() => void onDelete(order)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-200 px-2.5 py-2 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
            >
              <Trash2 size={12} /> Delete
            </button>
          </div>
      <div className="mt-2 flex min-w-0 gap-2">
        <select
          aria-label={`${isOnline ? "Shipping" : "Print"} status for ${order.orderCode}`}
          value={draftStatus}
          onChange={(event) => setStatusDraft({
            orderId: order.id,
            baseStatus: order.rawStatus,
            status: event.target.value as OrderRawStatus,
          })}
          className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700"
        >
          <option value="pending">{isOnline ? "New" : "Queued"}</option>
          <option value="printing">Printing</option>
          {isOnline ? <option value="packed">Packed</option> : null}
          {isOnline ? <option value="shipped">Shipped</option> : null}
          <option value="completed">Completed</option>
        </select>
        <button
          type="button"
          disabled={savingStatus || draftStatus === order.rawStatus}
          onClick={async () => {
            setSavingStatus(true);
            try {
              const saved = await onSaveStatus(order.id, draftStatus);
              if (saved) {
                setStatusDraft({
                  orderId: order.id,
                  baseStatus: draftStatus,
                  status: draftStatus,
                });
              }
            } finally {
              setSavingStatus(false);
            }
          }}
          className="min-w-16 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {savingStatus ? "Saving..." : "Save"}
        </button>
      </div>
        </>
      ) : null}
    </article>
  );
}

function OrderBoard({
  orders,
  onAdvanceStatus,
  onSaveStatus,
  onArchive,
  onCollectBalance,
  onSetQuotationStatus,
  onEdit,
  onDelete,
  onVerifyPayment,
  onRejectPayment,
  onOpenSlip,
  loading,
  eyebrow = "Live workflow",
  title = "Order board",
  description = "Keep track of every print, from queue to pickup.",
}: {
  orders: Order[];
  onAdvanceStatus: (orderId: string) => Promise<void>;
  onSaveStatus: (orderId: string, status: OrderRawStatus) => Promise<boolean>;
  onArchive: (orderId: string) => void;
  onCollectBalance: (orderId: string) => void;
  onSetQuotationStatus: (orderId: string, status: QuotationStatus) => Promise<void>;
  onEdit: (order: Order) => void;
  onDelete: (order: Order) => Promise<void>;
  onVerifyPayment: (order: Order) => Promise<void>;
  onRejectPayment: (order: Order) => Promise<void>;
  onOpenSlip: (order: Order) => Promise<void>;
  loading: boolean;
  eyebrow?: string;
  title?: string;
  description?: string;
}) {
  const columns: { title: OrderStatus; icon: React.ReactNode }[] = [
    { title: "Queued", icon: <ArrowDownRight size={15} /> },
    { title: "Processing", icon: <Printer size={15} /> },
    { title: "Completed", icon: <Check size={15} /> },
  ];
  type OrderFilter =
    | "all"
    | "attention"
    | "online"
    | "pos"
    | "custom"
    | "ready"
    | "quotations"
    | "completed";
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("all");

  const filteredOrders = orders.filter((order) => {
    if (orderFilter === "attention") {
      return (
        order.status !== "Completed" &&
        (
          order.paymentStatus === "pending" ||
          order.paymentStatus === "rejected" ||
          order.balanceDue > 0 ||
          order.documentType === "quotation"
        )
      );
    }
    if (orderFilter === "online") return order.paymentMethod === "bank_transfer";
    if (orderFilter === "pos") return order.paymentMethod === "pos";
    if (orderFilter === "custom") return order.items.some((item) => item.needs3DPrinting);
    if (orderFilter === "ready") return order.items.length > 0 && order.items.every((item) => !item.needs3DPrinting);
    if (orderFilter === "quotations") return order.documentType === "quotation";
    if (orderFilter === "completed") return order.status === "Completed";
    return true;
  });

  const filterOptions: { id: OrderFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: orders.length },
    { id: "attention", label: "Needs attention", count: orders.filter((order) =>
      order.status !== "Completed" &&
      (
        order.paymentStatus === "pending" ||
        order.paymentStatus === "rejected" ||
        order.balanceDue > 0 ||
        order.documentType === "quotation"
      ),
    ).length },
    { id: "online", label: "Online", count: orders.filter((order) => order.paymentMethod === "bank_transfer").length },
    { id: "pos", label: "POS", count: orders.filter((order) => order.paymentMethod === "pos").length },
    { id: "custom", label: "Custom prints", count: orders.filter((order) => order.items.some((item) => item.needs3DPrinting)).length },
    { id: "ready", label: "Ready-made", count: orders.filter((order) => order.items.length > 0 && order.items.every((item) => !item.needs3DPrinting)).length },
    { id: "quotations", label: "Quotations", count: orders.filter((order) => order.documentType === "quotation").length },
    { id: "completed", label: "Completed", count: orders.filter((order) => order.status === "Completed").length },
  ];

  return (
    <section className="mt-5 print:hidden">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <SectionHeading
          eyebrow={eyebrow}
          title={title}
          description={description}
        />
        <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm">
          <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
          {filteredOrders.filter((order) => order.status !== "Completed").length} active in view
          <ArrowUpRight size={13} className="text-slate-400" />
        </span>
      </div>

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter orders">
        {filterOptions.map((option) => (
          <button
            key={option.id}
            type="button"
            role="tab"
            aria-selected={orderFilter === option.id}
            onClick={() => setOrderFilter(option.id)}
            className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition ${
              orderFilter === option.id
                ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
            }`}
          >
            {option.label}
            <span className={`min-w-5 rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${orderFilter === option.id ? "bg-white/15 text-white" : "bg-slate-100 text-slate-500"}`}>
              {option.count}
            </span>
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 md:grid-cols-3">
        {columns.map(({ title, icon }) => {
          const columnOrders = filteredOrders.filter((order) => order.status === title);
          const status = statusStyles[title];

          return (
            <section
              key={title}
              aria-label={`${title} orders`}
              className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100/70"
            >
              <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200/70 bg-slate-100/95 px-3.5 py-3 backdrop-blur sm:px-4">
                <div className="flex items-center gap-2">
                  <span className={`grid size-7 place-items-center rounded-lg bg-white shadow-sm ${status.badge.split(" ")[1]}`}>
                    {icon}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
                </div>
                <span className="grid size-6 place-items-center rounded-full bg-white text-xs font-semibold text-slate-500 shadow-sm">
                  {columnOrders.length}
                </span>
              </header>
              <div className="max-h-[55vh] space-y-3 overflow-y-auto p-3.5 sm:max-h-[calc(100vh-18.5rem)] sm:p-4">
                {loading ? (
                  <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400">
                    Loading orders...
                  </p>
                ) : columnOrders.length > 0 ? (
                  columnOrders.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      onAdvanceStatus={onAdvanceStatus}
                      onSaveStatus={onSaveStatus}
                      onArchive={onArchive}
                      onCollectBalance={onCollectBalance}
                      onSetQuotationStatus={onSetQuotationStatus}
                      onEdit={onEdit}
                      onDelete={onDelete}
                      onVerifyPayment={onVerifyPayment}
                      onRejectPayment={onRejectPayment}
                      onOpenSlip={onOpenSlip}
                    />
                  ))
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400">
                    No {title.toLowerCase()} orders
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </section>
  );
}

function isProduct(value: unknown): value is Product {
  if (!value || typeof value !== "object") return false;
  const product = value as Record<string, unknown>;
  return (
    typeof product.id === "string" &&
    typeof product.name === "string" &&
    (typeof product.description === "string" || product.description === null) &&
    typeof product.price === "number" &&
    Number.isFinite(product.price) &&
    typeof product.stock === "number" &&
    Number.isInteger(product.stock) &&
    (typeof product.image_url === "string" || product.image_url === null)
  );
}

async function readApiResponse(response: Response): Promise<unknown> {
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }

  if (!response.ok) {
    const message =
      result &&
      typeof result === "object" &&
      "error" in result &&
      typeof result.error === "string"
        ? result.error
        : `The request failed with HTTP ${response.status}.`;
    throw new Error(message);
  }
  return result;
}

export function POSWorkspace() {
  const router = useRouter();
  const [spools, setSpools] = useState<Spool[]>([]);
  const [selectedSpoolId, setSelectedSpoolId] = useState<number>(MOCK_MATERIALS[0].id);
  const [inventoryState, setInventoryState] = useState<InventoryState>("loading");
  const [inventoryMessage, setInventoryMessage] = useState("Connecting to Bambuddy.");
  const [weight, setWeight] = useState("120");
  const [purgeGrams, setPurgeGrams] = useState("0");
  const [extraCostInput, setExtraCostInput] = useState("0");
  const [hours, setHours] = useState("6");
  const [minutes, setMinutes] = useState("0");
  const [activeView, setActiveView] = useState<PosView>("register");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [addTab, setAddTab] = useState<"custom" | "products" | "manual">("products");
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productSearch, setProductSearch] = useState("");
  const [productsError, setProductsError] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerHandle, setCustomerHandle] = useState("");
  const [orderSource, setOrderSource] = useState<OrderSource>("walk_in");
  const [manualItemName, setManualItemName] = useState("");
  const [manualItemPrice, setManualItemPrice] = useState("");
  const [manualItemExtraCost, setManualItemExtraCost] = useState("0");
  const [manualItemQuantity, setManualItemQuantity] = useState("1");
  const [manualItemNeedsPrinting, setManualItemNeedsPrinting] = useState(false);
  const [discountInput, setDiscountInput] = useState("0");
  const [paymentMode, setPaymentMode] = useState<"full" | "deposit" | "custom">("full");
  const [customPaidAmount, setCustomPaidAmount] = useState("");
  const [documentType, setDocumentType] = useState<"QUOTATION" | "RECEIPT">("RECEIPT");
  const [quotationStatusInput, setQuotationStatusInput] = useState<QuotationStatus>("quoted");
  const [orderError, setOrderError] = useState("");
  const [orderComplete, setOrderComplete] = useState(false);
  const [orderBusy, setOrderBusy] = useState(false);
  const [receiptDate, setReceiptDate] = useState("");
  const [createdOrder, setCreatedOrder] = useState<{ id: string; code: string; receiptToken: string } | null>(null);
  const [shareStatus, setShareStatus] = useState("");
  const [inventoryMessageText, setInventoryMessageText] = useState("");
  const [productBusy, setProductBusy] = useState(false);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState({
    name: "",
    description: "",
    price: "",
    stock: "",
    image_url: "",
  });
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productEditError, setProductEditError] = useState("");
  const [productEditForm, setProductEditForm] = useState({
    name: "",
    description: "",
    price: "",
    stock: "",
    image_url: "",
  });
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState("");
  const [newOrderNotice, setNewOrderNotice] = useState("");
  const [unlinkedPrints, setUnlinkedPrints] = useState<UnlinkedPrintRun[]>([]);
  const [printHistory, setPrintHistory] = useState<PrintRunHistoryItem[]>([]);
  const [printHistoryLoading, setPrintHistoryLoading] = useState(false);
  const [printHistoryError, setPrintHistoryError] = useState("");
  const [printHistoryQuery, setPrintHistoryQuery] = useState("");
  const [printHistoryStatus, setPrintHistoryStatus] = useState<"all" | "printing" | "completed" | "failed" | "cancelled">("all");
  const [printHistoryPeriod, setPrintHistoryPeriod] = useState<"all" | "today" | "30d">("30d");
  const [selectedPrintRunId, setSelectedPrintRunId] = useState<string | null>(null);
  const [printHistoryBusyId, setPrintHistoryBusyId] = useState<string | null>(null);
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<Record<string, boolean>>({});
  const [historyLinkTarget, setHistoryLinkTarget] = useState("");
  const [syncHealth, setSyncHealth] = useState<SyncHealth | null>(null);
  const [syncError, setSyncError] = useState("");
  const [syncBusyId, setSyncBusyId] = useState<string | null>(null);
  const [linkTargets, setLinkTargets] = useState<Record<string, string>>({});
  const [syncNow, setSyncNow] = useState(0);
  const [signOutBusy, setSignOutBusy] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [orderEditForm, setOrderEditForm] = useState({
    customerName: "",
    customerPhone: "",
    customerHandle: "",
    customerAddress: "",
    orderSource: "walk_in" as OrderSource,
    discount: "0",
    paidAmount: "0",
    actualCost: "0",
  });
  const [orderEditBusy, setOrderEditBusy] = useState(false);
  const [paymentDraft, setPaymentDraft] = useState<{
    orderId: string;
    orderCode: string;
    remaining: number;
    amount: string;
    note: string;
    recordedAt: string;
  } | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const noticeTimeout = useRef<number | null>(null);

  function toggleSidebar() {
    setSidebarCollapsed((collapsed) => {
      window.localStorage.setItem("yein-pos-sidebar-collapsed", String(!collapsed));
      return !collapsed;
    });
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const stored = window.localStorage.getItem("yein-pos-sidebar-collapsed");
      setSidebarCollapsed(stored === null ? window.innerWidth < 1280 : stored === "true");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setSidebarCollapsed((collapsed) => {
          window.localStorage.setItem("yein-pos-sidebar-collapsed", String(!collapsed));
          return !collapsed;
        });
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (cart.length === 0) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [cart.length]);

  const refreshOrderBoard = useCallback(async () => {
    if (!supabase) {
      setOrdersError("Supabase is not configured. The order board is unavailable.");
      setOrdersLoading(false);
      return;
    }

    setOrdersLoading(true);
    try {
      const { data, error } = await supabase
        .from("orders")
        .select(
          "id,order_number,order_code,customer_name,customer_phone,customer_address,customer_handle,order_source,payment_method,status,payment_status,document_type,quotation_status,quotation_deposit,subtotal,discount_amount,total,paid_amount,balance_due,extra_cost,actual_cost,net_profit,created_at,payment_slip_url,order_items(name,quantity,product_id,unit_price,needs_3d_printing),order_payments(id,amount,payment_type,note,recorded_at)",
        )
        .is("pos_archived_at", null)
        .in("status", ["pending", "printing", "packed", "shipped", "completed"])
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) {
        setOrdersError(getOrderWorkflowError(error, "Unable to load the order board."));
      } else {
        setOrders(parseOrders(data));
        setOrdersError("");
      }
    } catch (error) {
      setOrdersError(error instanceof Error ? error.message : "Unable to load the order board.");
    } finally {
      setOrdersLoading(false);
    }
  }, []);


  const refreshPrintHistory = useCallback(async () => {
    setPrintHistoryLoading(true);
    setPrintHistoryError("");
    try {
      const params = new URLSearchParams({
        q: printHistoryQuery.trim(),
        status: printHistoryStatus,
        period: printHistoryPeriod,
        limit: "80",
      });
      const response = await fetch(`/api/admin/print-runs?${params.toString()}`, { cache: "no-store" });
      const result = await readApiResponse(response);
      const payload = result as { runs?: unknown };
      const runs = Array.isArray(payload.runs) ? (payload.runs as PrintRunHistoryItem[]) : [];
      setPrintHistory(runs);
      setSelectedHistoryIds((current) =>
        Object.fromEntries(
          runs
            .filter((run) => current[run.id])
            .map((run) => [run.id, true]),
        ),
      );
      setSelectedPrintRunId((current) => (current && runs.some((run) => run.id === current) ? current : runs[0]?.id ?? null));
    } catch (error) {
      setPrintHistoryError(error instanceof Error ? error.message : "Unable to load print history.");
    } finally {
      setPrintHistoryLoading(false);
    }
  }, [printHistoryPeriod, printHistoryQuery, printHistoryStatus]);
  const refreshStudioSync = useCallback(async () => {
    if (!supabase) return;

    try {
      const [runsResult, healthResult] = await Promise.all([
        supabase
          .from("print_runs")
          .select("id, filename, status, actual_grams, filament_cost, power_wear_cost, duration_sec, created_at")
          .is("order_id", null)
          .eq("is_internal", false)
          .order("created_at", { ascending: false }),
        supabase
          .from("sync_health")
          .select("last_synced_at, printer_online, last_archive_time")
          .eq("source", "bambuddy")
          .maybeSingle(),
      ]);

      if (runsResult.error) {
        setSyncError(runsResult.error.message);
      } else {
        setUnlinkedPrints(parseUnlinkedPrintRuns(runsResult.data));
        setSyncError("");
      }
      if (healthResult.error) {
        setSyncError(healthResult.error.message);
      } else {
        setSyncHealth(healthResult.data);
      }
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Unable to load studio sync status.");
    }
    setSyncNow(Date.now());
  }, []);

  useEffect(() => {
    void Promise.resolve().then(refreshOrderBoard);
    const client = supabase;
    if (!client) return;

    const channel = client
      .channel("pos-order-board-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        void refreshOrderBoard();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "print_runs" }, () => {
        void refreshOrderBoard();
        void Promise.resolve().then(refreshStudioSync);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "sync_health" }, () => {
        void Promise.resolve().then(refreshStudioSync);
      })
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setOrdersError(error?.message || "Live POS updates are unavailable.");
        }
      });

    void Promise.resolve().then(refreshStudioSync);
    return () => {
      void client.removeChannel(channel);
    };
  }, [refreshOrderBoard, refreshStudioSync]);

  useEffect(() => {
    if (activeView !== "history") return;
    const timer = window.setTimeout(() => {
      void refreshPrintHistory();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeView, refreshPrintHistory]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const channel = client
      .channel("pos-new-store-orders")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
        const newOrder = payload.new;
        if (newOrder.payment_method !== "bank_transfer") return;

        const customerName =
          typeof newOrder.customer_name === "string" && newOrder.customer_name.trim()
            ? newOrder.customer_name.trim()
            : "a customer";
        setNewOrderNotice(`ðŸ”” New store order received from ${customerName}!`);
        playOrderNotificationChime();
        if (noticeTimeout.current !== null) window.clearTimeout(noticeTimeout.current);
        noticeTimeout.current = window.setTimeout(() => setNewOrderNotice(""), 8_000);
      })
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setOrdersError(error?.message || "Live store order notifications are unavailable.");
        }
      });

    return () => {
      if (noticeTimeout.current !== null) window.clearTimeout(noticeTimeout.current);
      void client.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function loadSpools() {
      try {
        const response = await fetch(MATERIALS_API_URL, { signal: controller.signal });
        if (!response.ok) {
          const errorBody = await response.text();
          let errorPayload: unknown;
          try {
            errorPayload = errorBody ? JSON.parse(errorBody) : null;
          } catch {
            throw new Error(
              `Bambuddy responded with HTTP ${response.status} and an invalid error response.`,
            );
          }

          const errorMessage =
            errorPayload &&
            typeof errorPayload === "object" &&
            "error" in errorPayload &&
            typeof errorPayload.error === "string" &&
            errorPayload.error.trim()
              ? errorPayload.error
              : `Bambuddy responded with HTTP ${response.status}.`;
          throw new Error(errorMessage);
        }

        const result: unknown = await response.json();
        if (!result || typeof result !== "object" || !("ok" in result)) {
          throw new Error("The Bambuddy proxy returned an unexpected response.");
        }
        if (result.ok === false) {
          throw new Error(
            "error" in result && typeof result.error === "string"
              ? result.error
              : "The Bambuddy proxy could not retrieve materials.",
          );
        }
        if (result.ok !== true || !("materials" in result)) {
          throw new Error("The Bambuddy proxy returned an unexpected response.");
        }

        const payload: unknown = result.materials;
        if (!Array.isArray(payload) || !payload.every(isMaterial)) {
          throw new Error("Bambuddy returned data in an unexpected format.");
        }
        if (payload.length === 0) {
          throw new Error("Bambuddy returned no filament materials.");
        }

        const loadedSpools = payload;
        if (controller.signal.aborted) return;

        setSpools(loadedSpools);
        setSelectedSpoolId(loadedSpools[0].id);
        setInventoryState("live");
        setInventoryMessage("Live filament materials from Bambuddy.");
      } catch (error) {
        if (controller.signal.aborted) return;

        const reason = error instanceof Error ? error.message : "Unknown request error.";
        setSpools(MOCK_MATERIALS);
        setSelectedSpoolId(MOCK_MATERIALS[0].id);
        setInventoryState("fallback");
        setInventoryMessage(`Bambuddy unavailable: ${reason} Showing mock filament data.`);
      }
    }

    void loadSpools();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let active = true;

    async function loadProducts() {
      setProductsLoading(true);
      setProductsError("");
      try {
        const response = await fetch("/api/admin/products", { cache: "no-store" });
        const result = await readApiResponse(response);
        if (
          !result ||
          typeof result !== "object" ||
          !("products" in result) ||
          !Array.isArray(result.products) ||
          !result.products.every(isProduct)
        ) {
          throw new Error("The inventory endpoint returned data in an unexpected format.");
        }
        if (active) setProducts(result.products);
      } catch (error) {
        if (active) {
          setProductsError(error instanceof Error ? error.message : "Unable to load products.");
        }
      } finally {
        if (active) setProductsLoading(false);
      }
    }

    void loadProducts();
    return () => {
      active = false;
    };
  }, []);

  const selectedSpool = spools.find((spool) => spool.id === selectedSpoolId);
  const numericWeight = Number(weight);
  const numericHours = Number(hours);
  const numericMinutes = Number(minutes);
  const parsedWeight = Number.isFinite(numericWeight) ? Math.max(0, numericWeight) : 0;
  const numericPurgeGrams = Number(purgeGrams);
  const parsedPurgeGrams = Number.isFinite(numericPurgeGrams) ? Math.max(0, numericPurgeGrams) : 0;
  const numericExtraCost = Number(extraCostInput);
  const parsedExtraCost = Number.isFinite(numericExtraCost) ? Math.max(0, numericExtraCost) : 0;
  const parsedHours = Number.isFinite(numericHours) ? Math.max(0, numericHours) : 0;
  const parsedMinutes = Number.isFinite(numericMinutes) ? Math.max(0, numericMinutes) : 0;
  const totalTimeInHours = parsedHours + parsedMinutes / 60;
  const costPerGram = selectedSpool
    ? selectedSpool.priceMMK / selectedSpool.weightGrams
    : 0;
  const materialCost = (parsedWeight + parsedPurgeGrams) * costPerGram;
  const electricityCost = totalTimeInHours * ELECTRICITY_PER_HOUR;
  const machineWearCost = totalTimeInHours * MACHINE_WEAR_PER_HOUR;
  const timeCost = electricityCost + machineWearCost;
  const baseCost = materialCost + timeCost + SETUP_FEE + parsedExtraCost;
  const trueCost = baseCost * FAIL_RATE;
  const unroundedFinalPrice = trueCost * PROFIT_MARGIN;
  const finalPrice = Math.ceil(unroundedFinalPrice / 500) * 500;

  const cartTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const requestedDiscount = Number(discountInput);
  const discount = Number.isFinite(requestedDiscount) ? Math.max(0, requestedDiscount) : 0;
  const appliedDiscount = Math.min(discount, cartTotal);
  const netTotal = cartTotal - appliedDiscount;
  const customPaidValue = customPaidAmount.trim() === "" ? 0 : Number(customPaidAmount);
  const paidAmount = paymentMode === "full"
    ? netTotal
    : paymentMode === "deposit"
      ? netTotal * 0.5
      : Number.isFinite(customPaidValue)
        ? customPaidValue
        : 0;
  const balanceDue = Math.max(0, netTotal - paidAmount);
  // On a quotation the entered amount is what the customer is asked to pay now,
  // never money already received.
  const isQuotation = documentType === "QUOTATION";
  const requestedAmountLabel = !isQuotation
    ? "Paid"
    : netTotal > 0 && paidAmount >= netTotal
      ? "Amount due now"
      : "Deposit requested";
  const remainingAmountLabel = isQuotation && paidAmount > 0 ? "Balance after deposit" : "Balance Due";
  const voucherDate = receiptDate ? getYangonDate(new Date(receiptDate)) : getYangonDate(new Date());
  const voucherNumber = createdOrder?.code
    ?? getQuotationNumber(receiptDate ? new Date(receiptDate) : new Date());
  const voucherItems: StudioVoucherItem[] = cart.map((item) => ({
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.price,
    category: item.kind === "custom" ? "Custom 3D Print" : item.kind === "product" ? "Ready-made" : "Manual",
  }));
  const voucherPaymentStatus = paidAmount >= netTotal
    ? "verified"
    : paidAmount > 0
      ? "deposit_paid"
      : "pending";
  const filteredProducts = products.filter((product) =>
    product.name.toLowerCase().includes(productSearch.trim().toLowerCase()),
  );

  function addCustomPrint(fileName: string) {
    setCart((current) => [
      ...current,
      {
        id: `custom-${Date.now()}-${current.length}`,
        name: fileName,
        price: finalPrice,
        quantity: 1,
        kind: "custom",
        extraCost: parsedExtraCost,
        purgeGrams: parsedPurgeGrams,
        needs3DPrinting: true,
      },
    ]);
    setOrderComplete(false);
    setCreatedOrder(null);
    setShareStatus("");
    setOrderError("");
  }

  function addManualItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const price = Number(manualItemPrice);
    const extraCostValue = Number(manualItemExtraCost);
    const quantity = Number(manualItemQuantity);
    if (
      !manualItemName.trim() ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isFinite(extraCostValue) ||
      extraCostValue < 0 ||
      !Number.isInteger(quantity) ||
      quantity < 1
    ) {
      setOrderError("Enter a valid item name, non-negative price and extra cost, and a whole-number quantity.");
      return;
    }

    setCart((current) => [
      ...current,
      {
        id: `manual-${Date.now()}-${current.length}`,
        name: manualItemName.trim(),
        price,
        quantity,
        kind: "manual",
        extraCost: extraCostValue,
        needs3DPrinting: manualItemNeedsPrinting,
      },
    ]);
    setManualItemName("");
    setManualItemPrice("");
    setManualItemExtraCost("0");
    setManualItemQuantity("1");
    setManualItemNeedsPrinting(false);
    setOrderComplete(false);
    setCreatedOrder(null);
    setShareStatus("");
    setOrderError("");
  }

  function addProduct(product: Product) {
    setCart((current) => {
      const existing = current.find((item) => item.productId === product.id);
      if ((existing?.quantity ?? 0) >= product.stock) return current;
      if (existing) {
        return current.map((item) =>
          item.productId === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...current,
        {
          id: `product-${product.id}`,
          productId: product.id,
          name: product.name,
          price: product.price,
          quantity: 1,
          kind: "product",
          image_url: product.image_url,
          needs3DPrinting: false,
        },
      ];
    });
    setOrderComplete(false);
    setCreatedOrder(null);
    setShareStatus("");
    setOrderError("");
  }

  function updateQuantity(line: CartLine, quantity: number) {
    setCart((current) => {
      if (quantity < 1) return current.filter((item) => item.id !== line.id);
      if (line.productId) {
        const product = products.find((item) => item.id === line.productId);
        if (!product || quantity > product.stock) return current;
      }
      return current.map((item) => (item.id === line.id ? { ...item, quantity } : item));
    });
    setOrderComplete(false);
    setCreatedOrder(null);
    setShareStatus("");
    setOrderError("");
  }

  async function handleCreateProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProductBusy(true);
    setInventoryMessageText("");
    try {
      const response = await fetch("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...productForm,
          price: Number(productForm.price),
          stock: Number(productForm.stock),
        }),
      });
      const result = await readApiResponse(response);
      const addedProduct =
        result && typeof result === "object" && "product" in result ? result.product : null;
      if (!isProduct(addedProduct)) {
        throw new Error("The inventory endpoint returned an unexpected product.");
      }
      setProducts((current) => [...current, addedProduct].sort((a, b) => a.name.localeCompare(b.name)));
      setProductForm({ name: "", description: "", price: "", stock: "", image_url: "" });
      setInventoryMessageText("Product added to inventory.");
    } catch (error) {
      setInventoryMessageText(error instanceof Error ? error.message : "Unable to add the product.");
    } finally {
      setProductBusy(false);
    }
  }

  async function changeStock(product: Product, stock: number) {
    setBusyProductId(product.id);
    setInventoryMessageText("");
    try {
      const response = await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: product.id, stock }),
      });
      const result = await readApiResponse(response);
      const updatedProduct =
        result && typeof result === "object" && "product" in result ? result.product : null;
      if (!isProduct(updatedProduct)) {
        throw new Error("The inventory endpoint returned an unexpected product.");
      }
      setProducts((current) => current.map((item) => (item.id === product.id ? updatedProduct : item)));
    } catch (error) {
      setInventoryMessageText(error instanceof Error ? error.message : "Unable to update stock.");
    } finally {
      setBusyProductId(null);
    }
  }

  function openProductEdit(product: Product) {
    setProductEditError("");
    setEditingProduct(product);
    setProductEditForm({
      name: product.name,
      description: product.description ?? "",
      price: String(product.price),
      stock: String(product.stock),
      image_url: product.image_url ?? "",
    });
  }

  async function saveProductEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingProduct) return;
    setBusyProductId(editingProduct.id);
    setInventoryMessageText("");
    try {
      const response = await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingProduct.id,
          ...productEditForm,
          price: Number(productEditForm.price),
          stock: Number(productEditForm.stock),
        }),
      });
      const result = await readApiResponse(response);
      const updatedProduct =
        result && typeof result === "object" && "product" in result ? result.product : null;
      if (!isProduct(updatedProduct)) {
        throw new Error("The inventory endpoint returned an unexpected product.");
      }
      setProducts((current) =>
        current
          .map((item) => (item.id === updatedProduct.id ? updatedProduct : item))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      setEditingProduct(null);
      setInventoryMessageText("Product updated.");
    } catch (error) {
      setProductEditError(error instanceof Error ? error.message : "Unable to update the product.");
    } finally {
      setBusyProductId(null);
    }
  }

  async function deleteProduct(product: Product) {
    if (!window.confirm(`Delete "${product.name}" from inventory?`)) return;
    setBusyProductId(product.id);
    setInventoryMessageText("");
    try {
      const response = await fetch("/api/admin/products", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: product.id }),
      });
      await readApiResponse(response);
      setProducts((current) => current.filter((item) => item.id !== product.id));
      setCart((current) => current.filter((item) => item.productId !== product.id));
      setInventoryMessageText("Product deleted.");
    } catch (error) {
      setInventoryMessageText(error instanceof Error ? error.message : "Unable to delete the product.");
    } finally {
      setBusyProductId(null);
    }
  }

  async function completeOrder() {
    if (!cart.length || !customerName.trim()) {
      setOrderError("Add at least one item and enter the customer name before completing the order.");
      return;
    }

    if (
      paymentMode === "custom" &&
      (!Number.isFinite(customPaidValue) || customPaidValue < 0 || customPaidValue > netTotal)
    ) {
      setOrderError("Custom paid amount must be between zero and the order total.");
      return;
    }

    if (
      paymentMode === "deposit" &&
      (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > netTotal)
    ) {
      setOrderError("Deposit amount is invalid. Please recheck the order total.");
      return;
    }

    if (!supabase) {
      setOrderError("Supabase is not configured. The order cannot be saved.");
      return;
    }
    setOrderBusy(true);
    setOrderError("");
    try {
      const productionCost = cart.some((item) => item.kind === "custom")
        ? (materialCost + timeCost + SETUP_FEE) * FAIL_RATE
        : 0;
      const extraCostTotal = cart.reduce(
        (total, item) => total + ((item.extraCost ?? 0) * item.quantity),
        0,
      );
      const itemsPayload = cart.map((item) => ({
        product_id: item.productId ?? null,
        name: item.name,
        quantity: item.quantity,
        unit_price: item.price,
        needs_3d_printing: item.needs3DPrinting === true,
      }));
      const baseOrderPayload = {
        p_customer_name: customerName.trim(),
        p_customer_phone: customerPhone.trim() || null,
        p_subtotal: cartTotal,
        p_discount: appliedDiscount,
        p_paid_amount: paidAmount,
        p_extra_cost: extraCostTotal,
        p_production_cost: productionCost,
        p_order_source: orderSource,
        p_customer_address: customerAddress.trim() || null,
        p_customer_handle: customerHandle.trim() || null,
        p_document_type: documentType === "QUOTATION" ? "quotation" : "receipt",
        p_items: itemsPayload,
      };
      const isMissingOrderRpc = (error: { message?: string } | null) =>
        Boolean(error && /could not find the function|schema cache|does not exist/i.test(error.message ?? ""));
      let { data, error } = await supabase.rpc("create_pos_order", {
        ...baseOrderPayload,
        p_quotation_status: documentType === "QUOTATION" ? quotationStatusInput : null,
      });
      // Fallback for environments where the quotation-lifecycle migration is not applied yet.
      // Receipts (and plain sales) only need the older signature, but quotations must not
      // fall back: the old function would store the requested deposit as money received.
      if (isMissingOrderRpc(error)) {
        if (documentType === "QUOTATION") {
          throw new Error(
            "Quotations need the latest database update (supabase/migrations/20261213011500_quotation_lifecycle_and_payment_backdate.sql). Apply it in the Supabase SQL Editor, then save this quotation again.",
          );
        }
        ({ data, error } = await supabase.rpc("create_pos_order", baseOrderPayload));
      }
      // Fallback for environments without the production-cost argument either.
      if (isMissingOrderRpc(error)) {
        const legacyPayload: Partial<typeof baseOrderPayload> = { ...baseOrderPayload };
        delete legacyPayload.p_production_cost;
        ({ data, error } = await supabase.rpc("create_pos_order", legacyPayload));
      }
      if (error) throw error;
      if (
        typeof data !== "object" ||
        data === null ||
        !("id" in data) ||
        typeof data.id !== "string" ||
        !("order_number" in data) ||
        typeof data.order_number !== "string" ||
        !("order_code" in data) ||
        typeof data.order_code !== "string"
      ) {
        throw new Error("The order was saved but Supabase returned an invalid order record.");
      }

      // Quotations reserve no inventory: the quotation-lifecycle RPC puts any
      // stock deducted by the legacy checkout path back, so only mirror a
      // deduction locally for real sales or when the newer RPC is not present.
      const quotationRestoresStock =
        documentType === "QUOTATION" && typeof data === "object" && data !== null && "quotation_deposit" in data;
      if (!quotationRestoresStock) {
        const readyMadeItems = cart
          .filter((item): item is CartLine & { productId: string } => Boolean(item.productId))
          .map((item) => ({ id: item.productId, quantity: item.quantity }));
        setProducts((current) =>
          current.map((product) => {
            const purchased = readyMadeItems
              .filter((item) => item.id === product.id)
              .reduce((total, item) => total + item.quantity, 0);
            return purchased ? { ...product, stock: product.stock - purchased } : product;
          }),
        );
      }
      setReceiptDate(new Date().toISOString());
      const receiptToken =
        "receipt_token" in data && typeof data.receipt_token === "string"
          ? data.receipt_token
          : "";
      let resolvedReceiptToken = receiptToken;
      if (!resolvedReceiptToken) {
        const { data: tokenData } = await supabase.rpc("get_pos_receipt_token", { p_order_id: data.id });
        if (typeof tokenData === "string") resolvedReceiptToken = tokenData;
      }
      setCreatedOrder({ id: data.id, code: data.order_code, receiptToken: resolvedReceiptToken });
      setShareStatus("");
      setOrderComplete(true);
      notifyGoogleSheetsSync();
      await refreshOrderBoard();
    } catch (error) {
      setOrderError(getOrderWorkflowError(error, "Unable to save this order."));
    } finally {
      setOrderBusy(false);
    }
  }

  function startNewOrder() {
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    setCustomerHandle("");
    setOrderSource("walk_in");
    setDiscountInput("0");
    setPaymentMode("full");
    setCustomPaidAmount("");
    setDocumentType("RECEIPT");
    setQuotationStatusInput("quoted");
    setOrderError("");
    setOrderComplete(false);
    setReceiptDate("");
    setCreatedOrder(null);
    setShareStatus("");
  }

  async function advanceOrderStatus(orderId: string) {
    const order = orders.find((item) => item.id === orderId);
    if (!order) return;
    const needsPrinting = order.items.some((item) => item.needs3DPrinting);
    const nextStatus: OrderRawStatus | null =
      order.paymentMethod === "bank_transfer"
        ? order.rawStatus === "pending" || order.rawStatus === "printing"
          ? "packed"
          : order.rawStatus === "packed"
            ? "shipped"
            : order.rawStatus === "shipped"
              ? "completed"
              : null
        : order.rawStatus === "pending"
          ? needsPrinting
            ? "printing"
            : "completed"
          : order.rawStatus === "printing"
            ? "completed"
            : null;
    if (!nextStatus) return;
    await setOrderStatus(orderId, nextStatus);
  }

  async function setOrderStatus(orderId: string, status: OrderRawStatus) {
    if (!supabase) {
      setOrdersError("Supabase is not configured. The order status could not be updated.");
      return false;
    }
    try {
      const { error } = await supabase.rpc("set_order_status_admin", {
        p_order_id: orderId,
        p_status: status,
      });
      if (error) {
        setOrdersError(getOrderWorkflowError(error, "Unable to update the order status."));
        return false;
      }
      await refreshOrderBoard();
      return true;
    } catch (error) {
      setOrdersError(getOrderWorkflowError(error, "Unable to update the order status."));
      return false;
    }
  }

  async function authenticateAdminRequest() {
    if (!supabase) throw new Error("Supabase is not configured.");
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();
    if (error) throw error;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    return headers;
  }

  async function verifyOnlinePayment(order: Order) {
    const productItems = order.items.flatMap((item) =>
      item.productId ? [{ id: item.productId, quantity: item.quantity }] : [],
    );
    if (productItems.length === 0) throw new Error("This online order has no stock items to verify.");
    const headers = await authenticateAdminRequest();
    const response = await fetch("/api/admin/products/complete", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({ orderId: order.id, items: productItems }),
    });
    const result = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(result.error || "Unable to verify payment and deduct stock.");
    await refreshOrderBoard();
  }

  async function rejectOnlinePayment(order: Order) {
    if (!supabase) throw new Error("Supabase is not configured.");
    const { error } = await supabase
      .from("orders")
      .update({ payment_status: "rejected" })
      .eq("id", order.id);
    if (error) throw new Error(error.message);
    await refreshOrderBoard();
  }

  async function openPaymentSlip(order: Order) {
    if (!order.paymentSlipUrl) return;
    const response = await fetch("/api/admin/payment-slips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: order.paymentSlipUrl }),
    });
    const result = (await response.json()) as { url?: string; error?: string };
    if (!response.ok || typeof result.url !== "string") {
      throw new Error(result.error || "Unable to open payment slip.");
    }
    window.open(result.url, "_blank", "noopener,noreferrer");
  }

  async function archiveOrder(orderId: string) {
    if (!supabase) {
      setOrdersError("Supabase is not configured. The order could not be archived.");
      return;
    }
    try {
      const { error } = await supabase.rpc("archive_pos_order", { p_order_id: orderId });
      if (error) {
        setOrdersError(error.message);
        return;
      }
      await refreshOrderBoard();
    } catch (error) {
      setOrdersError(error instanceof Error ? error.message : "Unable to archive the order.");
    }
  }


  async function setQuotationStatus(orderId: string, status: QuotationStatus) {
    if (!supabase) {
      setOrdersError("Supabase is not configured. Quotation status could not be updated.");
      return;
    }
    try {
      let { error } = await supabase.rpc("set_pos_order_quotation_status", {
        p_order_id: orderId,
        p_quotation_status: status,
      });
      // Backward-compatible fallback if migration not applied yet: update local fields directly.
      if (error && /set_pos_order_quotation_status|schema cache|could not find|function/i.test(error.message)) {
        const fallback = await supabase
          .from("orders")
          .update({
            document_type: "quotation",
            quotation_status: status,
          })
          .eq("id", orderId);
        error = fallback.error;
      }
      if (error) {
        setOrdersError(error.message);
        return;
      }
      notifyGoogleSheetsSync();
      await refreshOrderBoard();
    } catch (error) {
      setOrdersError(error instanceof Error ? error.message : "Unable to update quotation status.");
    }
  }
  function collectOrderBalance(orderId: string) {
    const order = orders.find((entry) => entry.id === orderId);
    if (!order) {
      setOrdersError("Order not found. Refresh the order list and retry.");
      return;
    }
    setPaymentError("");
    const suggestedAmount =
      order.documentType === "quotation" && order.paidAmount === 0 && order.quotationDeposit > 0
        ? Math.min(order.quotationDeposit, order.balanceDue)
        : order.balanceDue;
    setPaymentDraft({
      orderId,
      orderCode: order.orderCode,
      remaining: order.balanceDue,
      amount: String(suggestedAmount),
      note: order.documentType === "quotation" && order.paidAmount === 0 && order.quotationDeposit > 0
        ? "Deposit received"
        : "",
      recordedAt: toDateTimeLocalValue(new Date()),
    });
  }

  async function submitOrderPayment() {
    if (!paymentDraft || !supabase) return;
    const amount = Number(paymentDraft.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > paymentDraft.remaining) {
      setPaymentError(`Enter an amount between 1 and ${formatMMK(paymentDraft.remaining)}.`);
      return;
    }
    const recordedAt = paymentDraft.recordedAt ? new Date(paymentDraft.recordedAt) : null;
    if (recordedAt && Number.isNaN(recordedAt.getTime())) {
      setPaymentError("Enter a valid payment time.");
      return;
    }
    setPaymentBusy(true);
    setPaymentError("");
    try {
      let { error } = await supabase.rpc("record_order_payment", {
        p_order_id: paymentDraft.orderId,
        p_additional_payment: amount,
        p_note: paymentDraft.note.trim() || null,
        ...(recordedAt ? { p_recorded_at: recordedAt.toISOString() } : {}),
      });
      // Backward-compatible fallback if migration 20261213010000_record_order_payment_details.sql is not applied yet.
      if (error && /record_order_payment|schema cache|could not find|function/i.test(error.message)) {
        const fallback = await supabase.rpc("record_order_payment", {
          p_order_id: paymentDraft.orderId,
          p_additional_payment: amount,
        });
        error = fallback.error;
      }
      if (error) throw error;
      notifyGoogleSheetsSync();
      setPaymentDraft(null);
      await refreshOrderBoard();
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : "Unable to record the payment.");
    } finally {
      setPaymentBusy(false);
    }
  }

  function openOrderEdit(order: Order) {
    setEditingOrder(order);
    setOrderEditForm({
      customerName: order.customer,
      customerPhone: order.customerPhone,
      customerHandle: order.customerHandle,
      customerAddress: order.customerAddress,
      orderSource: order.source,
      discount: String(order.discountAmount),
      paidAmount: String(order.paidAmount),
      actualCost: String(order.actualCost),
    });
  }

  async function saveOrderEdit() {
    if (!editingOrder || !supabase) return;
    const discount = Number(orderEditForm.discount);
    const paidAmount = Number(orderEditForm.paidAmount);
    const actualCost = Number(orderEditForm.actualCost);
    const newTotal = editingOrder.subtotal - (Number.isFinite(discount) ? discount : -1);
    if (!orderEditForm.customerName.trim()) {
      setOrdersError("Customer name is required.");
      return;
    }
    if (!Number.isFinite(discount) || discount < 0 || discount > editingOrder.subtotal) {
      setOrdersError(`Discount must be between 0 and ${formatMMK(editingOrder.subtotal)}.`);
      return;
    }
    if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > newTotal) {
      setOrdersError(`Paid amount must be between 0 and ${formatMMK(Math.max(0, newTotal))}.`);
      return;
    }
    if (!Number.isFinite(actualCost) || actualCost < 0) {
      setOrdersError("Actual cost must be 0 or more.");
      return;
    }
    setOrderEditBusy(true);
    setOrdersError("");
    try {
      const editPayload = {
        p_order_id: editingOrder.id,
        p_customer_name: orderEditForm.customerName.trim(),
        p_customer_phone: orderEditForm.customerPhone.trim() || null,
        p_customer_address: orderEditForm.customerAddress.trim() || null,
        p_customer_handle: orderEditForm.customerHandle.trim() || null,
        p_order_source: orderEditForm.orderSource,
        p_discount: discount,
        p_paid_amount: paidAmount,
      };
      let { error } = await supabase.rpc("update_pos_order_details", {
        ...editPayload,
        p_actual_cost: actualCost,
      });
      // Fallback when the actual-cost migration is not applied yet.
      if (error && /could not find the function|schema cache|does not exist/i.test(error.message)) {
        ({ error } = await supabase.rpc("update_pos_order_details", editPayload));
      }
      if (error) throw error;
      notifyGoogleSheetsSync();
      setEditingOrder(null);
      await refreshOrderBoard();
    } catch (error) {
      setOrdersError(error instanceof Error ? error.message : "Unable to update the order.");
    } finally {
      setOrderEditBusy(false);
    }
  }

  async function deleteOrder(order: Order) {
    if (!window.confirm(
      `Delete ${order.orderCode}? Any deducted ready-made stock for this order will be restored, and linked print runs will be unlinked.`,
    )) return;
    if (!supabase) {
      setOrdersError("Supabase is not configured. The order could not be deleted.");
      return;
    }
    setOrdersLoading(true);
    setOrdersError("");
    try {
      const { error } = await supabase.rpc("delete_pos_order", { p_order_id: order.id });
      if (error) throw error;
      notifyGoogleSheetsSync();
      await Promise.all([refreshOrderBoard(), refreshStudioSync()]);
    } catch (error) {
      setOrdersError(error instanceof Error ? error.message : "Unable to delete the order.");
    }
  }

  async function togglePrintRunPnl(run: Pick<PrintRunHistoryItem, "id" | "exclude_from_pnl">, exclude: boolean) {
    setPrintHistoryBusyId(run.id);
    setPrintHistoryError("");
    try {
      const response = await fetch("/api/admin/print-runs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: run.id, exclude_from_pnl: exclude }),
      });
      await readApiResponse(response);
      setPrintHistory((current) => current.map((item) => item.id === run.id ? { ...item, exclude_from_pnl: exclude } : item));
    } catch (error) {
      setPrintHistoryError(error instanceof Error ? error.message : "Unable to update print run.");
    } finally {
      setPrintHistoryBusyId(null);
    }
  }

  async function linkHistoryPrintRun(run: PrintRunHistoryItem) {
    if (!historyLinkTarget) {
      setPrintHistoryError("Select a POS order before linking the print.");
      return;
    }
    setPrintHistoryBusyId(run.id);
    setPrintHistoryError("");
    try {
      const response = await fetch("/api/admin/print-runs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: run.id, order_id: historyLinkTarget }),
      });
      await readApiResponse(response);
      setHistoryLinkTarget("");
      await Promise.all([refreshPrintHistory(), refreshOrderBoard(), refreshStudioSync()]);
    } catch (error) {
      setPrintHistoryError(getOrderWorkflowError(error, "Unable to link print run to the order."));
    } finally {
      setPrintHistoryBusyId(null);
    }
  }

  async function bulkSetPrintRunPnl(exclude: boolean) {
    const ids = printHistory.filter((run) => selectedHistoryIds[run.id]).map((run) => run.id);
    if (ids.length === 0) return;
    setPrintHistoryError("");
    for (const id of ids) {
      setPrintHistoryBusyId(id);
      try {
        const response = await fetch("/api/admin/print-runs", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, exclude_from_pnl: exclude }),
        });
        await readApiResponse(response);
        setPrintHistory((current) => current.map((item) => item.id === id ? { ...item, exclude_from_pnl: exclude } : item));
      } catch (error) {
        setPrintHistoryError(error instanceof Error ? error.message : "Unable to update selected print runs.");
        break;
      } finally {
        setPrintHistoryBusyId(null);
      }
    }
    setSelectedHistoryIds({});
  }

  async function deletePrintRun(run: UnlinkedPrintRun) {
    if (!window.confirm(`Delete print run "${run.filename}"? This also removes its waste/cost from P&L totals.`)) return;
    if (!supabase) {
      setSyncError("Supabase is not configured. The print run could not be deleted.");
      return;
    }
    setSyncBusyId(run.id);
    setSyncError("");
    try {
      const { error } = await supabase.rpc("delete_print_run", { p_run_id: run.id });
      if (error) throw error;
      await refreshStudioSync();
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Unable to delete the print run.");
    } finally {
      setSyncBusyId(null);
    }
  }

  async function copyVoucherLink() {
    if (!createdOrder) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/receipt/${createdOrder.id}${createdOrder.receiptToken ? `?token=${encodeURIComponent(createdOrder.receiptToken)}` : ""}`);
      setShareStatus("E-Voucher link copied.");
    } catch {
      setShareStatus("Could not access the clipboard. Copy the E-Voucher link from the browser address bar.");
    }
  }

  async function copyCustomerMessage() {
    if (!createdOrder) return;
    const receiptUrl = `${window.location.origin}/receipt/${createdOrder.id}${createdOrder.receiptToken ? `?token=${encodeURIComponent(createdOrder.receiptToken)}` : ""}`;
    const isQuote = documentType === "QUOTATION";
    const paymentText = isQuote
      ? `Total: ${formatMMK(netTotal)} / Deposit requested: ${formatMMK(paidAmount)} / ${remainingAmountLabel}: ${formatMMK(balanceDue)}`
      : `Total: ${formatMMK(netTotal)} / Paid: ${formatMMK(paidAmount)} / ${balanceDue > 0 ? `Balance due: ${formatMMK(balanceDue)}` : "Fully paid"}`;
    const message = [
      `Hello ${customerName.trim() || "Customer"},`,
      isQuote
        ? `Your Yein Studio quotation ${createdOrder.code} is ready.`
        : `Your Yein Studio order ${createdOrder.code} is ready.`,
      paymentText,
      `E-Voucher: ${receiptUrl}`,
      "Thank you for supporting Yein Studio.",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(message);
      setShareStatus("Burmese customer message copied.");
    } catch {
      setShareStatus("Could not access the clipboard. Please copy the message manually.");
    }
  }

  async function updateUnlinkedRun(runId: string, values: { order_id: string } | { is_internal: true }) {
    if (!supabase) {
      setSyncError("Supabase is not configured. Print tracking could not be updated.");
      return;
    }
    setSyncBusyId(runId);
    setSyncError("");
    try {
      if ("order_id" in values) {
        const response = await fetch("/api/admin/print-runs", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: runId, order_id: values.order_id }),
        });
        await readApiResponse(response);
      } else {
        const { error } = await supabase
          .from("print_runs")
          .update({ is_internal: true, updated_at: new Date().toISOString() })
          .eq("id", runId);
        if (error) throw error;
      }
      await refreshStudioSync();
      await refreshOrderBoard();
    } catch (error) {
      setSyncError(error instanceof Error ? error.message : "Unable to update print tracking.");
    } finally {
      setSyncBusyId(null);
    }
  }

  function nowOrDate(now: number) { return now; }

  function formatSyncAge(timestamp: string, now: number) {
    const elapsedMinutes = Math.max(0, Math.floor((now - new Date(timestamp).getTime()) / 60_000));
    if (!Number.isFinite(elapsedMinutes)) return "time unknown";
    if (elapsedMinutes < 1) return "just now";
    if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
    const hoursAgo = Math.floor(elapsedMinutes / 60);
    if (hoursAgo < 24) return `${hoursAgo}h ago`;
    return `${Math.floor(hoursAgo / 24)}d ago`;
  }

  async function handleSignOut() {
    if (!supabase) {
      setSignOutError("Sign out is unavailable because Supabase is not configured.");
      return;
    }
    setSignOutBusy(true);
    setSignOutError("");
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      router.replace("/");
      router.refresh();
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : "Unable to sign out.");
    } finally {
      setSignOutBusy(false);
    }
  }

  const activeViewTitle = POS_VIEWS.find((view) => view.id === activeView)?.label ?? "New Sale";
  const activeQueueCount = orders.filter((order) => order.status !== "Completed").length;

  function switchPosView(nextView: PosView) {
    if (
      activeView === "register" &&
      nextView !== "register" &&
      cart.length > 0 &&
      !orderComplete &&
      !window.confirm("You have items in the current POS checkout. Switch views and keep this cart?")
    ) return;
    setActiveView(nextView);
  }

  return (
    <main className="min-h-screen min-w-0 overflow-x-hidden bg-[#f3f5f8] text-slate-900 print:bg-white print:p-0">
      <div className="studio-pos-content min-w-0 overflow-x-hidden">
        <div className="min-h-screen min-w-0 overflow-x-hidden lg:flex print:hidden">
          <aside className={`hidden shrink-0 flex-col border-r border-white/5 bg-slate-950 text-slate-200 transition-[width] duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:h-dvh ${sidebarCollapsed ? "lg:w-[72px]" : "lg:w-60"}`}>
            <Link href="/" className={`flex h-[72px] items-center gap-3 border-b border-white/10 ${sidebarCollapsed ? "justify-center px-3" : "px-5"}`} aria-label="Yein Store home">
              <BrandLogo className="size-10 rounded-xl" />
              <div className={sidebarCollapsed ? "hidden" : "min-w-0"}>
                <span className="block text-sm font-black tracking-wide text-white">YEIN POS</span>
                <span className="block text-[11px] text-slate-400">Admin workspace</span>
              </div>
            </Link>
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="absolute -right-3 top-[52px] z-50 grid size-7 place-items-center rounded-full border border-slate-300 bg-white text-slate-600 shadow-md transition hover:text-slate-950"
            >
              {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
            </button>
            <nav aria-label="POS views" className={`min-h-0 flex-1 space-y-1.5 overflow-y-auto py-5 ${sidebarCollapsed ? "px-2" : "px-3"}`}>
              {POS_VIEWS.map((view) => {
                const Icon = view.icon;
                const badge = view.id === "register"
                  ? cart.reduce((count, item) => count + item.quantity, 0)
                  : view.id === "orders"
                    ? activeQueueCount
                    : view.id === "inventory"
                      ? products.length
                      : 0;
                return (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => switchPosView(view.id)}
                    aria-current={activeView === view.id ? "page" : undefined}
                    title={sidebarCollapsed ? view.label : undefined}
                    className={`relative flex w-full items-center gap-3 rounded-xl py-3 text-left text-sm font-medium transition ${sidebarCollapsed ? "justify-center px-2" : "px-3"} ${
                      activeView === view.id ? "bg-white text-slate-950 shadow-sm" : "text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <span className={`grid size-8 place-items-center rounded-lg ${activeView === view.id ? "bg-slate-900 text-white" : "bg-white/5 text-slate-300"}`}>
                      <Icon size={16} />
                    </span>
                    <span className={sidebarCollapsed ? "hidden" : "flex-1"}>{view.label}</span>
                    {badge > 0 ? <span className={`${sidebarCollapsed ? "absolute right-1 top-1 min-w-4 rounded-full text-center" : "rounded-full"} px-1.5 py-0.5 text-[10px] font-bold ${activeView === view.id ? "bg-violet-100 text-violet-800" : "bg-violet-600 text-white"}`}>{badge}</span> : null}
                  </button>
                );
              })}
            </nav>
            <div className="shrink-0 space-y-2 border-t border-white/10 p-3">
              <Link href="/" title={sidebarCollapsed ? "Storefront" : undefined} className={`flex items-center gap-3 rounded-lg py-2.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white ${sidebarCollapsed ? "justify-center px-2" : "px-3"}`}>
                <Store size={16} /> {sidebarCollapsed ? null : <>Storefront <span className="ml-auto">↗</span></>}
              </Link>
              {signOutError ? <p role="alert" className="px-3 text-xs text-rose-300">{signOutError}</p> : null}
              <button type="button" title={sidebarCollapsed ? "Sign out" : undefined} onClick={() => void handleSignOut()} disabled={signOutBusy} className={`flex w-full items-center gap-3 rounded-lg py-2.5 text-left text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-50 ${sidebarCollapsed ? "justify-center px-2" : "px-3"}`}>
                <LogOut size={16} /> {sidebarCollapsed ? null : (signOutBusy ? "Signing out..." : "Sign out")}
              </button>
            </div>
          </aside>

          <div className={`flex min-w-0 flex-1 flex-col transition-[padding] duration-200 ${sidebarCollapsed ? "lg:pl-[72px]" : "lg:pl-60"}`}>
            <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 px-3 py-2 shadow-[0_1px_12px_rgba(15,23,42,0.04)] backdrop-blur sm:px-5 print:hidden">
              <div className="flex min-w-0 items-center gap-3">
                <BrandLogo className="size-9 rounded-xl lg:hidden" />
                <div className="min-w-0">
                  <p className="hidden text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400 sm:block">Yein Studio</p>
                  <span className="block truncate text-sm font-bold text-slate-900 sm:text-base">{activeViewTitle}</span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {(() => {
                  const ageMs = syncHealth ? nowOrDate(syncNow) - new Date(syncHealth.last_synced_at).getTime() : null;
                  const isStale = ageMs === null ? true : ageMs > SYNC_STALE_MS;
                  const online = Boolean(syncHealth?.printer_online) && !isStale;
                  const label = !syncHealth ? "No sync data" : isStale ? "Sync stale" : syncHealth.printer_online ? "Printer online" : "Printer offline";
                  const tone = online ? "border-emerald-200 bg-emerald-50" : isStale ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-slate-50";
                  const dot = online ? "bg-emerald-500" : isStale ? "bg-amber-500" : "bg-slate-400";
                  const title = !syncHealth
                    ? "No Bambuddy sync record yet. Start the Studio Sync sidecar."
                    : [
                        `Last sync: ${new Date(syncHealth.last_synced_at).toLocaleString()}`,
                        isStale
                          ? "Sync is stale (older than 20 minutes). New print runs may be missing."
                          : "Sync is current.",
                        ...(syncHealth.last_archive_time
                          ? [`Newest synced archive: ${new Date(syncHealth.last_archive_time).toLocaleString()}`]
                          : []),
                      ].join("\n");
                  return (
                    <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 shadow-sm ${tone}`} title={title}>
                      <span className={`size-2 rounded-full ${dot}`} />
                      <span className="text-[10px] font-semibold text-slate-700 sm:text-xs">
                        <span className="hidden sm:inline">Studio Sync: </span>
                        {label}
                        {syncHealth ? <span className="hidden md:inline"> · {formatSyncAge(syncHealth.last_synced_at, syncNow)}</span> : null}
                      </span>
                    </div>
                  );
                })()}
                <Link href="/" aria-label="Open storefront" className="grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 lg:hidden">
                  <Store size={17} />
                </Link>
                <button type="button" aria-label="Sign out" onClick={() => void handleSignOut()} disabled={signOutBusy} className="grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 lg:hidden">
                  <LogOut size={17} />
                </button>
              </div>
            </header>
            {newOrderNotice ? (
              <div role="status" aria-live="polite" className="fixed right-4 top-16 z-40 max-w-sm rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-900 shadow-lg print:hidden">
                {newOrderNotice}
              </div>
            ) : null}
            {signOutError ? (
              <p role="alert" className="fixed bottom-20 left-4 right-4 z-40 rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 shadow-lg sm:bottom-4 sm:left-auto sm:right-4 sm:max-w-sm print:hidden">
                {signOutError}
              </p>
            ) : null}

            <div className="min-w-0 flex-1 px-4 py-4 pb-24 sm:px-6 lg:px-7 lg:py-6 lg:pb-6 print:p-0">
              <div className="mx-auto min-w-0 w-full max-w-[1600px]">
        {activeView === "register" ? (
          <>
            <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_390px] print:hidden">
              <section className="min-w-0">
                <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-[11px] text-violet-900">
                  <span className="font-bold uppercase tracking-[0.12em] text-violet-700">Walk-in / multi-item order</span>
                  <span>1. Add every item</span>
                  <span>2. Choose Document: Quotation or Receipt</span>
                  <span>3. Save, then record payments &amp; link prints in Orders → Print board</span>
                </div>
                <div className="mb-4 grid grid-cols-3 gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-[0_8px_24px_rgba(15,23,42,0.04)]">
                  <button
                    type="button"
                    onClick={() => setAddTab("products")}
                    aria-pressed={addTab === "products"}
                    className={`min-h-11 rounded-xl px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${addTab === "products" ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
                  >
                    Ready-made
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddTab("custom")}
                    aria-pressed={addTab === "custom"}
                    className={`min-h-11 rounded-xl px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${addTab === "custom" ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
                  >
                    3D Print
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddTab("manual")}
                    aria-pressed={addTab === "manual"}
                    className={`min-h-11 rounded-xl px-2 py-2.5 text-xs font-semibold transition sm:text-sm ${addTab === "manual" ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`}
                  >
                    Manual
                  </button>
                </div>

                {addTab === "custom" ? (
                  <div className="space-y-4">
                    <PricingCalculator
                      spools={spools}
                      selectedSpoolId={selectedSpoolId}
                      inventoryState={inventoryState}
                      inventoryMessage={inventoryMessage}
                      weight={weight}
                      purgeGrams={purgeGrams}
                      extraCost={extraCostInput}
                      hours={hours}
                      minutes={minutes}
                      materialCost={materialCost}
                      electricityCost={electricityCost}
                      machineWearCost={machineWearCost}
                      finalPrice={finalPrice}
                      onSpoolChange={setSelectedSpoolId}
                      onWeightChange={setWeight}
                      onPurgeGramsChange={setPurgeGrams}
                      onExtraCostChange={setExtraCostInput}
                      onHoursChange={setHours}
                      onMinutesChange={setMinutes}
                    />
                    <NewOrderForm
                      price={finalPrice}
                      disabled={inventoryState === "loading" || spools.length === 0 || orderComplete}
                      onAddCustomPrint={addCustomPrint}
                    />
                  </div>
                ) : addTab === "products" ? (
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                    <div className="mb-4">
                      <SectionHeading
                        eyebrow="Ready-made catalog"
                        title="Add an in-stock item"
                        description="Search live inventory and add available items to the order."
                      />
                    </div>
                    <label className="mb-4 flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 text-slate-400">
                      <Search size={17} />
                      <input
                        value={productSearch}
                        onChange={(event) => setProductSearch(event.target.value)}
                        placeholder="Search products"
                        className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none"
                      />
                    </label>
                    {productsError ? (
                      <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{productsError}</p>
                    ) : productsLoading ? (
                      <p className="py-8 text-center text-sm text-slate-500">Loading inventory...</p>
                    ) : filteredProducts.length === 0 ? (
                      <p className="py-8 text-center text-sm text-slate-500">No matching products found.</p>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                        {filteredProducts.map((product) => {
                          const cartLine = cart.find((item) => item.productId === product.id);
                          const inCart = cartLine?.quantity ?? 0;
                          return (
                            <button
                              key={product.id}
                              type="button"
                              disabled={product.stock === 0 || inCart >= product.stock || orderComplete}
                              onClick={() => addProduct(product)}
                              className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-violet-300 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {inCart > 0 ? <span className="absolute right-2 top-2 z-10 rounded-full bg-violet-600 px-2 py-1 text-[10px] font-bold text-white">{inCart} in cart</span> : null}
                              <div className="relative aspect-[4/3] bg-slate-100">
                                {isCloudinaryImage(product.image_url) ? (
                                  <Image src={product.image_url} alt={product.name} fill sizes="(max-width: 640px) 100vw, 50vw" className="object-cover" />
                                ) : (
                                  <div className="grid h-full place-items-center text-xs text-slate-500">No image</div>
                                )}
                              </div>
                              <div className="space-y-1.5 p-3">
                                <h3 className="truncate text-sm font-semibold text-slate-900">{product.name}</h3>
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-sm font-bold tabular-nums text-slate-800">{formatMMK(product.price)}</p>
                                  <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${product.stock > 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                                    {product.stock > 0 ? `${product.stock} in stock` : "Out of stock"}
                                  </span>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                ) : (
                  <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                    <SectionHeading
                      eyebrow="Quick entry"
                      title="Add a manual item"
                      description="Enter a negotiated item or service without adding it to the catalog."
                    />
                    <form onSubmit={addManualItem} className="mt-5 space-y-4">
                      <label className="block text-sm font-medium text-slate-700">
                        Item Name
                        <input
                          required
                          maxLength={160}
                          value={manualItemName}
                          disabled={orderComplete}
                          onChange={(event) => setManualItemName(event.target.value)}
                          placeholder="e.g. LED keychain kit"
                          className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
                        />
                      </label>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="block text-sm font-medium text-slate-700">
                          Negotiated Price (MMK)
                          <input
                            required
                            type="number"
                            min="0"
                            step="1"
                            value={manualItemPrice}
                            disabled={orderComplete}
                            onChange={(event) => setManualItemPrice(event.target.value)}
                            className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
                          />
                        </label>
                        <label className="block text-sm font-medium text-slate-700">
                          Extra Cost (MMK)
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={manualItemExtraCost}
                            disabled={orderComplete}
                            onChange={(event) => setManualItemExtraCost(event.target.value)}
                            className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
                          />
                        </label>
                        <label className="block text-sm font-medium text-slate-700">
                          Quantity
                          <input
                            required
                            type="number"
                            min="1"
                            step="1"
                            value={manualItemQuantity}
                            disabled={orderComplete}
                            onChange={(event) => setManualItemQuantity(event.target.value)}
                            className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
                          />
                        </label>
                      </div>
                      <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={manualItemNeedsPrinting}
                          disabled={orderComplete}
                          onChange={(event) => setManualItemNeedsPrinting(event.target.checked)}
                          className="mt-0.5 size-4 rounded border-slate-300 accent-violet-600"
                        />
                        <span>
                          <span className="block font-semibold">Needs 3D Printing</span>
                          <span className="mt-0.5 block text-xs text-slate-500">Include this order on the production board.</span>
                        </span>
                      </label>
                      <button
                        type="submit"
                        disabled={orderComplete}
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
                      >
                        <Plus size={16} /> Add manual item to cart
                      </button>
                    </form>
                  </section>
                )}
              </section>

              <section id="pos-checkout" className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 lg:sticky lg:top-[4.5rem]">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Current ticket</p>
                    <h2 className="mt-1 text-lg font-bold tracking-tight text-slate-950">Checkout</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{cart.reduce((count, item) => count + item.quantity, 0)} items</span>
                    <button type="button" disabled={orderComplete || cart.length === 0} onClick={() => setCart([])} className="rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-slate-100 disabled:opacity-40">Clear</button>
                  </div>
                </div>

                <div className="mt-4 max-h-56 space-y-2 overflow-y-auto">
                  {cart.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-sm text-slate-500">Your order cart is empty.</p>
                  ) : cart.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-800">{item.name}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatMMK(item.price)} · {item.kind === "custom" ? "Custom print" : item.kind === "manual" ? "Manual item" : "Ready-made"}
                          {item.extraCost !== undefined && item.extraCost > 0
                            ? ` · Parts/packaging ${formatMMK(item.extraCost ?? 0)}`
                            : ""}
                          {item.kind === "custom" && (item.purgeGrams ?? 0) > 0
                            ? ` · Purge ${item.purgeGrams}g`
                            : ""}
                          {item.kind === "manual" && item.needs3DPrinting ? " · Needs 3D printing" : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button type="button" aria-label={`Decrease ${item.name} quantity`} disabled={orderComplete} onClick={() => updateQuantity(item, item.quantity - 1)} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-700 disabled:opacity-50"><Minus size={14} /></button>
                        <span className="w-5 text-center text-sm font-semibold">{item.quantity}</span>
                        <button type="button" aria-label={`Increase ${item.name} quantity`} disabled={orderComplete || (item.productId ? (products.find((p) => p.id === item.productId)?.stock ?? 0) <= item.quantity : false)} onClick={() => updateQuantity(item, item.quantity + 1)} className="grid size-8 place-items-center rounded-lg border border-slate-200 text-slate-700 disabled:opacity-50">+</button>
                      </div>
                      <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-slate-700">{formatMMK(item.price * item.quantity)}</span>
                      <button type="button" aria-label={`Remove ${item.name}`} disabled={orderComplete} onClick={() => updateQuantity(item, 0)} className="grid size-8 place-items-center rounded-lg text-rose-600 hover:bg-rose-50 disabled:opacity-50"><Trash2 size={16} /></button>
                    </div>
                  ))}
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-medium text-slate-700">
                    Customer name
                    <span className="mt-1.5 flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-3">
                      <UserRound size={16} className="text-slate-400" />
                      <input required value={customerName} disabled={orderComplete} onChange={(event) => setCustomerName(event.target.value)} className="min-w-0 flex-1 bg-transparent text-sm outline-none" placeholder="Full name" />
                    </span>
                  </label>
                  <label className="text-sm font-medium text-slate-700">
                    Customer phone
                    <input type="tel" value={customerPhone} disabled={orderComplete} onChange={(event) => setCustomerPhone(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-slate-400" placeholder="+95 9xx xxx xxx" />
                  </label>
                </div>
                <fieldset className="mt-4">
                  <legend className="text-sm font-medium text-slate-700">Order Source</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {ORDER_SOURCES.map((source) => (
                      <button
                        key={source.value}
                        type="button"
                        aria-pressed={orderSource === source.value}
                        disabled={orderComplete}
                        onClick={() => setOrderSource(source.value)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          orderSource === source.value
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        } disabled:opacity-60`}
                      >
                        {source.label}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <details className="mt-3 rounded-xl border border-slate-200 px-3 py-2.5">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-600">Handle &amp; Delivery Notes (optional)</summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-sm font-medium text-slate-700">
                    Social Handle / Account <span className="font-normal text-slate-400">(optional)</span>
                    <input
                      type="text"
                      maxLength={120}
                      value={customerHandle}
                      disabled={orderComplete}
                      onChange={(event) => setCustomerHandle(event.target.value)}
                      placeholder="@username or chat name"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
                    />
                  </label>
                  <label className="text-sm font-medium text-slate-700">
                    Delivery Address / Courier Notes <span className="font-normal text-slate-400">(optional)</span>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={customerAddress}
                      disabled={orderComplete}
                      onChange={(event) => setCustomerAddress(event.target.value)}
                      placeholder="Address, township, courier instructions"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
                    />
                  </label>
                  </div>
                </details>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Document
                    <select value={documentType} disabled={orderComplete} onChange={(event) => setDocumentType(event.target.value as "QUOTATION" | "RECEIPT")} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
                      <option value="QUOTATION">Quotation</option>
                      <option value="RECEIPT">Receipt</option>
                    </select>
                  </label>
                  {documentType === "QUOTATION" ? (
                    <label className="block text-xs font-semibold text-slate-700">
                      Quotation Status
                      <select value={quotationStatusInput} disabled={orderComplete} onChange={(event) => setQuotationStatusInput(event.target.value as QuotationStatus)} className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
                        <option value="draft">Draft</option>
                        <option value="quoted">Quoted</option>
                        <option value="confirmed">Confirmed</option>
                      </select>
                    </label>
                  ) : null}
                  <label className="block text-xs font-semibold text-slate-700">
                    Discount (MMK)
                    <input
                      type="number"
                      min="0"
                      max={cartTotal}
                      step="1"
                      inputMode="numeric"
                      value={discountInput}
                      disabled={orderComplete}
                      onChange={(event) => setDiscountInput(event.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
                    />
                  </label>
                </div>

                <fieldset className="mt-3">
                  <legend className="text-xs font-semibold text-slate-700">
                    {documentType === "QUOTATION" ? "Payment Request (Quotation)" : "Payment Mode"}
                  </legend>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {([
                      { value: "full", label: "Full" },
                      { value: "deposit", label: "50% Deposit" },
                      { value: "custom", label: "Custom" },
                    ] as const).map((mode) => (
                      <button
                        key={mode.value}
                        type="button"
                        aria-pressed={paymentMode === mode.value}
                        disabled={orderComplete}
                        onClick={() => setPaymentMode(mode.value)}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                          paymentMode === mode.value
                            ? "border-slate-900 bg-slate-900 text-white"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        } disabled:opacity-60`}
                      >
                        {mode.label}
                      </button>
                    ))}
                  </div>
                  {documentType === "QUOTATION" ? (
                    <p className="mt-1.5 text-[11px] leading-4 text-slate-500">
                      This is the amount requested on the quotation. Money actually received is added later with Record Payment.
                    </p>
                  ) : null}
                </fieldset>
                {paymentMode === "custom" ? (
                  <label className="mt-2 block text-xs font-semibold text-slate-700">
                    {documentType === "QUOTATION" ? "Requested amount (MMK)" : "Paid Amount (MMK)"}
                    <input
                      type="number"
                      min="0"
                      max={netTotal}
                      step="1"
                      inputMode="numeric"
                      value={customPaidAmount}
                      disabled={orderComplete}
                      onChange={(event) => setCustomPaidAmount(event.target.value)}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-slate-400 disabled:bg-slate-50"
                    />
                  </label>
                ) : null}

                <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-sm">
                  <div className="flex items-center justify-between text-slate-500">
                    <span>Subtotal</span>
                    <span>{formatMMK(cartTotal)}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500">
                    <span>Discount</span>
                    <span>-{formatMMK(appliedDiscount)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 font-semibold text-slate-950">
                    <span>Net total</span>
                    <span className="text-lg">{formatMMK(netTotal)}</span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>{requestedAmountLabel}</span>
                    <span>{formatMMK(paidAmount)}</span>
                  </div>
                  <div className="flex items-center justify-between font-semibold text-amber-800">
                    <span>{remainingAmountLabel}</span>
                    <span>{formatMMK(balanceDue)}</span>
                  </div>
                </div>
                {orderError ? <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{orderError}</p> : null}
                {orderComplete && createdOrder ? (
                  <section className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4" aria-live="polite">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-emerald-900">{documentType === "QUOTATION" ? "Quotation saved successfully" : "Order saved successfully"}</p>
                        <p className="mt-1 text-xs text-emerald-800">
                          {createdOrder.code} - {getOrderSourceLabel(orderSource)} - Total {formatMMK(netTotal)}
                        </p>
                      </div>
                      <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-semibold text-emerald-800">
                        {documentType === "QUOTATION"
                          ? (balanceDue > 0 && paidAmount > 0
                            ? `Deposit requested ${formatMMK(paidAmount)} - Balance ${formatMMK(balanceDue)}`
                            : `Amount due ${formatMMK(netTotal)}`)
                          : `Paid ${formatMMK(paidAmount)} - Due ${formatMMK(balanceDue)}`}
                      </span>
                    </div>
                    <p className="mt-3 rounded-lg bg-white/70 px-3 py-2 text-[11px] leading-4 text-emerald-900">
                      {documentType === "QUOTATION"
                        ? "Next: share or print this quotation. Record the deposit or full payment from Orders → Print board → Record Payment. Unpaid quotations stay out of Finance until they are confirmed."
                        : cart.some((item) => item.needs3DPrinting)
                          ? `Next: name each slicer file ${createdOrder.code}_<item>.3mf so Bambuddy links the prints automatically. Costs then flow into Print History and Finance.`
                          : "Next: this sale is already counted in Finance under Sales by Channel."}
                    </p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => void copyVoucherLink()}
                        className="rounded-lg border border-emerald-200 bg-white px-3 py-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                      >
                        Copy E-Voucher Link
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyCustomerMessage()}
                        className="rounded-lg border border-emerald-200 bg-white px-3 py-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                      >
                        Copy Burmese Chat Message
                      </button>
                      <a
                        href={`/receipt/${createdOrder.id}${createdOrder.receiptToken ? `?token=${encodeURIComponent(createdOrder.receiptToken)}` : ""}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-lg border border-emerald-200 bg-white px-3 py-2.5 text-center text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                      >
                        Open E-Voucher
                      </a>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="rounded-lg bg-emerald-700 px-3 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        {documentType === "QUOTATION" ? "Print Quotation" : "Print Receipt"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          switchPosView("orders");
                        }}
                        className="rounded-lg border border-emerald-200 bg-white px-3 py-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 sm:col-span-2"
                      >
                        Open Orders board
                      </button>
                    </div>
                    {shareStatus ? <p role="status" className="mt-2 text-xs text-emerald-800">{shareStatus}</p> : null}
                  </section>
                ) : null}
                <div className="mt-4 grid shrink-0 gap-2">
                  <button type="button" onClick={completeOrder} disabled={orderBusy || orderComplete || cart.length === 0} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:bg-slate-300">
                    <Printer size={17} />{orderBusy ? "Saving receipt..." : orderComplete ? (documentType === "QUOTATION" ? "Quotation ready" : "Order saved") : (documentType === "QUOTATION" ? "Create Quotation" : "Complete Order")}
                  </button>
                  {orderComplete ? <button type="button" onClick={startNewOrder} className="h-11 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50">Start a new order</button> : null}
                </div>
              </section>
            </div>
            {cart.length > 0 ? (
              <button
                type="button"
                onClick={() => document.getElementById("pos-checkout")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-3 right-3 z-30 flex min-h-14 items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950 px-4 text-left text-white shadow-[0_12px_32px_rgba(15,23,42,0.28)] lg:hidden"
              >
                <span>
                  <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">Current cart</span>
                  <span className="mt-0.5 block text-sm font-bold">{cart.reduce((count, item) => count + item.quantity, 0)} items</span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-sm font-bold tabular-nums">{formatMMK(netTotal)}</span>
                  <span className="grid size-9 place-items-center rounded-xl bg-violet-500">
                    <ArrowUpRight size={17} />
                  </span>
                </span>
              </button>
            ) : null}
          </>
        ) : activeView === "orders" ? (
          <div className="space-y-6 print:hidden">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <SectionHeading
                eyebrow="Order hub"
                title="Orders"
                description="Every order from every channel lives on one board. Payment verification and shipping status stay on each card as options."
              />
              <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-semibold">
                <span className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-700">{orders.length} total orders</span>
                <span className="rounded-full bg-amber-50 px-3 py-1.5 text-amber-800">{activeQueueCount} active</span>
                <span className="rounded-full bg-sky-50 px-3 py-1.5 text-sky-700">
                  {orders.filter((order) => order.paymentMethod === "bank_transfer").length} online
                </span>
                <span className="rounded-full bg-rose-50 px-3 py-1.5 text-rose-700">
                  {orders.filter((order) => order.paymentStatus === "pending" || order.paymentStatus === "rejected").length} payment pending
                </span>
              </div>
            </section>

            {ordersError ? (
              <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
                Orders board: {ordersError}
              </p>
            ) : null}
            <OrderBoard
              orders={orders}
              onAdvanceStatus={advanceOrderStatus}
              onSaveStatus={setOrderStatus}
              onArchive={archiveOrder}
              onCollectBalance={collectOrderBalance}
              onSetQuotationStatus={setQuotationStatus}
              onEdit={openOrderEdit}
              onDelete={deleteOrder}
              onVerifyPayment={verifyOnlinePayment}
              onRejectPayment={rejectOnlinePayment}
              onOpenSlip={openPaymentSlip}
              loading={ordersLoading}
              eyebrow="Live workflow"
              title="All orders"
              description="Walk-in, print, quotation and online store orders — payment and shipping stay optional per card."
            />

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <SectionHeading
                  eyebrow="Production attention"
                  title="Print jobs needing a match"
                  description="Unlinked Bambuddy runs can stay here until matched to an order or marked internal."
                />
                <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-600">
                  {unlinkedPrints.length} unlinked
                </span>
              </div>
              {syncError ? <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{syncError}</p> : null}
              {unlinkedPrints.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-500">
                  No unlinked print runs.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {unlinkedPrints.map((run) => (
                    <article key={run.id} className="grid gap-3 rounded-xl border border-slate-200 p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{run.filename}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {run.status} · {run.actual_grams}g · {run.duration_sec}s · cost {formatMMK(run.filament_cost + run.power_wear_cost)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <select
                          aria-label={`Order to link ${run.filename}`}
                          value={linkTargets[run.id] ?? ""}
                          onChange={(event) => setLinkTargets((current) => ({ ...current, [run.id]: event.target.value }))}
                          className="h-10 min-w-48 rounded-lg border border-slate-200 bg-white px-3 text-xs"
                        >
                          <option value="">Select POS order</option>
                          {orders
                            .filter((order) => order.items.some((item) => item.needs3DPrinting))
                            .map((order) => (
                              <option key={order.id} value={order.id}>{order.orderCode} · {order.customer}</option>
                            ))}
                        </select>
                        <button
                          type="button"
                          disabled={syncBusyId === run.id || !linkTargets[run.id]}
                          onClick={() => void updateUnlinkedRun(run.id, { order_id: linkTargets[run.id] })}
                          className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                        >
                          Link to order
                        </button>
                        <button
                          type="button"
                          disabled={syncBusyId === run.id}
                          onClick={() => void updateUnlinkedRun(run.id, { is_internal: true })}
                          className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
                        >
                          Mark internal
                        </button>
                        <button
                          type="button"
                          disabled={syncBusyId === run.id}
                          onClick={() => void deletePrintRun(run)}
                          className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : activeView === "inventory" ? (
          <>
          <section className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 print:hidden">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <SectionHeading eyebrow="Spoolman · live cache" title="Filament stock" description="Read-only spool balance and estimated material cost from the latest sync." />
              <span className="text-xs font-medium text-slate-500">{spools.length} materials</span>
            </div>
            {inventoryState === "fallback" ? (
              <p role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-xs font-medium text-amber-800">
                Live spool balances are unavailable. Showing fallback pricing defaults only; verify inventory in Spoolman before quoting.
              </p>
            ) : null}
            {spools.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-sm text-slate-500">
                No filament stock is available yet. Check the Bambuddy / Spoolman sync.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {spools.map((spool) => {
                  const remaining = spool.remainingGrams;
                  const hasBalance = typeof remaining === "number";
                  const lowStock = spool.isLowStock ?? (
                    remaining !== undefined && remaining / Math.max(spool.weightGrams, 1) < 0.2
                  );
                  return (
                    <article key={spool.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3">
                      <span className="size-10 shrink-0 rounded-full border border-slate-200" style={{ backgroundColor: spool.colorHex }} aria-label={`${spool.name} color`} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{spool.name}</p>
                        <p className="mt-1 text-xs tabular-nums text-slate-500">{hasBalance ? `${Math.round(remaining).toLocaleString()}g remaining` : "Balance unavailable"} · {formatMMK(spool.priceMMK / Math.max(spool.weightGrams, 1), 2)}/g</p>
                      </div>
                      {lowStock ? <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800">Low stock</span> : null}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
          <section className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.2fr)] print:hidden">
            <form onSubmit={handleCreateProduct} className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <SectionHeading eyebrow="No-code catalog" title="Add new product" description="Publish a ready-made item without changing application code." />
              <label className="block text-sm font-medium text-slate-700">Item name
                <input required maxLength={120} value={productForm.name} onChange={(event) => setProductForm((form) => ({ ...form, name: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
              <label className="block text-sm font-medium text-slate-700">Description
                <textarea required rows={4} value={productForm.description} onChange={(event) => setProductForm((form) => ({ ...form, description: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-slate-200 p-3 text-sm" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm font-medium text-slate-700">Price (MMK)
                  <input required type="number" min="0" step="1" value={productForm.price} onChange={(event) => setProductForm((form) => ({ ...form, price: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" />
                </label>
                <label className="block text-sm font-medium text-slate-700">Initial stock
                  <input required type="number" min="0" step="1" value={productForm.stock} onChange={(event) => setProductForm((form) => ({ ...form, stock: event.target.value }))} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" />
                </label>
              </div>
              <label className="block text-sm font-medium text-slate-700">Cloudinary image URL
                <input required type="url" pattern="https://res\.cloudinary\.com/.+" value={productForm.image_url} onChange={(event) => setProductForm((form) => ({ ...form, image_url: event.target.value }))} placeholder="https://res.cloudinary.com/..." className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" />
              </label>
              {inventoryMessageText ? <p role="status" className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{inventoryMessageText}</p> : null}
              <button type="submit" disabled={productBusy} className="h-12 w-full rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700 disabled:opacity-50">{productBusy ? "Saving..." : "Add product"}</button>
            </form>

            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <SectionHeading eyebrow="Live stock" title="Current inventory" description="Update quantity or remove an item from the storefront." />
                <span className="text-sm text-slate-500">
                  {products.length} {products.length === 1 ? "product" : "products"}
                </span>
              </div>
              {productsError ? <p role="alert" className="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{productsError}</p> : null}
              {productsLoading ? <p className="py-8 text-center text-sm text-slate-500">Loading inventory...</p> : products.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No products in inventory yet.</p> : (
                <>
                  <div className="space-y-3 md:hidden">
                    {products.map((product) => (
                      <article key={product.id} className="rounded-xl border border-slate-200 p-4">
                        <div className="flex items-start gap-3">
                          <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
                            {isCloudinaryImage(product.image_url) ? <Image src={product.image_url} alt="" fill sizes="64px" className="object-cover" /> : null}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-900">{product.name}</p>
                                <p className="mt-1 line-clamp-2 text-xs leading-5 text-slate-500">{product.description}</p>
                              </div>
                              <span className="shrink-0 rounded-full bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 ring-1 ring-slate-200">{formatMMK(product.price)}</span>
                            </div>
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Stock</span>
                                <button type="button" aria-label={`Decrease ${product.name} stock`} disabled={product.stock === 0 || busyProductId === product.id} onClick={() => void changeStock(product, product.stock - 1)} className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-700 disabled:opacity-40">?</button>
                                <span className="w-8 text-center text-sm font-semibold tabular-nums text-slate-900">{product.stock}</span>
                                <button type="button" aria-label={`Increase ${product.name} stock`} disabled={busyProductId === product.id} onClick={() => void changeStock(product, product.stock + 1)} className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-700">+</button>
                              </div>
                              <div className="flex items-center gap-1">
                                <button type="button" disabled={busyProductId === product.id} onClick={() => openProductEdit(product)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Edit</button>
                                <button type="button" disabled={busyProductId === product.id} onClick={() => void deleteProduct(product)} className="rounded-lg px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">Delete</button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>

                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[680px] text-left text-sm">
                      <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                        <tr><th className="pb-3 pr-3">Product</th><th className="pb-3 pr-3">Description</th><th className="pb-3 pr-3">Price</th><th className="pb-3 pr-3">Stock</th><th className="pb-3">Action</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {products.map((product) => (
                          <tr key={product.id}>
                            <td className="py-3 pr-3">
                              <div className="flex items-center gap-3">
                                <div className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                                  {isCloudinaryImage(product.image_url) ? <Image src={product.image_url} alt="" fill sizes="48px" className="object-cover" /> : null}
                                </div>
                                <span className="max-w-36 font-semibold text-slate-800">{product.name}</span>
                              </div>
                            </td>
                            <td className="max-w-48 truncate py-3 pr-3 text-slate-500">{product.description}</td>
                            <td className="whitespace-nowrap py-3 pr-3 font-medium">{formatMMK(product.price)}</td>
                            <td className="py-3 pr-3">
                              <div className="flex items-center gap-2">
                                <button type="button" aria-label={`Decrease ${product.name} stock`} disabled={product.stock === 0 || busyProductId === product.id} onClick={() => void changeStock(product, product.stock - 1)} className="grid size-8 place-items-center rounded-lg border border-slate-200 disabled:opacity-40">?</button>
                                <span className="w-8 text-center font-semibold">{product.stock}</span>
                                <button type="button" aria-label={`Increase ${product.name} stock`} disabled={busyProductId === product.id} onClick={() => void changeStock(product, product.stock + 1)} className="grid size-8 place-items-center rounded-lg border border-slate-200">+</button>
                              </div>
                            </td>
                            <td className="py-3">
                              <div className="flex items-center gap-1">
                                <button type="button" disabled={busyProductId === product.id} onClick={() => openProductEdit(product)} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50">Edit</button>
                                <button type="button" disabled={busyProductId === product.id} onClick={() => void deleteProduct(product)} className="rounded-lg px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">Delete</button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
              {inventoryMessageText ? <p role="status" className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{inventoryMessageText}</p> : null}
            </section>
          </section>
          </>
        ) : activeView === "history" ? (
          <section className="space-y-5 print:hidden">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <SectionHeading
                  eyebrow="Bambuddy print runs"
                  title="Print history"
                  description="Review every synced print, inspect full details, and choose which runs count in P&L."
                />
                <button
                  type="button"
                  onClick={() => void refreshPrintHistory()}
                  className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Refresh
                </button>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_180px_auto]">
                <label className="text-xs font-semibold text-slate-700">
                  Search
                  <input
                    value={printHistoryQuery}
                    onChange={(event) => {
                      setPrintHistoryQuery(event.target.value);
                      setSelectedHistoryIds({});
                    }}
                    placeholder="Filename or archive ID"
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Status
                  <select
                    value={printHistoryStatus}
                    onChange={(event) => {
                      setPrintHistoryStatus(event.target.value as "all" | "printing" | "completed" | "failed" | "cancelled");
                      setSelectedHistoryIds({});
                    }}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="all">All statuses</option>
                    <option value="printing">Printing</option>
                    <option value="completed">Completed</option>
                    <option value="failed">Failed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Period
                  <select
                    value={printHistoryPeriod}
                    onChange={(event) => {
                      setPrintHistoryPeriod(event.target.value as "all" | "today" | "30d");
                      setSelectedHistoryIds({});
                    }}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="all">All time</option>
                    <option value="today">Today</option>
                    <option value="30d">Last 30 days</option>
                  </select>
                </label>
                <div className="flex items-end gap-2">
                  <button type="button" onClick={() => void bulkSetPrintRunPnl(false)} className="h-10 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100">
                    Include in P&amp;L
                  </button>
                  <button type="button" onClick={() => void bulkSetPrintRunPnl(true)} className="h-10 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-800 hover:bg-amber-100">
                    Exclude from P&amp;L
                  </button>
                </div>
              </div>

              {printHistoryError ? <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{printHistoryError}</p> : null}

              <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-4 py-3">
                            <input
                              type="checkbox"
                              aria-label="Select all print history rows"
                              disabled={printHistoryLoading || printHistory.length === 0}
                              checked={printHistory.length > 0 && printHistory.every((run) => selectedHistoryIds[run.id])}
                              onChange={(event) => {
                                const checked = event.target.checked;
                                setSelectedHistoryIds(
                                  checked
                                    ? Object.fromEntries(printHistory.map((run) => [run.id, true]))
                                    : {},
                                );
                              }}
                              className="size-4 rounded border-slate-300"
                            />
                          </th>
                          <th className="px-4 py-3">Print</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3 text-right">Cost</th>
                          <th className="px-4 py-3 text-right">Profit</th>
                          <th className="px-4 py-3">P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {printHistoryLoading ? (
                          <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">Loading print history...</td></tr>
                        ) : printHistory.length === 0 ? (
                          <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">No print runs found.</td></tr>
                        ) : printHistory.map((run) => {
                          const selected = selectedPrintRunId === run.id;
                          return (
                            <tr key={run.id} className={selected ? "bg-violet-50/60" : "hover:bg-slate-50"}>
                              <td className="px-4 py-3">
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${run.filename}`}
                                  checked={Boolean(selectedHistoryIds[run.id])}
                                  onChange={(event) => setSelectedHistoryIds((current) => ({ ...current, [run.id]: event.target.checked }))}
                                  className="size-4 rounded border-slate-300"
                                />
                              </td>
                              <td className="px-4 py-3">
                                <button type="button" onClick={() => setSelectedPrintRunId(run.id)} className="text-left">
                                  <p className="max-w-[280px] truncate font-semibold text-slate-900">{run.filename}</p>
                                  <p className="mt-0.5 text-xs text-slate-500">{new Date(run.created_at).toLocaleString()} · {run.actual_grams}g · {formatDuration(run.duration_sec)}</p>
                                  <p className="mt-0.5 text-xs text-slate-400">{run.order_code ? `${run.order_code}${run.order_customer ? ` · ${run.order_customer}` : ""}` : "Unlinked"}</p>
                                </button>
                              </td>
                              <td className="px-4 py-3">
                                <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${printRunStatusTone(run.status)}`}>{run.status}</span>
                              </td>
                              <td className="px-4 py-3 text-right tabular-nums text-slate-700">{formatMMK(run.total_cost)}</td>
                              <td className={`px-4 py-3 text-right tabular-nums font-semibold ${run.estimated_profit === null ? "text-slate-400" : run.estimated_profit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                                {run.estimated_profit === null ? "—" : formatMMK(run.estimated_profit)}
                              </td>
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  disabled={printHistoryBusyId === run.id}
                                  onClick={() => void togglePrintRunPnl(run, !run.exclude_from_pnl)}
                                  className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 ${run.exclude_from_pnl ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}
                                >
                                  {run.exclude_from_pnl ? "Excluded" : "Included"}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  {(() => {
                    const run = printHistory.find((item) => item.id === selectedPrintRunId) ?? printHistory[0] ?? null;
                    if (!run) return <p className="text-sm text-slate-500">Select a print run to see full details.</p>;
                    const profitValue = run.estimated_profit;
                    return (
                      <div className="space-y-4">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Selected print</p>
                          <h3 className="mt-1 break-words text-base font-semibold text-slate-950">{run.filename}</h3>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${printRunStatusTone(run.status)}`}>{run.status}</span>
                            <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${run.exclude_from_pnl ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                              {run.exclude_from_pnl ? "Excluded from P&L" : "Included in P&L"}
                            </span>
                            {run.is_internal ? <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700">Internal</span> : null}
                          </div>
                        </div>

                        <dl className="grid gap-3 text-sm sm:grid-cols-2">
                          <div><dt className="text-xs text-slate-500">Archive / Run ID</dt><dd className="font-medium text-slate-900">{run.bambuddy_archive_id} / {run.bambuddy_run_id}</dd></div>
                          <div><dt className="text-xs text-slate-500">Synced via</dt><dd className="font-medium text-slate-900">{run.synced_via}</dd></div>
                          <div><dt className="text-xs text-slate-500">Created</dt><dd className="font-medium text-slate-900">{new Date(run.created_at).toLocaleString()}</dd></div>
                          <div><dt className="text-xs text-slate-500">Updated</dt><dd className="font-medium text-slate-900">{new Date(run.updated_at).toLocaleString()}</dd></div>
                          <div><dt className="text-xs text-slate-500">Started</dt><dd className="font-medium text-slate-900">{run.started_at ? new Date(run.started_at).toLocaleString() : "—"}</dd></div>
                          <div><dt className="text-xs text-slate-500">Completed</dt><dd className="font-medium text-slate-900">{run.completed_at ? new Date(run.completed_at).toLocaleString() : "—"}</dd></div>
                          <div><dt className="text-xs text-slate-500">Duration</dt><dd className="font-medium text-slate-900">{formatDuration(run.duration_sec)} ({run.duration_sec}s)</dd></div>
                          <div><dt className="text-xs text-slate-500">Actual grams</dt><dd className="font-medium text-slate-900">{run.actual_grams} g</dd></div>
                          <div><dt className="text-xs text-slate-500">Filament cost</dt><dd className="font-medium text-slate-900">{formatMMK(run.filament_cost)}</dd></div>
                          <div><dt className="text-xs text-slate-500">Power/wear cost</dt><dd className="font-medium text-slate-900">{formatMMK(run.power_wear_cost)}</dd></div>
                          <div><dt className="text-xs text-slate-500">Total print cost</dt><dd className="font-semibold text-slate-950">{formatMMK(run.total_cost)}</dd></div>
                          <div><dt className="text-xs text-slate-500">Linked order</dt><dd className="font-medium text-slate-900">{run.order_code ? `${run.order_code}${run.order_customer ? ` · ${run.order_customer}` : ""}` : "Unlinked"}</dd></div>
                        </dl>

                        <div className="rounded-xl border border-slate-200 bg-white p-4">
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Auto profit</p>
                          {run.order_id ? (
                            <>
                              <p className={`mt-2 text-2xl font-bold ${profitValue !== null && profitValue >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                                {profitValue === null ? "—" : formatMMK(profitValue)}
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                Estimated for this run: order total ({formatMMK(run.order_total ?? 0)}) minus this run cost ({formatMMK(run.total_cost)}).
                              </p>
                              <p className="mt-1 text-xs text-slate-500">
                                Order net profit (all linked costs): {formatMMK(run.order_net_profit ?? 0)} · Order actual cost: {formatMMK(run.order_actual_cost ?? 0)}
                              </p>
                            </>
                          ) : (
                            <>
                              <p className="mt-2 text-2xl font-bold text-slate-400">No linked order</p>
                              <p className="mt-1 text-xs text-slate-500">Link this print to an order to calculate profit. Cost is tracked as {formatMMK(run.total_cost)}.</p>
                            </>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={printHistoryBusyId === run.id}
                            onClick={() => void togglePrintRunPnl(run, !run.exclude_from_pnl)}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            {run.exclude_from_pnl ? "Include in P&L" : "Exclude from P&L"}
                          </button>
                          {!run.order_id ? (
                            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:justify-end">
                              <select
                                aria-label={`Order for ${run.filename}`}
                                value={historyLinkTarget}
                                onChange={(event) => setHistoryLinkTarget(event.target.value)}
                                className="h-10 min-w-52 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700"
                              >
                                <option value="">Select POS order</option>
                                {orders.map((order) => (
                                  <option key={order.id} value={order.id}>
                                    {order.orderCode} · {order.customer}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={printHistoryBusyId === run.id || !historyLinkTarget}
                                onClick={() => void linkHistoryPrintRun(run)}
                                className="h-10 rounded-lg bg-violet-600 px-3 text-xs font-semibold text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {printHistoryBusyId === run.id ? "Linking..." : "Link to order"}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            </div>
          </section>
        ) : activeView === "pnl" ? (
          <PnlDashboard />
        ) : null}

        {editingProduct ? (
          <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4 print:hidden" role="dialog" aria-modal="true" aria-label={`Edit ${editingProduct.name}`}>
            <form onSubmit={saveProductEdit} className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">Inventory</p>
                  <h2 className="mt-1 text-lg font-bold text-slate-950">Edit product</h2>
                </div>
                <button type="button" onClick={() => setEditingProduct(null)} className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100">Close</button>
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Item name
                  <input required maxLength={120} value={productEditForm.name} onChange={(event) => setProductEditForm((form) => ({ ...form, name: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Description
                  <textarea required rows={3} value={productEditForm.description} onChange={(event) => setProductEditForm((form) => ({ ...form, description: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 p-3 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Price (MMK)
                  <input required type="number" min="0" step="1" value={productEditForm.price} onChange={(event) => setProductEditForm((form) => ({ ...form, price: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Stock
                  <input required type="number" min="0" step="1" value={productEditForm.stock} onChange={(event) => setProductEditForm((form) => ({ ...form, stock: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Cloudinary image URL
                  <input required type="url" pattern="https://res\.cloudinary\.com/.+" value={productEditForm.image_url} onChange={(event) => setProductEditForm((form) => ({ ...form, image_url: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                </label>
              </div>
              {productEditError ? <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{productEditError}</p> : null}
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setEditingProduct(null)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancel</button>
                <button type="submit" disabled={busyProductId === editingProduct.id} className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50">
                  {busyProductId === editingProduct.id ? "Saving..." : "Save changes"}
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {editingOrder ? (
          <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4 print:hidden" role="dialog" aria-modal="true" aria-label={`Edit ${editingOrder.orderCode}`}>
            <section className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">Edit order</p>
                  <h2 className="mt-1 font-mono text-lg font-bold text-slate-950">{editingOrder.orderCode}</h2>
                </div>
                <button type="button" onClick={() => setEditingOrder(null)} className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100">Close</button>
              </div>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">
                  Customer Name
                  <input value={orderEditForm.customerName} onChange={(event) => setOrderEditForm((form) => ({ ...form, customerName: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Phone
                  <input value={orderEditForm.customerPhone} onChange={(event) => setOrderEditForm((form) => ({ ...form, customerPhone: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Social Handle
                  <input value={orderEditForm.customerHandle} onChange={(event) => setOrderEditForm((form) => ({ ...form, customerHandle: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Order Source
                  <select value={orderEditForm.orderSource} onChange={(event) => setOrderEditForm((form) => ({ ...form, orderSource: event.target.value as OrderSource }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm">
                    {[...ORDER_SOURCES, { value: "website" as const, label: "Website" }].map((source) => (
                      <option key={source.value} value={source.value}>{source.label}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                  Address / Delivery Notes
                  <textarea rows={2} value={orderEditForm.customerAddress} onChange={(event) => setOrderEditForm((form) => ({ ...form, customerAddress: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 p-3 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Discount (MMK)
                  <input type="number" min="0" max={editingOrder.subtotal} step="1" value={orderEditForm.discount} onChange={(event) => setOrderEditForm((form) => ({ ...form, discount: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Paid Amount (MMK)
                  <input type="number" min="0" step="1" value={orderEditForm.paidAmount} onChange={(event) => setOrderEditForm((form) => ({ ...form, paidAmount: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Actual Cost (MMK)
                  <input type="number" min="0" step="1" value={orderEditForm.actualCost} onChange={(event) => setOrderEditForm((form) => ({ ...form, actualCost: event.target.value }))} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
                </label>
                <p className="sm:col-span-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  Payment status auto-updates: 0 = Not paid yet, partial = Half paid / deposit, full = Paid in full. If the customer pays later, enter the new total paid amount here and save. Actual cost is used by P&L/net profit.
                </p>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setEditingOrder(null)} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700">Cancel</button>
                <button type="button" disabled={orderEditBusy} onClick={() => void saveOrderEdit()} className="h-10 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50">
                  {orderEditBusy ? "Saving..." : "Save changes"}
                </button>
              </div>
            </section>
          </div>
        ) : null}

        {paymentDraft ? (
          <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4 print:hidden" role="dialog" aria-modal="true" aria-label={`Record payment for ${paymentDraft.orderCode}`}>
            <section className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Record Payment</p>
                  <h2 className="mt-1 font-mono text-lg font-bold text-slate-950">{paymentDraft.orderCode}</h2>
                  <p className="mt-1 text-xs text-slate-500">
                    Remaining balance: <span className="font-semibold text-slate-700">{formatMMK(paymentDraft.remaining)}</span>
                  </p>
                </div>
                <button type="button" onClick={() => setPaymentDraft(null)} disabled={paymentBusy} className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 disabled:opacity-50">Close</button>
              </div>
              <div className="mt-5 grid gap-3">
                <label className="text-xs font-semibold text-slate-700">
                  Amount received (MMK)
                  <input
                    type="number"
                    min="1"
                    max={paymentDraft.remaining}
                    step="1"
                    value={paymentDraft.amount}
                    disabled={paymentBusy}
                    onChange={(event) => setPaymentDraft((draft) => draft ? { ...draft, amount: event.target.value } : draft)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Paid at (local time)
                  <input
                    type="datetime-local"
                    value={paymentDraft.recordedAt}
                    disabled={paymentBusy}
                    onChange={(event) => setPaymentDraft((draft) => draft ? { ...draft, recordedAt: event.target.value } : draft)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Note / method
                  <input
                    value={paymentDraft.note}
                    maxLength={200}
                    disabled={paymentBusy}
                    placeholder="KBZ transfer / cash / Wave Money..."
                    onChange={(event) => setPaymentDraft((draft) => draft ? { ...draft, note: event.target.value } : draft)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"
                  />
                </label>
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-4 text-slate-600">
                  Backdate the time if the customer paid earlier. The record keeps the exact time and note you enter here.
                </p>
              </div>
              {paymentError ? <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{paymentError}</p> : null}
              <div className="mt-5 flex justify-end gap-2">
                <button type="button" onClick={() => setPaymentDraft(null)} disabled={paymentBusy} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">Cancel</button>
                <button type="button" disabled={paymentBusy} onClick={() => void submitOrderPayment()} className="h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
                  {paymentBusy ? "Saving..." : "Save payment"}
                </button>
              </div>
            </section>
          </div>
        ) : null}

              </div>
            </div>
            <footer className="mt-auto flex items-center justify-center gap-1.5 px-4 py-4 text-xs text-slate-400 print:hidden">
              <Printer size={13} />
              <span>Made for makers</span>
            </footer>
          </div>
          <nav aria-label="POS views" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white/98 px-0.5 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden print:hidden">
            {POS_VIEWS.map((view) => {
              const Icon = view.icon;
              const badge = view.id === "register"
                ? cart.reduce((count, item) => count + item.quantity, 0)
                : view.id === "orders"
                  ? activeQueueCount
                  : view.id === "inventory"
                    ? products.length
                    : 0;
              return (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => switchPosView(view.id)}
                  aria-current={activeView === view.id ? "page" : undefined}
                  className={`relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-semibold transition-colors ${
                    activeView === view.id ? "bg-violet-50 text-violet-800" : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                  }`}
                >
                  <Icon size={18} />
                  <span className="truncate">{view.mobileLabel}</span>
                  {badge > 0 ? <span className="absolute right-[18%] top-1 min-w-4 rounded-full bg-violet-600 px-1 text-[9px] leading-4 text-white">{badge > 9 ? "9+" : badge}</span> : null}
                </button>
              );
            })}
          </nav>
        </div>

        <section className="studio-pos-print-container hidden print:block">
          {orderComplete ? (
            <StudioVoucher
              documentType={documentType}
              documentNumber={voucherNumber}
              date={voucherDate}
              customerName={customerName}
              customerPhone={customerPhone}
              customerHandle={customerHandle}
              orderSource={getOrderSourceLabel(orderSource)}
              customerAddress={customerAddress}
              items={voucherItems}
              subtotal={cartTotal}
              discount={appliedDiscount}
              total={netTotal}
              paidAmount={documentType === "QUOTATION" ? 0 : paidAmount}
              balanceDue={documentType === "QUOTATION" ? netTotal : balanceDue}
              quotationDeposit={documentType === "QUOTATION" ? paidAmount : 0}
              paymentStatus={voucherPaymentStatus}
            />
          ) : null}
        </section>
      </div>
    </main>
  );
}
