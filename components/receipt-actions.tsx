"use client";

type ReceiptActionsProps = {
  orderNumber: string;
  documentType: "QUOTATION" | "RECEIPT";
};

export function ReceiptActions({ orderNumber, documentType }: ReceiptActionsProps) {
  const documentLabel = documentType === "QUOTATION" ? "quotation" : "receipt";
  const documentLabelTitle = documentType === "QUOTATION" ? "Quotation" : "Receipt";

  function sendToTelegram() {
    const message = `Please view my Yein Studio ${documentLabelTitle} for order ${orderNumber}:\n${window.location.href}`;
    window.open(
      `https://t.me/applingg?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      // no-op: user can still copy from address bar
    }
  }

  return (
    <div className="mt-6 rounded-3xl border border-white/10 bg-[#111114] p-5 sm:p-6 print:hidden">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-[0.18em] text-amber-400">NEXT STEPS</p>
          <h2 className="mt-2 text-xl font-semibold tracking-[-0.02em] text-white">
            Save or share your {documentLabel}
          </h2>
          <p className="mt-1 text-sm leading-6 text-zinc-400">
            Keep this {documentLabel} for your records. You can also send it to Yein Studio on Telegram.
          </p>
        </div>
        <p className="text-xs tabular-nums text-zinc-500">Order {orderNumber}</p>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-white px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200"
        >
          Print / Save PDF
        </button>
        <button
          type="button"
          onClick={sendToTelegram}
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-sky-400/25 bg-sky-500/15 px-5 py-3 text-sm font-semibold text-sky-100 transition hover:bg-sky-500/20"
        >
          Send via Telegram
        </button>
        <button
          type="button"
          onClick={() => void copyLink()}
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-white/15 bg-white/5 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
        >
          Copy link
        </button>
      </div>
    </div>
  );
}
