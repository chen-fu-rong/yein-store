"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Menu, ShoppingCart, X } from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { useCart } from "@/components/providers/cart-provider";
import { supabase } from "@/lib/supabase/client";

export function SiteNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();
  const { itemCount } = useCart();
  const [navigationProfile, setNavigationProfile] = useState<{
    userId: string;
    fullName: string | null;
    isAdmin: boolean;
  } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!user || !supabase) return () => { active = false; };

    void Promise.resolve(
      supabase
        .from("profiles")
        .select("role, full_name")
        .eq("id", user.id)
        .maybeSingle(),
    )
      .then(({ data, error: profileError }) => {
        if (!active) return;
        if (profileError) {
          console.warn("Unable to load navigation profile:", profileError.message);
          return;
        }
        setNavigationProfile({
          userId: user.id,
          fullName: data?.full_name?.trim() || null,
          isAdmin: data?.role === "admin",
        });
      })
      .catch((profileError: unknown) => {
        if (!active) return;
        console.warn("Unable to load navigation profile:", profileError);
      });

    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDrawerOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [drawerOpen]);

  async function handleSignOut() {
    if (!supabase) {
      setError("Sign out is unavailable because Supabase is not configured.");
      return;
    }

    setSigningOut(true);
    setError("");

    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) throw signOutError;

      setDrawerOpen(false);
      router.replace("/");
      router.refresh();
    } catch (signOutError) {
      setError(
        signOutError instanceof Error ? signOutError.message : "Unable to sign out. Please try again.",
      );
    } finally {
      setSigningOut(false);
    }
  }

  if (pathname?.startsWith("/pos")) return null;

  const metadataName = user?.user_metadata?.full_name;
  const currentProfile =
    navigationProfile?.userId === user?.id ? navigationProfile : null;
  const accountName =
    currentProfile?.fullName ||
    (typeof metadataName === "string" && metadataName.trim() ? metadataName.trim() : null) ||
    user?.email ||
    "Your account";
  const accountInitial = accountName.charAt(0).toUpperCase();
  const isAdmin = currentProfile?.isAdmin === true;

  function closeDrawer() {
    setDrawerOpen(false);
    setError("");
  }

  return (
    <>
      <nav className="sticky top-0 z-40 border-b border-white/10 bg-[#09090b]/90 backdrop-blur-xl supports-[backdrop-filter]:bg-[#09090b]/75 print:hidden">
        <div className="mx-auto grid h-[76px] max-w-7xl grid-cols-[1fr_auto] items-center gap-2 px-4 sm:px-6 md:grid-cols-[1fr_auto_1fr]">
          <Link href="/" className="group inline-flex min-w-0 items-center text-white" aria-label="Yein Studio home">
            <span className="min-w-0">
              <span className="block text-xl font-bold leading-none tracking-[-0.04em] transition group-hover:text-zinc-200">YEIN</span>
              <span className="mt-1 block whitespace-nowrap text-[11px] uppercase tracking-[0.22em] text-zinc-400">STUDIO</span>
            </span>
          </Link>

          <div className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1 md:flex">
            <Link
              href="/store"
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${pathname === "/store" ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-300 hover:bg-white/10 hover:text-white"}`}
            >
              Store
            </Link>
            <Link
              href="/#quote-calculator-title"
              className="rounded-full px-4 py-2 text-sm font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
            >
              Custom Quote
            </Link>
          </div>

          <div className="flex items-center justify-self-end gap-2">
            <Link
              href="/cart"
              aria-label={`Shopping bag, ${itemCount} ${itemCount === 1 ? "item" : "items"}`}
              className={`relative inline-flex size-10 items-center justify-center rounded-full border transition ${pathname === "/cart" ? "border-white/20 bg-white text-zinc-950" : "border-white/10 bg-white/5 text-white hover:bg-white/10"}`}
            >
              <ShoppingCart size={18} aria-hidden="true" />
              {itemCount > 0 ? (
                <span className={`absolute -right-1 -top-1 grid min-h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-bold leading-none tabular-nums ring-2 ring-[#09090b] ${pathname === "/cart" ? "bg-amber-400 text-zinc-950" : "bg-white text-zinc-950"}`}>
                  {itemCount > 99 ? "99+" : itemCount}
                </span>
              ) : null}
            </Link>
            <button
              type="button"
              aria-label={drawerOpen ? "Close menu" : "Open menu"}
              aria-expanded={drawerOpen}
              aria-controls="site-menu-drawer"
              onClick={() => setDrawerOpen((open) => !open)}
              className="inline-flex size-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white transition hover:bg-white/10"
            >
              {drawerOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </nav>

      {drawerOpen && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-[100] box-border overflow-hidden print:hidden">
              <button
                type="button"
                aria-label="Close menu"
                onClick={closeDrawer}
                className="fixed inset-0 h-full w-full bg-black/60 backdrop-blur-[2px]"
              />
              <aside
                id="site-menu-drawer"
                role="dialog"
                aria-modal="true"
                aria-label="Site menu"
                className="animate-drawer-in fixed bottom-0 right-0 top-0 flex w-full max-w-[340px] flex-col overflow-y-auto border-l border-white/10 bg-[#111114]/98 text-white shadow-2xl shadow-black/60 backdrop-blur-xl"
              >
                <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                  <span className="text-sm font-semibold tracking-wide text-white">MENU</span>
                  <button type="button" aria-label="Close menu" onClick={closeDrawer} className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-white hover:bg-white/10">
                    <X size={19} aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 p-5">
                  {!loading && user ? (
                    <div className="mb-6 flex items-center gap-3 rounded-2xl border border-white/10 bg-[#18181b] p-4">
                      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-lg font-bold text-zinc-950">{accountInitial}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-white">{accountName}</p>
                        {user.email ? <p className="truncate text-xs text-zinc-400">{user.email}</p> : null}
                      </div>
                      {isAdmin ? <span className="rounded-full border border-amber-500/25 bg-amber-500/15 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-amber-300">Admin</span> : null}
                    </div>
                  ) : !loading ? (
                    <div className="mb-6 grid grid-cols-2 gap-2">
                      <Link href="/login" onClick={closeDrawer} className="min-w-0 rounded-full border border-white/15 bg-white/5 px-2 py-2.5 text-center text-sm font-semibold text-white hover:bg-white/10">Sign In</Link>
                      <Link href="/register" onClick={closeDrawer} className="min-w-0 rounded-full bg-white px-2 py-2.5 text-center text-sm font-semibold text-zinc-950 hover:bg-zinc-200">Create Account</Link>
                    </div>
                  ) : null}

                  <div className="space-y-1">
                    <DrawerLink href="/" active={pathname === "/"} onClick={closeDrawer}>Home</DrawerLink>
                    <DrawerLink href="/store" active={pathname === "/store"} onClick={closeDrawer}>Store</DrawerLink>
                    <DrawerLink href="/#quote-calculator-title" active={false} onClick={closeDrawer}>Custom Print Quote</DrawerLink>
                    <DrawerLink href="/cart" active={pathname === "/cart"} onClick={closeDrawer}>Cart</DrawerLink>
                  </div>

                  {isAdmin ? (
                    <div className="mt-6 border-t border-white/10 pt-5">
                      <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">Studio access</p>
                      <Link href="/pos" onClick={closeDrawer} className="flex items-center justify-between rounded-full bg-white px-4 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200">
                        Open POS Workspace <span aria-hidden="true">↗</span>
                      </Link>
                    </div>
                  ) : null}
                </div>

                {error ? <p role="alert" className="px-5 pb-3 text-sm text-rose-300">{error}</p> : null}
                {!loading && user ? (
                  <div className="border-t border-white/10 p-5">
                    <button type="button" onClick={handleSignOut} disabled={signingOut} className="w-full rounded-full border border-white/15 bg-white/5 px-4 py-3 text-left text-sm font-semibold text-white transition hover:bg-white/10 disabled:cursor-wait disabled:opacity-60">
                      {signingOut ? "Signing out…" : "Sign out"}
                    </button>
                  </div>
                ) : null}
              </aside>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function DrawerLink({
  href,
  active,
  onClick,
  children,
}: {
  href: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`block rounded-xl px-4 py-3 text-sm font-medium transition hover:bg-white/10 hover:text-white ${active ? "bg-white/10 text-white" : "text-zinc-400"}`}
    >
      {children}
    </Link>
  );
}
