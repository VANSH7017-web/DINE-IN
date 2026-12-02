"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase/client";
import { Spinner } from "@/components/ui/Spinner";
import { toast } from "sonner";
import { X } from "lucide-react";
import type { Coupon, MenuCategory } from "@/lib/types";

type CouponFormProps = {
  restaurantId: string;
  categories: MenuCategory[];
  coupon?: Coupon | null; // null = create mode
  onSaved: () => void;
  onClose: () => void;
};

const EMPTY: Omit<Coupon, "id" | "restaurant_id" | "created_at"> = {
  code: "",
  title: "",
  discount_type: "percentage",
  discount_value: 10,
  min_order_value: 0,
  applies_to: "whole_order",
  max_discount: null,
  is_active: true,
  valid_from: new Date().toISOString().slice(0, 16),
  valid_until: null,
};

export function CouponForm({
  restaurantId,
  categories,
  coupon,
  onSaved,
  onClose,
}: CouponFormProps) {
  const isEdit = !!coupon;
  const [saving, setSaving] = useState(false);

  const [code, setCode] = useState(coupon?.code ?? EMPTY.code);
  const [title, setTitle] = useState(coupon?.title ?? EMPTY.title);
  const [discountType, setDiscountType] = useState<"percentage" | "flat">(
    coupon?.discount_type ?? EMPTY.discount_type
  );
  const [discountValue, setDiscountValue] = useState<number | "">(
    coupon?.discount_value ?? EMPTY.discount_value
  );
  const [minOrder, setMinOrder] = useState<number | "">(
    coupon?.min_order_value ?? EMPTY.min_order_value
  );
  const [appliesTo, setAppliesTo] = useState(
    coupon?.applies_to ?? EMPTY.applies_to
  );
  const [maxDiscount, setMaxDiscount] = useState<number | "">(
    coupon?.max_discount ?? ""
  );
  const [isActive, setIsActive] = useState(coupon?.is_active ?? EMPTY.is_active);
  const [validFrom, setValidFrom] = useState(
    coupon?.valid_from
      ? new Date(coupon.valid_from).toISOString().slice(0, 16)
      : EMPTY.valid_from
  );
  const [validUntil, setValidUntil] = useState(
    coupon?.valid_until
      ? new Date(coupon.valid_until).toISOString().slice(0, 16)
      : ""
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || !title.trim()) {
      toast.error("Code and title are required.");
      return;
    }
    const numericDiscount = discountValue === "" ? 0 : discountValue;
    if (numericDiscount <= 0) {
      toast.error("Discount value must be greater than 0.");
      return;
    }
    if (discountType === "percentage" && numericDiscount > 100) {
      toast.error("Percentage discount cannot exceed 100%.");
      return;
    }

    setSaving(true);

    const payload = {
      restaurant_id: restaurantId,
      code: code.trim().toUpperCase(),
      title: title.trim(),
      discount_type: discountType,
      discount_value: numericDiscount,
      min_order_value: minOrder === "" ? 0 : minOrder,
      applies_to: appliesTo,
      max_discount: maxDiscount === "" ? null : Number(maxDiscount),
      is_active: isActive,
      valid_from: new Date(validFrom).toISOString(),
      valid_until: validUntil ? new Date(validUntil).toISOString() : null,
    };

    try {
      if (isEdit && coupon) {
        const { error } = await supabase
          .from("coupons")
          .update(payload)
          .eq("id", coupon.id);
        if (error) throw error;
        toast.success("Coupon updated!");
      } else {
        const { error } = await supabase.from("coupons").insert(payload);
        if (error) throw error;
        toast.success("Coupon created!");
      }
      onSaved();
    } catch (err: unknown) {
      toast.error(
        `Failed to ${isEdit ? "update" : "create"} coupon. ${
          err instanceof Error ? err.message : ""
        }`
      );
    } finally {
      setSaving(false);
    }
  }

  const labelCls = "block text-xs font-semibold text-char/60 uppercase tracking-wide mb-1.5";
  const inputCls =
    "w-full bg-paper border border-char/10 rounded-xl px-4 py-2.5 text-sm text-char outline-none focus:border-saffron/50 focus:ring-2 focus:ring-saffron/10 transition";

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full max-w-lg rounded-2xl shadow-xl max-h-[90dvh] flex flex-col animate-slideUp"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-char/5">
          <h2 className="font-display font-700 text-xl text-char">
            {isEdit ? "Edit Coupon" : "Create Coupon"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-char/5 transition text-char/40 hover:text-char"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Code + Title */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Coupon Code</label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className={inputCls}
                placeholder="FLAT10"
                required
              />
            </div>
            <div>
              <label className={labelCls}>Status</label>
              <button
                type="button"
                onClick={() => setIsActive(!isActive)}
                className={`h-[42px] w-full rounded-xl border text-sm font-semibold transition ${
                  isActive
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-red-50 border-red-200 text-red-600"
                }`}
              >
                {isActive ? "Active" : "Inactive"}
              </button>
            </div>
          </div>

          <div>
            <label className={labelCls}>Title / Description</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputCls}
              placeholder="10% off on orders above ₹2000"
              required
            />
          </div>

          {/* Discount type + value */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Discount Type</label>
              <select
                value={discountType}
                onChange={(e) =>
                  setDiscountType(e.target.value as "percentage" | "flat")
                }
                className={inputCls}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="flat">Flat Amount (₹)</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>
                Discount Value{" "}
                {discountType === "percentage" ? "(%)" : "(₹)"}
              </label>
              <input
                type="number"
                min={0.01}
                max={discountType === "percentage" ? 100 : undefined}
                step="0.01"
                value={discountValue}
                onChange={(e) => setDiscountValue(e.target.value === "" ? "" : Number(e.target.value))}
                className={inputCls}
                required
              />
            </div>
          </div>

          {/* Min order + max discount */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Min. Order Value (₹)</label>
              <input
                type="number"
                min={0}
                step="1"
                value={minOrder}
                onChange={(e) => setMinOrder(e.target.value === "" ? "" : Number(e.target.value))}
                className={inputCls}
                placeholder="0"
              />
            </div>
            {discountType === "percentage" && (
              <div>
                <label className={labelCls}>Max Discount Cap (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={maxDiscount}
                  onChange={(e) =>
                    setMaxDiscount(
                      e.target.value === "" ? "" : Number(e.target.value)
                    )
                  }
                  className={inputCls}
                  placeholder="No cap"
                />
              </div>
            )}
          </div>

          {/* Applies to */}
          <div>
            <label className={labelCls}>Applies To</label>
            <select
              value={appliesTo}
              onChange={(e) => setAppliesTo(e.target.value)}
              className={inputCls}
            >
              <option value="whole_order">Whole Order</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (category)
                </option>
              ))}
            </select>
            {appliesTo !== "whole_order" && (
              <p className="text-xs text-char/40 mt-1">
                Discount will apply only to items in this category
              </p>
            )}
          </div>

          {/* Validity dates */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Valid From</label>
              <input
                type="datetime-local"
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                className={inputCls}
                required
              />
            </div>
            <div>
              <label className={labelCls}>Valid Until</label>
              <input
                type="datetime-local"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className={inputCls}
                placeholder="No expiry"
              />
              {!validUntil && (
                <p className="text-xs text-char/40 mt-1">Leave empty = no expiry</p>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-char/5 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-sm font-medium text-char/60 hover:bg-char/5 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="bg-saffron text-ink font-semibold px-6 py-2.5 rounded-xl hover:bg-saffron/90 transition disabled:opacity-50 flex items-center gap-2 text-sm"
          >
            {saving && <Spinner className="w-4 h-4" />}
            {saving
              ? "Saving…"
              : isEdit
              ? "Update Coupon"
              : "Create Coupon"}
          </button>
        </div>
      </form>
    </div>
  );
}
