"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase/client";

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
          data: {
            full_name: fullName,
          },
        },
      });

      if (error) throw error;

      if (data.user) {
        router.push("/login");
      }
    } catch (err: unknown) {
      if (err instanceof TypeError && err.message === "Failed to fetch") {
        setError(
          "Could not connect to Supabase. Check NEXT_PUBLIC_SUPABASE_URL in .env.local and make sure the Supabase project is active.",
        );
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
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) throw error;
    } catch (err: unknown) {
      if (err instanceof TypeError && err.message === "Failed to fetch") {
        setError(
          "Could not connect to Supabase. Check NEXT_PUBLIC_SUPABASE_URL in .env.local and make sure the Supabase project is active.",
        );
      } else {
        setError(err instanceof Error ? err.message : "An error occurred during Google signup");
      }
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen px-4 py-10 sm:px-6 sm:py-16">
      <div className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/10 bg-[#111114] lg:grid-cols-[1.05fr_0.95fr]">
        <div className="relative hidden border-r border-white/10 bg-[radial-gradient(circle_at_top_left,rgba(251,191,36,0.18),transparent_35%),linear-gradient(180deg,#18181b_0%,#111114_100%)] p-10 lg:flex lg:flex-col lg:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-amber-400">YEIN STUDIO</p>
            <h2 className="mt-4 max-w-sm text-4xl font-bold tracking-[-0.04em] text-white">Create your account.</h2>
            <p className="mt-4 max-w-sm text-sm leading-6 text-zinc-400">
              Save your details once and make future orders faster and easier.
            </p>
          </div>
          <div className="space-y-3 text-sm text-zinc-300">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="font-medium text-white">Ready-made & custom</p>
              <p className="mt-1 text-zinc-400">Shop ready pieces or request a custom quote.</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="font-medium text-white">Simple checkout</p>
              <p className="mt-1 text-zinc-400">Your details can be auto-filled next time.</p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-10">
          <Link href="/" className="inline-flex text-sm font-medium text-zinc-400 transition hover:text-white">
            ← Back to home
          </Link>
          <p className="mt-8 text-xs font-semibold tracking-[0.2em] text-amber-400">ACCOUNT</p>
          <h1 className="mt-3 text-4xl font-bold tracking-[-0.03em] text-white">Create account</h1>
          <p className="mt-2 text-sm leading-6 text-zinc-400">
            Join Yein Studio for a smoother checkout and order experience.
          </p>

          <form
            className="mt-8 space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              void handleRegister();
            }}
          >
            <label className="block text-sm font-medium text-zinc-300">
              Full name
              <input
                type="text"
                required
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-2 block h-12 w-full rounded-xl border border-white/15 bg-[#18181b] px-4 text-white shadow-sm outline-none transition placeholder:text-zinc-500 focus:border-white/35 focus:ring-2 focus:ring-white/10"
                placeholder="Your name"
                autoComplete="name"
              />
            </label>

            <label className="block text-sm font-medium text-zinc-300">
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-2 block h-12 w-full rounded-xl border border-white/15 bg-[#18181b] px-4 text-white shadow-sm outline-none transition placeholder:text-zinc-500 focus:border-white/35 focus:ring-2 focus:ring-white/10"
                placeholder="you@example.com"
                autoComplete="email"
              />
            </label>

            <label className="block text-sm font-medium text-zinc-300">
              Password
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-2 block h-12 w-full rounded-xl border border-white/15 bg-[#18181b] px-4 text-white shadow-sm outline-none transition placeholder:text-zinc-500 focus:border-white/35 focus:ring-2 focus:ring-white/10"
                placeholder="Create a password"
                minLength={6}
                autoComplete="new-password"
              />
              <p className="mt-2 text-xs text-zinc-500">At least 6 characters.</p>
            </label>

            {error ? <p role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</p> : null}

            <Button
              type="submit"
              disabled={loading || !email || !password || !fullName}
              className="w-full"
            >
              {loading ? "Creating account..." : "Create account"}
            </Button>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-white/10"></div>
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="bg-[#111114] px-3 text-zinc-500">Or continue with</span>
              </div>
            </div>

            <Button
              type="button"
              onClick={handleGoogleSignup}
              disabled={loading}
              variant="outline"
              className="w-full border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
            >
              <svg className="mr-2 h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
              </svg>
              Continue with Google
            </Button>
          </form>

          <p className="mt-8 text-center text-sm text-zinc-400">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-white hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
