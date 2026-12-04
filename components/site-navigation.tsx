"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ShoppingCart } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { useAuth } from "@/components/providers/auth-provider";
import { useCart } from "@/components/providers/cart-provider";
import { supabase } from "@/lib/supabase/client";

export function SiteNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();
  const { itemCount } = useCart();
  const [adminUserId, setAdminUserId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!user || !supabase) return () => { active = false; };

    void Promise.resolve(
      supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle(),
    )
      .then(({ data, error: profileError }) => {
        if (!active) return;
        if (profileError) {
          setAdminUserId(null);
          console.warn("Unable to verify navigation role:", profileError.message);
          return;
        }
        setAdminUserId(data?.role === "admin" ? user.id : null);
      })
      .catch((profileError: unknown) => {
        if (!active) return;
        setAdminUserId(null);
        console.warn("Unable to verify navigation role:", profileError);
      });

    return () => {
      active = false;
    };
  }, [user]);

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

  return (
    <nav className="border-b border-slate-200 bg-white/80 backdrop-blur-sm print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-2 text-lg font-bold text-slate-900">
          <BrandLogo className="size-9 rounded-xl shadow-sm" />
          Yein Store
        </Link>

        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <Link href="/#quote-calculator-title" className="text-sm text-slate-600 hover:text-slate-900">
            Custom print
          </Link>
          <Link href="/store" className="text-sm text-slate-600 hover:text-slate-900">
            Ready-made shop
          </Link>
          <Link
            href="/cart"
            aria-label={`Shopping cart, ${itemCount} ${itemCount === 1 ? "item" : "items"}`}
            className="relative inline-flex size-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <ShoppingCart size={19} aria-hidden="true" />
            <span className="sr-only">Cart</span>
            {itemCount > 0 ? (
              <span className="absolute -right-1.5 -top-1.5 grid min-h-5 min-w-5 place-items-center rounded-full bg-slate-900 px-1 text-[10px] font-bold leading-none text-white">
                {itemCount > 99 ? "99+" : itemCount}
              </span>
            ) : null}
          </Link>
          {!loading && user ? (
            <>
              {adminUserId === user.id ? (
                <>
                  <Link href="/pos" className="text-sm text-slate-600 hover:text-slate-900">
                    POS
                  </Link>
                  <Link href="/admin" className="text-sm text-slate-600 hover:text-slate-900">
                    Admin
                  </Link>
                </>
              ) : null}
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
              >
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </>
          ) : null}

          {!loading && !user ? (
            <>
              <Link href="/login" className="text-sm text-slate-600 hover:text-slate-900">
                Login
              </Link>
              <Link href="/register" className="text-sm text-slate-600 hover:text-slate-900">
                Register
              </Link>
            </>
          ) : null}
        </div>
      </div>

      {error ? (
        <p role="alert" className="mx-auto max-w-7xl px-4 pb-3 text-sm text-rose-700 sm:px-6">
          {error}
        </p>
      ) : null}
    </nav>
  );
}
