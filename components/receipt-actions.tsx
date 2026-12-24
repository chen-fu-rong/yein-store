"use client";

import { useState } from "react";
import { Check, Copy, Printer, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { STUDIO_CONTACT } from "@/lib/studio-pricing";

type ReceiptActionsProps = {
  orderNumber: string;
  documentType: "QUOTATION" | "RECEIPT";
};

export function ReceiptActions({ orderNumber, documentType }: ReceiptActionsProps) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const documentLabel = documentType === "QUOTATION" ? "quotation" : "receipt";
  const documentLabelTitle = documentType === "QUOTATION" ? "Quotation" : "Receipt";

  function sendToTelegram() {
    const message = `Please view my Yein Studio ${documentLabelTitle} for order ${orderNumber}:\n${window.location.href}`;
    window.open(
      `${STUDIO_CONTACT.telegramUrl}?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer",
    );
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast(`${documentLabelTitle} link copied`, "success");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast("Could not copy automatically. Copy from the address bar.", "error");
    }
  }

  return (
    <div className="mt-5 rounded-xl border border-line bg-surface p-5 print:hidden">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-brass-strong">
            Actions
          </p>
          <h2 className="mt-1 font-display text-lg font-bold text-ink">
            Save or share your {documentLabel}
          </h2>
          <p className="mt-0.5 text-xs text-ink-soft">
            Keep this link for pickup or delivery verification.
          </p>
        </div>
        <p className="font-mono text-xs tabular-nums text-ink-soft">{orderNumber}</p>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          type="button"
          variant="accent"
          onClick={() => window.print()}
          className="font-mono text-xs uppercase tracking-[0.08em]"
        >
          <Printer size={14} aria-hidden="true" />
          Print / Save PDF
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={sendToTelegram}
          className="border-sky-500/35 bg-sky-500/10 font-mono text-xs uppercase tracking-[0.08em] text-sky-200 hover:bg-sky-500/20"
        >
          <Send size={14} aria-hidden="true" />
          Send via Telegram
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void copyLink()}
          className="font-mono text-xs uppercase tracking-[0.08em]"
        >
          {copied ? (
            <>
              <Check size={14} className="text-emerald-400" aria-hidden="true" />
              Copied
            </>
          ) : (
            <>
              <Copy size={14} aria-hidden="true" />
              Copy link
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
