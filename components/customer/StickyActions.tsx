"use client";

export function StickyActions({
  billRequested,
  canRequestBill,
  onCallWaiter,
  onRequestBill,
}: {
  billRequested: boolean;
  canRequestBill: boolean;
  onCallWaiter: () => void;
  onRequestBill: () => void;
}) {
  return (
    <div className="fixed bottom-20 inset-x-0 z-30 px-4 pointer-events-none">
      <div className="max-w-sm mx-auto flex items-center gap-2 pointer-events-auto">
        <button
          onClick={onCallWaiter}
          className="flex-1 text-xs font-semibold border border-char/15 rounded-full py-2.5 px-3 bg-white/60 backdrop-blur-md text-char hover:bg-white/80 active:scale-95 transition shadow-sm"
        >
          🔔 Call waiter
        </button>
        <button
          onClick={onRequestBill}
          disabled={billRequested || !canRequestBill}
          title={!canRequestBill ? "Place an order first" : undefined}
          className="flex-1 text-xs font-semibold border border-char/15 rounded-full py-2.5 px-3 bg-white/60 backdrop-blur-md text-char hover:bg-white/80 disabled:opacity-40 active:scale-95 transition shadow-sm"
        >
          {billRequested ? "Bill requested ✓" : "🧾 Request bill"}
        </button>
      </div>
    </div>
  );
}
