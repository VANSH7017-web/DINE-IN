"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner, EmptyState } from "@/components/ui/Spinner";
import { formatMoney } from "@/lib/utils";
import { Bell, CreditCard, RefreshCw, X } from "lucide-react";
import type { RestaurantTable, DiningSession, Order, WaiterCall } from "@/lib/types";

type TableStatus = "available" | "occupied" | "waiter_requested" | "bill_requested" | "new_order";

const STATUS_META: Record<
  TableStatus,
  { emoji: string; label: string; badge: string; card: string }
> = {
  available: {
    emoji: "🟢",
    label: "Available",
    badge: "bg-emerald-100 text-emerald-700",
    card: "border-black/5 opacity-90"
  },
  occupied: {
    emoji: "🔵",
    label: "Occupied",
    badge: "bg-sky-100 text-sky-700",
    card: "border-sky-300 shadow-xs"
  },
  new_order: {
    emoji: "🟣",
    label: "New Order",
    badge: "bg-purple-100 text-purple-700 animate-pulse",
    card: "border-purple-400 ring-2 ring-purple-200 shadow-md"
  },
  waiter_requested: {
    emoji: "🟠",
    label: "Waiter Requested",
    badge: "bg-orange-100 text-orange-700 animate-pulse",
    card: "border-orange-400 ring-2 ring-orange-200 shadow-md"
  },
  bill_requested: {
    emoji: "🔴",
    label: "Bill Requested",
    badge: "bg-red-100 text-red-700",
    card: "border-red-400 ring-2 ring-red-200 shadow-lg"
  }
};

// Priority: bill > waiter call > unacknowledged new order > occupied > available
function getStatus(session: DiningSession | undefined, tableOrders: Order[], hasPendingCall: boolean): TableStatus {
  if (session?.status === "bill_requested") return "bill_requested";
  if (hasPendingCall) return "waiter_requested";
  if (tableOrders.some((o) => o.status === "new")) return "new_order";
  if (session) return "occupied";
  return "available";
}

export default function ManageTablesPage({ params }: { params: { slug: string } }) {
  const { loading: authLoading, restaurant } = useStaffSession(params.slug);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [sessions, setSessions] = useState<DiningSession[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCall[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);

  const selectedTable = tables.find((table) => table.id === selectedTableId);
  const selectedSession = selectedTable ? sessions.find((session) => session.table_id === selectedTable.id) : undefined;
  const selectedPendingCalls = selectedTable ? waiterCalls.filter((wc) => wc.table_id === selectedTable.id) : [];
  const selectedTableOrders = selectedSession ? orders.filter((order) => order.session_id === selectedSession.id) : [];
  const selectedStatus = getStatus(selectedSession, selectedTableOrders, selectedPendingCalls.length > 0);
  const selectedMeta = selectedStatus ? STATUS_META[selectedStatus] : STATUS_META.available;

  const loadData = useCallback(async () => {
    if (!restaurant) return;

    try {
      const [{ data: tablesData }, { data: sessionsData }, { data: waiterCallsData }] = await Promise.all([
        supabase.from("tables").select("*").eq("restaurant_id", restaurant.id).eq("is_active", true).order("table_number"),
        supabase
          .from("dining_sessions")
          .select("*")
          .eq("restaurant_id", restaurant.id)
          .in("status", ["open", "bill_requested"])
          .order("created_at", { ascending: false }),
        supabase
          .from("waiter_calls")
          .select("*")
          .eq("restaurant_id", restaurant.id)
          .eq("status", "pending")
          .order("created_at", { ascending: true })
      ]);

      setTables(tablesData ?? []);
      setSessions(sessionsData ?? []);
      setWaiterCalls(waiterCallsData ?? []);

      // Only pull orders for currently-open sessions — not the restaurant's
      // entire order history. Keeps the query cheap forever, no matter how
      // old the restaurant account is. order_items comes along as a nested
      // join, so we don't need a separate subscription/query for it.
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
        setOrders((ordersData ?? []) as unknown as Order[]);
      }
    } catch {
      toast.error("Error loading live table data.");
    } finally {
      setLoading(false);
    }
  }, [restaurant]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Realtime: any change to these tables re-pulls the dashboard instantly —
  // no manual refresh needed, like a kitchen display.
  useEffect(() => {
    if (!restaurant) return;

    // Use a small delay when reacting to orders to ensure order_items are inserted
    const delayedLoad = () => setTimeout(loadData, 500);

    const channel = supabase
      .channel(`manage-tables-${restaurant.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurant.id}` },
        (payload) => {
          if (payload.eventType === "INSERT") toast.info("New order received");
          delayedLoad();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "waiter_calls", filter: `restaurant_id=eq.${restaurant.id}` },
        (payload) => {
          if (payload.eventType === "INSERT") toast.warning("A table is calling a waiter");
          loadData();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "dining_sessions", filter: `restaurant_id=eq.${restaurant.id}` },
        (payload: any) => {
          if (payload.new?.status === "bill_requested" && payload.old?.status !== "bill_requested") {
            toast.warning("A table requested the bill");
          }
          loadData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [restaurant, loadData]);

  async function acknowledgeWaiterCall(callId: string) {
    setProcessingId(callId);
    const { error } = await supabase.from("waiter_calls").update({ status: "acknowledged" }).eq("id", callId);
    setProcessingId(null);
    if (error) return toast.error("Could not acknowledge call.");
    toast.success("Waiter call acknowledged.");
    loadData();
  }

  async function markBillPaid(sessionId: string, tableNumber: string) {
    if (!confirm(`Mark bill as paid and close Table ${tableNumber}?`)) return;
    setProcessingId(sessionId);
    const { error } = await supabase
      .from("dining_sessions")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", sessionId);
    setProcessingId(null);
    if (error) return toast.error("Could not mark bill as paid.");
    toast.success(`Table ${tableNumber} bill paid & session closed! 💳`);
    loadData();
  }

  async function markTableAvailable(sessionId: string, tableNumber: string) {
    if (!confirm(`Mark Table ${tableNumber} available? This will close the current session.`)) return;
    setProcessingId(sessionId);
    const { error } = await supabase
      .from("dining_sessions")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", sessionId);
    setProcessingId(null);
    if (error) return toast.error("Could not mark table as available.");
    toast.success(`Table ${tableNumber} is now available.`);
    loadData();
  }

  const billSessions = sessions.filter((s) => s.status === "bill_requested");

  if (authLoading || !restaurant) {
    return (
      <div className="min-h-dvh grid place-items-center bg-ink text-paper">
        <Spinner className="w-6 h-6" />
      </div>
    );
  }

  return (
    <main className="min-h-dvh bg-paper pb-24">
      {(waiterCalls.length > 0 || billSessions.length > 0) && (
        <div className="px-6 py-4 flex flex-wrap gap-3 border-b border-paper/10 bg-char/5">
          {waiterCalls.map((call) => {
            const tableNumber = tables.find((t) => t.id === call.table_id)?.table_number ?? "?";
            return (
              <button
                key={call.id}
                onClick={() => acknowledgeWaiterCall(call.id)}
                className="bg-saffron text-ink px-4 py-2 rounded-full text-sm font-semibold animate-pulseSlow shadow-sm"
              >
                🔔 Table {tableNumber} needs a waiter — tap to acknowledge
              </button>
            );
          })}
          {billSessions.map((s) => {
            const tableNumber = tables.find((t) => t.id === s.table_id)?.table_number ?? "?";
            return (
              <button
                key={s.id}
                onClick={() => markBillPaid(s.id, tableNumber)}
                className="bg-chili text-white px-4 py-2 rounded-full text-sm font-semibold animate-pulseSlow shadow-sm"
              >
                🧾 Table {tableNumber} wants the bill — tap when settled
              </button>
            );
          })}
        </div>
      )}

      <div className="max-w-7xl mx-auto px-6 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="font-display font-700 text-2xl">Table Dashboard</h1>
            <p className="text-char/50 text-xs mt-0.5">Live — updates automatically</p>
          </div>
          <button
            onClick={() => loadData()}
            className="flex items-center gap-1.5 text-xs bg-ink/5 hover:bg-ink/10 text-char px-3 py-1.5 rounded-full transition"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
        {loading ? (
          <div className="py-20 flex justify-center">
            <Spinner className="w-6 h-6" />
          </div>
        ) : tables.length === 0 ? (
          <EmptyState title="No physical tables added" hint="Go to the QR Codes page to add your tables first." />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {tables.map((table) => {
              const session = sessions.find((s) => s.table_id === table.id);
              const pendingCalls = waiterCalls.filter((wc) => wc.table_id === table.id);
              const tableOrders = session ? orders.filter((o) => o.session_id === session.id) : [];
              const itemCount = tableOrders.reduce(
                (sum, o) => sum + (o.order_items?.reduce((s, i) => s + i.quantity, 0) ?? 0),
                0
              );
              const subtotal = tableOrders.reduce((sum, o) => sum + Number(o.total), 0);
              const discount = session?.discount_amount ?? 0;
              const finalBill = Math.max(0, subtotal - discount);
              const status = getStatus(session, tableOrders, pendingCalls.length > 0);
              const meta = STATUS_META[status];

              return (
                <div
                  key={table.id}
                  onClick={() => setSelectedTableId(table.id)}
                  className={`bg-white rounded-2xl border p-4 flex flex-col gap-3 transition-all ${meta.card} cursor-pointer hover:shadow-lg`}
                >
                  {/* Table number + status */}
                  <div className="flex items-start justify-between">
                    <h2 className="font-display font-700 text-lg">Table {table.table_number}</h2>
                    <span className={`text-[11px] font-semibold px-2 py-1 rounded-full whitespace-nowrap ${meta.badge}`}>
                      {meta.emoji} {meta.label}
                    </span>
                  </div>

                  {/* Total + item count */}
                  <div className="flex items-end justify-between border-t border-char/5 pt-3">
                    <div>
                      <p className="text-[11px] text-char/50">Final bill</p>
                      <p className="font-display font-800 text-xl text-ink">{formatMoney(finalBill, restaurant.currency)}</p>
                    </div>
                    <p className="text-xs text-char/50">{itemCount} item{itemCount === 1 ? "" : "s"}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {selectedTable && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-3xl sm:rounded-3xl p-6 max-h-[90dvh] overflow-y-auto animate-slideUp shadow-2xl">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <p className="text-sm text-char/50">Table details</p>
                <h2 className="font-display font-700 text-2xl">Table {selectedTable.table_number}</h2>
                <span className={`inline-flex items-center gap-2 mt-2 text-[11px] font-semibold px-2.5 py-1 rounded-full ${selectedMeta.badge}`}>
                  {selectedMeta.emoji} {selectedMeta.label}
                </span>
              </div>
              <button onClick={() => setSelectedTableId(null)} className="text-char/50 hover:text-char text-2xl leading-none">
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 mb-6">
              <div className="rounded-3xl border border-char/10 bg-paper p-4">
                <p className="text-xs text-char/50 uppercase tracking-[0.2em] mb-2">Final bill</p>
                <p className="font-display font-800 text-3xl text-ink">
                  {formatMoney(
                    Math.max(0, selectedTableOrders.reduce((sum, o) => sum + Number(o.total), 0) - (selectedSession?.discount_amount ?? 0)),
                    restaurant.currency
                  )}
                </p>
                {selectedSession?.discount_amount ? (
                  <p className="text-xs text-emerald-600 font-medium mt-1">
                    Coupon Applied: −{formatMoney(selectedSession.discount_amount, restaurant.currency)}
                  </p>
                ) : null}
              </div>
              <div className="rounded-3xl border border-char/10 bg-paper p-4">
                <p className="text-xs text-char/50 uppercase tracking-[0.2em] mb-2">Item count</p>
                <p className="font-display font-800 text-3xl text-ink">{selectedTableOrders.reduce((sum, o) => sum + (o.order_items?.reduce((s, i) => s + i.quantity, 0) ?? 0), 0)}</p>
              </div>
            </div>

            <div className="space-y-4 mb-6">
              <h3 className="font-display font-700 text-lg">Current orders</h3>
              {selectedSession ? (
                selectedTableOrders.length > 0 ? (
                  <div className="space-y-3">
                    {selectedTableOrders.map((order) => (
                      <div key={order.id} className="rounded-3xl border border-char/10 bg-paper p-4">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs text-char/50">Order #{order.id.slice(0, 8)}</span>
                          <span className="text-sm font-semibold text-ink">{formatMoney(order.total, restaurant.currency)}</span>
                        </div>
                        <div className="text-sm text-char/70 space-y-2">
                          {order.order_items
                            ?.map((item) => `${item.quantity}× ${item.item_name}${item.variant_name ? ` (${item.variant_name})` : ""}`)
                            .map((line, index) => (
                              <p key={index}>{line}</p>
                            ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-char/60">No active orders for this table yet.</p>
                )
              ) : (
                <p className="text-sm text-char/60">This table is currently available and has no open session.</p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {selectedSession && selectedPendingCalls.length > 0 && (
                <button
                  onClick={() => acknowledgeWaiterCall(selectedPendingCalls[0].id)}
                  disabled={processingId === selectedPendingCalls[0].id}
                  className="flex items-center justify-center gap-2 bg-ink text-paper text-sm font-medium px-4 py-3 rounded-3xl hover:bg-ink/90 transition disabled:opacity-50"
                >
                  <Bell className="w-4 h-4" /> Acknowledge call
                </button>
              )}

              {selectedSession && (selectedStatus === "bill_requested" || selectedStatus === "occupied" || selectedStatus === "new_order") && (
                <button
                  onClick={() => markBillPaid(selectedSession.id, selectedTable.table_number)}
                  disabled={processingId === selectedSession.id}
                  className="flex items-center justify-center gap-2 bg-basil text-white text-sm font-semibold px-4 py-3 rounded-3xl hover:bg-basil/90 transition disabled:opacity-50"
                >
                  <CreditCard className="w-4 h-4" /> Mark bill paid
                </button>
              )}

              {selectedSession && (
                <button
                  onClick={() => markTableAvailable(selectedSession.id, selectedTable.table_number)}
                  disabled={processingId === selectedSession.id}
                  className="flex items-center justify-center gap-2 bg-slate-950 text-paper text-sm font-semibold px-4 py-3 rounded-3xl hover:bg-slate-800 transition disabled:opacity-50"
                >
                  Mark table available
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}