"use client";

import { useEffect, useState } from "react";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner } from "@/components/ui/Spinner";
import { CouponForm } from "@/components/admin/CouponForm";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { formatMoney } from "@/lib/utils";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  Trash2,
  ToggleLeft,
  ToggleRight,
  Ticket,
  Tag,
  Percent,
  IndianRupee,
} from "lucide-react";
import type { Coupon, MenuCategory } from "@/lib/types";

function couponStatus(c: Coupon): { label: string; cls: string } {
  const now = new Date();
  const from = new Date(c.valid_from);
  const until = c.valid_until ? new Date(c.valid_until) : null;

  if (!c.is_active) return { label: "Inactive", cls: "bg-gray-100 text-gray-500" };
  if (from > now) return { label: "Upcoming", cls: "bg-blue-100 text-blue-700" };
  if (until && until < now)
    return { label: "Expired", cls: "bg-red-100 text-red-500" };
  return { label: "Active", cls: "bg-emerald-100 text-emerald-700" };
}

export default function CouponsPage({
  params,
}: {
  params: { slug: string };
}) {
  const { loading, restaurant } = useStaffSession(params.slug);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [fetching, setFetching] = useState(true);

  // Form modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);

  // Delete confirm
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function fetchCoupons() {
    if (!restaurant) return;
    setFetching(true);
    const [{ data: couponData }, { data: catData }] = await Promise.all([
      supabase
        .from("coupons")
        .select("*")
        .eq("restaurant_id", restaurant.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("menu_categories")
        .select("*")
        .eq("restaurant_id", restaurant.id)
        .order("sort_order"),
    ]);
    setCoupons((couponData as Coupon[]) ?? []);
    setCategories((catData as MenuCategory[]) ?? []);
    setFetching(false);
  }

  useEffect(() => {
    fetchCoupons();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurant]);

  async function toggleActive(coupon: Coupon) {
    const { error } = await supabase
      .from("coupons")
      .update({ is_active: !coupon.is_active })
      .eq("id", coupon.id);
    if (error) {
      toast.error("Failed to toggle coupon.");
      return;
    }
    toast.success(
      coupon.is_active ? "Coupon deactivated" : "Coupon activated"
    );
    fetchCoupons();
  }

  async function deleteCoupon() {
    if (!deletingId) return;
    setDeleting(true);
    const { error } = await supabase
      .from("coupons")
      .delete()
      .eq("id", deletingId);
    if (error) {
      toast.error("Failed to delete coupon.");
    } else {
      toast.success("Coupon deleted.");
      fetchCoupons();
    }
    setDeleting(false);
    setDeletingId(null);
  }

  function getCategoryName(id: string): string {
    if (id === "whole_order") return "Whole Order";
    const cat = categories.find((c) => c.id === id);
    return cat ? cat.name : "Category";
  }

  if (loading || !restaurant) {
    return (
      <div className="min-h-dvh grid place-items-center bg-ink text-paper">
        <Spinner className="w-6 h-6" />
      </div>
    );
  }

  return (
    <main className="min-h-dvh bg-paper">
      <div className="max-w-5xl mx-auto px-6 py-10">
        {/* Header */}
        <div className="flex items-center justify-between mb-8 animate-fadeIn">
          <div>
            <h1 className="font-display font-800 text-3xl text-char flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500/15 to-fuchsia-500/10 border border-purple-200/60 flex items-center justify-center">
                <Ticket className="w-5 h-5 text-purple-600" />
              </div>
              Coupons
            </h1>
            <p className="text-char/50 mt-1 text-sm">
              Create promotional offers your customers will love
            </p>
          </div>
          <button
            onClick={() => {
              setEditingCoupon(null);
              setFormOpen(true);
            }}
            className="bg-saffron text-ink font-semibold px-5 py-2.5 rounded-xl hover:bg-saffron/90 transition flex items-center gap-2 text-sm"
          >
            <Plus className="w-4 h-4" /> New Coupon
          </button>
        </div>

        {/* Coupon list */}
        {fetching ? (
          <div className="flex justify-center py-20">
            <Spinner className="w-6 h-6 text-char/20" />
          </div>
        ) : coupons.length === 0 ? (
          <div
            className="bg-white rounded-2xl border border-char/5 p-16 text-center animate-fadeIn"
            style={{ animationDelay: "100ms" }}
          >
            <div className="w-16 h-16 rounded-2xl bg-purple-50 flex items-center justify-center mx-auto mb-4">
              <Ticket className="w-8 h-8 text-purple-400" />
            </div>
            <h3 className="font-display font-700 text-lg text-char mb-1">
              No coupons yet
            </h3>
            <p className="text-char/40 text-sm mb-6">
              Create your first coupon to attract more customers
            </p>
            <button
              onClick={() => {
                setEditingCoupon(null);
                setFormOpen(true);
              }}
              className="bg-saffron text-ink font-semibold px-6 py-2.5 rounded-xl hover:bg-saffron/90 transition text-sm"
            >
              Create Coupon
            </button>
          </div>
        ) : (
          <div className="grid gap-4">
            {coupons.map((coupon, i) => {
              const status = couponStatus(coupon);
              return (
                <div
                  key={coupon.id}
                  className="bg-white rounded-2xl border border-char/5 p-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:shadow-md transition-shadow animate-fadeIn"
                  style={{ animationDelay: `${100 + i * 60}ms` }}
                >
                  {/* Left: Code badge + info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-2">
                      <span className="bg-ink text-paper font-mono font-bold text-sm px-3 py-1.5 rounded-lg tracking-wider">
                        {coupon.code}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-1 rounded-full uppercase tracking-wide ${status.cls}`}
                      >
                        {status.label}
                      </span>
                    </div>
                    <p className="font-medium text-char text-sm mb-1.5">
                      {coupon.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-char/45">
                      <span className="flex items-center gap-1">
                        {coupon.discount_type === "percentage" ? (
                          <Percent className="w-3 h-3" />
                        ) : (
                          <IndianRupee className="w-3 h-3" />
                        )}
                        {coupon.discount_type === "percentage"
                          ? `${coupon.discount_value}% off`
                          : `₹${coupon.discount_value} off`}
                        {coupon.max_discount &&
                          coupon.discount_type === "percentage" &&
                          ` (max ₹${coupon.max_discount})`}
                      </span>
                      {coupon.min_order_value > 0 && (
                        <span className="flex items-center gap-1">
                          Min. ₹{coupon.min_order_value}
                        </span>
                      )}
                      <span className="flex items-center gap-1">
                        <Tag className="w-3 h-3" />
                        {getCategoryName(coupon.applies_to)}
                      </span>
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => toggleActive(coupon)}
                      title={coupon.is_active ? "Deactivate" : "Activate"}
                      className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
                        coupon.is_active
                          ? "text-emerald-600 hover:bg-emerald-50"
                          : "text-char/30 hover:bg-char/5"
                      }`}
                    >
                      {coupon.is_active ? (
                        <ToggleRight className="w-5 h-5" />
                      ) : (
                        <ToggleLeft className="w-5 h-5" />
                      )}
                    </button>
                    <button
                      onClick={() => {
                        setEditingCoupon(coupon);
                        setFormOpen(true);
                      }}
                      title="Edit"
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-char/40 hover:text-char hover:bg-char/5 transition"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeletingId(coupon.id)}
                      title="Delete"
                      className="w-9 h-9 rounded-xl flex items-center justify-center text-red-400 hover:text-red-600 hover:bg-red-50 transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Form modal */}
      {formOpen && (
        <CouponForm
          restaurantId={restaurant.id}
          categories={categories}
          coupon={editingCoupon}
          onSaved={() => {
            setFormOpen(false);
            setEditingCoupon(null);
            fetchCoupons();
          }}
          onClose={() => {
            setFormOpen(false);
            setEditingCoupon(null);
          }}
        />
      )}

      {/* Delete confirmation */}
      <ConfirmModal
        isOpen={!!deletingId}
        title="Delete coupon?"
        description="This will permanently remove the coupon. Customers will no longer see it."
        confirmText="Delete"
        isDanger
        loading={deleting}
        onConfirm={deleteCoupon}
        onClose={() => setDeletingId(null)}
      />
    </main>
  );
}
