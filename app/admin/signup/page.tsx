// app/admin/signup/page.tsx
"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { supabase } from "@/lib/supabase/client";

function slugify(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// Pulls a readable message out of any Supabase/Postgres error shape and
// logs the full object so the real cause is never hidden.
function describeError(step: string, err: unknown): string {
  console.error(`[signup:${step}]`, err);
  if (err && typeof err === "object") {
    const e = err as { message?: string; code?: string; details?: string; hint?: string };
    const parts = [e.message, e.code ? `(code: ${e.code})` : null, e.details, e.hint]
      .filter(Boolean)
      .join(" — ");
    if (parts) return `[${step}] ${parts}`;
  }
  return `[${step}] ${err instanceof Error ? err.message : "Unknown error"}`;
}

const PASSWORD_RULES = [
  { key: "length", label: "At least 8 characters", test: (p: string) => p.length >= 8 },
  { key: "upper", label: "One uppercase letter", test: (p: string) => /[A-Z]/.test(p) },
  { key: "lower", label: "One lowercase letter", test: (p: string) => /[a-z]/.test(p) },
  { key: "number", label: "One number", test: (p: string) => /[0-9]/.test(p) },
  { key: "special", label: "One special character", test: (p: string) => /[^A-Za-z0-9]/.test(p) }
];

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export default function SignupPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [account, setAccount] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: ""
  });
  const [restaurant, setRestaurant] = useState({
    name: "",
    phone: "",
    address: ""
  });

  const passedRules = useMemo(
    () => PASSWORD_RULES.map((rule) => ({ ...rule, passed: rule.test(account.password) })),
    [account.password]
  );
  const passwordStrong = passedRules.every((r) => r.passed);

  function validateStep1(): string | null {
    if (!account.fullName.trim()) return "Enter your full name.";
    if (!isValidEmail(account.email)) return "Enter a valid email address.";
    if (!account.phone.trim() || account.phone.trim().length < 7) return "Enter a valid phone number.";
    if (!passwordStrong) return "Your password doesn't meet all the requirements yet.";
    if (account.password !== account.confirmPassword) return "Passwords don't match.";
    return null;
  }

  function handleContinue(e: React.FormEvent) {
    e.preventDefault();
    const validationError = validateStep1();
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setStep(2);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!restaurant.name.trim()) {
      setError("Enter your restaurant name.");
      return;
    }
    if (!restaurant.phone.trim()) {
      setError("Enter your restaurant's phone number.");
      return;
    }
    if (!restaurant.address.trim()) {
      setError("Enter your restaurant's address.");
      return;
    }

    setLoading(true);
    try {
      // 1. Create the auth user
      console.log("[signup] step 1: signUp", { email: account.email });
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: account.email,
        password: account.password
      });
      if (authError) throw new Error(describeError("auth.signUp", authError));
      if (!authData.user) throw new Error("[auth.signUp] No user returned.");
      console.log("[signup] user created:", authData.user.id, "session present:", !!authData.session);

      // 2. Confirm we have a live session (RLS needs auth.uid() to be set)
      let session = authData.session;
      if (!session) {
        console.log("[signup] no session from signUp, trying signInWithPassword…");
        const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
          email: account.email,
          password: account.password
        });
        if (signInError || !signInData.session) {
          throw new Error(
            signInError
              ? describeError("auth.signInWithPassword", signInError)
              : "Account exists but no session could be started. If email confirmation is required, confirm the email first, then use /admin/login."
          );
        }
        session = signInData.session;
      }
      console.log("[signup] session confirmed for user:", session.user.id);

      // 3. Create the restaurant
      const slug = slugify(restaurant.name) || `restaurant-${Date.now()}`;
      console.log("[signup] step 3: insert restaurant", { slug });
      const { data: restaurantRow, error: restaurantError } = await supabase
        .from("restaurants")
        .insert({
          name: restaurant.name.trim(),
          slug,
          phone: restaurant.phone.trim(),
          address: restaurant.address.trim()
        })
        .select()
        .single();
      if (restaurantError) {
        // Most common cause: the "authenticated create restaurant" INSERT
        // policy is missing/misconfigured, or the slug already exists.
        throw new Error(describeError("insert restaurants", restaurantError));
      }
      console.log("[signup] restaurant created:", restaurantRow.id);

      // 4. Link this user to the restaurant as its owner
      console.log("[signup] step 4: insert staff row", {
        userId: session.user.id,
        restaurantId: restaurantRow.id
      });
      const { error: staffError } = await supabase.from("staff").insert({
        id: session.user.id,
        restaurant_id: restaurantRow.id,
        full_name: account.fullName.trim(),
        phone: account.phone.trim(),
        role: "owner"
      });
      if (staffError) {
        throw new Error(describeError("insert staff", staffError));
      }
      console.log("[signup] staff row created — done");

      toast.success("Restaurant created. Welcome aboard!");
      router.push(`/admin/${slug}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      console.error("[signup] FAILED:", message);
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-dvh bg-ink text-paper flex items-center justify-center px-6 py-16">
      <div className="w-full max-w-md bg-char/60 border border-paper/10 rounded-2xl p-8">
        <h1 className="font-display font-700 text-3xl mb-1">Set up your restaurant</h1>
        <p className="text-paper/60 text-sm mb-2">Takes about a minute. No credit card.</p>

        {/* Step indicator */}
        <div className="flex items-center gap-2 mb-8 mt-6">
          <div className={`flex items-center gap-2 text-xs ${step === 1 ? "text-saffron" : "text-paper/50"}`}>
            <span
              className={`w-5 h-5 rounded-full grid place-items-center text-[11px] font-semibold ${
                step === 1 ? "bg-saffron text-ink" : "bg-paper/10"
              }`}
            >
              1
            </span>
            Your account
          </div>
          <div className="flex-1 h-px bg-paper/15" />
          <div className={`flex items-center gap-2 text-xs ${step === 2 ? "text-saffron" : "text-paper/50"}`}>
            <span
              className={`w-5 h-5 rounded-full grid place-items-center text-[11px] font-semibold ${
                step === 2 ? "bg-saffron text-ink" : "bg-paper/10"
              }`}
            >
              2
            </span>
            Restaurant details
          </div>
        </div>

        {step === 1 ? (
          <form onSubmit={handleContinue}>
            <label className="block text-sm mb-1 text-paper/70">Full name</label>
            <input
              required
              value={account.fullName}
              onChange={(e) => setAccount((f) => ({ ...f, fullName: e.target.value }))}
              className="w-full mb-4 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
              placeholder="Asha Rao"
            />

            <label className="block text-sm mb-1 text-paper/70">Email</label>
            <input
              required
              type="email"
              value={account.email}
              onChange={(e) => setAccount((f) => ({ ...f, email: e.target.value }))}
              className="w-full mb-4 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
              placeholder="owner@restaurant.com"
            />

            <label className="block text-sm mb-1 text-paper/70">Phone number</label>
            <input
              required
              type="tel"
              value={account.phone}
              onChange={(e) => setAccount((f) => ({ ...f, phone: e.target.value }))}
              className="w-full mb-4 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
              placeholder="+91 98765 43210"
            />

            <label className="block text-sm mb-1 text-paper/70">Password</label>
            <input
              required
              type="password"
              value={account.password}
              onChange={(e) => setAccount((f) => ({ ...f, password: e.target.value }))}
              className="w-full mb-2 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
              placeholder="Create a strong password"
            />

            <ul className="mb-4 grid grid-cols-1 gap-1">
              {passedRules.map((rule) => (
                <li
                  key={rule.key}
                  className={`flex items-center gap-1.5 text-xs ${
                    rule.passed ? "text-basil" : "text-paper/40"
                  }`}
                >
                  {rule.passed ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                  {rule.label}
                </li>
              ))}
            </ul>

            <label className="block text-sm mb-1 text-paper/70">Confirm password</label>
            <input
              required
              type="password"
              value={account.confirmPassword}
              onChange={(e) => setAccount((f) => ({ ...f, confirmPassword: e.target.value }))}
              className="w-full mb-2 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
              placeholder="Re-enter password"
            />

            {error && (
              <p className="text-chili text-sm mt-2 whitespace-pre-wrap break-words">{error}</p>
            )}

            <button className="w-full mt-6 bg-saffron text-ink font-semibold py-3 rounded-full">
              Continue
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit}>
            <label className="block text-sm mb-1 text-paper/70">Restaurant name</label>
            <input
              required
              value={restaurant.name}
              onChange={(e) => setRestaurant((f) => ({ ...f, name: e.target.value }))}
              className="w-full mb-4 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
              placeholder="Spice Route"
            />

            <label className="block text-sm mb-1 text-paper/70">Restaurant phone number</label>
            <input
              required
              type="tel"
              value={restaurant.phone}
              onChange={(e) => setRestaurant((f) => ({ ...f, phone: e.target.value }))}
              className="w-full mb-4 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none"
              placeholder="+91 98765 43210"
            />

            <label className="block text-sm mb-1 text-paper/70">Address</label>
            <textarea
              required
              value={restaurant.address}
              onChange={(e) => setRestaurant((f) => ({ ...f, address: e.target.value }))}
              className="w-full mb-2 rounded-lg bg-ink border border-paper/20 px-4 py-2.5 focus:border-saffron outline-none resize-none"
              placeholder="123 MG Road, Bengaluru"
              rows={3}
            />

            {error && (
              <p className="text-chili text-sm mt-2 whitespace-pre-wrap break-words">{error}</p>
            )}

            <div className="flex gap-3 mt-6">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                className="px-5 py-3 rounded-full border border-paper/20 text-sm font-medium"
              >
                Back
              </button>
              <button
                disabled={loading}
                className="flex-1 bg-saffron text-ink font-semibold py-3 rounded-full disabled:opacity-50"
              >
                {loading ? "Creating…" : "Create account"}
              </button>
            </div>
          </form>
        )}

        <p className="text-paper/50 text-sm mt-6 text-center">
          Already have an account?{" "}
          <a href="/admin/login" className="text-saffron">
            Log in
          </a>
        </p>
      </div>
    </main>
  );
}