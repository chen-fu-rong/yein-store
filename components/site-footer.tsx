"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SiteFooter() {
  const pathname = usePathname();
  if (pathname?.startsWith("/pos")) return null;

  return (
    <footer className="mt-auto border-t border-slate-200 bg-white print:hidden">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-6 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p className="font-semibold text-slate-800">Yein Studio · Yangon</p>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Link href="/store" className="hover:text-slate-950">Store</Link>
          <Link href="/#quote-calculator-title" className="hover:text-slate-950">Custom Print</Link>
          <a href="https://t.me/applingg" className="hover:text-slate-950">Telegram @applingg</a>
          <a href="tel:095104519" className="hover:text-slate-950">Viber 095104519</a>
        </nav>
      </div>
    </footer>
  );
}
