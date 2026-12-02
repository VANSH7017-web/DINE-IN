"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { formatMoney } from "@/lib/utils";
import { Spinner } from "@/components/ui/Spinner";
import type { Order, OrderStatus } from "@/lib/types";

const STATUS_LABEL: Record<OrderStatus, string> = {
  new: "Received",
  preparing: "Preparing",
  ready: "Ready to serve",
  served: "Served",
  cancelled: "Cancelled"
};

const STATUS_COLOR: Record<OrderStatus, string> = {
  new: "bg-saffron/20 text-ember",
  preparing: "bg-sky-100 text-sky-700",
  ready: "bg-basil/15 text-basil",
  served: "bg-char/10 text-char/50",
  cancelled: "bg-chili/10 text-chili"
};

export function OrderStatusList({ sessionId, currency }: { sessionId: string; currency: string }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  const [sessionData, setSessionData] = useState<{ discount_amount: number; coupon_code: string | null } | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      const [{ data: ordersData }, { data: sessionInfo }] = await Promise.all([
        supabase
          .from("orders")
          .select("*, order_items(*)")
          .eq("session_id", sessionId)
          .order("created_at", { ascending: false }),
        supabase
          .from("dining_sessions")
          .select("discount_amount, coupon_code")
          .eq("id", sessionId)
          .single()
      ]);
      if (active) {
        if (ordersData) setOrders(ordersData as unknown as Order[]);
        if (sessionInfo) setSessionData(sessionInfo);
        setLoading(false);
      }
    }
    load();

    const channel = supabase
      .channel(`session-orders-${sessionId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `session_id=eq.${sessionId}` },
        () => load()
      )
      .subscribe();

    const sessionChannel = supabase
      .channel(`session-details-${sessionId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "dining_sessions", filter: `id=eq.${sessionId}` },
        () => load()
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
      supabase.removeChannel(sessionChannel);
    };
  }, [sessionId]);

  if (loading) {
    return (
      <div className="py-20 text-center flex flex-col items-center justify-center gap-3">
        <Spinner className="w-6 h-6 text-char/40" />
        <p className="text-xs text-char/40 font-medium">Checking your orders…</p>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className="text-center py-16 px-4">
        <div className="text-5xl mb-4 animate-bounce">💅✨</div>
        <h3 className="font-display font-700 text-xl text-char mb-2">No orders yet, bestie!</h3>
        <p className="text-sm text-char/60 max-w-xs mx-auto leading-relaxed">
          Your table is lookin&apos; real quiet rn 🤐 Drop some fire food in your cart before your stomach starts fighting back! 🔥🍔
        </p>
      </div>
    );
  }

  return (
    <div className="mb-6">
      <h2 className="font-display font-700 text-lg mb-3">Your orders</h2>
      <div className="space-y-3">
        {orders.map((order) => (
          <div key={order.id} className="bg-white rounded-2xl border border-black/8 shadow-xs p-4">
            <div className="flex items-center justify-between mb-2">
              <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_COLOR[order.status]}`}>
                {STATUS_LABEL[order.status]}
              </span>
              <span className="text-sm font-semibold">{formatMoney(order.total, currency)}</span>
            </div>
            <p className="text-sm text-char/60">
              {order.order_items
                ?.map((oi) => `${oi.quantity}× ${oi.item_name}${oi.variant_name ? ` (${oi.variant_name})` : ""}`)
                .join(", ")}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-6 pt-4 border-t border-char/10 space-y-2">
        <div className="flex items-center justify-between text-sm text-char/60">
          <span>Subtotal</span>
          <span>{formatMoney(orders.reduce((sum, o) => sum + Number(o.total), 0), currency)}</span>
        </div>
        
        {sessionData && sessionData.discount_amount > 0 && (
          <div className="flex items-center justify-between text-sm text-emerald-600">
            <span className="flex items-center gap-1">
              Coupon Applied {sessionData.coupon_code ? `(${sessionData.coupon_code})` : ""}
            </span>
            <span>−{formatMoney(sessionData.discount_amount, currency)}</span>
          </div>
        )}
        
        <div className="flex items-center justify-between text-lg font-display font-700 pt-2 border-t border-char/5">
          <span>Final Bill</span>
          <span>
            {formatMoney(
              Math.max(
                0,
                orders.reduce((sum, o) => sum + Number(o.total), 0) - (sessionData?.discount_amount ?? 0)
              ),
              currency
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
