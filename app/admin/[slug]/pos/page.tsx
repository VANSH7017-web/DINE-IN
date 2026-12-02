"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner, EmptyState } from "@/components/ui/Spinner";
import { formatMoney } from "@/lib/utils";
import { Calculator, X, FileText, CheckCircle2 } from "lucide-react";
import type { RestaurantTable, DiningSession, Order } from "@/lib/types";

export default function POSPage({ params }: { params: { slug: string } }) {
  const { loading: authLoading, restaurant, user } = useStaffSession(params.slug);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [sessions, setSessions] = useState<DiningSession[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [generatingBill, setGeneratingBill] = useState(false);

  const selectedTable = tables.find((table) => table.id === selectedTableId);
  const selectedSession = selectedTable ? sessions.find((session) => session.table_id === selectedTable.id) : undefined;
  // We only care about active/unbilled orders for this session.
  const selectedTableOrders = selectedSession ? orders.filter((order) => order.session_id === selectedSession.id) : [];

  const loadData = useCallback(async () => {
    if (!restaurant) return;
    try {
      const [{ data: tablesData }, { data: sessionsData }] = await Promise.all([
        supabase.from("tables").select("*").eq("restaurant_id", restaurant.id).eq("is_active", true).order("table_number"),
        supabase
          .from("dining_sessions")
          .select("*")
          .eq("restaurant_id", restaurant.id)
          .in("status", ["open", "bill_requested"])
          .order("created_at", { ascending: false })
      ]);

      setTables(tablesData ?? []);
      setSessions(sessionsData ?? []);

      const sessionIds = (sessionsData ?? []).map((s) => s.id);
      if (sessionIds.length === 0) {
        setOrders([]);
      } else {
        const { data: ordersData } = await supabase
          .from("orders")
          .select("*, order_items(*)")
          .in("session_id", sessionIds)
          .neq("status", "cancelled")
          .order("created_at", { ascending: true });
        
        // Filter out billed items on the client to calculate correct subtotal preview
        const activeOrders = (ordersData ?? []).map(o => ({
          ...o,
          order_items: o.order_items?.filter((item: any) => !item.is_billed) ?? []
        })).filter(o => o.order_items && o.order_items.length > 0);

        setOrders(activeOrders as unknown as Order[]);
      }
    } catch {
      toast.error("Error loading POS data.");
    } finally {
      setLoading(false);
    }
  }, [restaurant]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!restaurant) return;
    const delayedLoad = () => setTimeout(loadData, 500);
    const channel = supabase
      .channel(`pos-${restaurant.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurant.id}` }, delayedLoad)
      .on("postgres_changes", { event: "*", schema: "public", table: "dining_sessions", filter: `restaurant_id=eq.${restaurant.id}` }, delayedLoad)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [restaurant, loadData]);

  async function handleGenerateBill() {
    if (!selectedSession || !user || !restaurant) return;
    
    if (restaurant.gst_registered && !restaurant.gstin) {
      toast.error("GST Tax Invoices are enabled, but no GSTIN is configured. Please configure your GSTIN in Settings.");
      return;
    }

    setGeneratingBill(true);
    try {
      const { data, error } = await supabase.rpc("generate_bill", {
        p_session_id: selectedSession.id,
        p_user_id: user.id
      });
      if (error) throw error;
      toast.success(`Bill Generated: ${data.invoice_number}`);
      setSelectedTableId(null);
      loadData();
      // To properly navigate to the bills page to print or pay:
      window.location.href = `/admin/${params.slug}/bills/${data.bill_id}`;
    } catch (err: any) {
      toast.error(err.message || "Failed to generate bill.");
    } finally {
      setGeneratingBill(false);
    }
  }

  if (authLoading || !restaurant) {
    return <div className="min-h-dvh grid place-items-center bg-ink text-paper"><Spinner className="w-6 h-6" /></div>;
  }

  return (
    <main className="min-h-dvh bg-paper pb-24">
      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="mb-6">
          <h1 className="font-display font-700 text-3xl flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600">
              <Calculator className="w-5 h-5" />
            </div>
            POS Dashboard
          </h1>
          <p className="text-char/50 mt-1 text-sm">Select a table to generate a bill</p>
        </div>
        
        {loading ? (
          <div className="py-20 flex justify-center"><Spinner className="w-6 h-6" /></div>
        ) : tables.length === 0 ? (
          <EmptyState title="No tables" hint="Add tables from QR Codes page." />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {tables.map((table) => {
              const session = sessions.find((s) => s.table_id === table.id);
              const tableOrders = session ? orders.filter((o) => o.session_id === session.id) : [];
              const hasUnbilledItems = tableOrders.length > 0;
              
              let badge = "bg-emerald-100 text-emerald-700";
              let statusLabel = "Available";
              
              if (session) {
                if (session.status === "bill_requested") {
                  badge = "bg-red-100 text-red-700";
                  statusLabel = "Bill Requested";
                } else if (hasUnbilledItems) {
                  badge = "bg-purple-100 text-purple-700";
                  statusLabel = "Unbilled Items";
                } else {
                  badge = "bg-sky-100 text-sky-700";
                  statusLabel = "Occupied";
                }
              }

              return (
                <div
                  key={table.id}
                  onClick={() => setSelectedTableId(table.id)}
                  className={`bg-white rounded-2xl border p-4 flex flex-col gap-3 transition-all cursor-pointer hover:shadow-lg ${hasUnbilledItems ? 'border-purple-300 shadow-sm ring-1 ring-purple-100' : 'border-char/10'}`}
                >
                  <div className="flex items-start justify-between">
                    <h2 className="font-display font-700 text-lg">Table {table.table_number}</h2>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${badge}`}>
                      {statusLabel}
                    </span>
                  </div>
                  <div className="mt-2 text-xs text-char/50">
                    {hasUnbilledItems ? (
                       <span className="font-semibold text-char">Ready to Bill</span>
                    ) : session ? (
                       <span>No unbilled items</span>
                    ) : (
                       <span>Empty table</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectedTable && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl p-6 max-h-[90dvh] overflow-y-auto animate-slideUp shadow-2xl">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h2 className="font-display font-700 text-2xl">Table {selectedTable.table_number}</h2>
                <p className="text-sm text-char/50">Session Billing Preview</p>
              </div>
              <button onClick={() => setSelectedTableId(null)} className="text-char/50 hover:text-char text-2xl leading-none">
                <X className="w-6 h-6" />
              </button>
            </div>

            {selectedSession && selectedTableOrders.length > 0 ? (
              <div className="space-y-4">
                <div className="border border-char/10 rounded-2xl p-4 bg-paper max-h-64 overflow-y-auto">
                  {selectedTableOrders.map(order => (
                     <div key={order.id} className="mb-4 last:mb-0">
                       <p className="text-xs font-semibold text-char/50 mb-1">Order #{order.id.slice(0, 8)}</p>
                       {order.order_items?.map((item: any) => (
                         <div key={item.id} className="flex justify-between text-sm py-1 border-b border-char/5 last:border-0">
                           <span>{item.quantity}× {item.item_name} {item.variant_name ? `(${item.variant_name})` : ""}</span>
                           <span className="font-semibold">{formatMoney(item.line_total, restaurant.currency)}</span>
                         </div>
                       ))}
                     </div>
                  ))}
                </div>
                
                <div className="flex justify-between items-center text-lg font-bold px-2 py-3 bg-char/5 rounded-xl">
                  <span>Subtotal Preview</span>
                  <span>{formatMoney(
                    selectedTableOrders.reduce((sum, o) => sum + (o.order_items?.reduce((s: number, i: any) => s + i.line_total, 0) ?? 0), 0),
                    restaurant.currency
                  )}</span>
                </div>
                <p className="text-xs text-char/40 text-center">* Taxes and discounts will be applied upon generating the final bill.</p>
                
                <button
                  onClick={handleGenerateBill}
                  disabled={generatingBill}
                  className="w-full flex items-center justify-center gap-2 bg-saffron text-ink font-semibold px-6 py-4 rounded-2xl hover:bg-saffron/90 transition disabled:opacity-50"
                >
                  {generatingBill ? <Spinner className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
                  {generatingBill ? "Generating Bill..." : "Generate Final Bill"}
                </button>
              </div>
            ) : (
              <div className="py-10 text-center">
                <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
                <h3 className="font-display font-700 text-lg">No unbilled items</h3>
                <p className="text-sm text-char/50 mt-1">This table does not have any pending orders to bill.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
