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
  paymentStatus?: string;
};

function formatMMK(value: number) {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} MMK`;
}

function getPaymentStatusLabel(status: string | undefined, paidAmount: number, balanceDue: number) {
  if (status === "deposit_paid" || (paidAmount > 0 && balanceDue > 0)) return "DEPOSIT PAID";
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
  paymentStatus,
}: StudioVoucherProps) {
  const isQuotation = documentType === "QUOTATION";
  const statusLabel = isQuotation
    ? "VALID 7 DAYS"
    : getPaymentStatusLabel(paymentStatus, paidAmount, balanceDue);
  const statusStyles = isQuotation
    ? "bg-indigo-50 text-indigo-800 ring-indigo-200"
    : statusLabel === "PAID IN FULL"
      ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
      : statusLabel === "DEPOSIT PAID"
        ? "bg-amber-50 text-amber-800 ring-amber-200"
        : "bg-slate-100 text-slate-700 ring-slate-200";

  return (
    <article className="studio-voucher mx-auto w-full max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
      <header className="flex items-start justify-between gap-5 border-b-2 border-slate-900 pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo className="size-12 shrink-0 rounded-xl print:size-11" />
          <div className="min-w-0">
            <h1 className="text-2xl font-black tracking-tight text-slate-950">YEIN STUDIO</h1>
            <p className="mt-0.5 text-xs font-medium text-slate-600">
              3D Printing &amp; Custom Fabrication · Yangon
            </p>
            <p className="mt-1 text-[10px] text-slate-500">
              yein.store · 09-5104519 · @applingg
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className={`text-xl font-black tracking-wide ${isQuotation ? "text-indigo-800" : "text-slate-950"}`}>
            {documentType}
          </p>
          <p className="mt-1 text-xs font-semibold text-slate-700">{documentNumber}</p>
          <p className="mt-0.5 text-[10px] text-slate-500">{date} MMT</p>
          <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold tracking-wide ring-1 ring-inset ${statusStyles}`}>
            {statusLabel}
          </span>
        </div>
      </header>

      <section className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="min-w-0">
          <h2 className="text-[10px] font-bold tracking-[0.16em] text-slate-500">BILL TO</h2>
          <p className="mt-1.5 truncate text-sm font-bold text-slate-900">{customerName || "Walk-in customer"}</p>
          {customerPhone ? <p className="mt-0.5 text-xs text-slate-700">{customerPhone}</p> : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-white px-2 py-0.5 text-[9px] font-semibold text-violet-800 ring-1 ring-inset ring-violet-200">
              {orderSource}
            </span>
            {customerHandle ? <span className="truncate text-[10px] text-slate-600">{customerHandle}</span> : null}
          </div>
          {customerAddress ? (
            <p className="mt-2 whitespace-pre-wrap text-[10px] leading-4 text-slate-600">
              <span className="font-semibold text-slate-700">Delivery / Notes: </span>
              {customerAddress}
            </p>
          ) : null}
        </div>
        <div className="min-w-0 border-l border-slate-200 pl-4">
          <h2 className="text-[10px] font-bold tracking-[0.16em] text-slate-500">PAYMENT DETAILS</h2>
          {isQuotation || balanceDue > 0 ? (
            <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2.5">
              <p className="text-[10px] font-semibold text-slate-500">KBZPay / WavePay</p>
              <p className="mt-0.5 text-sm font-extrabold tabular-nums text-slate-950">095104519</p>
              <p className="text-[10px] text-slate-500">Account name: Yein Store</p>
            </div>
          ) : (
            <div className="mt-2 space-y-1.5 text-xs">
              <p className="font-semibold text-emerald-800">{statusLabel}</p>
              <p className="text-slate-600">Channel: {orderSource}</p>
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
            <tr className="bg-slate-900 text-white">
              <th className="rounded-l-md px-2 py-2 text-left font-semibold">#</th>
              <th className="px-2 py-2 text-left font-semibold">Item Description</th>
              <th className="px-2 py-2 text-right font-semibold">Qty</th>
              <th className="px-2 py-2 text-right font-semibold">Unit Price</th>
              <th className="rounded-r-md px-2 py-2 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={`${item.name}-${index}`} className="break-inside-avoid border-b border-slate-200">
                <td className="px-2 py-2.5 align-top tabular-nums text-slate-500">{index + 1}</td>
                <td className="px-2 py-2.5">
                  <p className="break-words font-semibold text-slate-900">{item.name}</p>
                  <span className="mt-0.5 inline-flex rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-medium text-slate-600">
                    {item.category}
                  </span>
                </td>
                <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">{item.quantity}</td>
                <td className="px-2 py-2.5 text-right tabular-nums text-slate-700">{formatMMK(item.unitPrice)}</td>
                <td className="px-2 py-2.5 text-right font-semibold tabular-nums text-slate-900">
                  {formatMMK(item.unitPrice * item.quantity)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="ml-auto mt-4 w-full max-w-xs space-y-1.5 text-xs">
        <div className="flex justify-between gap-4 text-slate-600">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatMMK(subtotal)}</span>
        </div>
        {shippingFee > 0 ? (
          <div className="flex justify-between gap-4 text-slate-600">
            <span>Delivery</span>
            <span className="tabular-nums">{formatMMK(shippingFee)}</span>
          </div>
        ) : null}
        {discount > 0 ? (
          <div className="flex justify-between gap-4 text-slate-600">
            <span>Discount</span>
            <span className="tabular-nums">−{formatMMK(discount)}</span>
          </div>
        ) : null}
        <div className="flex justify-between gap-4 border-t border-slate-300 pt-2 text-lg font-extrabold text-slate-950">
          <span>NET TOTAL</span>
          <span className="whitespace-nowrap tabular-nums">{formatMMK(total)}</span>
        </div>
        {!isQuotation ? (
          <>
            <div className="flex justify-between gap-4 pt-1 text-emerald-700">
              <span>Paid</span>
              <span className="tabular-nums">{formatMMK(paidAmount)}</span>
            </div>
            <div className={`flex justify-between gap-4 ${balanceDue > 0 ? "font-bold text-amber-700" : "font-medium text-slate-600"}`}>
              <span>Balance Due</span>
              <span className="tabular-nums">{formatMMK(balanceDue)}</span>
            </div>
          </>
        ) : null}
      </section>

      <footer className="mt-6 border-t border-dashed border-slate-300 pt-3 text-center text-[10px] leading-4 text-slate-500">
        {isQuotation
          ? "Quotation valid for 7 days. A 50% deposit is required to confirm custom 3D print production."
          : "Thank you for choosing YEIN STUDIO. Please retain this voucher for pickup or delivery verification."}
      </footer>
    </article>
  );
}
