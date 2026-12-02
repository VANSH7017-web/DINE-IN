"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useCartStore } from "@/lib/cartStore";
import { formatMoney } from "@/lib/utils";
import type { MenuItem } from "@/lib/types";
import { FoodTypeIcon } from "@/components/ui/FoodTypeIcon";
import { VariantSheet } from "./VariantSheet";

export function MenuItemCard({ item, currency }: { item: MenuItem; currency: string }) {
  const hasVariants = (item.menu_item_variants?.length ?? 0) > 0;
  const [sheetOpen, setSheetOpen] = useState(false);

  const line = useCartStore((s) => (hasVariants ? undefined : s.lines.find((l) => l.menu_item_id === item.id)));
  const totalQty = useCartStore((s) => (hasVariants ? s.qtyFor(item.id) : 0));
  const add = useCartStore((s) => s.add);
  const increment = useCartStore((s) => s.increment);
  const decrement = useCartStore((s) => s.decrement);

  const lowestPrice = hasVariants
    ? Math.min(...item.menu_item_variants!.map((v) => v.price))
    : item.price;

  return (
    <div className="flex gap-4 py-1 bg-white">
      <div className="flex-1 min-w-0 flex flex-col justify-center">
        <div className="flex items-start gap-2">
          <FoodTypeIcon type={item.food_type} className="w-4 h-4 mt-0.5 shrink-0" />
          <p className="font-semibold text-[17px] leading-snug">{item.name}</p>
        </div>
        <p className="font-medium text-[15px] mt-1 text-char/80">
          {hasVariants && <span className="text-char/40 text-xs font-normal mr-1">from</span>}
          {formatMoney(lowestPrice, "INR")}
        </p>
        {item.description && (
          <p className="text-[14px] text-char/50 mt-1.5 line-clamp-2 leading-snug">{item.description}</p>
        )}
      </div>

      <div className="relative w-[110px] h-[110px] rounded-2xl shrink-0">
        <div className="w-full h-full rounded-2xl overflow-hidden bg-char/5">
          {item.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image_url} alt={item.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full grid place-items-center text-char/20 text-xs text-center px-2">No photo</div>
          )}
        </div>

        {!line && totalQty === 0 ? (
          <button
            onClick={() => {
              if (hasVariants) setSheetOpen(true);
              else add({
                menu_item_id: item.id,
                variant_id: null,
                variant_name: null,
                name: item.name,
                price: item.price,
                image_url: item.image_url
              });
            }}
            className="absolute -bottom-2 -right-2 w-[42px] h-[42px] bg-white shadow-md rounded-full flex items-center justify-center border border-char/10 text-char hover:scale-105 transition"
          >
            <Plus className="w-5 h-5" />
          </button>
        ) : (
          <div className="absolute -bottom-2 -right-2 bg-white shadow-md rounded-full flex items-center h-[42px] border border-char/10 overflow-hidden">
            {hasVariants ? (
               <button onClick={() => setSheetOpen(true)} className="px-4 text-sm font-bold text-char h-full flex items-center justify-center hover:bg-char/5">
                 {totalQty} added
               </button>
            ) : (
              <>
                <button
                  onClick={() => decrement(item.id)}
                  className="w-[34px] h-full flex items-center justify-center hover:bg-char/5 text-lg"
                >
                  −
                </button>
                <span className="text-sm font-bold w-4 text-center">{line!.quantity}</span>
                <button
                  onClick={() => increment(item.id)}
                  className="w-[34px] h-full flex items-center justify-center hover:bg-char/5 text-lg"
                >
                  +
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {sheetOpen && <VariantSheet item={item} currency="INR" onClose={() => setSheetOpen(false)} />}
    </div>
  );
}
