"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function getDestination() {
    const requestedPath = new URLSearchParams(window.location.search).get("next");
    return requestedPath?.startsWith("/") && !requestedPath.startsWith("//")
      ? requestedPath
      : "/";
  }

  async function handleEmailLogin() {
    try {
      if (!supabase) {
        setError("Supabase is not configured yet. Add your environment variables to enable sign in.");
        return;
      }

      setLoading(true);
      setError("");

      const { error } = await supabase.auth.signInWithPassword({ email, password });

      if (error) throw error;

      router.replace(getDestination());
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    try {
      if (!supabase) {
        setError("Supabase is not configured yet. Add your environment variables to enable Google sign in.");
        return;
      }

      setLoading(true);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(getDestination())}`,
        },
      });

      if (error) throw error;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Google login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#111114] p-6 sm:p-8">
        <h1 className="text-4xl font-bold tracking-[-0.03em] text-white">Welcome back</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Sign in to continue your 3D printing order.
        </p>

        <div className="mt-6 space-y-4">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="w-full rounded-xl border border-white/15 bg-[#18181b] px-4 py-3 text-white outline-none placeholder:text-zinc-500 focus:border-white/30"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-xl border border-white/15 bg-[#18181b] px-4 py-3 text-white outline-none placeholder:text-zinc-500 focus:border-white/30"
          />

          {error ? <p className="text-sm text-rose-300">{error}</p> : null}

          <Button className="w-full rounded-full bg-white text-zinc-950 hover:bg-zinc-200" onClick={handleEmailLogin} disabled={loading}>
            {loading ? "Signing in..." : "Sign In"}
          </Button>

          <Button
            variant="outline"
            className="w-full rounded-full border-white/15 bg-white/5 text-white hover:bg-white/10"
            onClick={handleGoogleLogin}
            disabled={loading}
          >
            Continue with Google
          </Button>

          <p className="text-center text-sm text-zinc-400">
            Need an account? {" "}
            <Link href="/register" className="font-medium text-white underline-offset-4 hover:underline">
              Create one
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
