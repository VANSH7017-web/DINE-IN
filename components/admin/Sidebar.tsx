"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import {
  LayoutDashboard,
  Grid3x3,
  ChefHat,
  UtensilsCrossed,
  QrCode,
  Ticket,
  LogOut,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  Calculator,
  FileText,
  BarChart3,
  Wallet,
  Settings
} from "lucide-react";

const LINKS = (slug: string) => [
  { href: `/admin/${slug}`, label: "Dashboard", icon: LayoutDashboard },
  { href: `/admin/${slug}/pos`, label: "POS", icon: Calculator },
  { href: `/admin/${slug}/manage-tables`, label: "Table Dashboard", icon: Grid3x3 },
  { href: `/kitchen/${slug}`, label: "Kitchen", icon: ChefHat },
  { href: `/admin/${slug}/menu`, label: "Menu", icon: UtensilsCrossed },
  { href: `/admin/${slug}/bills`, label: "Bills", icon: FileText },
  { href: `/admin/${slug}/cash`, label: "Cash Register", icon: Wallet },
  { href: `/admin/${slug}/reports`, label: "Reports", icon: BarChart3 },
  { href: `/admin/${slug}/coupons`, label: "Coupons", icon: Ticket },
  { href: `/admin/${slug}/tables`, label: "QR Codes", icon: QrCode },
  { href: `/admin/${slug}/settings`, label: "Settings", icon: Settings }
];

export function Sidebar({ slug }: { slug: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const links = LINKS(slug);

  async function handleLogout() {
    setLoggingOut(true);
    await supabase.auth.signOut();
    window.location.href = "/admin/login";
  }

  return (
    <>
      {/* Mobile top bar */}
      <div className="md:hidden flex items-center justify-between bg-ink text-paper px-4 py-3 sticky top-0 z-40">
        <span className="font-display font-700 text-sm">Admin</span>
        <button onClick={() => setOpen(true)} aria-label="Open menu">
          <Menu className="w-5 h-5" />
        </button>
      </div>

      {/* Mobile drawer */}
      {open && (
        <div className="md:hidden fixed inset-0 z-50 bg-black/50" onClick={() => setOpen(false)}>
          <nav
            className="w-64 h-full bg-ink text-paper p-4 flex flex-col gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button onClick={() => setOpen(false)} className="self-end mb-4" aria-label="Close menu">
              <X className="w-5 h-5" />
            </button>
            {links.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm transition ${
                  pathname === href
                    ? "bg-saffron text-ink font-semibold"
                    : "text-paper/80 hover:text-paper hover:bg-paper/10"
                }`}>
                <Icon className="w-4 h-4" /> {label}
              </Link>
            ))}
            <button
              onClick={() => setConfirmLogout(true)}
              className="mt-auto flex items-center gap-2 px-3 py-2 rounded-xl text-sm text-paper/60 hover:text-paper hover:bg-paper/10 transition"
            >
              <LogOut className="w-4 h-4" /> Log out
            </button>
          </nav>
        </div>
      )}

      {/* Desktop sidebar */}
      <nav
        className={`hidden md:flex flex-col shrink-0 h-dvh sticky top-0 bg-ink text-paper p-4 gap-1 transition-all duration-200 ${
          collapsed ? "w-[72px]" : "w-56"
        }`}
      >
        <div className="flex items-center justify-between mb-2">
          {!collapsed && <p className="font-display font-700 text-lg px-3 py-2">Admin</p>}
          <button
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="p-2 rounded-xl text-paper/60 hover:text-paper hover:bg-paper/10 transition"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>
        {links.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            title={collapsed ? label : undefined}
            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm transition ${
              collapsed ? "justify-center" : ""
            } ${
              pathname === href
                ? "bg-saffron text-ink font-semibold"
                : "text-paper/80 hover:text-paper hover:bg-paper/10"
            }`}>
            <Icon className="w-4 h-4 shrink-0" /> {!collapsed && label}
          </Link>
        ))}
        <button
          onClick={() => setConfirmLogout(true)}
          title={collapsed ? "Log out" : undefined}
          className={`mt-auto flex items-center gap-2 px-3 py-2 rounded-xl text-sm text-paper/60 hover:text-paper hover:bg-paper/10 transition ${
            collapsed ? "justify-center" : ""
          }`}
        >
          <LogOut className="w-4 h-4 shrink-0" /> {!collapsed && "Log out"}
        </button>
      </nav>

      <ConfirmModal
        isOpen={confirmLogout}
        title="Log out?"
        description="You'll need to sign in again to access the admin dashboard."
        confirmText="Log out"
        isDanger
        loading={loggingOut}
        onConfirm={handleLogout}
        onClose={() => setConfirmLogout(false)}
      />
    </>
  );
}
