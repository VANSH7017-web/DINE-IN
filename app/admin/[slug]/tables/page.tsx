"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Search, Download, Trash2 } from "lucide-react";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner, EmptyState } from "@/components/ui/Spinner";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import type { RestaurantTable } from "@/lib/types";

// Pulls a readable message out of any Supabase/Postgres error shape and
// logs the full object so the real cause is never hidden.
function describeError(step: string, err: unknown): string {
  console.error(`[tables:${step}]`, err);
  if (err && typeof err === "object") {
    const e = err as { message?: string; code?: string; details?: string; hint?: string };
    const parts = [e.message, e.code ? `(code: ${e.code})` : null, e.details, e.hint]
      .filter(Boolean)
      .join(" — ");
    if (parts) return `[${step}] ${parts}`;
  }
  return `[${step}] ${err instanceof Error ? err.message : "Unknown error"}`;
}

export default function TablesAdminPage({ params }: { params: { slug: string } }) {
  const { loading: authLoading, restaurant } = useStaffSession(params.slug);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [qrDataUrls, setQrDataUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [newTableNumber, setNewTableNumber] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RestaurantTable | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadTables = useCallback(async () => {
    if (!restaurant) return;
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from("tables")
      .select("*")
      .eq("restaurant_id", restaurant.id)
      .order("table_number");
    if (loadError) {
      console.error(describeError("load", loadError));
      toast.error("Could not load tables. See console for details.");
      setLoading(false);
      return;
    }
    setTables(data ?? []);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    try {
      const entries = await Promise.all(
        (data ?? []).map(async (t) => {
          const url = `${origin}/order/${restaurant.slug}/${t.qr_token}`;
          const dataUrl = await QRCode.toDataURL(url, { margin: 1, width: 220 });
          return [t.id, dataUrl] as const;
        })
      );
      setQrDataUrls(Object.fromEntries(entries));
    } catch (qrErr) {
      console.error("[tables:qr-generate]", qrErr);
      toast.error("Tables loaded, but QR codes failed to generate.");
    }
    setLoading(false);
  }, [restaurant]);

  useEffect(() => {
    loadTables();
  }, [loadTables]);

  async function addTable(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!restaurant) return;
    if (!newTableNumber.trim()) {
      setError("Enter a table number first.");
      return;
    }

    setAdding(true);
    const { error: insertError } = await supabase.from("tables").insert({
      restaurant_id: restaurant.id,
      table_number: newTableNumber.trim()
    });
    setAdding(false);

    if (insertError) {
      const message = describeError("insert", insertError);
      setError(message);
      toast.error(
        insertError.code === "23505"
          ? "That table number already exists."
          : insertError.code === "42501"
          ? "Permission denied — check RLS policies/grants on the tables table."
          : "Could not add table. See console for the exact error."
      );
      return;
    }

    setNewTableNumber("");
    toast.success("Table added.");
    loadTables();
  }

  async function confirmRemoveTable() {
    if (!deleteTarget) return;
    setDeleting(true);
    const { error: deleteError } = await supabase.from("tables").delete().eq("id", deleteTarget.id);
    setDeleting(false);

    if (deleteError) {
      console.error(describeError("delete", deleteError));
      toast.error("Could not remove table. See console for details.");
      return;
    }
    setTables((prev) => prev.filter((t) => t.id !== deleteTarget.id));
    setDeleteTarget(null);
    toast.success(`Table ${deleteTarget.table_number} removed.`);
  }

  function downloadQr(table: RestaurantTable) {
    const dataUrl = qrDataUrls[table.id];
    if (!dataUrl) {
      toast.error("QR code isn't ready yet.");
      return;
    }
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `table-${table.table_number}-qr.png`;
    link.click();
  }

  const visibleTables = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return tables;
    return tables.filter((t) => t.table_number.toLowerCase().includes(query));
  }, [tables, search]);

  if (authLoading || !restaurant) {
    return (
      <div className="min-h-dvh grid place-items-center bg-ink text-paper">
        <Spinner className="w-6 h-6" />
      </div>
    );
  }

  return (
    <main className="min-h-dvh bg-paper pb-24">
      <div className="max-w-5xl mx-auto px-6 py-8">
        <h1 className="font-display font-700 text-2xl mb-6">QR Codes</h1>

        <div className="flex flex-wrap items-center gap-2 mb-2">
          <div className="relative flex-1 min-w-[160px]">
            <Search className="w-4 h-4 text-char/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search table number…"
              className="w-full rounded-full border border-char/15 pl-9 pr-4 py-2.5 text-sm outline-none focus:border-chili bg-white"
            />
          </div>
          <form onSubmit={addTable} className="flex gap-2 shrink-0">
            <input
              value={newTableNumber}
              onChange={(e) => setNewTableNumber(e.target.value)}
              placeholder="Table number"
              className="w-32 rounded-full border border-char/15 px-4 py-2.5 text-sm outline-none focus:border-chili bg-white"
            />
            <button
              disabled={adding}
              className="bg-ink text-paper px-4 py-2.5 rounded-full text-sm font-medium disabled:opacity-50"
            >
              {adding ? "Adding…" : "Add table"}
            </button>
          </form>
        </div>
        {error && (
          <p className="text-chili text-sm mb-6 whitespace-pre-wrap break-words">{error}</p>
        )}

        {loading ? (
          <div className="py-16 flex justify-center">
            <Spinner className="w-6 h-6" />
          </div>
        ) : tables.length === 0 ? (
          <EmptyState title="No tables yet" hint="Add a table to generate its QR code." />
        ) : visibleTables.length === 0 ? (
          <EmptyState title="No tables match your search" hint="Try a different table number." />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 mt-6">
            {visibleTables.map((table) => (
              <div key={table.id} className="bg-white rounded-xl border border-black/5 p-3">
                <div className="flex items-center justify-between mb-2">
                  <p className="font-display font-700 text-sm">Table {table.table_number}</p>
                  <button
                    onClick={() => setDeleteTarget(table)}
                    className="text-chili/70 hover:text-chili p-1 rounded-full hover:bg-chili/5"
                    aria-label={`Remove table ${table.table_number}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                {qrDataUrls[table.id] && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={qrDataUrls[table.id]}
                    alt={`QR code for table ${table.table_number}`}
                    className="w-full rounded-lg border border-black/5 mb-2"
                  />
                )}
                <button
                  onClick={() => downloadQr(table)}
                  className="w-full flex items-center justify-center gap-1.5 bg-paper border border-char/15 py-1.5 rounded-full text-xs font-medium"
                >
                  <Download className="w-3 h-3" /> Download
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={!!deleteTarget}
        title="Remove table?"
        description={`Table ${deleteTarget?.table_number} and its QR code will be removed.`}
        confirmText="Remove table"
        isDanger
        loading={deleting}
        onConfirm={confirmRemoveTable}
        onClose={() => setDeleteTarget(null)}
      />
    </main>
  );
}