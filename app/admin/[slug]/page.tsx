"use client";

import { useEffect, useState } from "react";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner } from "@/components/ui/Spinner";
import { formatMoney } from "@/lib/utils";
import { toast } from "sonner";
import {
  ShoppingBag,
  IndianRupee,
  Users,
  Ticket,
  Clock,
  ArrowUpRight,
  TrendingUp,
} from "lucide-react";

type RecentOrder = {
  id: string;
  total: number;
  status: string;
  created_at: string;
  tables: { table_number: string } | null;
};

const STATUS_COLORS: Record<string, string> = {
  new: "bg-blue-100 text-blue-700",
  preparing: "bg-amber-100 text-amber-700",
  ready: "bg-emerald-100 text-emerald-700",
  served: "bg-gray-100 text-gray-500",
  cancelled: "bg-red-100 text-red-500",
};

function timeAgo(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function AdminHome({ params }: { params: { slug: string } }) {
  const { loading, restaurant } = useStaffSession(params.slug);
  const [todayTotal, setTodayTotal] = useState<number | null>(null);
  const [todayOrders, setTodayOrders] = useState<number | null>(null);
  const [activeTables, setActiveTables] = useState<number | null>(null);
  const [activeCoupons, setActiveCoupons] = useState<number | null>(null);
  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([]);
  const [statsLoaded, setStatsLoaded] = useState(false);

  useEffect(() => {
    if (!restaurant) return;
    (async () => {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const [ordersRes, sessionsRes, tablesRes, couponsRes, recentRes] = await Promise.all([
        supabase
          .from("orders")
          .select("total")
          .eq("restaurant_id", restaurant.id)
          .gte("created_at", startOfDay.toISOString())
          .neq("status", "cancelled"),
        supabase
          .from("dining_sessions")
          .select("discount_amount")
          .eq("restaurant_id", restaurant.id)
          .gte("created_at", startOfDay.toISOString()),
        supabase
          .from("dining_sessions")
          .select("id", { count: "exact", head: true })
          .eq("restaurant_id", restaurant.id)
          .eq("status", "open"),
        supabase
          .from("coupons")
          .select("id", { count: "exact", head: true })
          .eq("restaurant_id", restaurant.id)
          .eq("is_active", true),
        supabase
          .from("orders")
          .select("id, total, status, created_at, tables(table_number)")
          .eq("restaurant_id", restaurant.id)
          .order("created_at", { ascending: false })
          .limit(6),
      ]);

      if (ordersRes.error || sessionsRes.error) {
        toast.error("Could not load today's stats.");
        return;
      }

      const subtotal = ordersRes.data.reduce((sum, o) => sum + Number(o.total), 0);
      const discount = sessionsRes.data?.reduce((sum, s) => sum + (Number(s.discount_amount) || 0), 0) ?? 0;
      
      setTodayOrders(ordersRes.data.length);
      setTodayTotal(Math.max(0, subtotal - discount));
      setActiveTables(tablesRes.count ?? 0);
      setActiveCoupons(couponsRes.count ?? 0);
      setRecentOrders((recentRes.data as unknown as RecentOrder[]) ?? []);
      setStatsLoaded(true);
    })();
  }, [restaurant]);

  if (loading || !restaurant) {
    return (
      <div className="min-h-dvh grid place-items-center bg-ink text-paper">
        <Spinner className="w-6 h-6" />
      </div>
    );
  }

  const stats = [
    {
      label: "Orders today",
      value: todayOrders,
      format: (v: number) => v.toString(),
      icon: ShoppingBag,
      gradient: "from-amber-500/15 to-orange-500/10",
      iconColor: "text-amber-600",
      borderColor: "border-amber-200/60",
    },
    {
      label: "Revenue today",
      value: todayTotal,
      format: (v: number) => formatMoney(v, restaurant.currency),
      icon: IndianRupee,
      gradient: "from-emerald-500/15 to-teal-500/10",
      iconColor: "text-emerald-600",
      borderColor: "border-emerald-200/60",
    },
    {
      label: "Active tables",
      value: activeTables,
      format: (v: number) => v.toString(),
      icon: Users,
      gradient: "from-blue-500/15 to-indigo-500/10",
      iconColor: "text-blue-600",
      borderColor: "border-blue-200/60",
    },
    {
      label: "Active coupons",
      value: activeCoupons,
      format: (v: number) => v.toString(),
      icon: Ticket,
      gradient: "from-purple-500/15 to-fuchsia-500/10",
      iconColor: "text-purple-600",
      borderColor: "border-purple-200/60",
    },
  ];

  return (
    <main className="min-h-dvh bg-paper">
      <div className="max-w-5xl mx-auto px-6 py-10">
        {/* Greeting */}
        <div className="mb-8 animate-fadeIn">
          <h1 className="font-display font-800 text-3xl sm:text-4xl text-char">
            {getGreeting()},{" "}
            <span className="text-saffron">{restaurant.name}</span>
          </h1>
          <p className="text-char/50 mt-1 text-sm">
            Here&apos;s how your restaurant is doing today
          </p>
        </div>

        {/* Stat cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
          {stats.map((stat, i) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className={`relative overflow-hidden rounded-2xl border ${stat.borderColor} bg-gradient-to-br ${stat.gradient} p-5 animate-fadeIn backdrop-blur-sm`}
                style={{ animationDelay: `${i * 80}ms` }}
              >
                <div className="flex items-center justify-between mb-3">
                  <div
                    className={`w-9 h-9 rounded-xl bg-white/70 backdrop-blur flex items-center justify-center ${stat.iconColor}`}
                  >
                    <Icon className="w-[18px] h-[18px]" />
                  </div>
                  {statsLoaded && stat.value !== null && stat.value > 0 && (
                    <TrendingUp className="w-4 h-4 text-emerald-500/60" />
                  )}
                </div>
                <p className="font-display font-800 text-2xl sm:text-3xl text-char leading-none mb-1">
                  {stat.value !== null ? stat.format(stat.value) : (
                    <span className="inline-block w-16 h-7 rounded-lg bg-char/8 animate-pulseSlow" />
                  )}
                </p>
                <p className="text-xs font-medium text-char/45 uppercase tracking-wide">
                  {stat.label}
                </p>
                {/* Decorative circle */}
                <div className="absolute -top-6 -right-6 w-20 h-20 rounded-full bg-white/20 blur-xl" />
              </div>
            );
          })}
        </div>

        {/* Recent Orders */}
        <div
          className="bg-white rounded-2xl border border-black/5 overflow-hidden animate-fadeIn"
          style={{ animationDelay: "320ms" }}
        >
          <div className="px-6 py-5 border-b border-char/5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-char/5 flex items-center justify-center">
                <Clock className="w-4 h-4 text-char/50" />
              </div>
              <h2 className="font-display font-700 text-lg text-char">
                Recent Orders
              </h2>
            </div>
            <a
              href={`/admin/${restaurant.slug}/manage-tables`}
              className="text-xs font-medium text-saffron hover:text-saffron/80 flex items-center gap-1 transition"
            >
              View all <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>

          {recentOrders.length === 0 && statsLoaded ? (
            <div className="px-6 py-16 text-center">
              <p className="text-char/30 text-sm font-medium">
                No orders yet — they&apos;ll appear here in real time
              </p>
            </div>
          ) : recentOrders.length === 0 ? (
            <div className="px-6 py-12 flex justify-center">
              <Spinner className="w-5 h-5 text-char/20" />
            </div>
          ) : (
            <div className="divide-y divide-char/5">
              {recentOrders.map((order, i) => (
                <div
                  key={order.id}
                  className="px-6 py-4 flex items-center gap-4 hover:bg-char/[0.02] transition animate-fadeIn"
                  style={{ animationDelay: `${400 + i * 60}ms` }}
                >
                  <div className="w-10 h-10 rounded-xl bg-paper flex items-center justify-center shrink-0">
                    <span className="font-display font-700 text-sm text-char/70">
                      T{order.tables?.table_number ?? "?"}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm text-char">
                      Table {order.tables?.table_number ?? "—"}
                    </p>
                    <p className="text-xs text-char/40">
                      {timeAgo(order.created_at)}
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-full uppercase tracking-wide ${
                      STATUS_COLORS[order.status] ?? "bg-gray-100 text-gray-500"
                    }`}
                  >
                    {order.status}
                  </span>
                  <p className="font-display font-700 text-sm text-char min-w-[70px] text-right">
                    {formatMoney(Number(order.total), restaurant.currency)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}
