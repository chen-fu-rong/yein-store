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
          "Could not connect to Supabase. Check that your project is active and reachable. If you already tried registering, check whether the account was created before submitting again.",
        );
      } else if (err instanceof Error) {
        setError(err.message || "Registration failed.");
      } else {
        setError("Registration failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
      <div className="glass-card w-full max-w-md rounded-3xl p-6 sm:p-8">
        <h1 className="font-display text-4xl text-[#141311]">Create account</h1>
        <p className="mt-2 text-sm text-[#6c6860]">
          Join the Yein Store and start your custom print request.
        </p>

        <div className="mt-6 space-y-4">
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full name"
            className="w-full rounded-xl border border-black/10 bg-white/70 px-4 py-3 text-[#24211d] outline-none focus:border-[#c86d3b] focus:ring-4 focus:ring-[#c86d3b]/10"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="w-full rounded-xl border border-black/10 bg-white/70 px-4 py-3 text-[#24211d] outline-none focus:border-[#c86d3b] focus:ring-4 focus:ring-[#c86d3b]/10"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-xl border border-black/10 bg-white/70 px-4 py-3 text-[#24211d] outline-none focus:border-[#c86d3b] focus:ring-4 focus:ring-[#c86d3b]/10"
          />

          {error ? (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          ) : null}

          <Button className="w-full rounded-full bg-[#141311] text-white hover:bg-[#35312b]" onClick={handleRegister} disabled={loading}>
            {loading ? "Creating account..." : "Create Account"}
          </Button>

          <p className="text-center text-sm text-[#6c6860]">
            Already have an account? {" "}
            <Link href="/login" className="font-medium text-[#24211d] underline-offset-4 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
