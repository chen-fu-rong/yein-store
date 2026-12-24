"use client";

import { Copy, Printer, Send } from "lucide-react";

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
    <div className="mt-6 rounded-3xl border border-line bg-surface p-5 shadow-[0_18px_45px_-38px_rgba(27,23,20,0.4)] sm:p-6 print:hidden">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brass-strong">
            Next steps
          </p>
          <h2 className="mt-2 text-xl font-semibold tracking-[-0.02em] text-ink">
            Save or share your {documentLabel}
          </h2>
          <p className="mt-1 text-sm leading-6 text-ink-soft">
            Keep this {documentLabel} for your records. You can also send it to Yein Studio on Telegram.
          </p>
        </div>
        <p className="text-xs tabular-nums text-ink-soft">Order {orderNumber}</p>
      </div>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-sm font-semibold text-paper transition hover:bg-ink/90"
        >
          <Printer size={16} aria-hidden="true" />
          Print / Save PDF
        </button>
        <button
          type="button"
          onClick={sendToTelegram}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-5 py-3 text-sm font-semibold text-sky-200 transition hover:bg-sky-500/20"
        >
          <Send size={16} aria-hidden="true" />
          Send via Telegram
        </button>
        <button
          type="button"
          onClick={() => void copyLink()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line-strong bg-surface px-5 py-3 text-sm font-semibold text-ink transition hover:bg-surface-muted"
        >
          <Copy size={16} aria-hidden="true" />
          Copy link
        </button>
      </div>
    </div>
  );
}
