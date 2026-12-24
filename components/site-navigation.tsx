"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Menu, ShoppingCart, UserRound, X } from "lucide-react";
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
      <nav className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link href="/" className="group inline-flex min-w-0 items-center gap-2.5 text-ink" aria-label="Yein Studio home">
            <BrandLogo className="size-8 shrink-0 rounded-md transition group-hover:opacity-90" />
            <span className="min-w-0">
              <span className="flex items-baseline gap-1.5 leading-none">
                <span className="font-display text-sm font-bold tracking-[0.14em] text-ink">YEIN</span>
                <span className="hidden font-mono text-[10px] tracking-[0.14em] text-brass-strong sm:inline">{`// LAB`}</span>
              </span>
              <span className="mt-0.5 block font-mono text-[9px] uppercase tracking-[0.22em] text-ink-soft">
                3D Fabrication
              </span>
            </span>
          </Link>

          <div className="hidden items-center gap-1 md:flex">
            <Link
              href="/store"
              className={`rounded-md px-3.5 py-2 font-mono text-xs font-medium uppercase tracking-[0.12em] transition ${
                pathname === "/store"
                  ? "border border-brass/40 bg-brass-soft text-brass-strong"
                  : "border border-transparent text-ink-soft hover:border-line-strong hover:bg-surface hover:text-ink"
              }`}
            >
              Store
            </Link>
            <Link
              href="/#quote-calculator-title"
              className="rounded-md border border-transparent px-3.5 py-2 font-mono text-xs font-medium uppercase tracking-[0.12em] text-ink-soft transition hover:border-line-strong hover:bg-surface hover:text-ink"
            >
              Quote
            </Link>
            {isAdmin ? (
              <Link
                href="/pos"
                className="inline-flex items-center gap-1 rounded-md border border-brass/35 bg-brass-soft px-3 py-2 font-mono text-xs font-semibold uppercase tracking-[0.1em] text-brass-strong transition hover:bg-brass hover:text-night"
              >
                POS <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {!loading && !user ? (
              <Link
                href="/login"
                className="hidden h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-ink transition hover:border-ink/40 hover:bg-surface-elevated md:inline-flex"
              >
                <UserRound size={13} aria-hidden="true" />
                Sign In
              </Link>
            ) : !loading && user ? (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="hidden h-9 items-center gap-2 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-medium text-ink transition hover:border-brass/50 md:inline-flex"
                aria-label="Open account menu"
              >
                <span className="grid size-6 place-items-center rounded bg-brass font-mono text-[11px] font-bold text-night">
                  {accountInitial}
                </span>
                <span className="max-w-28 truncate">{accountName}</span>
              </button>
            ) : null}

            <Link
              href="/cart"
              aria-label={`Shopping bag, ${itemCount} ${itemCount === 1 ? "item" : "items"}`}
              className={`relative inline-flex h-9 items-center gap-2 rounded-lg border px-2.5 font-mono text-xs font-semibold transition ${
                pathname === "/cart"
                  ? "border-brass bg-brass text-night"
                  : "border-line-strong bg-surface text-ink hover:border-ink/40 hover:bg-surface-elevated"
              }`}
            >
              <ShoppingCart size={15} aria-hidden="true" />
              <span className="tabular-nums">{itemCount > 99 ? "99+" : itemCount}</span>
            </Link>

            <button
              type="button"
              aria-label={drawerOpen ? "Close menu" : "Open menu"}
              aria-expanded={drawerOpen}
              aria-controls="site-menu-drawer"
              onClick={() => setDrawerOpen((open) => !open)}
              className="inline-flex size-9 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink transition hover:bg-surface-elevated md:hidden"
            >
              {drawerOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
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
                className="fixed inset-0 h-full w-full bg-night/80 backdrop-blur-[2px]"
              />
              <aside
                id="site-menu-drawer"
                role="dialog"
                aria-modal="true"
                aria-label="Site menu"
                className="animate-drawer-in fixed bottom-0 right-0 top-0 flex w-full max-w-[340px] flex-col overflow-y-auto border-l border-line-strong bg-surface text-ink shadow-2xl shadow-black/70"
              >
                <div className="flex h-16 items-center justify-between border-b border-line px-5">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-soft">
                    Navigation
                  </span>
                  <button
                    type="button"
                    aria-label="Close menu"
                    onClick={closeDrawer}
                    className="grid size-9 shrink-0 place-items-center rounded-lg border border-line-strong bg-surface-muted text-ink transition hover:bg-surface-elevated"
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                </div>

                <div className="flex-1 p-5">
                  {!loading && user ? (
                    <div className="mb-5 flex items-center gap-3 rounded-lg border border-line-strong bg-paper p-3.5">
                      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-brass font-mono text-base font-bold text-night">
                        {accountInitial}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">{accountName}</p>
                        {user.email ? <p className="truncate font-mono text-[10px] text-ink-soft">{user.email}</p> : null}
                      </div>
                      {isAdmin ? (
                        <span className="rounded border border-brass/35 bg-brass-soft px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.1em] text-brass-strong">
                          Admin
                        </span>
                      ) : null}
                    </div>
                  ) : !loading ? (
                    <div className="mb-5 grid grid-cols-2 gap-2">
                      <Link
                        href="/login"
                        onClick={closeDrawer}
                        className="inline-flex h-10 items-center justify-center rounded-lg border border-line-strong bg-paper px-3 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-ink transition hover:bg-surface-elevated"
                      >
                        Sign In
                      </Link>
                      <Link
                        href="/register"
                        onClick={closeDrawer}
                        className="inline-flex h-10 items-center justify-center rounded-lg bg-brass px-3 font-mono text-xs font-semibold uppercase tracking-[0.08em] text-night transition hover:bg-brass-bright"
                      >
                        Register
                      </Link>
                    </div>
                  ) : null}

                  <div className="space-y-1">
                    <DrawerLink href="/" code="01" active={pathname === "/"} onClick={closeDrawer}>Home</DrawerLink>
                    <DrawerLink href="/store" code="02" active={pathname === "/store"} onClick={closeDrawer}>Store Catalog</DrawerLink>
                    <DrawerLink href="/#quote-calculator-title" code="03" active={false} onClick={closeDrawer}>Custom Quote</DrawerLink>
                    <DrawerLink href="/cart" code="04" active={pathname === "/cart"} onClick={closeDrawer}>Cart ({itemCount})</DrawerLink>
                  </div>

                  {isAdmin ? (
                    <div className="mt-6 border-t border-line pt-5">
                      <p className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-soft">
                        Studio Terminal
                      </p>
                      <Link
                        href="/pos"
                        onClick={closeDrawer}
                        className="flex h-11 items-center justify-between rounded-lg bg-brass px-4 font-mono text-xs font-bold uppercase tracking-[0.1em] text-night transition hover:bg-brass-bright"
                      >
                        Open POS Workspace
                        <ArrowUpRight size={15} aria-hidden="true" />
                      </Link>
                    </div>
                  ) : null}
                </div>

                {error ? <p role="alert" className="px-5 pb-3 text-xs text-rose-300">{error}</p> : null}
                {!loading && user ? (
                  <div className="border-t border-line p-5">
                    <button
                      type="button"
                      onClick={handleSignOut}
                      disabled={signingOut}
                      className="h-10 w-full rounded-lg border border-line-strong bg-paper px-4 text-left font-mono text-xs font-semibold uppercase tracking-[0.1em] text-ink-soft transition hover:border-rose-500/40 hover:text-rose-300 disabled:opacity-50"
                    >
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
  code,
  active,
  onClick,
  children,
}: {
  href: string;
  code: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-sm font-medium transition ${
        active
          ? "border-brass/40 bg-brass-soft text-brass-strong"
          : "border-transparent text-ink-soft hover:border-line hover:bg-surface-elevated hover:text-ink"
      }`}
    >
      <span className="font-mono text-[10px] tracking-[0.1em] opacity-60">{code}</span>
      <span>{children}</span>
    </Link>
  );
}
