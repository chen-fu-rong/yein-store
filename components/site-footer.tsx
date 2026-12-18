"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SiteFooter() {
  const pathname = usePathname();
  if (pathname?.startsWith("/pos")) return null;

  return (
    <footer className="mt-auto border-t border-white/10 bg-[#09090b] print:hidden">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-7 text-sm text-zinc-400 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
        <div>
          <p className="text-xl font-bold tracking-[-0.04em] text-white">YEIN STUDIO</p>
          <p className="mt-1 text-xs">Made with care in Myanmar</p>
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <Link href="/store" className="transition hover:text-white">Store</Link>
          <Link href="/#quote-calculator-title" className="transition hover:text-white">Custom Print</Link>
          <a href="https://t.me/applingg" className="transition hover:text-white">Telegram @applingg</a>
          <a href="tel:+9595104519" className="transition hover:text-white">KPay / Viber 095104519</a>
        </nav>
      </div>
    </footer>
  );
}
