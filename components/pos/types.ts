import { BarChart3, ClipboardList, History, Package, ShoppingCart } from "lucide-react";

export type OrderStatus = "Queued" | "Processing" | "Completed";
export type OrderRawStatus = "pending" | "printing" | "packed" | "shipped" | "completed";
export type OrderPaymentMethod = "pos" | "bank_transfer";
export type OrderSource = "tiktok" | "telegram" | "viber" | "messenger" | "walk_in" | "website";

export type OrderPayment = {
  id: string;
  amount: number;
  payment_type: string;
  note: string;
  recorded_at: string;
};

export type QuotationStatus = "draft" | "quoted" | "confirmed" | "converted" | "cancelled" | "expired";

export type OrderItem = {
  name: string;
  quantity: number;
  needs3DPrinting: boolean;
  productId: string | null;
  unitPrice: number;
};

export type Order = {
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

export type Spool = {
  id: number;
  name: string;
  weightGrams: number;
  priceMMK: number;
  colorHex: string;
  remainingGrams?: number;
  isLowStock?: boolean;
};

export type PrintRunHistoryItem = {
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

export type SyncHealth = {
  last_synced_at: string;
  printer_online: boolean;
  last_archive_time: string | null;
};

export type Product = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  stock: number;
  image_url: string | null;
};

export type CartLine = {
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

export type InventoryState = "loading" | "live" | "fallback";
export type PosView = "register" | "orders" | "inventory" | "history" | "pnl";

export const POS_VIEWS = [
  { id: "register", label: "New Sale", mobileLabel: "Sale", icon: ShoppingCart },
  { id: "orders", label: "Orders", mobileLabel: "Orders", icon: ClipboardList },
  { id: "inventory", label: "Inventory", mobileLabel: "Stock", icon: Package },
  { id: "history", label: "History", mobileLabel: "History", icon: History },
  { id: "pnl", label: "Finance", mobileLabel: "P&L", icon: BarChart3 },
] as const;

export const MATERIALS_API_URL = "/api/bambuddy/materials";
export const SYNC_STALE_MS = 20 * 60 * 1000;

export const MOCK_MATERIALS: Spool[] = [
  { id: 1, name: "Bambu PLA Black", weightGrams: 1000, priceMMK: 76000, colorHex: "#222222" },
];

export const ORDER_SOURCES: { value: OrderSource; label: string }[] = [
  { value: "tiktok", label: "TikTok" },
  { value: "telegram", label: "Telegram" },
  { value: "viber", label: "Viber" },
  { value: "messenger", label: "Messenger" },
  { value: "walk_in", label: "Walk-in" },
];

export function getOrderSourceLabel(source: OrderSource) {
  if (source === "walk_in") return "Walk-in";
  if (source === "website") return "Online";
  return source.charAt(0).toUpperCase() + source.slice(1);
}

export function getYangonDate(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Yangon",
  }).format(value);
}

export function getQuotationNumber(value: Date) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(value)
    .replaceAll("-", "");
  return `QT-${date}`;
}

export function toDateTimeLocalValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatSyncAge(timestamp: string, now: number) {
  const elapsedMinutes = Math.max(0, Math.floor((now - new Date(timestamp).getTime()) / 60_000));
  if (!Number.isFinite(elapsedMinutes)) return "unknown";
  if (elapsedMinutes < 1) return "just now";
  if (elapsedMinutes < 60) return `${elapsedMinutes}m`;
  const hoursAgo = Math.floor(elapsedMinutes / 60);
  if (hoursAgo < 24) return `${hoursAgo}h`;
  return `${Math.floor(hoursAgo / 24)}d`;
}

export const rawStatusMeta: Record<
  OrderRawStatus,
  { label: string; tone: "amber" | "sky" | "brass" | "indigo" | "emerald"; dot: string }
> = {
  pending: { label: "New", tone: "amber", dot: "bg-amber-400" },
  printing: { label: "Printing", tone: "sky", dot: "bg-sky-400" },
  packed: { label: "Packed", tone: "brass", dot: "bg-brass" },
  shipped: { label: "Shipped", tone: "indigo", dot: "bg-indigo-400" },
  completed: { label: "Completed", tone: "emerald", dot: "bg-emerald-400" },
};

export function getPaymentStatusMeta(
  status: Order["paymentStatus"],
  paidAmount: number,
  total: number,
): { label: string; tone: "rose" | "emerald" | "amber" | "neutral" } {
  if (status === "rejected") return { label: "Rejected", tone: "rose" };
  if (status === "verified" || (total > 0 && paidAmount >= total)) {
    return { label: "Paid", tone: "emerald" };
  }
  if (status === "deposit_paid" || paidAmount > 0) {
    return { label: "Deposit", tone: "amber" };
  }
  return { label: "Unpaid", tone: "neutral" };
}

export function getQuotationStatusMeta(
  status: QuotationStatus | null,
): { label: string; tone: "neutral" | "indigo" | "amber" | "emerald" | "rose" } | null {
  switch (status) {
    case "draft": return { label: "Draft", tone: "neutral" };
    case "quoted": return { label: "Quoted", tone: "indigo" };
    case "confirmed": return { label: "Confirmed", tone: "amber" };
    case "converted": return { label: "Converted", tone: "emerald" };
    case "cancelled": return { label: "Cancelled", tone: "rose" };
    case "expired": return { label: "Expired", tone: "neutral" };
    default: return null;
  }
}

export function printRunTone(status: string): "emerald" | "sky" | "rose" | "amber" | "neutral" {
  if (status === "completed") return "emerald";
  if (status === "printing") return "sky";
  if (status === "failed") return "rose";
  if (status === "cancelled") return "amber";
  return "neutral";
}

export function getOrderWorkflowError(error: unknown, fallback: string) {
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
    return "Apply the latest POS migrations in Supabase.";
  }
  if (message.includes("INSUFFICIENT_STOCK")) {
    return "One or more products no longer have enough stock. Refresh inventory and review the cart.";
  }
  return message;
}

export function numericValue(value: unknown) {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseOrders(value: unknown): Order[] {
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
      rawStatus === "pending"
        ? "Queued"
        : rawStatus === "printing" || rawStatus === "packed"
          ? "Processing"
          : "Completed";
    const total = numericValue(order.total);
    const paidAmount = numericValue(order.paid_amount);
    const balanceDue = numericValue(order.balance_due);
    const actualCost = numericValue(order.actual_cost);
    const netProfit = numericValue(order.net_profit);
    const subtotal = numericValue(order.subtotal);
    const discountAmount = numericValue(order.discount_amount);
    const source = ORDER_SOURCES.some((option) => option.value === order.order_source)
      ? (order.order_source as OrderSource)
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
      return [
        {
          name: item.name,
          quantity,
          needs3DPrinting: "needs_3d_printing" in item && item.needs_3d_printing === true,
          productId: "product_id" in item && typeof item.product_id === "string" ? item.product_id : null,
          unitPrice: "unit_price" in item ? (numericValue(item.unit_price) ?? 0) : 0,
        },
      ];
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
      ) {
        return [];
      }
      return [
        {
          id: p.id,
          amount,
          payment_type: p.payment_type,
          note: typeof p.note === "string" ? p.note : "",
          recorded_at: p.recorded_at,
        },
      ];
    });

    return [
      {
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
            : order.document_type === "quotation"
              ? "quoted"
              : null,
        quotationDeposit: numericValue(order.quotation_deposit) ?? 0,
        paymentStatus:
          order.payment_status === "verified" ||
          order.payment_status === "deposit_paid" ||
          order.payment_status === "rejected"
            ? order.payment_status
            : "pending",
        payments,
      },
    ];
  });
}

export function isMaterial(value: unknown): value is Spool {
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

export function isProduct(value: unknown): value is Product {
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

export async function readApiResponse(response: Response): Promise<unknown> {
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
