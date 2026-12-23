import { notFound } from "next/navigation";
import { ReceiptActions } from "@/components/receipt-actions";
import { StudioVoucher, type StudioVoucherItem } from "@/components/studio-voucher";
import { createClient } from "@/lib/supabase/server";

type ReceiptItem = {
  name: string;
  quantity: number;
  unit_price: number;
  product_id: string | null;
  needs_3d_printing: boolean;
};

type ReceiptPayment = {
  id: string;
  amount: number;
  payment_type: string;
  note: string;
  recorded_at: string;
};

type ReceiptOrder = {
  id: string;
  order_number: string;
  order_code: string;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  customer_handle: string;
  payment_status: string;
  order_source: string;
  document_type?: string;
  quotation_status?: string | null;
  quotation_deposit?: number;
  payments?: ReceiptPayment[];
  status: string;
  subtotal: number;
  shipping_fee: number;
  discount_amount: number;
  paid_amount: number;
  balance_due: number;
  total: number;
  order_items: ReceiptItem[];
};

function isReceiptOrder(value: unknown): value is ReceiptOrder {
  if (typeof value !== "object" || value === null) return false;
  const order = value as Record<string, unknown>;
  return (
    typeof order.id === "string" &&
    typeof order.order_number === "string" &&
    typeof order.order_code === "string" &&
    typeof order.created_at === "string" &&
    typeof order.customer_name === "string" &&
    typeof order.customer_phone === "string" &&
    typeof order.customer_address === "string" &&
    typeof order.customer_handle === "string" &&
    typeof order.payment_status === "string" &&
    typeof order.order_source === "string" &&
    (order.document_type === undefined || typeof order.document_type === "string") &&
    (order.quotation_deposit === undefined ||
      order.quotation_deposit === null ||
      (typeof order.quotation_deposit === "number" && Number.isFinite(order.quotation_deposit))) &&
    (order.quotation_status === undefined ||
      order.quotation_status === null ||
      typeof order.quotation_status === "string") &&
    (order.payments === undefined ||
      (Array.isArray(order.payments) &&
        order.payments.every(
          (payment) =>
            typeof payment === "object" &&
            payment !== null &&
            "id" in payment &&
            typeof payment.id === "string" &&
            "amount" in payment &&
            typeof payment.amount === "number" &&
            Number.isFinite(payment.amount) &&
            "payment_type" in payment &&
            typeof payment.payment_type === "string" &&
            "note" in payment &&
            typeof payment.note === "string" &&
            "recorded_at" in payment &&
            typeof payment.recorded_at === "string",
        ))) &&
    typeof order.status === "string" &&
    typeof order.subtotal === "number" &&
    Number.isFinite(order.subtotal) &&
    typeof order.shipping_fee === "number" &&
    Number.isFinite(order.shipping_fee) &&
    typeof order.total === "number" &&
    Number.isFinite(order.total) &&
    typeof order.discount_amount === "number" &&
    Number.isFinite(order.discount_amount) &&
    typeof order.paid_amount === "number" &&
    Number.isFinite(order.paid_amount) &&
    typeof order.balance_due === "number" &&
    Number.isFinite(order.balance_due) &&
    Array.isArray(order.order_items) &&
    order.order_items.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        "name" in item &&
        typeof item.name === "string" &&
        "quantity" in item &&
        typeof item.quantity === "number" &&
        Number.isInteger(item.quantity) &&
        "unit_price" in item &&
        typeof item.unit_price === "number" &&
        Number.isFinite(item.unit_price) &&
        "product_id" in item &&
        (typeof item.product_id === "string" || item.product_id === null) &&
        "needs_3d_printing" in item &&
        typeof item.needs_3d_printing === "boolean",
    )
  );
}

function formatMMK(amount: number) {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(amount)} MMK`;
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

function getOrderSourceLabel(source: string) {
  const labels: Record<string, string> = {
    website: "Website",
    tiktok: "TikTok",
    telegram: "Telegram",
    viber: "Viber",
    messenger: "Messenger",
    walk_in: "Walk-in",
  };
  return labels[source] ?? "Website";
}

export default async function ReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { id } = await params;
  const { token } = await searchParams;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    notFound();
  }
  if (!token || token.length < 16) notFound();

  const supabase = await createClient();
  if (!supabase) {
    return (
      <main className="min-h-screen bg-[#09090b] px-4 py-12 text-white">
        <p role="alert" className="mx-auto max-w-2xl rounded-xl border border-amber-500/25 bg-amber-500/10 p-5 text-amber-300">
          The receipt service is currently unavailable. Please try again later.
        </p>
      </main>
    );
  }

  const { data, error } = await supabase.rpc("get_store_receipt", {
    p_order_id: id,
    p_receipt_token: token,
  });
  if (error) {
    console.error("Unable to load receipt:", error.message);
    return (
      <main className="min-h-screen bg-[#09090b] px-4 py-12 text-white">
        <p role="alert" className="mx-auto max-w-2xl rounded-xl border border-amber-500/25 bg-amber-500/10 p-5 text-amber-300">
          The receipt could not be loaded. Please try again later.
        </p>
      </main>
    );
  }

  if (!isReceiptOrder(data)) notFound();
  const order = data;
  const placedDate = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Yangon",
  }).format(new Date(order.created_at));
  const voucherItems: StudioVoucherItem[] = order.order_items.map((item) => ({
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.unit_price,
    category: item.needs_3d_printing
      ? "Custom 3D Print"
      : item.product_id
        ? "Ready-made"
        : "Manual",
  }));
  // Once a quotation is fully paid or converted, the same voucher link becomes
  // the customer's receipt. Rejected, expired, and cancelled quotations keep
  // their quotation label even if a payment was recorded.
  const isConvertedQuotation =
    order.document_type === "quotation" &&
    order.total > 0 &&
    order.paid_amount >= order.total &&
    order.payment_status !== "rejected" &&
    order.status !== "cancelled" &&
    order.quotation_status !== "rejected" &&
    order.quotation_status !== "expired" &&
    order.quotation_status !== "cancelled";
  const voucherDocumentType: "QUOTATION" | "RECEIPT" = isConvertedQuotation
    ? "RECEIPT"
    : order.document_type === "quotation"
      ? "QUOTATION"
      : "RECEIPT";

  return (
    <main className="min-h-screen bg-[#09090b] px-4 py-8 text-white sm:py-12 print:min-h-0 print:bg-white print:p-0">
      <div className="mx-auto max-w-4xl">
        <StudioVoucher
          documentType={voucherDocumentType}
          documentNumber={order.order_code || order.order_number}
          date={placedDate}
          customerName={order.customer_name}
          customerPhone={order.customer_phone}
          customerHandle={order.customer_handle}
          orderSource={getOrderSourceLabel(order.order_source)}
          customerAddress={order.customer_address}
          items={voucherItems}
          subtotal={order.subtotal}
          shippingFee={order.shipping_fee}
          discount={order.discount_amount}
          total={order.total}
          paidAmount={order.paid_amount}
          balanceDue={order.balance_due}
          quotationDeposit={order.quotation_deposit ?? 0}
          paymentStatus={order.payment_status}
        />
        {order.payments && order.payments.length > 0 ? (
          <section className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5 print:mt-4 print:rounded-xl print:border-slate-200 print:bg-white print:p-4 print:text-slate-900">
            <h2 className="text-sm font-semibold text-white print:text-slate-900">Payment history</h2>
            <ul className="mt-3 divide-y divide-white/10 print:divide-slate-200">
              {order.payments.map((payment) => (
                <li key={payment.id} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium text-white print:text-slate-900">
                      {payment.payment_type}
                    </span>
                    <span className="block text-xs text-zinc-400 print:text-slate-500">
                      {formatYangonDateTime(payment.recorded_at)}
                    </span>
                    {payment.note ? (
                      <span className="block truncate text-xs text-zinc-400 print:text-slate-500">
                        {payment.note}
                      </span>
                    ) : null}
                  </span>
                  <span className="whitespace-nowrap font-semibold tabular-nums text-white print:text-slate-900">
                    {formatMMK(payment.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <div className="print:hidden">
          <ReceiptActions orderNumber={order.order_number} documentType={voucherDocumentType} />
        </div>
      </div>
    </main>
  );
}
