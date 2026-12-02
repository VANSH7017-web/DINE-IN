"use client";

import { useEffect, useState } from "react";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner } from "@/components/ui/Spinner";
import { formatMoney } from "@/lib/utils";
import { format } from "date-fns";
import { Wallet, LogIn, LogOut, Banknote } from "lucide-react";
import { toast } from "sonner";

export default function CashRegisterPage({ params }: { params: { slug: string } }) {
  const { loading: authLoading, restaurant, user } = useStaffSession(params.slug);
  const [activeSession, setActiveSession] = useState<any | null>(null);
  const [movements, setMovements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  
  const [openingCash, setOpeningCash] = useState("");
  const [actualClosingCash, setActualClosingCash] = useState("");

  const loadSession = async () => {
    if (!restaurant) return;
    try {
      const { data: session } = await supabase
        .from("cash_sessions")
        .select("*")
        .eq("restaurant_id", restaurant.id)
        .is("closed_at", null)
        .order("opened_at", { ascending: false })
        .limit(1)
        .single();
      
      setActiveSession(session || null);

      if (session) {
        const { data: movs } = await supabase
          .from("cash_movements")
          .select("*")
          .eq("cash_session_id", session.id)
          .order("created_at", { ascending: true });
        setMovements(movs || []);
      } else {
        setMovements([]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSession();
  }, [restaurant]);

  const handleOpenRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restaurant || !user) return;
    const amount = parseFloat(openingCash);
    if (isNaN(amount) || amount < 0) return toast.error("Invalid amount");

    setProcessing(true);
    try {
      const { error } = await supabase.from("cash_sessions").insert({
        restaurant_id: restaurant.id,
        opened_by: user.id,
        opening_cash: amount
      });
      if (error) throw error;
      toast.success("Cash register opened!");
      setOpeningCash("");
      loadSession();
    } catch (err: any) {
      toast.error(err.message || "Failed to open register");
    } finally {
      setProcessing(false);
    }
  };

  const handleCloseRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !user) return;
    const amount = parseFloat(actualClosingCash);
    if (isNaN(amount) || amount < 0) return toast.error("Invalid amount");

    const expectedCash = activeSession.opening_cash + movements.reduce((sum, m) => {
      if (m.type === 'sale') return sum + m.amount;
      if (m.type === 'refund' || m.type === 'withdrawal') return sum - m.amount;
      return sum + m.amount;
    }, 0);

    setProcessing(true);
    try {
      const { error } = await supabase.from("cash_sessions").update({
        closed_by: user.id,
        closed_at: new Date().toISOString(),
        expected_closing_cash: expectedCash,
        actual_closing_cash: amount,
        variance: amount - expectedCash
      }).eq("id", activeSession.id);
      
      if (error) throw error;
      toast.success("Cash register closed successfully!");
      setActualClosingCash("");
      loadSession();
    } catch (err: any) {
      toast.error(err.message || "Failed to close register");
    } finally {
      setProcessing(false);
    }
  };

  const handleManualAdd = async () => {
    if (!activeSession) return;
    const amt = prompt("Amount to add (Manual entry):");
    if (!amt) return;
    const num = parseFloat(amt);
    if (isNaN(num) || num <= 0) return alert("Invalid amount");
    const ref = prompt("Reference/Note:");

    const { error } = await supabase.from("cash_movements").insert({
      cash_session_id: activeSession.id,
      amount: num,
      type: "manual",
      reference: ref
    });
    if (error) return toast.error("Error adding cash");
    toast.success("Cash added");
    loadSession();
  };

  const handleWithdrawal = async () => {
    if (!activeSession) return;
    const amt = prompt("Amount to withdraw:");
    if (!amt) return;
    const num = parseFloat(amt);
    if (isNaN(num) || num <= 0) return alert("Invalid amount");
    const ref = prompt("Reference/Reason (e.g., Supplier payment):");

    const { error } = await supabase.from("cash_movements").insert({
      cash_session_id: activeSession.id,
      amount: num,
      type: "withdrawal",
      reference: ref
    });
    if (error) return toast.error("Error withdrawing cash");
    toast.success("Cash withdrawn");
    loadSession();
  };

  if (authLoading || !restaurant) {
    return <div className="min-h-dvh grid place-items-center bg-ink text-paper"><Spinner className="w-6 h-6" /></div>;
  }

  const expectedCash = activeSession ? activeSession.opening_cash + movements.reduce((sum, m) => {
    if (m.type === 'sale') return sum + m.amount;
    if (m.type === 'refund' || m.type === 'withdrawal') return sum - m.amount;
    return sum + m.amount;
  }, 0) : 0;

  return (
    <main className="min-h-dvh bg-paper pb-24">
      <div className="max-w-4xl mx-auto px-6 py-8">
        <div className="mb-8">
          <h1 className="font-display font-700 text-3xl flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center text-green-600">
              <Wallet className="w-5 h-5" />
            </div>
            Cash Register
          </h1>
          <p className="text-char/50 mt-1 text-sm">Manage daily cash float, sales, and withdrawals.</p>
        </div>

        {loading ? (
          <div className="py-20 flex justify-center"><Spinner className="w-6 h-6" /></div>
        ) : !activeSession ? (
          <div className="bg-white p-8 rounded-3xl border border-char/10 shadow-sm max-w-md mx-auto text-center">
            <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <Banknote className="w-8 h-8 text-char/40" />
            </div>
            <h2 className="font-display font-700 text-xl mb-2">Register is Closed</h2>
            <p className="text-sm text-char/60 mb-6">Open the register with an initial cash float to start accepting cash payments.</p>
            
            <form onSubmit={handleOpenRegister}>
              <div className="mb-4 text-left">
                <label className="block text-sm font-semibold mb-2">Opening Cash Balance</label>
                <input
                  type="number"
                  step="0.01"
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value)}
                  placeholder="e.g. 500"
                  required
                  className="w-full px-4 py-3 rounded-xl border border-char/20 focus:outline-none focus:ring-2 focus:ring-green-200"
                />
              </div>
              <button
                type="submit"
                disabled={processing}
                className="w-full bg-basil text-white font-semibold py-3 rounded-xl hover:bg-basil/90 transition flex items-center justify-center gap-2"
              >
                {processing ? <Spinner className="w-5 h-5" /> : <LogIn className="w-5 h-5" />}
                Open Register
              </button>
            </form>
          </div>
        ) : (
          <div className="grid md:grid-cols-3 gap-6">
            
            {/* Status Panel */}
            <div className="md:col-span-1 space-y-6">
              <div className="bg-white p-6 rounded-3xl border border-char/10 shadow-sm">
                <h3 className="font-display font-700 text-lg mb-6">Current Session</h3>
                
                <div className="space-y-4 mb-8">
                  <div>
                    <p className="text-xs text-char/50 uppercase">Opened At</p>
                    <p className="font-medium text-sm">{format(new Date(activeSession.opened_at), "MMM d, h:mm a")}</p>
                  </div>
                  <div>
                    <p className="text-xs text-char/50 uppercase">Opening Cash</p>
                    <p className="font-semibold">{formatMoney(activeSession.opening_cash, restaurant.currency)}</p>
                  </div>
                  <div className="pt-4 border-t border-char/10">
                    <p className="text-xs text-char/50 uppercase">Expected Cash in Drawer</p>
                    <p className="font-display font-800 text-3xl text-emerald-600 mt-1">
                      {formatMoney(expectedCash, restaurant.currency)}
                    </p>
                  </div>
                </div>

                <form onSubmit={handleCloseRegister} className="border-t border-char/10 pt-6">
                  <div className="mb-4">
                    <label className="block text-sm font-semibold mb-2 text-char/80">Actual Closing Cash</label>
                    <input
                      type="number"
                      step="0.01"
                      value={actualClosingCash}
                      onChange={(e) => setActualClosingCash(e.target.value)}
                      placeholder="Count the drawer..."
                      required
                      className="w-full px-4 py-3 rounded-xl border border-char/20 focus:outline-none focus:ring-2 focus:ring-red-200"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={processing}
                    className="w-full bg-red-600 text-white font-semibold py-3 rounded-xl hover:bg-red-700 transition flex items-center justify-center gap-2"
                  >
                    {processing ? <Spinner className="w-5 h-5" /> : <LogOut className="w-5 h-5" />}
                    Close Register
                  </button>
                </form>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={handleManualAdd}
                  className="bg-white border border-char/10 rounded-2xl p-4 text-center hover:bg-char/5 transition"
                >
                  <p className="text-xs font-semibold text-emerald-600">Add Cash</p>
                </button>
                <button
                  onClick={handleWithdrawal}
                  className="bg-white border border-char/10 rounded-2xl p-4 text-center hover:bg-char/5 transition"
                >
                  <p className="text-xs font-semibold text-orange-600">Withdraw</p>
                </button>
              </div>
            </div>

            {/* Movements List */}
            <div className="md:col-span-2">
              <div className="bg-white rounded-3xl border border-char/10 shadow-sm overflow-hidden h-[600px] flex flex-col">
                <div className="p-6 border-b border-char/10 bg-char/5 flex justify-between items-center shrink-0">
                  <h3 className="font-display font-700 text-lg">Cash Movements</h3>
                  <span className="text-xs bg-white px-2 py-1 rounded-md border font-medium text-char/60">{movements.length} records</span>
                </div>
                <div className="overflow-y-auto flex-1 p-0">
                  {movements.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-char/50 text-sm">No cash movements yet</div>
                  ) : (
                    <table className="w-full text-left text-sm">
                      <thead className="sticky top-0 bg-white/90 backdrop-blur-sm shadow-sm z-10 text-xs text-char/50 uppercase">
                        <tr>
                          <th className="px-6 py-3 font-semibold">Time</th>
                          <th className="px-6 py-3 font-semibold">Type</th>
                          <th className="px-6 py-3 font-semibold">Ref</th>
                          <th className="px-6 py-3 font-semibold text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-char/5">
                        {movements.map((mov) => (
                          <tr key={mov.id} className="hover:bg-char/5 transition">
                            <td className="px-6 py-4 text-char/60">{format(new Date(mov.created_at), "h:mm a")}</td>
                            <td className="px-6 py-4">
                              <span className={`px-2 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                                mov.type === 'sale' ? 'bg-emerald-100 text-emerald-700' :
                                mov.type === 'withdrawal' ? 'bg-orange-100 text-orange-700' :
                                mov.type === 'refund' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                              }`}>
                                {mov.type}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-char/70 truncate max-w-[150px]">{mov.reference || "-"}</td>
                            <td className={`px-6 py-4 text-right font-semibold ${
                              ['withdrawal', 'refund'].includes(mov.type) ? 'text-orange-600' : 'text-emerald-600'
                            }`}>
                              {['withdrawal', 'refund'].includes(mov.type) ? "-" : "+"}{formatMoney(mov.amount, restaurant.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>

          </div>
        )}
      </div>
    </main>
  );
}
