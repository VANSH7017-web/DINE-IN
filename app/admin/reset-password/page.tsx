"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: password
      });

      if (updateError) throw updateError;

      toast.success("Password updated successfully! Please log in.");
      router.replace("/admin/login");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not update password.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh bg-ink text-paper flex items-center justify-center px-6 py-16">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md bg-char/60 border border-paper/10 rounded-2xl p-8"
      >
        <h1 className="font-display font-700 text-3xl mb-1">Reset password</h1>
        <p className="text-paper/60 text-sm mb-8">Enter your new password below.</p>

        <label className="block text-sm mb-1 text-paper/70">New Password</label>
        <input
          required
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full mb-4 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
        />

        <label className="block text-sm mb-1 text-paper/70">Re-enter Password</label>
        <input
          required
          type="password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          className="w-full mb-2 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
        />

        {error && <p className="text-chili text-sm mt-2">{error}</p>}

        <button
          disabled={loading}
          className="w-full mt-6 bg-saffron text-ink font-semibold py-3 rounded-full disabled:opacity-50 transition"
        >
          {loading ? "Updating…" : "Update Password"}
        </button>
      </form>
    </main>
  );
}
