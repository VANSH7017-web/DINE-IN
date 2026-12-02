"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner, EmptyState } from "@/components/ui/Spinner";
import { formatMoney } from "@/lib/utils";
import { FileText, Search, ArrowRight } from "lucide-react";
import type { Bill } from "@/lib/types";
import { format } from "date-fns";

export default function BillsPage({ params }: { params: { slug: string } }) {
  const { loading: authLoading, restaurant } = useStaffSession(params.slug);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  useEffect(() => {
    async function loadBills() {
      if (!restaurant) return;
      try {
        const { data, error } = await supabase
          .from("bills")
          .select("*, dining_sessions(tables(table_number))")
          .eq("restaurant_id", restaurant.id)
          .order("created_at", { ascending: false })
          .limit(100);

        if (error) throw error;
        setBills(data as unknown as Bill[]);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadBills();
  }, [restaurant]);

  const filteredBills = bills.filter((b) => 
    b.invoice_number?.toLowerCase().includes(search.toLowerCase()) || 
    (b as any).dining_sessions?.tables?.table_number?.includes(search)
  );

  if (authLoading || !restaurant) {
    return <div className="min-h-dvh grid place-items-center bg-ink text-paper"><Spinner className="w-6 h-6" /></div>;
  }

  return (
    <main className="min-h-dvh bg-paper pb-24">
      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="font-display font-700 text-3xl flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center text-purple-600">
                <FileText className="w-5 h-5" />
              </div>
              Invoices
            </h1>
            <p className="text-char/50 mt-1 text-sm">View recent generated bills</p>
          </div>
          
          <div className="relative">
            <Search className="w-4 h-4 text-char/40 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search invoice or table..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-4 py-2 rounded-full border border-char/10 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-purple-200 w-full sm:w-64"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-20 flex justify-center"><Spinner className="w-6 h-6" /></div>
        ) : filteredBills.length === 0 ? (
          <EmptyState title="No bills found" hint="Generate a bill from the POS dashboard." />
        ) : (
          <div className="bg-white rounded-3xl border border-char/10 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm whitespace-nowrap">
                <thead className="bg-char/5 text-char/60">
                  <tr>
                    <th className="px-6 py-4 font-semibold">Invoice #</th>
                    <th className="px-6 py-4 font-semibold">Date</th>
                    <th className="px-6 py-4 font-semibold">Table</th>
                    <th className="px-6 py-4 font-semibold">Total</th>
                    <th className="px-6 py-4 font-semibold">Status</th>
                    <th className="px-6 py-4 font-semibold">Payment</th>
                    <th className="px-6 py-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-char/5">
                  {filteredBills.map((bill) => (
                    <tr key={bill.id} className="hover:bg-char/5 transition group">
                      <td className="px-6 py-4 font-medium">{bill.invoice_number}</td>
                      <td className="px-6 py-4 text-char/60">{format(new Date(bill.created_at), "MMM d, h:mm a")}</td>
                      <td className="px-6 py-4">Table {(bill as any).dining_sessions?.tables?.table_number || "?"}</td>
                      <td className="px-6 py-4 font-semibold">{formatMoney(bill.grand_total, restaurant.currency)}</td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded-full text-[11px] font-semibold ${
                          bill.status === "finalized" ? "bg-emerald-100 text-emerald-700" :
                          bill.status === "cancelled" ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-700"
                        }`}>
                          {bill.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`px-2 py-1 rounded-full text-[11px] font-semibold ${
                          bill.payment_status === "paid" ? "bg-emerald-100 text-emerald-700" :
                          bill.payment_status === "partially_paid" ? "bg-orange-100 text-orange-700" : "bg-red-100 text-red-700"
                        }`}>
                          {bill.payment_status.replace("_", " ").toUpperCase()}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <Link
                          href={`/admin/${params.slug}/bills/${bill.id}`}
                          className="inline-flex items-center justify-center p-2 rounded-xl text-char/40 hover:text-char hover:bg-white shadow-sm transition opacity-0 group-hover:opacity-100"
                        >
                          <ArrowRight className="w-4 h-4" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
