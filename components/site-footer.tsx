"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";
import { STUDIO_CONTACT } from "@/lib/studio-pricing";

export function SiteFooter() {
  const pathname = usePathname();
  if (pathname?.startsWith("/pos")) return null;

  return (
    <footer className="dark-surface mt-auto border-t border-line bg-night text-cream print:hidden">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <BrandLogo className="size-8 shrink-0 rounded-md" />
          <div>
            <p className="font-display text-sm font-bold tracking-[0.14em] text-cream">
              YEIN STUDIO
            </p>
            <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-soft">
              Yangon · Precision FDM Fabrication
            </p>
          </div>
        </div>
        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-5 gap-y-2.5 font-mono text-[11px] uppercase tracking-[0.1em] text-ink-soft"
        >
          <Link href="/store" className="transition hover:text-brass-strong">Store</Link>
          <Link href="/#quote-calculator-title" className="transition hover:text-brass-strong">Custom Quote</Link>
          <a href={STUDIO_CONTACT.telegramUrl} className="transition hover:text-brass-strong">
            Telegram {STUDIO_CONTACT.telegramHandle}
          </a>
          <a href={`tel:${STUDIO_CONTACT.viberNumber}`} className="transition hover:text-brass-strong">
            KPay / Viber {STUDIO_CONTACT.kpayNumber}
          </a>
        </nav>
      </div>
    </footer>
  );
}
