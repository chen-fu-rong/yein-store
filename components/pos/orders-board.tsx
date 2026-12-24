"use client";

import { useState } from "react";
import {
  Archive,
  ArrowDownRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileBox,
  Pencil,
  Printer,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatMMK, formatYangonDateTime } from "@/lib/studio-pricing";
import {
  getOrderSourceLabel,
  getPaymentStatusMeta,
  getQuotationStatusMeta,
  rawStatusMeta,
  type Order,
  type OrderRawStatus,
  type OrderStatus,
  type QuotationStatus,
} from "@/components/pos/types";

type OrderBoardProps = {
  orders: Order[];
  loading: boolean;
  onAdvanceStatus: (orderId: string) => Promise<void>;
  onSaveStatus: (orderId: string, status: OrderRawStatus) => Promise<boolean>;
  onArchive: (orderId: string) => void;
  onCollectBalance: (orderId: string) => void;
  onSetQuotationStatus: (orderId: string, status: QuotationStatus) => Promise<void>;
  onEdit: (order: Order) => void;
  onDelete: (order: Order) => void;
  onVerifyPayment: (order: Order) => Promise<void>;
  onRejectPayment: (order: Order) => Promise<void>;
  onOpenSlip: (order: Order) => Promise<void>;
};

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
}: Omit<OrderBoardProps, "orders" | "loading"> & { order: Order }) {
  const rawStyle = rawStatusMeta[order.rawStatus];
  const paymentMeta = getPaymentStatusMeta(order.paymentStatus, order.paidAmount, order.price);
  const quotationMeta = getQuotationStatusMeta(order.quotationStatus);
  const isOnline = order.paymentMethod === "bank_transfer";
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const [expanded, setExpanded] = useState(false);
  const [statusDraft, setStatusDraft] = useState(order.rawStatus);
  const [savingStatus, setSavingStatus] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState("");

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

  async function runPaymentAction(action: (o: Order) => Promise<void>) {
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
      window.setTimeout(() => setCopyState("idle"), 1400);
    } catch {
      setCopyState("failed");
    }
  }

  const firstItem = order.items[0];
  const moreItems = Math.max(0, order.items.length - 1);
  const hasBalanceAction = !isOnline && order.balanceDue > 0;
  const hasOnlinePaymentAction =
    isOnline && (order.paymentStatus === "pending" || order.paymentStatus === "rejected");
  const canArchive =
    order.documentType === "quotation" ||
    order.rawStatus === "completed" ||
    order.rawStatus === "shipped";

  return (
    <article className="rounded-lg border border-line bg-surface p-3 transition hover:border-line-strong">
      {/* Row 1: Code + Status */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate font-mono text-xs font-bold text-ink">{order.orderCode}</span>
          <button
            type="button"
            onClick={() => void copyOrderCode()}
            aria-label={`Copy ${order.orderCode}`}
            className="grid size-6 shrink-0 place-items-center rounded text-ink-faint hover:bg-surface-elevated hover:text-ink"
          >
            {copyState === "copied" ? (
              <Check size={11} className="text-emerald-400" />
            ) : (
              <Copy size={11} />
            )}
          </button>
        </div>
        <Badge tone={rawStyle.tone}>
          <span className={`size-1.5 rounded-full ${rawStyle.dot}`} />
          {rawStyle.label}
        </Badge>
      </div>

      {/* Row 2: Customer + Amount */}
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <h4 className="min-w-0 truncate text-sm font-semibold text-ink">{order.customer}</h4>
        <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-brass-strong">
          {formatMMK(order.price)}
        </span>
      </div>

      {/* Row 3: Minimal metadata chips (max 3-4 clean signals) */}
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <Badge tone={order.documentType === "quotation" ? "indigo" : "neutral"}>
          {order.documentType === "quotation" ? quotationMeta?.label ?? "Quote" : "Receipt"}
        </Badge>
        <Badge tone={paymentMeta.tone}>{paymentMeta.label}</Badge>
        <span className="rounded bg-paper px-1.5 py-0.5 font-mono text-[10px] text-ink-soft">
          {getOrderSourceLabel(order.source)}
        </span>
      </div>

      {/* Row 4: Item summary */}
      <div className="mt-2 flex min-w-0 items-center gap-1.5 text-[11px] text-ink-soft">
        <FileBox size={12} className="shrink-0 text-ink-faint" />
        <span className="min-w-0 flex-1 truncate" title={order.fileName}>
          {firstItem ? `${firstItem.name}${firstItem.quantity > 1 ? ` ×${firstItem.quantity}` : ""}` : order.fileName}
          {moreItems > 0 ? ` +${moreItems}` : ""}
        </span>
        <span className="shrink-0 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-faint">
          {needsPrinting ? "3D" : "STD"}
        </span>
      </div>

      {/* Payment Verification / Balance */}
      {hasOnlinePaymentAction ? (
        <div
          className={`mt-2 flex flex-wrap items-center gap-1.5 rounded-md border p-2 ${
            order.paymentStatus === "rejected"
              ? "border-rose-500/35 bg-rose-500/10"
              : "border-amber-500/35 bg-amber-500/10"
          }`}
        >
          <span className="text-[10px] font-semibold text-ink">
            {order.paymentStatus === "rejected" ? "Payment rejected" : "Verify slip"}
          </span>
          <div className="ml-auto flex items-center gap-1">
            {order.paymentSlipUrl ? (
              <button
                type="button"
                disabled={paymentBusy}
                onClick={() => void runPaymentAction(onOpenSlip)}
                className="rounded border border-line-strong bg-surface px-2 py-1 font-mono text-[10px] font-semibold text-ink"
              >
                Slip
              </button>
            ) : null}
            {order.paymentStatus === "pending" ? (
              <>
                <button
                  type="button"
                  disabled={paymentBusy}
                  onClick={() => void runPaymentAction(onVerifyPayment)}
                  className="rounded bg-emerald-600 px-2 py-1 font-mono text-[10px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  Verify
                </button>
                <button
                  type="button"
                  disabled={paymentBusy}
                  onClick={() => void runPaymentAction(onRejectPayment)}
                  className="rounded border border-rose-500/35 bg-rose-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-rose-300"
                >
                  Reject
                </button>
              </>
            ) : null}
          </div>
          {paymentError ? <p role="alert" className="w-full text-[10px] text-rose-300">{paymentError}</p> : null}
        </div>
      ) : hasBalanceAction ? (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1.5">
          <span className="font-mono text-[10px] font-semibold text-amber-200">
            Due: {formatMMK(order.balanceDue)}
          </span>
          <button
            type="button"
            onClick={() => onCollectBalance(order.id)}
            className="rounded bg-emerald-600 px-2 py-1 font-mono text-[10px] font-semibold text-white hover:bg-emerald-500"
          >
            Record Payment
          </button>
        </div>
      ) : null}

      {/* Actions Row */}
      <div className="mt-2.5 flex items-center gap-1.5">
        {advanceLabel ? (
          <button
            type="button"
            onClick={() => void onAdvanceStatus(order.id)}
            className="inline-flex h-8 flex-1 items-center justify-center rounded-md bg-brass px-2 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-night hover:bg-brass-bright"
          >
            {advanceLabel}
          </button>
        ) : null}
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className={`inline-flex h-8 items-center justify-center gap-1 rounded-md border border-line-strong bg-paper px-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-soft hover:border-brass/50 hover:text-ink ${
            advanceLabel ? "" : "flex-1"
          }`}
        >
          <span>{expanded ? "Hide" : "Details"}</span>
          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>

      {/* Expanded Details */}
      {expanded ? (
        <div className="mt-3 space-y-2.5 border-t border-line pt-3 text-[11px]">
          <div className="rounded-md border border-line bg-paper p-2.5 text-ink-soft">
            <div className="flex justify-between gap-2">
              <span>Ref</span>
              <span className="truncate font-mono text-ink">{order.orderNumber}</span>
            </div>
            {order.customerPhone ? (
              <div className="mt-1 flex justify-between gap-2">
                <span>Phone</span>
                <span className="font-mono text-ink">{order.customerPhone}</span>
              </div>
            ) : null}
            {order.customerHandle ? (
              <div className="mt-1 flex justify-between gap-2">
                <span>Handle</span>
                <span className="truncate font-mono text-ink">{order.customerHandle}</span>
              </div>
            ) : null}
            {order.customerAddress ? (
              <p className="mt-1.5 border-t border-line pt-1.5 leading-4">{order.customerAddress}</p>
            ) : null}
          </div>

          <div className="rounded-md border border-line bg-paper p-2.5 font-mono">
            <div className="flex justify-between text-ink-soft">
              <span>Paid</span>
              <span className="text-ink">{formatMMK(order.paidAmount)}</span>
            </div>
            <div className="mt-1 flex justify-between text-ink-soft">
              <span>Balance</span>
              <span className={order.balanceDue > 0 ? "text-amber-300" : "text-emerald-300"}>
                {formatMMK(order.balanceDue)}
              </span>
            </div>
            {order.actualCost > 0 ? (
              <>
                <div className="mt-1 flex justify-between border-t border-line pt-1 text-ink-soft">
                  <span>Actual Cost</span>
                  <span className="text-ink">{formatMMK(order.actualCost)}</span>
                </div>
                <div className="mt-1 flex justify-between font-bold">
                  <span className="text-ink-soft">Net Profit</span>
                  <span className={order.netProfit >= 0 ? "text-emerald-300" : "text-rose-300"}>
                    {formatMMK(order.netProfit)}
                  </span>
                </div>
              </>
            ) : null}
          </div>

          {order.payments.length > 0 ? (
            <div className="rounded-md border border-line bg-paper p-2.5">
              <p className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-soft">
                Payments ({order.payments.length})
              </p>
              <div className="space-y-1.5">
                {order.payments.slice(0, 4).map((p) => (
                  <div key={p.id} className="flex justify-between gap-2 text-[10px]">
                    <span className="min-w-0 text-ink-soft">
                      <span className="font-semibold text-ink">{p.payment_type}</span> ·{" "}
                      {formatYangonDateTime(p.recorded_at)}
                    </span>
                    <span className="shrink-0 font-mono font-semibold text-ink">
                      {formatMMK(p.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {needsPrinting ? (
            <p className="rounded-md border border-brass/30 bg-brass-soft px-2.5 py-1.5 font-mono text-[10px] text-brass-strong">
              Slicer tag: {order.orderCode}_part.3mf
            </p>
          ) : null}

          {order.documentType === "quotation" ? (
            <label className="block">
              <span className="mb-1 block font-mono text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-soft">
                Quotation Status
              </span>
              <select
                value={order.quotationStatus ?? "quoted"}
                onChange={(event) => void onSetQuotationStatus(order.id, event.target.value as QuotationStatus)}
                className="h-8 w-full rounded-md border border-line-strong bg-paper px-2 text-xs text-ink"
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

          <div className="flex gap-1.5">
            <select
              aria-label={`Status for ${order.orderCode}`}
              value={statusDraft}
              onChange={(event) => setStatusDraft(event.target.value as OrderRawStatus)}
              className="h-8 min-w-0 flex-1 rounded-md border border-line-strong bg-paper px-2 text-xs text-ink"
            >
              <option value="pending">{isOnline ? "New" : "Queued"}</option>
              <option value="printing">Printing</option>
              {isOnline ? <option value="packed">Packed</option> : null}
              {isOnline ? <option value="shipped">Shipped</option> : null}
              <option value="completed">Completed</option>
            </select>
            <button
              type="button"
              disabled={savingStatus || statusDraft === order.rawStatus}
              onClick={async () => {
                setSavingStatus(true);
                try {
                  await onSaveStatus(order.id, statusDraft);
                } finally {
                  setSavingStatus(false);
                }
              }}
              className="rounded-md border border-line-strong bg-surface-elevated px-3 font-mono text-[10px] font-semibold uppercase text-ink disabled:opacity-40"
            >
              Save
            </button>
          </div>

          <div className="flex items-center gap-1.5 border-t border-line pt-2.5">
            <a
              href={`/api/admin/pos-voucher?orderId=${order.id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md border border-line-strong bg-paper font-mono text-[10px] font-semibold text-ink hover:border-brass/50"
            >
              <FileBox size={11} /> Voucher
            </a>
            <button
              type="button"
              onClick={() => onEdit(order)}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-md border border-line-strong bg-paper font-mono text-[10px] font-semibold text-ink hover:border-brass/50"
            >
              <Pencil size={11} /> Edit
            </button>
            {canArchive ? (
              <button
                type="button"
                onClick={() => onArchive(order.id)}
                title={`Archive ${order.orderCode}`}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-md border border-line-strong bg-paper px-2.5 font-mono text-[10px] font-semibold text-ink-soft hover:text-ink"
              >
                <Archive size={11} />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => onDelete(order)}
              title={`Delete ${order.orderCode}`}
              className="inline-flex h-8 items-center justify-center rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 text-rose-300 hover:bg-rose-500/20"
            >
              <Trash2 size={11} />
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

export function OrderBoard(props: OrderBoardProps) {
  type OrderFilter = "all" | "attention" | "online" | "pos" | "custom" | "ready" | "quotations" | "completed";
  const [orderFilter, setOrderFilter] = useState<OrderFilter>("all");

  const columns: { title: OrderStatus; icon: React.ReactNode; dot: string }[] = [
    { title: "Queued", icon: <ArrowDownRight size={13} />, dot: "bg-amber-400" },
    { title: "Processing", icon: <Printer size={13} />, dot: "bg-sky-400" },
    { title: "Completed", icon: <Check size={13} />, dot: "bg-emerald-400" },
  ];

  const isAttention = (order: Order) =>
    order.status !== "Completed" &&
    (order.paymentStatus === "pending" ||
      order.paymentStatus === "rejected" ||
      order.balanceDue > 0 ||
      order.documentType === "quotation");

  const filteredOrders = props.orders.filter((order) => {
    if (orderFilter === "attention") return isAttention(order);
    if (orderFilter === "online") return order.paymentMethod === "bank_transfer";
    if (orderFilter === "pos") return order.paymentMethod === "pos";
    if (orderFilter === "custom") return order.items.some((item) => item.needs3DPrinting);
    if (orderFilter === "ready") return order.items.length > 0 && order.items.every((item) => !item.needs3DPrinting);
    if (orderFilter === "quotations") return order.documentType === "quotation";
    if (orderFilter === "completed") return order.status === "Completed";
    return true;
  });

  const filterOptions: { id: OrderFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: props.orders.length },
    { id: "attention", label: "Attention", count: props.orders.filter(isAttention).length },
    { id: "online", label: "Online", count: props.orders.filter((o) => o.paymentMethod === "bank_transfer").length },
    { id: "pos", label: "POS", count: props.orders.filter((o) => o.paymentMethod === "pos").length },
    { id: "custom", label: "3D Print", count: props.orders.filter((o) => o.items.some((i) => i.needs3DPrinting)).length },
    { id: "ready", label: "Ready", count: props.orders.filter((o) => o.items.length > 0 && o.items.every((i) => !i.needs3DPrinting)).length },
    { id: "quotations", label: "Quotes", count: props.orders.filter((o) => o.documentType === "quotation").length },
    { id: "completed", label: "Done", count: props.orders.filter((o) => o.status === "Completed").length },
  ];

  const activeColumns = columns.filter(
    (col) => filteredOrders.some((order) => order.status === col.title),
  );
  const gridColsClass =
    activeColumns.length === 1
      ? "md:grid-cols-[minmax(0,2fr)_minmax(220px,1fr)_minmax(220px,1fr)]"
      : "md:grid-cols-3";

  return (
    <section className="min-w-0 space-y-4 print:hidden">
      {/* Clean Filter Bar */}
      <div className="no-scrollbar flex w-full min-w-0 max-w-full gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="Filter orders">
        {filterOptions.map((option) => {
          const active = orderFilter === option.id;
          return (
            <button
              key={option.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setOrderFilter(option.id)}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] transition ${
                active
                  ? "border-brass bg-brass text-night"
                  : "border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink"
              }`}
            >
              <span>{option.label}</span>
              <span
                className={`rounded px-1 text-[9px] tabular-nums ${
                  active ? "bg-night/15 text-night" : "bg-paper text-ink-faint"
                }`}
              >
                {option.count}
              </span>
            </button>
          );
        })}
      </div>

      <div className={`grid items-start gap-3 ${props.loading ? "md:grid-cols-3" : gridColsClass}`}>
        {columns.map(({ title, icon, dot }) => {
          const columnOrders = filteredOrders.filter((order) => order.status === title);
          const isEmpty = !props.loading && columnOrders.length === 0;
          return (
            <section
              key={title}
              aria-label={`${title} orders`}
              className={`min-w-0 overflow-hidden rounded-xl border border-line bg-night ${
                isEmpty ? "hidden md:block" : ""
              }`}
            >
              <header className="flex items-center justify-between border-b border-line bg-surface px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span className={`size-2 rounded-full ${dot}`} />
                  <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-ink">
                    {title}
                  </h3>
                  <span className="text-ink-faint">{icon}</span>
                </div>
                <span className="rounded bg-paper px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-ink-soft">
                  {columnOrders.length}
                </span>
              </header>
              <div className="max-h-[calc(100dvh-13.5rem)] space-y-2.5 overflow-y-auto p-2.5">
                {props.loading ? (
                  <p className="rounded-lg border border-dashed border-line-strong py-6 text-center font-mono text-[11px] text-ink-faint">
                    Loading…
                  </p>
                ) : columnOrders.length > 0 ? (
                  columnOrders.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      onAdvanceStatus={props.onAdvanceStatus}
                      onSaveStatus={props.onSaveStatus}
                      onArchive={props.onArchive}
                      onCollectBalance={props.onCollectBalance}
                      onSetQuotationStatus={props.onSetQuotationStatus}
                      onEdit={props.onEdit}
                      onDelete={props.onDelete}
                      onVerifyPayment={props.onVerifyPayment}
                      onRejectPayment={props.onRejectPayment}
                      onOpenSlip={props.onOpenSlip}
                    />
                  ))
                ) : (
                  <p className="rounded-lg border border-dashed border-line py-5 text-center font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                    Empty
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
