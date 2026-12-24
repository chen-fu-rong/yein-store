"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  children,
  maxWidthClass = "max-w-lg",
  disableClose = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  children: ReactNode;
  maxWidthClass?: string;
  disableClose?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !disableClose) onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, disableClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[110] grid place-items-center p-4 print:hidden" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label="Close modal"
        disabled={disableClose}
        onClick={onClose}
        className="fixed inset-0 bg-night/80 backdrop-blur-[2px]"
      />
      <section className={`animate-fade-up relative z-10 max-h-[90dvh] w-full ${maxWidthClass} overflow-y-auto rounded-xl border border-line-strong bg-surface p-5 text-ink shadow-2xl shadow-black/70 sm:p-6`}>
        <header className="mb-5 flex items-start justify-between gap-4 border-b border-line pb-4">
          <div className="min-w-0">
            {eyebrow ? (
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-brass-strong">
                {eyebrow}
              </p>
            ) : null}
            <h2 className="mt-1 truncate font-display text-lg font-bold tracking-tight text-ink">
              {title}
            </h2>
          </div>
          <button
            type="button"
            disabled={disableClose}
            onClick={onClose}
            aria-label="Close"
            className="grid size-8 shrink-0 place-items-center rounded-md border border-line bg-surface-muted text-ink-soft transition hover:border-line-strong hover:text-ink disabled:opacity-40"
          >
            <X size={15} />
          </button>
        </header>
        {children}
      </section>
    </div>,
    document.body,
  );
}
