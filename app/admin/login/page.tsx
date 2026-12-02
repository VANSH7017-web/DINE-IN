"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password
      });
      if (authError) throw authError;

      const { data: staffRow, error: staffError } = await supabase
        .from("staff")
        .select("role, restaurants(slug)")
        .eq("id", authData.user.id)
        .single();
      if (staffError || !staffRow) {
        throw new Error("This account is not linked to a restaurant yet.");
      }

      const slug = (staffRow as any).restaurants?.slug;
      toast.success("Welcome back!");
      setRedirecting(true);
      if (staffRow.role === "kitchen") {
        router.replace(`/kitchen/${slug}`);
      } else {
        router.replace(`/admin/${slug}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not log in.";
      setError(message);
      toast.error(message);
      setLoading(false);
    }
  }

  if (redirecting) {
    return (
      <main className="min-h-dvh bg-ink text-paper flex items-center justify-center">
        <p className="text-paper/60 text-sm">Taking you to your dashboard…</p>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-ink text-paper flex items-center justify-center px-6 py-16">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-char/60 border border-paper/10 rounded-2xl p-8"
      >
        <h1 className="font-display font-700 text-3xl mb-1">Staff login</h1>
        <p className="text-paper/60 text-sm mb-8">Owners, kitchen and waiter accounts.</p>

        <label className="block text-sm mb-1 text-paper/70">Email</label>
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full mb-4 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
        />

        <label className="block text-sm mb-1 text-paper/70">Password</label>
        <input
          required
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full mb-2 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
        />

        {error && <p className="text-chili text-sm mt-2">{error}</p>}

        <button
          disabled={loading}
          className="w-full mt-6 bg-saffron text-ink font-semibold py-3 rounded-full disabled:opacity-50"
        >
          {loading ? "Logging in…" : "Log in"}
        </button>

        <p className="text-paper/50 text-sm mt-6 text-center">
          New restaurant?{" "}
          <a href="/admin/signup" className="text-saffron">
            Set up here
          </a>
        </p>
      </form>
    </main>
  );
}
