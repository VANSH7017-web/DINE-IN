"use client";

import { UtensilsCrossed, ShoppingCart, ReceiptText } from "lucide-react";

type Tab = "menu" | "orders";

export function BottomNav({
  active,
  cartCount,
  onTabChange,
  onOpenCart
}: {
  active: Tab;
  cartCount: number;
  onTabChange: (tab: Tab) => void;
  onOpenCart: () => void;
}) {
  const tabs: { key: Tab; label: string; icon: typeof UtensilsCrossed }[] = [
    { key: "menu", label: "Menu", icon: UtensilsCrossed },
    { key: "orders", label: "Orders", icon: ReceiptText }
  ];

  return (
    <div className="fixed bottom-4 inset-x-0 z-40 px-4 pointer-events-none">
      <nav className="max-w-sm mx-auto bg-white/90 backdrop-blur-md border border-char/15 rounded-full shadow-2xl px-3 py-1.5 flex items-center justify-around pointer-events-auto">
        {tabs.map(({ key, label, icon: Icon }) => {
          const isActive = active === key;
          return (
            <button
              key={key}
              onClick={() => onTabChange(key)}
              className="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition active:scale-95"
            >
              <Icon
                className={`w-5 h-5 transition ${isActive ? "text-chili" : "text-char/40"}`}
                strokeWidth={isActive ? 2.5 : 2}
                fill={isActive ? "currentColor" : "none"}
                fillOpacity={isActive ? 0.15 : 0}
              />
              <span className={`text-[10px] font-semibold tracking-tight transition ${isActive ? "text-chili" : "text-char/40"}`}>
                {label}
              </span>
            </button>
          );
        })}

        <button
          onClick={onOpenCart}
          className="flex-1 flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full transition active:scale-95"
        >
          <span className="relative">
            <ShoppingCart className="w-5 h-5 text-char/40" strokeWidth={2} />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2 bg-chili text-white text-[10px] font-bold rounded-full min-w-[16px] h-4 px-1 grid place-items-center shadow-xs">
                {cartCount}
              </span>
            )}
          </span>
          <span className="text-[10px] font-semibold text-char/40">Cart</span>
        </button>
      </nav>
    </div>
  );
}
