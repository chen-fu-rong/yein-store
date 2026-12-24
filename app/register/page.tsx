"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/brand-logo";
import { supabase } from "@/lib/supabase/client";

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleRegister() {
    try {
      if (!supabase) {
        setError("Supabase is not configured yet. Add your environment variables to enable registration.");
        return;
      }

      setLoading(true);
      setError("");

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName },
        },
      });

      if (error) throw error;
      if (data.user) router.push("/login");
    } catch (err: unknown) {
      if (err instanceof TypeError && err.message === "Failed to fetch") {
        setError("Could not connect to Supabase. Check NEXT_PUBLIC_SUPABASE_URL in .env.local.");
      } else {
        setError(err instanceof Error ? err.message : "An error occurred during registration");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleSignup() {
    try {
      if (!supabase) {
        setError("Supabase is not configured yet. Add your environment variables to enable registration.");
        return;
      }

      setLoading(true);
      setError("");

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });

      if (error) throw error;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An error occurred during Google signup");
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-[calc(100vh-8rem)] place-items-center bg-paper px-4 py-10 text-ink sm:px-6">
      <div className="cad-frame mx-auto grid w-full max-w-4xl overflow-hidden rounded-xl border border-line-strong bg-surface lg:grid-cols-[0.9fr_1.1fr]">
        <div className="dark-surface studio-grid-dark hidden flex-col justify-between border-r border-line bg-night p-8 text-cream lg:flex">
          <div>
            <div className="flex items-center gap-2.5">
              <BrandLogo className="size-9 rounded-md" />
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.18em] text-brass-strong">
                Yein Studio
              </span>
            </div>
            <h2 className="mt-6 text-3xl font-bold tracking-[-0.035em] text-cream">
              Create your account.
            </h2>
            <p className="mt-3 text-sm leading-6 text-ink-soft">
              Save your contact info once so every future order checks out in seconds.
            </p>
          </div>
          <div className="space-y-2 font-mono text-[11px]">
            <div className="rounded-lg border border-line bg-surface/60 p-3">
              <p className="font-semibold text-cream">READY-MADE &amp; CUSTOM</p>
              <p className="mt-0.5 text-ink-soft">Store orders &amp; bespoke print quotes</p>
            </div>
            <div className="rounded-lg border border-line bg-surface/60 p-3">
              <p className="font-semibold text-cream">FASTER CHECKOUT</p>
              <p className="mt-0.5 text-ink-soft">Details auto-fill on your next order</p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-9">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-soft transition hover:text-brass-strong"
          >
            <ArrowLeft size={12} aria-hidden="true" /> Home
          </Link>
          <p className="mt-6 font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-brass-strong">
            New Account
          </p>
          <h1 className="mt-1.5 text-3xl font-bold tracking-[-0.035em] text-ink">Register</h1>

          <form
            className="mt-6 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void handleRegister();
            }}
          >
            <label className="block text-xs font-semibold text-ink">
              Full name
              <input
                type="text"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 block h-11 w-full rounded-lg border border-line-strong bg-paper px-3.5 text-sm text-ink outline-none transition placeholder:text-ink-faint focus:border-brass focus:ring-1 focus:ring-brass/40"
                placeholder="Your name"
                autoComplete="name"
              />
            </label>

            <label className="block text-xs font-semibold text-ink">
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 block h-11 w-full rounded-lg border border-line-strong bg-paper px-3.5 text-sm text-ink outline-none transition placeholder:text-ink-faint focus:border-brass focus:ring-1 focus:ring-brass/40"
                placeholder="you@example.com"
                autoComplete="email"
              />
            </label>

            <label className="block text-xs font-semibold text-ink">
              Password
              <span className="relative mt-1.5 block">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block h-11 w-full rounded-lg border border-line-strong bg-paper pl-3.5 pr-10 text-sm text-ink outline-none transition placeholder:text-ink-faint focus:border-brass focus:ring-1 focus:ring-brass/40"
                  placeholder="At least 6 characters"
                  minLength={6}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 grid w-10 place-items-center text-ink-soft hover:text-ink"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </span>
            </label>

            {error ? (
              <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </p>
            ) : null}

            <Button
              type="submit"
              variant="accent"
              size="lg"
              disabled={loading || !email || !password || !fullName}
              className="w-full font-mono text-xs uppercase tracking-[0.1em]"
            >
              {loading ? "Creating account…" : "Create Account"}
            </Button>

            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-line" />
              </div>
              <div className="relative flex justify-center font-mono text-[10px] uppercase tracking-[0.12em]">
                <span className="bg-surface px-3 text-ink-faint">Or</span>
              </div>
            </div>

            <Button
              type="button"
              onClick={handleGoogleSignup}
              disabled={loading}
              variant="outline"
              size="lg"
              className="w-full font-mono text-xs uppercase tracking-[0.08em]"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              Continue with Google
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-ink-soft">
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-brass-strong underline-offset-2 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
