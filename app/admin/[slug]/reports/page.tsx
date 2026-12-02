"use client";

import { useEffect, useState } from "react";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner, EmptyState } from "@/components/ui/Spinner";
import { formatMoney } from "@/lib/utils";
import { BarChart3, TrendingUp, TrendingDown, FileText, Banknote } from "lucide-react";
import type { Bill } from "@/lib/types";
import { format, subDays, startOfDay, endOfDay } from "date-fns";

export default function ReportsPage({ params }: { params: { slug: string } }) {
  const { loading: authLoading, restaurant } = useStaffSession(params.slug);
  const [loading, setLoading] = useState(true);
  
  const [metrics, setMetrics] = useState({
    totalSales: 0,
    totalBills: 0,
    avgTicketSize: 0,
    cashSales: 0,
    cardSales: 0,
    upiSales: 0
  });

  const [dateRange, setDateRange] = useState<"today" | "week" | "month">("today");

  useEffect(() => {
    async function loadReports() {
      if (!restaurant) return;
      setLoading(true);

      const now = new Date();
      let start = startOfDay(now);
      
      if (dateRange === "week") start = startOfDay(subDays(now, 7));
      if (dateRange === "month") start = startOfDay(subDays(now, 30));

      try {
        const { data: billsData } = await supabase
          .from("bills")
          .select("id, grand_total, status, payments(amount, payment_method)")
          .eq("restaurant_id", restaurant.id)
          .eq("status", "finalized")
          .gte("created_at", start.toISOString());

        const bills = billsData || [];
        
        let totalSales = 0;
        let cashSales = 0;
        let cardSales = 0;
        let upiSales = 0;

        bills.forEach(b => {
          totalSales += b.grand_total;
          b.payments?.forEach((p: any) => {
            if (p.payment_method === 'cash') cashSales += p.amount;
            else if (p.payment_method === 'card') cardSales += p.amount;
            else if (p.payment_method === 'upi') upiSales += p.amount;
          });
        });

        setMetrics({
          totalSales,
          totalBills: bills.length,
          avgTicketSize: bills.length > 0 ? totalSales / bills.length : 0,
          cashSales,
          cardSales,
          upiSales
        });
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    loadReports();
  }, [restaurant, dateRange]);

  if (authLoading || !restaurant) {
    return <div className="min-h-dvh grid place-items-center bg-ink text-paper"><Spinner className="w-6 h-6" /></div>;
  }

  return (
    <main className="min-h-dvh bg-paper pb-24">
      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="font-display font-700 text-3xl flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-100 flex items-center justify-center text-orange-600">
                <BarChart3 className="w-5 h-5" />
              </div>
              Reports
            </h1>
            <p className="text-char/50 mt-1 text-sm">Sales performance and analytics</p>
          </div>
          
          <div className="bg-char/5 p-1 rounded-xl inline-flex text-sm font-semibold">
            <button 
              onClick={() => setDateRange("today")} 
              className={`px-4 py-2 rounded-lg transition ${dateRange === 'today' ? 'bg-white shadow-sm text-ink' : 'text-char/60 hover:text-char'}`}
            >
              Today
            </button>
            <button 
              onClick={() => setDateRange("week")} 
              className={`px-4 py-2 rounded-lg transition ${dateRange === 'week' ? 'bg-white shadow-sm text-ink' : 'text-char/60 hover:text-char'}`}
            >
              7 Days
            </button>
            <button 
              onClick={() => setDateRange("month")} 
              className={`px-4 py-2 rounded-lg transition ${dateRange === 'month' ? 'bg-white shadow-sm text-ink' : 'text-char/60 hover:text-char'}`}
            >
              30 Days
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-20 flex justify-center"><Spinner className="w-6 h-6" /></div>
        ) : (
          <div className="space-y-6">
            
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Gross Sales */}
              <div className="bg-white p-6 rounded-3xl border border-char/10 shadow-sm flex flex-col justify-between">
                <div>
                  <p className="text-char/50 font-semibold uppercase text-xs tracking-wider mb-2">Total Sales</p>
                  <p className="font-display font-800 text-4xl text-ink">{formatMoney(metrics.totalSales, restaurant.currency)}</p>
                </div>
              </div>

              {/* Total Bills */}
              <div className="bg-white p-6 rounded-3xl border border-char/10 shadow-sm flex flex-col justify-between">
                <div>
                  <p className="text-char/50 font-semibold uppercase text-xs tracking-wider mb-2">Total Invoices</p>
                  <p className="font-display font-800 text-4xl text-ink">{metrics.totalBills}</p>
                </div>
                <div className="mt-4 pt-4 border-t border-char/5 flex items-center text-sm text-char/60 gap-2">
                  <FileText className="w-4 h-4" /> Finalized bills
                </div>
              </div>

              {/* Avg Ticket Size */}
              <div className="bg-white p-6 rounded-3xl border border-char/10 shadow-sm flex flex-col justify-between">
                <div>
                  <p className="text-char/50 font-semibold uppercase text-xs tracking-wider mb-2">Avg Ticket Size</p>
                  <p className="font-display font-800 text-4xl text-ink">{formatMoney(metrics.avgTicketSize, restaurant.currency)}</p>
                </div>
                <div className="mt-4 pt-4 border-t border-char/5 flex items-center text-sm text-char/60 gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-500" /> Per invoice
                </div>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-char/10 shadow-sm p-6">
              <h3 className="font-display font-700 text-lg mb-6">Sales by Payment Method</h3>
              
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-char/5 rounded-2xl p-4 text-center">
                  <p className="text-char/50 text-xs font-bold uppercase mb-1">Cash</p>
                  <p className="text-xl font-semibold text-emerald-600">{formatMoney(metrics.cashSales, restaurant.currency)}</p>
                </div>
                <div className="bg-char/5 rounded-2xl p-4 text-center">
                  <p className="text-char/50 text-xs font-bold uppercase mb-1">UPI</p>
                  <p className="text-xl font-semibold text-blue-600">{formatMoney(metrics.upiSales, restaurant.currency)}</p>
                </div>
                <div className="bg-char/5 rounded-2xl p-4 text-center">
                  <p className="text-char/50 text-xs font-bold uppercase mb-1">Card</p>
                  <p className="text-xl font-semibold text-purple-600">{formatMoney(metrics.cardSales, restaurant.currency)}</p>
                </div>
              </div>
            </div>

          </div>
        )}
      </div>
    </main>
  );
}
