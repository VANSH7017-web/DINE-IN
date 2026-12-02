"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";
import { useCartStore } from "@/lib/cartStore";
import { Search, X, List } from "lucide-react";
import { getLocalSession, saveLocalSession, clearLocalSession, saveLocalVerified, isLocalVerified, clearLocalVerified } from "@/lib/utils";
import { Spinner, EmptyState } from "@/components/ui/Spinner";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { MenuBrowser } from "@/components/customer/MenuBrowser";
import { CategoryDropdown } from "@/components/customer/CategoryDropdown";
import { CartSheet } from "@/components/customer/CartSheet";
import { OtpModal } from "@/components/customer/OtpModal";
import { StickyActions } from "@/components/customer/StickyActions";
import { OrderStatusList } from "@/components/customer/OrderStatusList";
import { BottomNav } from "@/components/customer/BottomNav";
import type { Restaurant, RestaurantTable, MenuCategory, MenuItem } from "@/lib/types";

type LoadState = "loading" | "ready" | "invalid" | "expired";

export default function OrderPage({ params }: { params: { slug: string; token: string } }) {
  const [state, setState] = useState<LoadState>("loading");
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [table, setTable] = useState<RestaurantTable | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [billRequested, setBillRequested] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("");
  const [activeTab, setActiveTab] = useState<"menu" | "orders">("menu");
  const [showHeader, setShowHeader] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [categoriesMenuOpen, setCategoriesMenuOpen] = useState(false);
  const categoryTabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = setTimeout(() => {
      setSearchQuery(searchInput);
    }, 250);
    return () => clearTimeout(handler);
  }, [searchInput]);

  // Confirmation modal state: 'waiter' | 'bill' | null
  const [confirmModal, setConfirmModal] = useState<"waiter" | "bill" | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // True once someone in this session has completed OTP (ordering is then open for everyone)
  const [sessionVerified, setSessionVerified] = useState(false);
  const [hasOrders, setHasOrders] = useState(false);
  const [previousOrderTotal, setPreviousOrderTotal] = useState(0);

  const [cartOpen, setCartOpen] = useState(false);
  // OTP is shown when the user tries to place an order and the session isn't verified yet
  const [otpOpen, setOtpOpen] = useState(false);
  const [placing, setPlacing] = useState(false);

  const cartLines = useCartStore((s) => s.lines);
  const clearCart = useCartStore((s) => s.clear);

  // Keep a ref to tableId so the realtime handler can access it without stale closure
  const tableIdRef = useRef<string | null>(null);
  const isScrollingRef = useRef(false);

  // ---------- Boot: resolve restaurant + table + session ----------
  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        const { data: restaurantData, error: rErr } = await supabase
          .from("restaurants")
          .select("*")
          .eq("slug", params.slug)
          .eq("is_active", true)
          .single();
        if (rErr || !restaurantData) throw new Error("not found");

        const { data: tableData, error: tErr } = await supabase
          .from("tables")
          .select("*")
          .eq("qr_token", params.token)
          .eq("restaurant_id", restaurantData.id)
          .eq("is_active", true)
          .single();
        if (tErr || !tableData) throw new Error("not found");

        const [{ data: cats }, { data: menuItems }] = await Promise.all([
          supabase
            .from("menu_categories")
            .select("*")
            .eq("restaurant_id", restaurantData.id)
            .order("sort_order"),
          supabase
            .from("menu_items")
            .select("*, menu_item_variants(*)")
            .eq("restaurant_id", restaurantData.id)
            .eq("is_available", true)
            .order("sort_order")
            .order("sort_order", { foreignTable: "menu_item_variants" }),
        ]);

        if (cancelled) return;
        tableIdRef.current = tableData.id;
        setRestaurant(restaurantData);
        setTable(tableData);
        setCategories(cats ?? []);
        setItems(menuItems ?? []);

        await resolveSession(restaurantData, tableData);
        setState("ready");
      } catch {
        if (!cancelled) setState("invalid");
      }
    }

    boot();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.slug, params.token]);

  // ---------- Scroll detection ----------
  useEffect(() => {
    let lastScrollY = window.scrollY;
    let ticking = false;

    const onScroll = () => {
      if (isScrollingRef.current) return;

      if (!ticking) {
        window.requestAnimationFrame(() => {
          if (isScrollingRef.current) {
            ticking = false;
            return;
          }
          const currentScrollY = window.scrollY;
          
          if (currentScrollY < 60) {
            setShowHeader(true);
          } else if (currentScrollY > lastScrollY + 3) {
            setShowHeader(false);
          } else if (currentScrollY < lastScrollY - 3) {
            setShowHeader(true);
          }
          
          lastScrollY = currentScrollY;
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // ---------- Scroll-spy: track which category is visible ----------
  useEffect(() => {
    if (!categories.length || !items.length) return;

    const visibleCats = categories.filter((c) => items.some((i) => i.category_id === c.id));
    if (!visibleCats.length) return;

    const handleScrollSpy = () => {
      if (isScrollingRef.current) return;

      const offset = 140;
      let currentId = visibleCats[0].id;

      for (const cat of visibleCats) {
        const el = document.getElementById(`category-${cat.id}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= offset) {
            currentId = cat.id;
          }
        }
      }

      setActiveCategory((prev) => {
        if (prev !== currentId) {
          // Auto-scroll the active tab into view
          const tabEl = document.getElementById(`cat-tab-${currentId}`);
          if (tabEl && categoryTabsRef.current) {
            tabEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
          }
          return currentId;
        }
        return prev;
      });
    };

    window.addEventListener("scroll", handleScrollSpy, { passive: true });
    return () => window.removeEventListener("scroll", handleScrollSpy);
  }, [categories, items]);

  // ---------- Real-time: watch session status changes ----------
  useEffect(() => {
    if (!sessionId) return;

    // Fetch current session state (handles joining a session mid-flow or refreshing)
    supabase
      .from("dining_sessions")
      .select("customer_id, status")
      .eq("id", sessionId)
      .single()
      .then(({ data }) => {
        if (!data) return;
        setSessionVerified(!!data.customer_id || isLocalVerified(sessionId));
        if (data.status === "bill_requested") setBillRequested(true);
        if (data.status === "closed") {
          if (tableIdRef.current) clearLocalSession(tableIdRef.current);
          clearLocalVerified(sessionId);
          clearCart();
          setState("expired");
        }
      });

    const channel = supabase
      .channel(`session:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "dining_sessions",
          filter: `id=eq.${sessionId}`,
        },
        (payload) => {
          const updated = payload.new as { status: string; customer_id: string | null };

          // Someone in the group verified — unlock ordering for everyone
          if (updated.customer_id) setSessionVerified(true);

          if (updated.status === "bill_requested") {
            setBillRequested(true);
            toast("Bill requested — staff is on the way 🧾", { duration: 5000 });
          }

          if (updated.status === "closed") {
            if (tableIdRef.current) clearLocalSession(tableIdRef.current);
            clearLocalVerified(sessionId);
            clearCart();
            setState("expired");
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // ---------- Watch order count and total ----------
  useEffect(() => {
    if (!sessionId) return;
    supabase
      .from("orders")
      .select("id, total")
      .eq("session_id", sessionId)
      .then(({ data }) => {
        if (data) {
          setHasOrders(data.length > 0);
          setPreviousOrderTotal(data.reduce((sum, o) => sum + Number(o.total), 0));
        }
      });
  }, [sessionId, cartOpen]); // refresh when cart opens

  // ---------- Resolve or create a dining session ----------
  async function resolveSession(restaurantData: Restaurant, tableData: RestaurantTable) {
    // 1. This device may already have a stored session id for this table
    const storedId = getLocalSession(tableData.id);
    if (storedId) {
      const { data: stored } = await supabase
        .from("dining_sessions")
        .select("id, status, customer_id")
        .eq("id", storedId)
        .maybeSingle();

      if (stored && stored.status === "open") {
        setSessionId(stored.id);
        setSessionVerified(!!stored.customer_id || isLocalVerified(stored.id));
        return;
      }
      // Stale / closed — remove it
      clearLocalSession(tableData.id);
      clearLocalVerified(storedId);
    }

    // 2. Look for any open session on this table (another device may have started it)
    const { data: openSession } = await supabase
      .from("dining_sessions")
      .select("id, customer_id")
      .eq("table_id", tableData.id)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (openSession) {
      setSessionId(openSession.id);
      setSessionVerified(!!openSession.customer_id || isLocalVerified(openSession.id));
      saveLocalSession(tableData.id, openSession.id);
      return;
    }

    // 3. No open session exists — create one
    const { data: created, error } = await supabase
      .from("dining_sessions")
      .insert({ restaurant_id: restaurantData.id, table_id: tableData.id })
      .select()
      .single();

    if (error || !created) {
      toast.error("Could not start your visit. Please rescan the QR code.");
      return;
    }

    setSessionId(created.id);
    setSessionVerified(isLocalVerified(created.id));
    saveLocalSession(tableData.id, created.id);
  }

  // Store pending discount for use after OTP
  const pendingDiscountRef = useRef<{ discount: number; couponCode: string | null }>({ discount: 0, couponCode: null });

  // ---------- Checkout: require OTP if session not yet verified ----------
  async function handleCheckoutClick(discount: number = 0, couponCode: string | null = null) {
    if (!sessionId) return;
    pendingDiscountRef.current = { discount, couponCode };

    if (sessionVerified || isLocalVerified(sessionId)) {
      // Already verified (this device or another in the same session)
      setSessionVerified(true);
      await placeOrder(discount, couponCode);
    } else {
      // Nobody has verified yet — show OTP modal before placing the order
      setOtpOpen(true);
    }
  }

  // Called after OTP verification succeeds
  async function handleVerified(phone: string) {
    setOtpOpen(false);

    // OTP succeeded — mark session as verified right away so the user
    // can order immediately and won't be prompted again on refresh
    if (sessionId) {
      saveLocalVerified(sessionId);
    }
    setSessionVerified(true);

    // Best-effort: save the customer profile and link it to the session
    // so staff know who to charge. Failure here does NOT block ordering.
    try {
      const { data: existing } = await supabase
        .from("customers")
        .select("id")
        .eq("phone", phone)
        .maybeSingle();

      let customerId = existing?.id;
      if (!customerId) {
        const { data: newCustomer } = await supabase
          .from("customers")
          .insert({ phone })
          .select("id")
          .single();
        customerId = newCustomer?.id;
      }

      if (sessionId && customerId) {
        await supabase
          .from("dining_sessions")
          .update({ customer_id: customerId })
          .eq("id", sessionId);
      }
    } catch {
      // Profile link failed silently — ordering still works
    }

    // Always place the order after a successful OTP
    await placeOrder(pendingDiscountRef.current.discount, pendingDiscountRef.current.couponCode);
  }

  async function placeOrder(discount: number = 0, couponCode: string | null = null) {
    if (!restaurant || !table || !sessionId || cartLines.length === 0) return;
    setPlacing(true);
    try {
      const subtotal = cartLines.reduce((sum, l) => sum + l.price * l.quantity, 0);
      const total = subtotal;

      const { data: order, error: orderError } = await supabase
        .from("orders")
        .insert({
          restaurant_id: restaurant.id,
          table_id: table.id,
          session_id: sessionId,
          status: "new",
          total,
        })
        .select()
        .single();
      if (orderError || !order) throw orderError ?? new Error("Order failed");

      await supabase
        .from("dining_sessions")
        .update({
          discount_amount: discount,
          coupon_code: couponCode,
        })
        .eq("id", sessionId);

      const { error: itemsError } = await supabase.from("order_items").insert(
        cartLines.map((l) => ({
          order_id: order.id,
          menu_item_id: l.menu_item_id,
          item_name: l.name,
          variant_id: l.variant_id,
          variant_name: l.variant_name,
          unit_price: l.price,
          quantity: l.quantity,
        }))
      );
      if (itemsError) throw itemsError;

      clearCart();
      setCartOpen(false);
      toast.success("Order sent to the kitchen! 🍽️");
      setHasOrders(true);
    } catch {
      toast.error("Your order didn't go through. Please try again.");
    } finally {
      setPlacing(false);
    }
  }

  function handleCallWaiterClick() {
    if (!restaurant || !table) return;
    setConfirmModal("waiter");
  }

  async function executeCallWaiter() {
    if (!restaurant || !table) return;
    setConfirmLoading(true);
    try {
      const { error } = await supabase.from("waiter_calls").insert({
        restaurant_id: restaurant.id,
        table_id: table.id,
        session_id: sessionId,
      });
      if (error) {
        toast.error("Could not reach staff. Please try again.");
        return;
      }
      toast.success("A waiter has been notified. 🔔");
    } finally {
      setConfirmLoading(false);
      setConfirmModal(null);
    }
  }

  function handleRequestBillClick() {
    if (!sessionId || !table) return;
    if (!hasOrders) {
      toast.error("Place an order before requesting the bill.");
      return;
    }
    setConfirmModal("bill");
  }

  async function executeRequestBill() {
    if (!sessionId || !table) return;
    setConfirmLoading(true);
    try {
      const { error } = await supabase
        .from("dining_sessions")
        .update({ status: "bill_requested" })
        .eq("id", sessionId);

      if (error) {
        toast.error("Could not request the bill. Please try again.");
        return;
      }

      clearLocalSession(table.id);
      if (sessionId) clearLocalVerified(sessionId);
      setBillRequested(true);
      toast.success("Bill requested. Staff is on the way. 🧾");
    } finally {
      setConfirmLoading(false);
      setConfirmModal(null);
    }
  }

  // ---------- Render states ----------
  if (state === "loading") {
    return (
      <div className="min-h-dvh grid place-items-center bg-paper text-char">
        <Spinner className="w-6 h-6" />
      </div>
    );
  }

  if (state === "invalid" || !restaurant || !table) {
    return (
      <div className="min-h-dvh grid place-items-center bg-white px-6">
        <EmptyState
          title="This QR code isn't recognized"
          hint="Please ask a staff member to check the table's QR code, or rescan it."
        />
      </div>
    );
  }

  if (state === "expired") {
    return (
      <div className="min-h-dvh grid place-items-center bg-white px-6">
        <EmptyState
          title="Your session has ended"
          hint="The table has been closed or the bill was settled. Rescan the QR code to start a new visit."
        />
      </div>
    );
  }

  return (
    <main className="min-h-dvh bg-white pb-36">
      {activeTab === "menu" && (
        <div className={`fixed top-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md transition-transform duration-300 ease-in-out ${
          !showHeader && !searchOpen ? "-translate-y-full" : "translate-y-0"
        }`}>
          <header className="text-char px-6 h-[72px] flex items-center justify-between">
            <h1 className="font-display font-700 text-xl">{restaurant.name}</h1>
            <button
              onClick={() => {
                setSearchOpen(!searchOpen);
                if (searchOpen) {
                  setSearchInput("");
                  setSearchQuery("");
                }
              }}
              className={`w-10 h-10 flex items-center justify-center rounded-full transition -mr-2 ${
                searchOpen ? "bg-char/10 text-char" : "hover:bg-char/5 text-char"
              }`}
            >
              <Search className="w-5 h-5" />
            </button>
          </header>
        </div>
      )}

      <div 
        className={`fixed top-[72px] left-0 right-0 z-30 bg-white border-b border-char/10 overflow-hidden transition-all duration-300 ease-in-out ${
          searchOpen && activeTab === "menu" ? "max-h-20 opacity-100 py-3" : "max-h-0 opacity-0 py-0 border-transparent"
        }`}
      >
        <div className="px-4">
          <div className="relative max-w-lg mx-auto">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-char/40 pointer-events-none" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search menu…"
              className="w-full bg-char/5 border border-transparent rounded-full pl-9 pr-9 py-2 text-[15px] outline-none focus:border-char/20 transition"
              autoFocus={searchOpen}
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput("");
                  setSearchQuery("");
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-char/10 hover:bg-char/20 text-char/60 hover:text-char flex items-center justify-center transition"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {activeTab === "menu" && !searchOpen && (
        <div className={`fixed left-0 right-0 z-20 bg-white border-b border-char/10 shadow-xs transition-all duration-300 ease-in-out ${
          !showHeader ? "top-0" : "top-[72px]"
        }`}>
          <div className="max-w-lg mx-auto flex items-center">
            <div ref={categoryTabsRef} className="flex-1 overflow-x-auto flex items-center [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
              {categories.filter((c) => items.some((i) => i.category_id === c.id)).map(category => (
                <button
                  id={`cat-tab-${category.id}`}
                  key={category.id}
                  onClick={() => {
                    setActiveCategory(category.id);
                    isScrollingRef.current = true;
                    setShowHeader(true);
                    const el = document.getElementById(`category-${category.id}`);
                    if (el) {
                      requestAnimationFrame(() => {
                        const y = el.getBoundingClientRect().top + window.scrollY - 120;
                        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
                        setTimeout(() => { isScrollingRef.current = false; }, 800);
                      });
                    }
                  }}
                  className={`shrink-0 h-12 px-5 text-[15px] font-medium transition relative ${
                    activeCategory === category.id ? "text-char" : "text-char/50 hover:text-char"
                  }`}
                >
                  {category.name}
                  {activeCategory === category.id && (
                    <div className="absolute bottom-0 left-2 right-2 h-0.5 bg-char rounded-full" />
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === "menu" && (
        <div className={`w-full transition-all duration-300 ease-in-out ${searchOpen ? 'h-[136px]' : 'h-[120px]'}`} />
      )}
      
      <div className={`max-w-lg mx-auto px-6 ${activeTab === "orders" ? "pt-6" : "pt-2"}`}>
        {activeTab === "orders" ? (
          sessionId ? (
            <OrderStatusList sessionId={sessionId} currency={restaurant.currency} />
          ) : (
            <div className="py-20 text-center flex flex-col items-center justify-center gap-3">
              <Spinner className="w-6 h-6 text-char/40" />
              <p className="text-xs text-char/40 font-medium">Checking your orders…</p>
            </div>
          )
        ) : items.length === 0 ? (
          <EmptyState title="Menu coming soon" hint="This restaurant hasn't published its menu yet." />
        ) : (
          <MenuBrowser
            categories={categories}
            items={items}
            currency={restaurant.currency}
            searchQuery={searchQuery}
            activeCategory={activeCategory}
          />
        )}
      </div>

      <StickyActions
        billRequested={billRequested}
        canRequestBill={hasOrders}
        onCallWaiter={handleCallWaiterClick}
        onRequestBill={handleRequestBillClick}
      />

      {cartOpen && (
        <CartSheet
          currency={restaurant.currency}
          restaurantId={restaurant.id}
          menuItems={items}
          placing={placing}
          onClose={() => setCartOpen(false)}
          onCheckout={handleCheckoutClick}
          previousOrderTotal={previousOrderTotal}
        />
      )}

      {otpOpen && (
        <OtpModal onClose={() => setOtpOpen(false)} onVerified={handleVerified} />
      )}

      <ConfirmModal
        isOpen={confirmModal === "waiter"}
        title="Call a waiter?"
        description="Are you sure you want to call a waiter to your table?"
        confirmText="Yes, Call Waiter"
        loading={confirmLoading}
        onConfirm={executeCallWaiter}
        onClose={() => setConfirmModal(null)}
      />

      <ConfirmModal
        isOpen={confirmModal === "bill"}
        title="Request the bill?"
        description="Are you sure you want to request the bill? You won't be able to place any more orders after this."
        confirmText="Yes, Request Bill"
        isDanger={true}
        loading={confirmLoading}
        onConfirm={executeRequestBill}
        onClose={() => setConfirmModal(null)}
      />

      <BottomNav
        active={activeTab}
        cartCount={cartLines.reduce((n, l) => n + l.quantity, 0)}
        onTabChange={setActiveTab}
        onOpenCart={() => setCartOpen(true)}
      />
    </main>
  );
}
