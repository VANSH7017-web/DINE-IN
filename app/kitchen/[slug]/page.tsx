"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner, EmptyState } from "@/components/ui/Spinner";
import { formatMoney } from "@/lib/utils";
import type { Order, OrderStatus, WaiterCall } from "@/lib/types";

const COLUMNS: { status: OrderStatus; label: string; next: OrderStatus | null; action: string }[] = [
  { status: "new", label: "New", next: "preparing", action: "Start preparing" },
  { status: "preparing", label: "Preparing", next: "ready", action: "Mark ready" },
  { status: "ready", label: "Ready", next: "served", action: "Mark served" }
];

function timeAgo(iso: string) {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ago`;
}

export default function KitchenDashboard({ params }: { params: { slug: string } }) {
  const { loading: authLoading, restaurant } = useStaffSession(params.slug);
  const [orders, setOrders] = useState<Order[]>([]);
  const [waiterCalls, setWaiterCalls] = useState<WaiterCall[]>([]);
  const [billSessions, setBillSessions] = useState<{ id: string; table_number: string }[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = useCallback(async () => {
    if (!restaurant) return;
    const { data, error } = await supabase
      .from("orders")
      .select("*, order_items(*), tables(table_number)")
      .eq("restaurant_id", restaurant.id)
      .in("status", ["new", "preparing", "ready"])
      .order("created_at", { ascending: true });
    if (error) {
      toast.error("Could not load orders.");
      return;
    }
    setOrders((data ?? []) as unknown as Order[]);
    setLoading(false);
  }, [restaurant]);

  const loadWaiterCalls = useCallback(async () => {
    if (!restaurant) return;
    const { data } = await supabase
      .from("waiter_calls")
      .select("*, tables(table_number)")
      .eq("restaurant_id", restaurant.id)
      .eq("status", "pending")
      .order("created_at", { ascending: true });
    setWaiterCalls((data ?? []) as unknown as WaiterCall[]);
  }, [restaurant]);

  const loadBillRequests = useCallback(async () => {
    if (!restaurant) return;
    const { data } = await supabase
      .from("dining_sessions")
      .select("id, tables(table_number)")
      .eq("restaurant_id", restaurant.id)
      .eq("status", "bill_requested");
    setBillSessions(
      (data ?? []).map((s: any) => ({ id: s.id, table_number: s.tables?.table_number ?? "?" }))
    );
  }, [restaurant]);

  useEffect(() => {
    loadOrders();
    loadWaiterCalls();
    loadBillRequests();
  }, [loadOrders, loadWaiterCalls, loadBillRequests]);

  useEffect(() => {
    if (!restaurant) return;
    const channel = supabase
      .channel(`kitchen-${restaurant.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurant.id}` },
        (payload) => {
          if (payload.eventType === "INSERT") toast.info("New order received");
          loadOrders();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "waiter_calls", filter: `restaurant_id=eq.${restaurant.id}` },
        (payload) => {
          if (payload.eventType === "INSERT") toast.warning("A table is calling a waiter");
          loadWaiterCalls();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "dining_sessions",
          filter: `restaurant_id=eq.${restaurant.id}`
        },
        (payload: any) => {
          if (payload.new?.status === "bill_requested") toast.warning("A table requested the bill");
          loadBillRequests();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [restaurant, loadOrders, loadWaiterCalls, loadBillRequests]);

  async function advanceStatus(order: Order, next: OrderStatus) {
    const { error } = await supabase.from("orders").update({ status: next }).eq("id", order.id);
    if (error) {
      toast.error("Could not update order status.");
      return;
    }
    loadOrders();
  }

  async function acknowledgeWaiterCall(call: WaiterCall) {
    const { error } = await supabase
      .from("waiter_calls")
      .update({ status: "acknowledged" })
      .eq("id", call.id);
    if (error) {
      toast.error("Could not update the call.");
      return;
    }
    setWaiterCalls((prev) => prev.filter((c) => c.id !== call.id));
  }

  async function closeBill(sessionId: string) {
    const { error } = await supabase
      .from("dining_sessions")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", sessionId);
    if (error) {
      toast.error("Could not close the bill.");
      return;
    }
    setBillSessions((prev) => prev.filter((s) => s.id !== sessionId));
    toast.success("Table closed.");
  }

  if (authLoading || !restaurant) {
    return (
      <div className="min-h-dvh grid place-items-center bg-ink text-paper">
        <Spinner className="w-6 h-6" />
      </div>
    );
  }

  return (
    <main className="min-h-dvh bg-ink text-paper">
      <header className="px-6 py-5 flex items-center justify-between border-b border-paper/10">
        <div>
          <Link href={`/admin/${restaurant.slug}`} className="text-saffron text-xs">
            &larr; Dashboard
          </Link>
          <h1 className="font-display font-700 text-2xl">Kitchen — {restaurant.name}</h1>
        </div>
        <span className="flex items-center gap-2 text-xs text-basil">
          <span className="w-2 h-2 rounded-full bg-basil animate-pulseSlow" />
          Live
        </span>
      </header>

      {(waiterCalls.length > 0 || billSessions.length > 0) && (
        <div className="px-6 py-4 flex flex-wrap gap-3 border-b border-paper/10 bg-char/40">
          {waiterCalls.map((call) => (
            <button
              key={call.id}
              onClick={() => acknowledgeWaiterCall(call)}
              className="bg-saffron text-ink px-4 py-2 rounded-full text-sm font-semibold animate-pulseSlow"
            >
              🔔 Table {call.tables?.table_number} needs a waiter — tap to acknowledge
            </button>
          ))}
          {billSessions.map((s) => (
            <button
              key={s.id}
              onClick={() => closeBill(s.id)}
              className="bg-chili text-white px-4 py-2 rounded-full text-sm font-semibold animate-pulseSlow"
            >
              🧾 Table {s.table_number} wants the bill — tap when settled
            </button>
          ))}
        </div>
      )}

      <div className="px-6 py-8">
        {loading ? (
          <div className="py-16 flex justify-center">
            <Spinner className="w-6 h-6" />
          </div>
        ) : orders.length === 0 ? (
          <EmptyState title="No active orders" hint="New orders will appear here instantly." />
        ) : (
          <div className="grid md:grid-cols-3 gap-6">
            {COLUMNS.map((col) => (
              <div key={col.status}>
                <h2 className="font-display font-700 text-lg mb-3 flex items-center gap-2">
                  {col.label}
                  <span className="text-xs bg-paper/10 px-2 py-0.5 rounded-full">
                    {orders.filter((o) => o.status === col.status).length}
                  </span>
                </h2>
                <div className="space-y-3">
                  {orders
                    .filter((o) => o.status === col.status)
                    .map((order) => (
                      <div
                        key={order.id}
                        className="bg-char/60 border border-paper/10 rounded-2xl p-4"
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-display font-700">
                            Table {order.tables?.table_number ?? "—"}
                          </span>
                          <span className="text-xs text-paper/50">{timeAgo(order.created_at)}</span>
                        </div>
                        <ul className="text-sm text-paper/80 mb-3 space-y-0.5">
                          {order.order_items?.map((oi) => (
                            <li key={oi.id}>
                              {oi.quantity}× {oi.item_name}
                              {oi.variant_name ? ` (${oi.variant_name})` : ""}
                            </li>
                          ))}
                        </ul>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-saffron">
                            {formatMoney(order.total, restaurant.currency)}
                          </span>
                          {col.next && (
                            <button
                              onClick={() => advanceStatus(order, col.next as OrderStatus)}
                              className="text-xs bg-saffron text-ink font-semibold px-3 py-1.5 rounded-full"
                            >
                              {col.action}
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
