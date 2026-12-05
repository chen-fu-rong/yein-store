"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function SiteFooter() {
  const pathname = usePathname();
  if (pathname?.startsWith("/pos")) return null;

  return (
    <footer className="mt-auto border-t border-black/10 bg-white/20 print:hidden">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-7 text-sm text-[#6c6860] sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
        <div>
          <p className="font-display text-2xl text-[#24211d]">YEIN · ယိမ်း</p>
          <p className="mt-1 text-xs">Yangon · Made with care</p>
        </div>
        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <Link href="/store" className="transition hover:text-[#141311]">Store</Link>
          <Link href="/#quote-calculator-title" className="transition hover:text-[#141311]">Custom Print</Link>
          <a href="https://t.me/applingg" className="transition hover:text-[#141311]">Telegram @applingg</a>
          <a href="tel:095104519" className="transition hover:text-[#141311]">KPay / Viber 095104519</a>
        </nav>
      </div>
    </footer>
  );
}
