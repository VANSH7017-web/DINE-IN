"use client";

import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";
import { Spinner } from "@/components/ui/Spinner";

type Step = "phone" | "otp";

export function OtpModal({
  onVerified,
  onClose
}: {
  onVerified: (phone: string) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>("phone");
  const [countryCode, setCountryCode] = useState("+91");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  const fullPhone = `${countryCode}${phone.replace(/\D/g, "")}`;

  function startResendTimer() {
    setResendIn(30);
    const interval = setInterval(() => {
      setResendIn((s) => {
        if (s <= 1) {
          clearInterval(interval);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
  }

  async function sendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (phone.replace(/\D/g, "").length < 7) {
      setError("Enter a valid phone number.");
      return;
    }

    setLoading(true);
    const { error: otpError } = await supabase.auth.signInWithOtp({ phone: fullPhone });
    setLoading(false);

    if (otpError) {
      setError(
        otpError.message.includes("provider")
          ? "SMS is not configured for this restaurant yet. Contact staff."
          : otpError.message
      );
      toast.error("Could not send the code.");
      return;
    }

    toast.success(`Code sent to ${fullPhone}`);
    setStep("otp");
    startResendTimer();
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (otp.trim().length < 4) {
      setError("Enter the code you received.");
      return;
    }

    setLoading(true);
    const { error: verifyError } = await supabase.auth.verifyOtp({
      phone: fullPhone,
      token: otp.trim(),
      type: "sms"
    });
    setLoading(false);

    if (verifyError) {
      setError("That code didn't match. Check it and try again.");
      return;
    }

    toast.success("Phone verified.");
    onVerified(fullPhone);
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center">
      <div className="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl p-6 animate-slideUp">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-display font-700 text-xl">
            {step === "phone" ? "Verify your number" : "Enter the code"}
          </h2>
          <button onClick={onClose} className="text-char/40 hover:text-char text-2xl leading-none">
            &times;
          </button>
        </div>
        <p className="text-sm text-char/50 mb-6">
          {step === "phone"
            ? "Verify your number once — then you can order anytime during your visit."
            : `We sent a 6-digit code to ${fullPhone}.`}
        </p>

        {step === "phone" ? (
          <form onSubmit={sendOtp}>
            <div className="flex gap-2 mb-4">
              <input
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="w-20 rounded-lg border border-char/15 px-3 py-2.5 outline-none focus:border-chili"
              />
              <input
                required
                type="tel"
                inputMode="numeric"
                autoFocus
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98765 43210"
                className="flex-1 rounded-lg border border-char/15 px-4 py-2.5 outline-none focus:border-chili"
              />
            </div>
            {error && <p className="text-chili text-sm mb-4">{error}</p>}
            <button
              disabled={loading}
              className="w-full bg-ink text-paper font-semibold py-3 rounded-full disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading && <Spinner className="w-4 h-4" />}
              {loading ? "Sending…" : "Send code"}
            </button>
          </form>
        ) : (
          <form onSubmit={verifyOtp}>
            <input
              required
              autoFocus
              inputMode="numeric"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="123456"
              className="w-full mb-4 rounded-lg border border-char/15 px-4 py-3 text-center text-2xl tracking-[0.5em] outline-none focus:border-chili"
            />
            {error && <p className="text-chili text-sm mb-4">{error}</p>}
            <button
              disabled={loading}
              className="w-full bg-ink text-paper font-semibold py-3 rounded-full disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {loading && <Spinner className="w-4 h-4" />}
              {loading ? "Verifying…" : "Verify & continue"}
            </button>
            <button
              type="button"
              disabled={resendIn > 0}
              onClick={sendOtp}
              className="w-full mt-3 text-sm text-char/50 disabled:opacity-40"
            >
              {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
