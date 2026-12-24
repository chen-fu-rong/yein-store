import { BrandLogo } from "@/components/brand-logo";
import { STUDIO_CONTACT, formatMMK } from "@/lib/studio-pricing";

export type StudioVoucherItem = {
  name: string;
  quantity: number;
  unitPrice: number;
  category: "Custom 3D Print" | "Ready-made" | "Manual";
};

export type StudioVoucherProps = {
  documentType: "QUOTATION" | "RECEIPT";
  documentNumber: string;
  date: string;
  customerName: string;
  customerPhone: string;
  customerHandle?: string;
  orderSource: string;
  customerAddress?: string;
  items: StudioVoucherItem[];
  subtotal: number;
  shippingFee?: number;
  discount: number;
  total: number;
  paidAmount?: number;
  balanceDue?: number;
  quotationDeposit?: number;
  paymentStatus?: string;
};

function getPaymentStatusLabel(status: string | undefined, paidAmount: number, balanceDue: number) {
  if (status === "rejected") return "PAYMENT REJECTED";
  if (paidAmount > 0 && balanceDue <= 0) return "PAID IN FULL";
  if (status === "deposit_paid" || paidAmount > 0) return "DEPOSIT PAID";
  if (status === "verified") return "PAID IN FULL";
  return "PENDING VERIFICATION";
}

export function StudioVoucher({
  documentType,
  documentNumber,
  date,
  customerName,
  customerPhone,
  customerHandle,
  orderSource,
  customerAddress,
  items,
  subtotal,
  shippingFee = 0,
  discount,
  total,
  paidAmount = 0,
  balanceDue = 0,
  quotationDeposit = 0,
  paymentStatus,
}: StudioVoucherProps) {
  const isQuotation = documentType === "QUOTATION";
  const requestedDeposit = isQuotation ? Math.min(Math.max(0, quotationDeposit), total) : 0;
  const isFullyPaid = total > 0 && paidAmount >= total;
  const hasDepositRequest =
    isQuotation && requestedDeposit > 0 && requestedDeposit < total && !isFullyPaid;
  const depositPercent = total > 0 ? Math.min(100, Math.round((requestedDeposit / total) * 100)) : 0;
  const isRejected = paymentStatus === "rejected";
  const statusLabel = isQuotation
    ? isRejected
      ? "PAYMENT REJECTED"
      : isFullyPaid
        ? "PAID IN FULL"
        : paidAmount > 0
          ? "DEPOSIT PAID"
          : hasDepositRequest
            ? "DEPOSIT REQUESTED"
            : "QUOTATION"
    : getPaymentStatusLabel(paymentStatus, paidAmount, balanceDue);
  const primaryLabel = isFullyPaid
    ? "Paid"
    : paidAmount > 0
      ? "Received"
      : hasDepositRequest
        ? `Deposit requested (${depositPercent}%)`
        : "Amount due now";
  const primaryAmount = isFullyPaid
    ? paidAmount
    : paidAmount > 0
      ? paidAmount
      : hasDepositRequest
        ? requestedDeposit
        : total;
  const balanceAfterRequest = isFullyPaid
    ? 0
    : paidAmount > 0
      ? balanceDue
      : hasDepositRequest
        ? Math.max(total - requestedDeposit, 0)
        : 0;
  const statusStyles = isRejected
    ? "bg-rose-500/10 text-rose-300 ring-rose-500/35 print:bg-rose-50 print:text-rose-700 print:ring-rose-200"
    : statusLabel === "PAID IN FULL"
      ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/35 print:bg-emerald-50 print:text-emerald-700 print:ring-emerald-200"
      : statusLabel === "DEPOSIT PAID" || hasDepositRequest
        ? "bg-amber-500/10 text-amber-200 ring-amber-500/35 print:bg-amber-50 print:text-amber-800 print:ring-amber-200"
        : "bg-brass-soft text-brass-strong ring-brass/35";

  return (
    <article className="studio-voucher mx-auto w-full max-w-4xl rounded-xl border border-line-strong bg-surface p-6 text-ink sm:p-8 print:max-w-none print:rounded-none print:border-0 print:bg-white print:p-0 print:shadow-none">
      <header className="flex items-start justify-between gap-5 border-b-2 border-ink pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo className="size-11 shrink-0 rounded-md print:size-10" />
          <div className="min-w-0">
            <h1 className="font-display text-xl font-black tracking-[0.06em] text-ink sm:text-2xl">
              YEIN STUDIO
            </h1>
            <p className="mt-0.5 text-xs text-ink-soft">
              3D Printing &amp; Custom Fabrication
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-ink-soft">
              {STUDIO_CONTACT.domain} · {STUDIO_CONTACT.phoneDisplay} · {STUDIO_CONTACT.telegramHandle}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className={`font-mono text-lg font-black tracking-[0.12em] ${isQuotation ? "text-brass-strong" : "text-ink"}`}>
            {documentType}
          </p>
          <p className="mt-1 font-mono text-xs font-semibold text-ink-soft">{documentNumber}</p>
          <p className="mt-0.5 font-mono text-[10px] text-ink-soft">{date} MMT</p>
          <span className={`mt-2 inline-flex rounded-md px-2 py-0.5 font-mono text-[9px] font-bold tracking-[0.08em] ring-1 ring-inset ${statusStyles}`}>
            {statusLabel}
          </span>
        </div>
      </header>

      <section className="mt-5 grid gap-3 rounded-lg border border-line bg-paper p-4 sm:grid-cols-2">
        <div className="min-w-0">
          <h2 className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-ink-soft">
            Bill To
          </h2>
          <p className="mt-1.5 text-sm font-bold text-ink">{customerName || "Walk-in customer"}</p>
          {customerPhone ? <p className="mt-0.5 font-mono text-xs text-ink-soft">{customerPhone}</p> : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="rounded bg-brass-soft px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.08em] text-brass-strong ring-1 ring-inset ring-brass/30">
              {orderSource}
            </span>
            {customerHandle ? <span className="truncate font-mono text-[10px] text-ink-soft">{customerHandle}</span> : null}
          </div>
          {customerAddress ? (
            <p className="mt-2 whitespace-pre-wrap text-[11px] leading-4 text-ink-soft">
              <span className="font-semibold text-ink">Delivery / Notes: </span>
              {customerAddress}
            </p>
          ) : null}
        </div>
        <div className="min-w-0 border-t border-line pt-3 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
          <h2 className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-ink-soft">
            Payment Details
          </h2>
          {isQuotation || balanceDue > 0 ? (
            <div className="mt-2 rounded-md border border-line bg-surface p-2.5">
              <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-soft">KBZPay / WavePay</p>
              <p className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-ink">
                {STUDIO_CONTACT.kpayNumber}
              </p>
              <p className="text-[10px] text-ink-soft">Account: {STUDIO_CONTACT.kpayAccountName}</p>
            </div>
          ) : (
            <div className="mt-2 space-y-1 text-xs">
              <p className="font-mono font-semibold text-emerald-300 print:text-emerald-700">{statusLabel}</p>
              <p className="text-ink-soft">Channel: {orderSource}</p>
            </div>
          )}
        </div>
      </section>

      <section className="mt-5 overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-xs">
          <colgroup>
            <col className="w-[7%]" />
            <col className="w-[43%]" />
            <col className="w-[10%]" />
            <col className="w-[20%]" />
            <col className="w-[20%]" />
          </colgroup>
          <thead>
            <tr className="bg-ink text-paper">
              <th className="rounded-l px-2 py-2 text-left font-mono text-[10px] uppercase">#</th>
              <th className="px-2 py-2 text-left font-mono text-[10px] uppercase">Description</th>
              <th className="px-2 py-2 text-right font-mono text-[10px] uppercase">Qty</th>
              <th className="px-2 py-2 text-right font-mono text-[10px] uppercase">Unit</th>
              <th className="rounded-r px-2 py-2 text-right font-mono text-[10px] uppercase">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={`${item.name}-${index}`} className="break-inside-avoid border-b border-line">
                <td className="px-2 py-2.5 align-top font-mono tabular-nums text-ink-soft">{index + 1}</td>
                <td className="px-2 py-2.5">
                  <p className="break-words font-semibold text-ink">{item.name}</p>
                  <span className="mt-0.5 inline-flex rounded bg-paper px-1.5 py-0.5 font-mono text-[9px] uppercase text-ink-soft">
                    {item.category}
                  </span>
                </td>
                <td className="px-2 py-2.5 text-right font-mono tabular-nums text-ink-soft">{item.quantity}</td>
                <td className="px-2 py-2.5 text-right font-mono tabular-nums text-ink-soft">{formatMMK(item.unitPrice)}</td>
                <td className="px-2 py-2.5 text-right font-mono font-semibold tabular-nums text-ink">
                  {formatMMK(item.unitPrice * item.quantity)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="ml-auto mt-4 w-full max-w-xs space-y-1.5 font-mono text-xs">
        <div className="flex justify-between gap-4 text-ink-soft">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatMMK(subtotal)}</span>
        </div>
        {shippingFee > 0 ? (
          <div className="flex justify-between gap-4 text-ink-soft">
            <span>Delivery</span>
            <span className="tabular-nums">{formatMMK(shippingFee)}</span>
          </div>
        ) : null}
        {discount > 0 ? (
          <div className="flex justify-between gap-4 text-ink-soft">
            <span>Discount</span>
            <span className="tabular-nums">-{formatMMK(discount)}</span>
          </div>
        ) : null}
        <div className="flex justify-between gap-4 border-t border-ink/20 pt-2 text-base font-extrabold text-ink">
          <span>NET TOTAL</span>
          <span className="whitespace-nowrap tabular-nums">{formatMMK(total)}</span>
        </div>
        {isQuotation ? (
          <>
            <div className={`flex justify-between gap-4 pt-1 ${isFullyPaid ? "text-emerald-300 print:text-emerald-700" : "text-ink-soft"}`}>
              <span>{primaryLabel}</span>
              <span className="tabular-nums">{formatMMK(primaryAmount)}</span>
            </div>
            <div className={`flex justify-between gap-4 ${balanceAfterRequest > 0 ? "font-bold text-amber-300 print:text-amber-700" : "font-medium text-ink-soft"}`}>
              <span>{paidAmount > 0 || isFullyPaid ? "Balance Due" : hasDepositRequest ? "Balance after deposit" : "Balance Due"}</span>
              <span className="tabular-nums">{formatMMK(balanceAfterRequest)}</span>
            </div>
          </>
        ) : (
          <>
            <div className="flex justify-between gap-4 pt-1 text-emerald-300 print:text-emerald-700">
              <span>Paid</span>
              <span className="tabular-nums">{formatMMK(paidAmount)}</span>
            </div>
            <div className={`flex justify-between gap-4 ${balanceDue > 0 ? "font-bold text-amber-300 print:text-amber-700" : "font-medium text-ink-soft"}`}>
              <span>Balance Due</span>
              <span className="tabular-nums">{formatMMK(balanceDue)}</span>
            </div>
          </>
        )}
      </section>

      <footer className="mt-6 border-t border-dashed border-line-strong pt-3 text-center font-mono text-[10px] leading-4 text-ink-soft">
        {isQuotation
          ? "Quotation valid for 7 days. The requested deposit shown above confirms custom 3D print production."
          : "Thank you for choosing YEIN STUDIO. Retain this voucher for pickup or delivery verification."}
      </footer>
    </article>
  );
}
