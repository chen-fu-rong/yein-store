"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Menu, ShoppingCart, X } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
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
      <nav className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
          <Link href="/" className="inline-flex min-w-0 items-center gap-2.5 text-base font-bold tracking-tight text-slate-950 sm:text-lg">
            <BrandLogo className="size-9 rounded-xl shadow-sm" />
            Yein Studio
          </Link>

          <div className="flex shrink-0 items-center gap-1 sm:gap-3">
            <Link
              href="/store"
              className="rounded-lg px-2 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 sm:px-3"
            >
              Store
            </Link>
            <Link
              href="/#quote-calculator-title"
              className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 md:inline-flex"
            >
              Custom Print
            </Link>
            <Link
              href="/cart"
              aria-label={`Shopping cart, ${itemCount} ${itemCount === 1 ? "item" : "items"}`}
              className="relative inline-flex size-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-950"
            >
              <ShoppingCart size={19} aria-hidden="true" />
              {itemCount > 0 ? (
                <span className="absolute -right-1.5 -top-1.5 grid min-h-5 min-w-5 place-items-center rounded-full bg-slate-900 px-1 text-[10px] font-bold leading-none text-white">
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
              className="inline-flex size-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-slate-50 hover:text-slate-950"
            >
              {drawerOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </nav>

      {drawerOpen && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-[100] print:hidden">
              <button
                type="button"
                aria-label="Close menu"
                onClick={closeDrawer}
                className="absolute inset-0 h-full w-full bg-slate-950/40"
              />
              <aside
                id="site-menu-drawer"
                role="dialog"
                aria-modal="true"
                aria-label="Site menu"
                className="animate-drawer-in absolute inset-y-0 right-0 flex w-[min(100vw,24rem)] max-w-full flex-col overflow-y-auto border-l border-slate-200 bg-white shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                  <span className="text-sm font-bold uppercase tracking-[0.14em] text-slate-500">Menu</span>
                  <button type="button" aria-label="Close menu" onClick={closeDrawer} className="inline-flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                    <X size={19} aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 p-5">
                  {!loading && user ? (
                    <div className="mb-6 flex items-center gap-3 rounded-2xl bg-slate-50 p-4">
                      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-slate-900 text-sm font-bold text-white">{accountInitial}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-950">{accountName}</p>
                        {user.email ? <p className="truncate text-xs text-slate-500">{user.email}</p> : null}
                      </div>
                      {isAdmin ? <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-indigo-700">Admin</span> : null}
                    </div>
                  ) : !loading ? (
                    <div className="mb-6 grid grid-cols-2 gap-2">
                      <Link href="/login" onClick={closeDrawer} className="rounded-xl border border-slate-200 px-3 py-2.5 text-center text-sm font-semibold text-slate-700 hover:bg-slate-50">Sign In</Link>
                      <Link href="/register" onClick={closeDrawer} className="rounded-xl bg-slate-950 px-3 py-2.5 text-center text-sm font-semibold text-white hover:bg-slate-800">Create Account</Link>
                    </div>
                  ) : null}

                  <div className="space-y-1">
                    <DrawerLink href="/" onClick={closeDrawer}>Home</DrawerLink>
                    <DrawerLink href="/store" onClick={closeDrawer}>Store</DrawerLink>
                    <DrawerLink href="/#quote-calculator-title" onClick={closeDrawer}>Custom Print Quote</DrawerLink>
                    <DrawerLink href="/cart" onClick={closeDrawer}>Cart</DrawerLink>
                  </div>

                  {isAdmin ? (
                    <div className="mt-6 border-t border-slate-100 pt-5">
                      <p className="mb-3 text-xs font-bold uppercase tracking-[0.14em] text-slate-400">Admin</p>
                      <Link href="/pos" onClick={closeDrawer} className="flex items-center justify-between rounded-xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800">
                        POS Workspace <span aria-hidden="true">↗</span>
                      </Link>
                    </div>
                  ) : null}
                </div>

                {error ? <p role="alert" className="px-5 pb-3 text-sm text-rose-700">{error}</p> : null}
                {!loading && user ? (
                  <div className="border-t border-slate-100 p-5">
                    <button type="button" onClick={handleSignOut} disabled={signingOut} className="w-full rounded-xl border border-slate-200 px-4 py-3 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60">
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
  onClick,
  children,
}: {
  href: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="block rounded-xl px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-950"
    >
      {children}
    </Link>
  );
}
