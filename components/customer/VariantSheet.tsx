"use client";

import { useCartStore } from "@/lib/cartStore";
import { formatMoney } from "@/lib/utils";
import type { MenuItem } from "@/lib/types";

// Shown when the tapped item has portion options (e.g. Full / Half plate).
// Lets the customer pick a quantity per portion, same interaction as the cart.
export function VariantSheet({
  item,
  currency,
  onClose
}: {
  item: MenuItem;
  currency: string;
  onClose: () => void;
}) {
  const variants = item.menu_item_variants ?? [];
  const add = useCartStore((s) => s.add);
  const increment = useCartStore((s) => s.increment);
  const decrement = useCartStore((s) => s.decrement);
  const qtyFor = useCartStore((s) => s.qtyFor);

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center">
      <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-6 max-h-[85dvh] flex flex-col animate-slideUp">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display font-700 text-xl">{item.name}</h2>
          <button onClick={onClose} className="text-char/40 hover:text-char text-2xl leading-none">
            &times;
          </button>
        </div>
        {item.description && <p className="text-sm text-char/50 mb-4">{item.description}</p>}

        <div className="overflow-y-auto flex-1 -mx-2 px-2">
          {variants.map((v) => {
            const qty = qtyFor(item.id, v.id);
            return (
              <div key={v.id} className="flex items-center gap-3 py-3 border-b border-char/8 last:border-0">
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{v.name}</p>
                  <p className="text-sm text-char/50">{formatMoney(v.price, currency)}</p>
                </div>
                {qty === 0 ? (
                  <button
                    onClick={() =>
                      add({
                        menu_item_id: item.id,
                        variant_id: v.id,
                        variant_name: v.name,
                        name: item.name,
                        price: v.price,
                        image_url: item.image_url
                      })
                    }
                    className="text-sm font-semibold border border-chili text-chili px-4 py-1.5 rounded-full hover:bg-chili hover:text-white transition"
                  >
                    Add
                  </button>
                ) : (
                  <div className="flex items-center gap-3 bg-chili text-white rounded-full px-1 py-1">
                    <button
                      onClick={() => decrement(item.id, v.id)}
                      className="w-7 h-7 grid place-items-center text-lg"
                      aria-label={`Remove one ${v.name}`}
                    >
                      −
                    </button>
                    <span className="text-sm font-semibold w-4 text-center">{qty}</span>
                    <button
                      onClick={() => increment(item.id, v.id)}
                      className="w-7 h-7 grid place-items-center text-lg"
                      aria-label={`Add one more ${v.name}`}
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button
          onClick={onClose}
          className="w-full mt-4 bg-ink text-paper font-semibold py-3.5 rounded-full"
        >
          Done
        </button>
      </div>
    </div>
  );
}
