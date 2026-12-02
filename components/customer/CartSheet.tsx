"use client";

import { useEffect, useState, useMemo } from "react";
import { useCartStore } from "@/lib/cartStore";
import { formatMoney } from "@/lib/utils";
import { Spinner } from "@/components/ui/Spinner";
import { supabase } from "@/lib/supabase/client";
import { Ticket, ChevronDown, ChevronUp, Check } from "lucide-react";
import type { Coupon, MenuItem } from "@/lib/types";

type AppliedCoupon = {
  coupon: Coupon;
  discount: number;
};

function computeDiscount(
  coupon: Coupon,
  cartTotal: number,
  categoryTotals: Record<string, number>,
  previousOrderTotal: number = 0
): number {
  const wholeOrderTotal = cartTotal + previousOrderTotal;

  // Check minimum order
  if (wholeOrderTotal < coupon.min_order_value) return 0;

  // Check validity
  const now = new Date();
  if (new Date(coupon.valid_from) > now) return 0;
  if (coupon.valid_until && new Date(coupon.valid_until) < now) return 0;

  let base: number;
  if (coupon.applies_to === "whole_order") {
    base = wholeOrderTotal;
  } else {
    base = categoryTotals[coupon.applies_to] ?? 0;
    if (base === 0) return 0;
  }

  let discount: number;
  if (coupon.discount_type === "percentage") {
    discount = (base * coupon.discount_value) / 100;
    if (coupon.max_discount && discount > coupon.max_discount) {
      discount = coupon.max_discount;
    }
  } else {
    discount = Math.min(coupon.discount_value, base);
  }

  return Math.round(discount * 100) / 100;
}

export function CartSheet({
  currency,
  restaurantId,
  menuItems,
  onClose,
  onCheckout,
  placing,
  previousOrderTotal = 0,
}: {
  currency: string;
  restaurantId: string;
  menuItems: MenuItem[];
  onClose: () => void;
  onCheckout: (discount: number, couponCode: string | null) => void;
  placing: boolean;
  previousOrderTotal?: number;
}) {
  const lines = useCartStore((s) => s.lines);
  const increment = useCartStore((s) => s.increment);
  const decrement = useCartStore((s) => s.decrement);
  const total = useCartStore((s) => s.total());

  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [couponsExpanded, setCouponsExpanded] = useState(true);
  const [loadingCoupons, setLoadingCoupons] = useState(true);

  useEffect(() => {
    if (!restaurantId) return;
    (async () => {
      setLoadingCoupons(true);
      const now = new Date().toISOString();
      const { data } = await supabase
        .from("coupons")
        .select("*")
        .eq("restaurant_id", restaurantId)
        .eq("is_active", true)
        .lte("valid_from", now)
        .or(`valid_until.is.null,valid_until.gte.${now}`);
      setCoupons((data as Coupon[]) ?? []);
      setLoadingCoupons(false);
    })();
  }, [restaurantId]);

  // Build category totals from cart lines
  const categoryTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const line of lines) {
      const item = menuItems.find((m) => m.id === line.menu_item_id);
      if (item?.category_id) {
        totals[item.category_id] =
          (totals[item.category_id] ?? 0) + line.price * line.quantity;
      }
    }
    return totals;
  }, [lines, menuItems]);

  // Compute best applicable coupon (auto-apply the one with the highest discount)
  const appliedCoupon: AppliedCoupon | null = useMemo(() => {
    if (coupons.length === 0 || total === 0) return null;

    let best: AppliedCoupon | null = null;
    for (const c of coupons) {
      const d = computeDiscount(c, total, categoryTotals, previousOrderTotal);
      if (d > 0 && (!best || d > best.discount)) {
        best = { coupon: c, discount: d };
      }
    }
    return best;
  }, [coupons, total, categoryTotals, previousOrderTotal]);

  const finalTotal = total;

  // All qualifying coupons for display
  const qualifyingCoupons = useMemo(() => {
    return coupons
      .map((c) => ({
        coupon: c,
        discount: computeDiscount(c, total, categoryTotals, previousOrderTotal),
      }))
      .filter((x) => x.discount > 0)
      .sort((a, b) => b.discount - a.discount);
  }, [coupons, total, categoryTotals, previousOrderTotal]);

  // Coupons that don't qualify yet (show how much more is needed)
  const upcomingCoupons = useMemo(() => {
    return coupons.filter(
      (c) =>
        total + previousOrderTotal < c.min_order_value &&
        !qualifyingCoupons.some((q) => q.coupon.id === c.id)
    );
  }, [coupons, total, qualifyingCoupons, previousOrderTotal]);

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center">
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 max-h-[85dvh] flex flex-col animate-slideUp">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display font-700 text-xl">Your order</h2>
          <button
            onClick={onClose}
            className="text-char/40 hover:text-char text-2xl leading-none"
          >
            &times;
          </button>
        </div>

        {lines.length === 0 ? (
          <p className="text-char/50 text-sm py-10 text-center">
            Your cart is empty.
          </p>
        ) : (
          <div className="overflow-y-auto flex-1 -mx-2 px-2">
            {lines.map((line) => (
              <div
                key={`${line.menu_item_id}::${line.variant_id ?? "base"}`}
                className="flex items-center gap-3 py-3 border-b border-char/8"
              >
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">
                    {line.name}
                    {line.variant_name && (
                      <span className="text-char/50 font-normal">
                        {" "}
                        · {line.variant_name}
                      </span>
                    )}
                  </p>
                  <p className="text-sm text-char/50">
                    {formatMoney(line.price, currency)}
                  </p>
                </div>
                <div className="flex items-center gap-3 bg-paper rounded-full px-1 py-1">
                  <button
                    onClick={() =>
                      decrement(line.menu_item_id, line.variant_id)
                    }
                    className="w-7 h-7 grid place-items-center text-lg"
                  >
                    −
                  </button>
                  <span className="text-sm font-semibold w-4 text-center">
                    {line.quantity}
                  </span>
                  <button
                    onClick={() =>
                      increment(line.menu_item_id, line.variant_id)
                    }
                    className="w-7 h-7 grid place-items-center text-lg"
                  >
                    +
                  </button>
                </div>
              </div>
            ))}

            {/* Coupons section */}
            {!loadingCoupons &&
              (qualifyingCoupons.length > 0 || upcomingCoupons.length > 0) && (
                <div className="mt-4 mb-2">
                  <button
                    onClick={() => setCouponsExpanded(!couponsExpanded)}
                    className="flex items-center justify-between w-full py-2 text-sm"
                  >
                    <span className="flex items-center gap-2 font-semibold text-char/70">
                      <Ticket className="w-4 h-4 text-purple-500" />
                      Offers
                      {qualifyingCoupons.length > 0 && (
                        <span className="bg-emerald-100 text-emerald-700 text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                          {qualifyingCoupons.length} applied
                        </span>
                      )}
                    </span>
                    {couponsExpanded ? (
                      <ChevronUp className="w-4 h-4 text-char/30" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-char/30" />
                    )}
                  </button>

                  {couponsExpanded && (
                    <div className="space-y-2 mt-1">
                      {/* Qualifying coupons */}
                      {qualifyingCoupons.map(({ coupon: c, discount }, i) => (
                        <div
                          key={c.id}
                          className={`rounded-xl p-3 border text-sm ${
                            i === 0
                              ? "bg-emerald-50/50 border-emerald-200/60"
                              : "bg-char/[0.02] border-char/5"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              {i === 0 && (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              )}
                              <span className="font-mono font-bold text-xs bg-ink text-paper px-1.5 py-0.5 rounded">
                                {c.code}
                              </span>
                              <span className="text-char/60 text-xs">
                                {c.title}
                              </span>
                            </div>
                            <span
                              className={`font-semibold text-xs ${
                                i === 0
                                  ? "text-emerald-700"
                                  : "text-char/50"
                              }`}
                            >
                              {i === 0 ? "−" : "−"}
                              {formatMoney(discount, currency)}
                            </span>
                          </div>
                        </div>
                      ))}

                      {/* Upcoming coupons */}
                      {upcomingCoupons.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl p-3 border border-dashed border-char/10 bg-char/[0.01] text-sm"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-xs bg-char/10 text-char/60 px-1.5 py-0.5 rounded">
                              {c.code}
                            </span>
                            <span className="text-char/40 text-xs">
                              Add{" "}
                              {formatMoney(
                                c.min_order_value - (total + previousOrderTotal),
                                currency
                              )}{" "}
                              more to unlock
                            </span>
                          </div>
                          <p className="text-char/30 text-[11px] mt-1">
                            {c.title}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
          </div>
        )}

        {lines.length > 0 && (
          <div className="pt-4 mt-2 border-t border-char/10">
            {/* Price breakdown */}
            <div className="space-y-1.5 mb-3">
              <div className="flex justify-between text-sm">
                <span className="text-char/50">Subtotal</span>
                <span className="text-char/70">
                  {formatMoney(total, currency)}
                </span>
              </div>
              {appliedCoupon && (
                <div className="flex justify-between text-sm">
                  <span className="text-emerald-600 flex items-center gap-1">
                    <Ticket className="w-3 h-3" />
                    {appliedCoupon.coupon.code}
                  </span>
                  <span className="text-emerald-600 font-medium">
                    −{formatMoney(appliedCoupon.discount, currency)}
                  </span>
                </div>
              )}
            </div>
            <div className="flex justify-between mb-4">
              <span className="text-char/60 font-medium">Total</span>
              <div className="text-right">
                <span className="font-display font-700 text-xl">
                  {formatMoney(finalTotal, currency)}
                </span>
                {appliedCoupon && (
                  <p className="text-emerald-600 text-[11px] font-medium">
                    Coupon will be applied to the final bill.
                  </p>
                )}
              </div>
            </div>
            <button
              onClick={() =>
                onCheckout(
                  appliedCoupon?.discount ?? 0,
                  appliedCoupon?.coupon.code ?? null
                )
              }
              disabled={placing}
              className="w-full bg-chili text-white font-semibold py-3.5 rounded-full disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {placing && <Spinner className="w-4 h-4" />}
              {placing ? "Placing order…" : "Place order"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
