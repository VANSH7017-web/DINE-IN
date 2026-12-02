"use client";

import { create } from "zustand";
import type { CartLine } from "./types";

// A cart line is uniquely identified by item + chosen portion (variant).
const lineKey = (menuItemId: string, variantId: string | null) => `${menuItemId}::${variantId ?? "base"}`;

type CartState = {
  lines: CartLine[];
  add: (item: Omit<CartLine, "quantity">) => void;
  increment: (menuItemId: string, variantId?: string | null) => void;
  decrement: (menuItemId: string, variantId?: string | null) => void;
  remove: (menuItemId: string, variantId?: string | null) => void;
  clear: () => void;
  total: () => number;
  count: () => number;
  qtyFor: (menuItemId: string, variantId?: string | null) => number;
};

export const useCartStore = create<CartState>((set, get) => ({
  lines: [],
  add: (item) =>
    set((state) => {
      const key = lineKey(item.menu_item_id, item.variant_id ?? null);
      const existing = state.lines.find((l) => lineKey(l.menu_item_id, l.variant_id) === key);
      if (existing) {
        return {
          lines: state.lines.map((l) =>
            lineKey(l.menu_item_id, l.variant_id) === key ? { ...l, quantity: l.quantity + 1 } : l
          )
        };
      }
      return { lines: [...state.lines, { ...item, variant_id: item.variant_id ?? null, quantity: 1 }] };
    }),
  increment: (menuItemId, variantId = null) =>
    set((state) => {
      const key = lineKey(menuItemId, variantId);
      return {
        lines: state.lines.map((l) =>
          lineKey(l.menu_item_id, l.variant_id) === key ? { ...l, quantity: l.quantity + 1 } : l
        )
      };
    }),
  decrement: (menuItemId, variantId = null) =>
    set((state) => {
      const key = lineKey(menuItemId, variantId);
      return {
        lines: state.lines
          .map((l) => (lineKey(l.menu_item_id, l.variant_id) === key ? { ...l, quantity: l.quantity - 1 } : l))
          .filter((l) => l.quantity > 0)
      };
    }),
  remove: (menuItemId, variantId = null) =>
    set((state) => ({
      lines: state.lines.filter((l) => lineKey(l.menu_item_id, l.variant_id) !== lineKey(menuItemId, variantId))
    })),
  clear: () => set({ lines: [] }),
  total: () => get().lines.reduce((sum, l) => sum + l.price * l.quantity, 0),
  count: () => get().lines.reduce((sum, l) => sum + l.quantity, 0),
  qtyFor: (menuItemId, variantId = null) => {
    const key = lineKey(menuItemId, variantId);
    return get().lines.filter((l) => lineKey(l.menu_item_id, l.variant_id) === key).reduce((sum, l) => sum + l.quantity, 0);
  }
}));
