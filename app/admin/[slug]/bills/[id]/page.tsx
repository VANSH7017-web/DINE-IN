"use client";

import { useEffect, useState } from "react";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner } from "@/components/ui/Spinner";
import { formatMoney } from "@/lib/utils";
import { format } from "date-fns";
import { Printer, ArrowLeft, CreditCard, Banknote, Wallet, CheckCircle2, Lock } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import type { Bill, BillItem, Payment } from "@/lib/types";

export default function BillDetailPage({ params }: { params: { slug: string; id: string } }) {
  const { loading: authLoading, restaurant, user } = useStaffSession(params.slug);
  const [bill, setBill] = useState<Bill | null>(null);
  const [items, setItems] = useState<BillItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi" | "card" | "other">("cash");

  const loadBill = async () => {
    if (!restaurant) return;
    try {
      const { data: billData, error: billError } = await supabase
        .from("bills")
        .select("*, dining_sessions(tables(table_number))")
        .eq("id", params.id)
        .single();

      if (billError) throw billError;

      const { data: itemsData } = await supabase
        .from("bill_items")
        .select("*")
        .eq("bill_id", params.id)
        .order("id");

      const { data: paymentsData } = await supabase
        .from("payments")
        .select("*")
        .eq("bill_id", params.id)
        .order("created_at", { ascending: true });

      setBill(billData as unknown as Bill);
      setItems((itemsData ?? []) as BillItem[]);
      setPayments((paymentsData ?? []) as Payment[]);

      const totalPaid = (paymentsData ?? []).reduce((s, p) => s + p.amount, 0);
      setPaymentAmount(String(Math.max(0, billData.grand_total - totalPaid)));
    } catch (err) {
      toast.error("Failed to load bill details.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBill();
  }, [restaurant, params.id]);

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bill || !user || !restaurant) return;

    const amount = parseFloat(paymentAmount);
    if (isNaN(amount) || amount <= 0) return toast.error("Invalid amount");

    setProcessing(true);
    try {
      const { error: paymentError } = await supabase.from("payments").insert({
        restaurant_id: restaurant.id,
        bill_id: bill.id,
        payment_method: paymentMethod,
        amount: amount,
        created_by: user.id,
      });
      if (paymentError) throw paymentError;

      // Log cash movement if cash payment
      if (paymentMethod === "cash") {
        const { data: activeSession } = await supabase
          .from("cash_sessions")
          .select("id")
          .eq("restaurant_id", restaurant.id)
          .is("closed_at", null)
          .order("opened_at", { ascending: false })
          .limit(1)
          .single();
        if (activeSession) {
          await supabase.from("cash_movements").insert({
            cash_session_id: activeSession.id,
            amount: amount,
            type: "sale",
            reference: `Bill ${bill.invoice_number}`,
          });
        }
      }

      // Update bill payment_status
      const totalPaid = payments.reduce((s, p) => s + p.amount, 0) + amount;
      const newStatus =
        totalPaid >= bill.grand_total ? "paid" : totalPaid > 0 ? "partially_paid" : "unpaid";

      await supabase.from("bills").update({ payment_status: newStatus }).eq("id", bill.id);

      toast.success("Payment recorded.");
      setShowPaymentModal(false);
      loadBill();
    } catch (err: any) {
      toast.error(err.message || "Failed to record payment");
    } finally {
      setProcessing(false);
    }
  };

  if (authLoading || loading || !restaurant) {
    return (
      <div className="min-h-dvh grid place-items-center bg-ink text-paper">
        <Spinner className="w-6 h-6" />
      </div>
    );
  }

  if (!bill) return <div className="p-10 text-center text-char/50">Bill not found.</div>;

  const totalPaid = payments.reduce((s, p) => s + p.amount, 0);
  const remaining = Math.max(0, bill.grand_total - totalPaid);
  const isFinalized = bill.status === "finalized";
  const isGst = !!(bill.gstin);

  // Use snapshot values from bill — never read from restaurant record
  const bName = bill.business_name || restaurant.name;
  const bAddress = bill.business_address || restaurant.address || "";
  const bPhone = bill.business_phone || restaurant.phone || "";
  const bEmail = bill.business_email || restaurant.email || "";
  const tableNo = (bill as any).dining_sessions?.tables?.table_number || "—";

  // Group items by HSN/SAC for the tax summary table
  const taxGroups: Record<string, { cgst_rate: number; sgst_rate: number; igst_rate: number; taxable: number; cgst: number; sgst: number; igst: number }> = {};
  items.forEach((item) => {
    const key = item.hsn_sac_code || "—";
    if (!taxGroups[key]) taxGroups[key] = { cgst_rate: item.cgst_rate, sgst_rate: item.sgst_rate, igst_rate: item.igst_rate, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    taxGroups[key].taxable += item.taxable_amount;
    taxGroups[key].cgst += item.cgst_amount;
    taxGroups[key].sgst += item.sgst_amount;
    taxGroups[key].igst += item.igst_amount;
  });

  return (
    <main className="min-h-dvh bg-paper pb-24">
      <div className="max-w-5xl mx-auto px-6 py-8">

        {/* Nav + Actions — hidden on print */}
        <div className="flex items-center justify-between mb-8 print:hidden">
          <Link href={`/admin/${params.slug}/bills`} className="flex items-center gap-2 text-char/60 hover:text-char transition text-sm">
            <ArrowLeft className="w-4 h-4" /> Back to Invoices
          </Link>
          <button onClick={() => window.print()}
            className="flex items-center gap-2 bg-ink/5 hover:bg-ink/10 text-char px-4 py-2 rounded-xl transition text-sm font-semibold">
            <Printer className="w-4 h-4" /> Print Invoice
          </button>
        </div>

        <div className="grid md:grid-cols-[1fr,288px] gap-8">

          {/* ─── PRINTABLE TAX INVOICE ─── */}
          <div id="invoice" className="bg-white rounded-3xl border border-char/10 shadow-sm p-8 print:shadow-none print:border-0 print:rounded-none print:p-0">

            {/* Header */}
            <div className="text-center mb-6 pb-6 border-b-2 border-dashed border-char/15">
              <h1 className="font-display font-800 text-2xl text-ink">{bName}</h1>
              {bAddress && <p className="text-char/60 text-sm mt-1 leading-snug">{bAddress}</p>}
              <div className="flex flex-wrap justify-center gap-3 mt-2 text-xs text-char/50">
                {bPhone && <span>Tel: {bPhone}</span>}
                {bEmail && <span>Email: {bEmail}</span>}
              </div>

              {isGst && (
                <div className="mt-3 flex flex-wrap justify-center gap-3 text-xs font-mono">
                  <span className="bg-gray-100 px-2 py-1 rounded">GSTIN: {bill.gstin}</span>
                  {bill.fssai_no && <span className="bg-gray-100 px-2 py-1 rounded">FSSAI: {bill.fssai_no}</span>}
                  {bill.pan_no && <span className="bg-gray-100 px-2 py-1 rounded">PAN: {bill.pan_no}</span>}
                </div>
              )}
            </div>

            {/* Invoice title */}
            <div className="text-center mb-5">
              <h2 className="font-display font-700 text-lg tracking-wider uppercase border border-ink/20 inline-block px-6 py-1 rounded">
                RESTAURANT BILL
              </h2>
            </div>

            {/* Invoice meta */}
            <div className="flex justify-between text-sm mb-6">
              <div className="space-y-1">
                <div><span className="text-char/50">Invoice No: </span><span className="font-semibold font-mono">{bill.invoice_number}</span></div>
                <div><span className="text-char/50">Date: </span><span className="font-semibold">{format(new Date(bill.finalized_at || bill.created_at), "dd MMM yyyy, h:mm a")}</span></div>
                {isGst && bill.place_of_supply_state_code && (
                  <div><span className="text-char/50">Place of Supply: </span><span className="font-semibold">State Code {bill.place_of_supply_state_code}</span></div>
                )}
                {bill.reverse_charge && (
                  <div className="text-amber-700 font-semibold">Reverse Charge: Yes</div>
                )}
              </div>
              <div className="text-right space-y-1">
                <div><span className="text-char/50">Table: </span><span className="font-display font-700 text-xl">{tableNo}</span></div>
              </div>
            </div>

            {/* Items table */}
            <div className="overflow-x-auto mb-6">
              <table className="w-full text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="border-y border-char/15 bg-char/5 text-char/60 text-left">
                    <th className="py-2 px-2 font-semibold">Item</th>
                    <th className="py-2 px-2 font-semibold text-right">Qty</th>
                    <th className="py-2 px-2 font-semibold text-right">Rate</th>
                    <th className="py-2 px-2 font-semibold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-char/8">
                  {items.map((item, i) => (
                    <tr key={item.id} className="align-top">
                      <td className="py-2 px-2">
                        <p className="font-medium">{item.item_name}</p>
                        {item.variant_name && <p className="text-char/40 text-xs">{item.variant_name}</p>}
                      </td>
                      <td className="py-2 px-2 text-right">{item.quantity}</td>
                      <td className="py-2 px-2 text-right">{formatMoney(item.unit_price, restaurant.currency)}</td>
                      <td className="py-2 px-2 text-right font-semibold">{formatMoney(item.gross_amount, restaurant.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* GST Summary table removed to simplify the bill */}

            {/* Totals */}
            <div className="flex justify-end border-t border-dashed border-char/15 pt-4">
              <div className="w-full max-w-xs space-y-1.5 text-sm">
                <div className="flex justify-between text-char/60">
                  <span>Subtotal</span>
                  <span>{formatMoney(bill.subtotal, restaurant.currency)}</span>
                </div>
                {bill.discount_amount > 0 && (
                  <div className="flex justify-between text-emerald-600">
                    <span>Discount</span>
                    <span>-{formatMoney(bill.discount_amount, restaurant.currency)}</span>
                  </div>
                )}
                {isGst && (
                  <div className="flex justify-between text-char/60">
                    <span>Taxable Amount</span>
                    <span>{formatMoney(bill.taxable_amount, restaurant.currency)}</span>
                  </div>
                )}
                {isGst && bill.cgst_amount > 0 && (
                  <div className="flex justify-between text-char/60">
                    <span>CGST @ {bill.cgst_rate}%</span>
                    <span>{formatMoney(bill.cgst_amount, restaurant.currency)}</span>
                  </div>
                )}
                {isGst && bill.sgst_amount > 0 && (
                  <div className="flex justify-between text-char/60">
                    <span>SGST @ {bill.sgst_rate}%</span>
                    <span>{formatMoney(bill.sgst_amount, restaurant.currency)}</span>
                  </div>
                )}
                {isGst && bill.igst_amount > 0 && (
                  <div className="flex justify-between text-char/60">
                    <span>IGST @ {bill.igst_rate}%</span>
                    <span>{formatMoney(bill.igst_amount, restaurant.currency)}</span>
                  </div>
                )}
                {bill.rounding_amount !== 0 && (
                  <div className="flex justify-between text-char/50 text-xs">
                    <span>Rounding</span>
                    <span>{bill.rounding_amount > 0 ? "+" : ""}{formatMoney(bill.rounding_amount, restaurant.currency)}</span>
                  </div>
                )}
                <div className="flex justify-between font-display font-800 text-xl pt-2 border-t border-char/15 border-dashed">
                  <span>Grand Total</span>
                  <span>{formatMoney(bill.grand_total, restaurant.currency)}</span>
                </div>
              </div>
            </div>

            {/* Payment summary */}
            {payments.length > 0 && (
              <div className="mt-4 pt-4 border-t border-dashed border-char/15 flex justify-end">
                <div className="w-full max-w-xs space-y-1 text-sm font-semibold text-char">
                  <p className="text-xs text-char/50 uppercase tracking-wider mb-1">Payment</p>
                  {payments.map((p) => (
                    <div key={p.id} className="flex justify-between">
                      <span className="capitalize">{p.payment_method}</span>
                      <span>{formatMoney(p.amount, restaurant.currency)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-1 mt-1 border-t border-char/10 text-emerald-600">
                    <span>Paid</span>
                    <span>{formatMoney(totalPaid, restaurant.currency)}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="mt-8 pt-4 border-t border-dashed border-char/15 text-center text-sm font-medium text-char/80 space-y-1">
              <p>Thank you for dining with us!</p>
              <p className="text-xs text-char/40 font-normal">Computer-generated bill.</p>
              {(bill as any).invoice_footer || restaurant.invoice_footer
                ? <p className="italic text-xs font-normal mt-2 text-char/50">{(bill as any).invoice_footer || restaurant.invoice_footer}</p>
                : null}
            </div>
          </div>

          {/* ─── SIDEBAR (hidden on print) ─── */}
          <div className="space-y-5 print:hidden">

            {/* Immutability notice */}
            {isFinalized && (
              <div className="flex gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl">
                <Lock className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-amber-800">Finalized Invoice</p>
                  <p className="text-xs text-amber-700 mt-0.5">Invoice amounts, items, and tax details cannot be modified. Corrections require cancellation.</p>
                </div>
              </div>
            )}

            {/* Payment Status */}
            <div className="bg-white rounded-3xl p-6 border border-char/10 shadow-sm">
              <h3 className="font-display font-700 text-lg mb-4">Payment Status</h3>
              <div className="flex items-center gap-3 mb-5">
                {bill.payment_status === "paid" ? (
                  <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                ) : (
                  <div className="w-10 h-10 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center">
                    <Wallet className="w-5 h-5" />
                  </div>
                )}
                <div>
                  <p className="text-sm text-char/50 capitalize">{bill.payment_status.replace("_", " ")}</p>
                  <p className="font-display font-700 text-lg">{formatMoney(remaining, restaurant.currency)} due</p>
                </div>
              </div>
              {bill.payment_status !== "paid" && (
                <button onClick={() => setShowPaymentModal(true)}
                  className="w-full bg-basil text-white font-semibold py-3 rounded-xl hover:bg-basil/90 transition text-sm">
                  Record Payment
                </button>
              )}
            </div>

            {/* Transaction History */}
            {payments.length > 0 && (
              <div className="bg-white rounded-3xl p-6 border border-char/10 shadow-sm">
                <h3 className="font-display font-700 text-lg mb-4">Transactions</h3>
                <div className="space-y-3">
                  {payments.map((p) => (
                    <div key={p.id} className="flex justify-between items-center text-sm">
                      <div>
                        <p className="font-semibold uppercase text-xs tracking-wider">{p.payment_method}</p>
                        <p className="text-char/40 text-xs">{format(new Date(p.created_at), "h:mm a")}</p>
                      </div>
                      <span className="font-medium">{formatMoney(p.amount, restaurant.currency)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-2 border-t border-char/10 font-semibold text-sm">
                    <span>Total Paid</span>
                    <span>{formatMoney(totalPaid, restaurant.currency)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Payment Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 shadow-2xl">
            <h2 className="font-display font-700 text-2xl mb-1">Record Payment</h2>
            <p className="text-char/60 text-sm mb-6">
              Remaining: <span className="font-semibold text-ink">{formatMoney(remaining, restaurant.currency)}</span>
            </p>
            <form onSubmit={handleAddPayment} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold mb-2">Amount</label>
                <input type="number" step="0.01" min="0.01"
                  value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-char/20 focus:outline-none focus:ring-2 focus:ring-emerald-200 text-lg"
                  required />
              </div>
              <div>
                <label className="block text-sm font-semibold mb-2">Method</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["cash", "card", "upi"] as const).map((m) => (
                    <button key={m} type="button" onClick={() => setPaymentMethod(m)}
                      className={`flex flex-col items-center gap-2 p-3 rounded-xl border transition ${paymentMethod === m ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-char/10 text-char/60 hover:bg-char/5"}`}>
                      {m === "cash" ? <Banknote className="w-5 h-5" /> : m === "card" ? <CreditCard className="w-5 h-5" /> : <Wallet className="w-5 h-5" />}
                      <span className="text-xs font-semibold uppercase">{m}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="pt-3 flex gap-3">
                <button type="button" onClick={() => setShowPaymentModal(false)}
                  className="flex-1 py-3 rounded-xl font-semibold text-char/60 hover:bg-char/5 transition">
                  Cancel
                </button>
                <button type="submit" disabled={processing}
                  className="flex-1 py-3 rounded-xl font-semibold bg-basil text-white hover:bg-basil/90 transition flex justify-center items-center">
                  {processing ? <Spinner className="w-5 h-5" /> : "Confirm"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
