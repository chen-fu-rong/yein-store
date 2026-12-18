import { BrandLogo } from "@/components/brand-logo";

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

function formatMMK(value: number) {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} MMK`;
}

function getPaymentStatusLabel(status: string | undefined, paidAmount: number, balanceDue: number) {
  if (status === "rejected") return "PAYMENT REJECTED";
  if (paidAmount > 0 && balanceDue <= 0) return "PAID IN FULL";
  if (status === "deposit_paid" || paidAmount > 0) return "DEPOSIT PAID";
  if (status === "verified") return "PAID IN FULL";
  if (status === "pending") return "PENDING VERIFICATION";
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
  const statusStyles = isQuotation
    ? isRejected
      ? "bg-rose-500/15 text-rose-300 ring-rose-500/25 print:bg-rose-50 print:text-rose-800 print:ring-rose-200"
      : isFullyPaid
        ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/25 print:bg-emerald-50 print:text-emerald-800 print:ring-emerald-200"
        : paidAmount > 0 || hasDepositRequest
          ? "bg-amber-500/15 text-amber-300 ring-amber-500/25 print:bg-amber-50 print:text-amber-800 print:ring-amber-200"
          : "bg-indigo-500/15 text-indigo-300 ring-indigo-500/25 print:bg-indigo-50 print:text-indigo-800 print:ring-indigo-200"
    : isRejected
      ? "bg-rose-500/15 text-rose-300 ring-rose-500/25 print:bg-rose-50 print:text-rose-800 print:ring-rose-200"
      : statusLabel === "PAID IN FULL"
        ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/25 print:bg-emerald-50 print:text-emerald-800 print:ring-emerald-200"
        : statusLabel === "DEPOSIT PAID"
          ? "bg-amber-500/15 text-amber-300 ring-amber-500/25 print:bg-amber-50 print:text-amber-800 print:ring-amber-200"
          : "bg-white/5 text-zinc-300 ring-white/10 print:bg-slate-100 print:text-slate-700 print:ring-slate-200";

  return (
    <article className="studio-voucher mx-auto w-full max-w-4xl rounded-2xl border border-white/10 bg-[#111114] p-6 text-zinc-100 sm:p-8 print:max-w-none print:rounded-none print:border-0 print:bg-white print:p-0 print:text-slate-900 print:shadow-none">
      <header className="flex items-start justify-between gap-5 border-b-2 border-white/20 pb-5 print:border-slate-900">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo className="size-12 shrink-0 rounded-xl print:size-11" />
          <div className="min-w-0">
            <h1 className="text-2xl font-black tracking-tight text-white print:text-slate-950">YEIN STUDIO</h1>
            <p className="mt-0.5 text-xs font-medium text-zinc-300 print:text-slate-600">
              3D Printing &amp; Custom Fabrication
            </p>
            <p className="mt-1 text-[10px] text-zinc-500 print:text-slate-500">
              yein.store · 09-5104519 · @applingg
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className={`text-xl font-black tracking-wide ${isQuotation ? "text-indigo-300 print:text-indigo-800" : "text-white print:text-slate-950"}`}>
            {documentType}
          </p>
          <p className="mt-1 text-xs font-semibold text-zinc-200 print:text-slate-700">{documentNumber}</p>
          <p className="mt-0.5 text-[10px] text-zinc-500 print:text-slate-500">{date} MMT</p>
          <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold tracking-wide ring-1 ring-inset ${statusStyles}`}>
            {statusLabel}
          </span>
        </div>
      </header>

      <section className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-[#18181b] p-4 print:border-slate-200 print:bg-slate-50">
        <div className="min-w-0">
          <h2 className="text-[10px] font-bold tracking-[0.16em] text-zinc-500 print:text-slate-500">BILL TO</h2>
          <p className="mt-1.5 truncate text-sm font-bold text-white print:text-slate-900">{customerName || "Walk-in customer"}</p>
          {customerPhone ? <p className="mt-0.5 text-xs text-zinc-300 print:text-slate-700">{customerPhone}</p> : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[9px] font-semibold text-violet-300 ring-1 ring-inset ring-violet-500/25 print:bg-white print:text-violet-800 print:ring-violet-200">
              {orderSource}
            </span>
            {customerHandle ? <span className="truncate text-[10px] text-zinc-400 print:text-slate-600">{customerHandle}</span> : null}
          </div>
          {customerAddress ? (
            <p className="mt-2 whitespace-pre-wrap text-[10px] leading-4 text-zinc-400 print:text-slate-600">
              <span className="font-semibold text-zinc-300 print:text-slate-700">Delivery / Notes: </span>
              {customerAddress}
            </p>
          ) : null}
        </div>
        <div className="min-w-0 border-l border-white/10 pl-4 print:border-slate-200">
          <h2 className="text-[10px] font-bold tracking-[0.16em] text-zinc-500 print:text-slate-500">PAYMENT DETAILS</h2>
          {isQuotation || balanceDue > 0 ? (
            <div className="mt-2 rounded-lg border border-white/10 bg-[#111114] p-2.5 print:border-slate-200 print:bg-white">
              <p className="text-[10px] font-semibold text-zinc-500 print:text-slate-500">KBZPay / WavePay</p>
              <p className="mt-0.5 text-sm font-extrabold tabular-nums text-white print:text-slate-950">095104519</p>
              <p className="text-[10px] text-zinc-500 print:text-slate-500">Account name: Yein Store</p>
            </div>
          ) : (
            <div className="mt-2 space-y-1.5 text-xs">
              <p className="font-semibold text-emerald-300 print:text-emerald-800">{statusLabel}</p>
              <p className="text-zinc-400 print:text-slate-600">Channel: {orderSource}</p>
            </div>
          )}
        </div>
      </section>

      <section className="mt-5">
        <table className="w-full table-fixed border-collapse text-xs">
          <colgroup>
            <col className="w-[7%]" />
            <col className="w-[43%]" />
            <col className="w-[10%]" />
            <col className="w-[20%]" />
            <col className="w-[20%]" />
          </colgroup>
          <thead>
            <tr className="bg-[#18181b] text-white print:bg-slate-900">
              <th className="rounded-l-md px-2 py-2 text-left font-semibold">#</th>
              <th className="px-2 py-2 text-left font-semibold">Item Description</th>
              <th className="px-2 py-2 text-right font-semibold">Qty</th>
              <th className="px-2 py-2 text-right font-semibold">Unit Price</th>
              <th className="rounded-r-md px-2 py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={`${item.name}-${index}`} className="break-inside-avoid border-b border-white/10 print:border-slate-200">
                <td className="px-2 py-2.5 align-top tabular-nums text-zinc-500 print:text-slate-500">{index + 1}</td>
                <td className="px-2 py-2.5">
                  <p className="break-words font-semibold text-white print:text-slate-900">{item.name}</p>
                  <span className="mt-0.5 inline-flex rounded-full bg-white/5 px-1.5 py-0.5 text-[9px] font-medium text-zinc-400 print:bg-slate-100 print:text-slate-600">
                    {item.category}
                  </span>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums text-zinc-300 print:text-slate-700">{item.quantity}</td>
                <td className="px-2 py-2.5 text-right tabular-nums text-zinc-300 print:text-slate-700">{formatMMK(item.unitPrice)}</td>
                <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-white print:text-slate-900">
                  {formatMMK(item.unitPrice * item.quantity)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-xs">
        <div className="flex justify-between gap-4 text-zinc-400 print:text-slate-600">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatMMK(subtotal)}</span>
        </div>
        {shippingFee > 0 ? (
          <div className="flex justify-between gap-4 text-zinc-400 print:text-slate-600">
            <span>Delivery</span>
            <span className="tabular-nums">{formatMMK(shippingFee)}</span>
          </div>
        ) : null}
        {discount > 0 ? (
          <div className="flex justify-between gap-4 text-zinc-400 print:text-slate-600">
            <span>Discount</span>
            <span className="tabular-nums">-{formatMMK(discount)}</span>
          </div>
        ) : null}
        <div className="flex justify-between gap-4 border-t border-white/15 pt-2 text-lg font-extrabold text-white print:border-slate-300 print:text-slate-950">
          <span>NET TOTAL</span>
          <span className="whitespace-nowrap tabular-nums">{formatMMK(total)}</span>
        </div>
        {isQuotation ? (
          <>
            <div className={`flex justify-between gap-4 pt-1 ${isFullyPaid ? "text-emerald-300 print:text-emerald-700" : "text-zinc-400 print:text-slate-600"}`}>
              <span>{primaryLabel}</span>
              <span className="tabular-nums">{formatMMK(primaryAmount)}</span>
            </div>
            <div className={`flex justify-between gap-4 ${balanceAfterRequest > 0 ? "font-bold text-amber-300 print:text-amber-700" : "font-medium text-zinc-400 print:text-slate-600"}`}>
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
            <div className={`flex justify-between gap-4 ${balanceDue > 0 ? "font-bold text-amber-300 print:text-amber-700" : "font-medium text-zinc-400 print:text-slate-600"}`}>
              <span>Balance Due</span>
              <span className="tabular-nums">{formatMMK(balanceDue)}</span>
            </div>
          </>
        )}
      </section>

      <footer className="mt-6 border-t border-dashed border-white/15 pt-3 text-center text-[10px] leading-4 text-zinc-500 print:border-slate-300 print:text-slate-500">
        {isQuotation
          ? "Quotation valid for 7 days. The requested deposit shown above confirms custom 3D print production."
          : "Thank you for choosing YEIN STUDIO. Please retain this voucher for pickup or delivery verification."}
      </footer>
    </article>
  );
}
