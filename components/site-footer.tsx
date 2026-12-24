"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandLogo } from "@/components/brand-logo";

export function SiteFooter() {
  const pathname = usePathname();
  if (pathname?.startsWith("/pos")) return null;

  return (
    <footer className="dark-surface mt-auto border-t border-line bg-night text-cream print:hidden">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-end sm:justify-between sm:px-8 lg:px-10 lg:py-12">
        <div className="flex items-center gap-3">
          <BrandLogo className="size-10 shrink-0 rounded-xl" />
          <div>
            <p className="text-lg font-bold tracking-[0.08em] text-cream">YEIN STUDIO</p>
            <p className="mt-1 text-xs text-cream/60">Made with care in Myanmar</p>
          </div>
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-5 gap-y-3 text-xs font-medium text-cream/70">
          <Link href="/store" className="transition hover:text-brass-bright">Store</Link>
          <Link href="/#quote-calculator-title" className="transition hover:text-brass-bright">Custom Print</Link>
          <a href="https://t.me/applingg" className="transition hover:text-brass-bright">Telegram @applingg</a>
          <a href="tel:+9595104519" className="transition hover:text-brass-bright">KPay / Viber 095104519</a>
        </nav>
      </div>
    </footer>
  );
}
