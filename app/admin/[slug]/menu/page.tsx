"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Search, Plus, Pencil, Trash2, Check, X, UtensilsCrossed } from "lucide-react";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner, EmptyState } from "@/components/ui/Spinner";
import { MenuItemForm } from "@/components/admin/MenuItemForm";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { formatMoney } from "@/lib/utils";
import type { MenuCategory, MenuItem } from "@/lib/types";

// Pulls a readable message out of any Supabase/Postgres error shape and
// logs the full object so the real cause is never hidden.
function describeError(step: string, err: unknown): string {
  console.error(`[menu:${step}]`, err);
  if (err && typeof err === "object") {
    const e = err as { message?: string; code?: string; details?: string; hint?: string };
    const parts = [e.message, e.code ? `(code: ${e.code})` : null, e.details, e.hint]
      .filter(Boolean)
      .join(" — ");
    if (parts) return `[${step}] ${parts}`;
  }
  return `[${step}] ${err instanceof Error ? err.message : "Unknown error"}`;
}

const UNCATEGORIZED: MenuCategory = {
  id: "uncategorized",
  restaurant_id: "",
  name: "Uncategorized",
  sort_order: 999
};

export default function MenuAdminPage({ params }: { params: { slug: string } }) {
  const { loading: authLoading, restaurant } = useStaffSession(params.slug);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<string>("all");

  // Add category
  const [addCategoryOpen, setAddCategoryOpen] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  // Rename category (inline, no browser prompt)
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [savingCategory, setSavingCategory] = useState(false);

  // Delete category / item (custom modal, no browser confirm)
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<MenuCategory | null>(null);
  const [deleteItemTarget, setDeleteItemTarget] = useState<MenuItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);

  const loadData = useCallback(async () => {
    if (!restaurant) return;
    setLoading(true);
    const [{ data: cats, error: catError }, { data: menuItems, error: itemError }] = await Promise.all([
      supabase
        .from("menu_categories")
        .select("*")
        .eq("restaurant_id", restaurant.id)
        .order("sort_order"),
      supabase
        .from("menu_items")
        .select("*, menu_item_variants(*)")
        .eq("restaurant_id", restaurant.id)
        .order("sort_order")
        .order("sort_order", { foreignTable: "menu_item_variants" })
    ]);
    if (catError || itemError) {
      if (catError) console.error(describeError("load categories", catError));
      if (itemError) console.error(describeError("load items", itemError));
      toast.error("Could not load your menu. See console for the exact error.");
    } else {
      setCategories(cats ?? []);
      setItems(menuItems ?? []);
    }
    setLoading(false);
  }, [restaurant]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    setCategoryError(null);

    if (!restaurant) return;
    if (!newCategory.trim()) {
      setCategoryError("Enter a category name first.");
      return;
    }

    setAddingCategory(true);
    const { error: insertError } = await supabase.from("menu_categories").insert({
      restaurant_id: restaurant.id,
      name: newCategory.trim(),
      sort_order: categories.length
    });
    setAddingCategory(false);

    if (insertError) {
      const message = describeError("insert category", insertError);
      setCategoryError(message);
      toast.error(
        insertError.code === "42501"
          ? "Permission denied — check RLS policies/grants on menu_categories."
          : "Could not add category. See console for the exact error."
      );
      return;
    }

    setNewCategory("");
    setAddCategoryOpen(false);
    toast.success("Category added.");
    loadData();
  }

  function startEditCategory(cat: MenuCategory) {
    setEditingCategoryId(cat.id);
    setEditingCategoryName(cat.name);
  }

  async function saveEditCategory() {
    const name = editingCategoryName.trim();
    if (!editingCategoryId || !name) {
      setEditingCategoryId(null);
      return;
    }
    setSavingCategory(true);
    const { error } = await supabase
      .from("menu_categories")
      .update({ name })
      .eq("id", editingCategoryId);
    setSavingCategory(false);

    if (error) {
      console.error(describeError("edit category", error));
      toast.error("Could not rename category. See console for details.");
      return;
    }
    setCategories((prev) =>
      prev.map((c) => (c.id === editingCategoryId ? { ...c, name } : c))
    );
    setEditingCategoryId(null);
    toast.success("Category renamed.");
  }

  async function confirmDeleteCategory() {
    if (!deleteCategoryTarget) return;
    setDeleting(true);
    const { error } = await supabase
      .from("menu_categories")
      .delete()
      .eq("id", deleteCategoryTarget.id);
    setDeleting(false);

    if (error) {
      console.error(describeError("delete category", error));
      toast.error("Could not delete category. See console for details.");
      return;
    }
    setCategories((prev) => prev.filter((c) => c.id !== deleteCategoryTarget.id));
    setItems((prev) =>
      prev.map((i) => (i.category_id === deleteCategoryTarget.id ? { ...i, category_id: null } : i))
    );
    if (activeTab === deleteCategoryTarget.id) setActiveTab("all");
    toast.success("Category deleted.");
    setDeleteCategoryTarget(null);
  }

  async function toggleAvailability(item: MenuItem) {
    const { error: updateError } = await supabase
      .from("menu_items")
      .update({ is_available: !item.is_available })
      .eq("id", item.id);
    if (updateError) {
      console.error(describeError("toggle availability", updateError));
      toast.error("Could not update availability. See console for details.");
      return;
    }
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, is_available: !i.is_available } : i))
    );
  }

  async function confirmDeleteItem() {
    if (!deleteItemTarget) return;
    setDeleting(true);
    const { error: deleteError } = await supabase
      .from("menu_items")
      .delete()
      .eq("id", deleteItemTarget.id);
    setDeleting(false);

    if (deleteError) {
      console.error(describeError("delete item", deleteError));
      toast.error("Could not remove item. See console for details.");
      return;
    }
    toast.success("Item removed.");
    setItems((prev) => prev.filter((i) => i.id !== deleteItemTarget.id));
    setDeleteItemTarget(null);
  }

  const allCats = useMemo(() => categories.concat([UNCATEGORIZED]), [categories]);

  const query = search.trim().toLowerCase();

  // Item counts per category, for the tab bar and empty-category hints.
  const countFor = useCallback(
    (catId: string) =>
      items.filter((i) => (catId === "uncategorized" ? !i.category_id : i.category_id === catId)).length,
    [items]
  );

  const tabs = allCats.filter((c) => c.id !== "uncategorized" || countFor(c.id) > 0);
  const activeCategories = activeTab === "all" ? tabs : tabs.filter((c) => c.id === activeTab);

  const allSections = activeCategories.map((cat) => {
    const allCatItems = items.filter((i) =>
      cat.id === "uncategorized" ? !i.category_id : i.category_id === cat.id
    );
    const catItems = query ? allCatItems.filter((i) => i.name.toLowerCase().includes(query)) : allCatItems;
    return { cat, catItems, hasAnyItems: allCatItems.length > 0 };
  });

  // When browsing "All" with a search active, hide categories with zero matches
  // rather than listing every category with an empty state. A single selected
  // category always stays visible so it can still be edited/deleted.
  const sections =
    activeTab === "all" && query ? allSections.filter((s) => s.catItems.length > 0) : allSections;

  const noResults = query && sections.length === 0;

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
        <div className="flex items-center justify-between mb-1">
          <h1 className="font-display font-700 text-2xl">Menu</h1>
        </div>
        <p className="text-char/50 text-sm mb-6">Manage categories, items, prices and availability.</p>

        {/* Toolbar: search + add category + add item */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-char/40 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search items…"
              className="w-full rounded-full border border-char/15 pl-9 pr-4 py-2.5 text-sm outline-none focus:border-chili bg-white"
            />
          </div>
          <button
            onClick={() => setAddCategoryOpen((v) => !v)}
            className="flex items-center gap-1.5 bg-white border border-char/15 px-4 py-2.5 rounded-full text-sm font-medium shrink-0"
          >
            <Plus className="w-4 h-4" /> Category
          </button>
          <button
            onClick={() => {
              setEditingItem(null);
              setFormOpen(true);
            }}
            className="flex items-center gap-1.5 bg-ink text-paper px-4 py-2.5 rounded-full text-sm font-semibold shrink-0"
          >
            <Plus className="w-4 h-4" /> Add item
          </button>
        </div>

        {addCategoryOpen && (
          <form onSubmit={addCategory} className="flex gap-2 mb-4 bg-white border border-char/10 rounded-2xl p-3">
            <input
              autoFocus
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="New category, e.g. Starters"
              className="flex-1 rounded-full border border-char/15 px-4 py-2 text-sm outline-none focus:border-chili bg-white"
            />
            <button
              disabled={addingCategory}
              className="bg-ink text-paper px-4 py-2 rounded-full text-sm font-medium disabled:opacity-50"
            >
              {addingCategory ? "Adding…" : "Save"}
            </button>
            <button
              type="button"
              onClick={() => {
                setAddCategoryOpen(false);
                setNewCategory("");
                setCategoryError(null);
              }}
              className="text-char/50 px-2"
              aria-label="Cancel"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        )}
        {categoryError && (
          <p className="text-chili text-sm mb-4 whitespace-pre-wrap break-words">{categoryError}</p>
        )}

        {/* Category tabs */}
        {tabs.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 mb-6 -mx-1 px-1 scrollbar-none">
            <button
              onClick={() => setActiveTab("all")}
              className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium border transition ${
                activeTab === "all"
                  ? "bg-ink text-paper border-ink"
                  : "bg-white text-char/70 border-char/15 hover:border-char/30"
              }`}
            >
              All
            </button>
            {tabs.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveTab(cat.id)}
                className={`shrink-0 flex items-center gap-1.5 rounded-full pl-4 pr-3 py-1.5 text-sm font-medium border transition ${
                  activeTab === cat.id
                    ? "bg-ink text-paper border-ink"
                    : "bg-white text-char/70 border-char/15 hover:border-char/30"
                }`}
              >
                {cat.name}
                <span className={activeTab === cat.id ? "text-paper/50" : "text-char/40"}>
                  {countFor(cat.id)}
                </span>
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <div className="py-16 flex justify-center">
            <Spinner className="w-6 h-6" />
          </div>
        ) : items.length === 0 && categories.length === 0 ? (
          <EmptyState
            title="Your menu is empty"
            hint="Add a category, then add your first item so guests have something to order."
          />
        ) : noResults ? (
          <EmptyState title="No items match your search" hint="Try a different name." />
        ) : (
          sections.map(({ cat, catItems, hasAnyItems }) => (
            <section key={cat.id} className="mb-10">
              <div className="flex items-center gap-2 mb-3">
                {editingCategoryId === cat.id ? (
                  <div className="flex items-center gap-1.5 flex-1 max-w-xs">
                    <input
                      autoFocus
                      value={editingCategoryName}
                      onChange={(e) => setEditingCategoryName(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && saveEditCategory()}
                      className="flex-1 rounded-full border border-char/15 px-3 py-1.5 text-sm outline-none focus:border-chili bg-white"
                    />
                    <button
                      onClick={saveEditCategory}
                      disabled={savingCategory}
                      className="text-basil p-1.5 rounded-full hover:bg-basil/10"
                      aria-label="Save category name"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setEditingCategoryId(null)}
                      className="text-char/50 p-1.5 rounded-full hover:bg-char/10"
                      aria-label="Cancel"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <h2 className="font-display font-700 text-lg">{cat.name}</h2>
                    <span className="text-xs text-char/40">{catItems.length}</span>
                    {cat.id !== "uncategorized" && (
                      <div className="flex items-center gap-1 ml-auto">
                        <button
                          onClick={() => startEditCategory(cat)}
                          className="text-char/40 hover:text-char p-1.5 rounded-full hover:bg-char/5"
                          aria-label={`Edit ${cat.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeleteCategoryTarget(cat)}
                          className="text-chili/70 hover:text-chili p-1.5 rounded-full hover:bg-chili/5"
                          aria-label={`Delete ${cat.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {catItems.length === 0 ? (
                <p className="text-sm text-char/40 italic">
                  {hasAnyItems ? "No items match your search in this category." : "No items in this category yet."}
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
                  {catItems.map((item) => (
                    <div
                      key={item.id}
                      className="bg-white rounded-2xl border border-black/5 overflow-hidden group"
                    >
                      <div className="aspect-[4/3] bg-paper relative">
                        {item.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={item.image_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full grid place-items-center text-char/20">
                            <UtensilsCrossed className="w-6 h-6" />
                          </div>
                        )}
                        <button
                          onClick={() => toggleAvailability(item)}
                          className={`absolute top-2 right-2 text-[11px] px-2 py-1 rounded-full font-medium shadow-sm ${
                            item.is_available ? "bg-basil text-white" : "bg-chili text-white"
                          }`}
                        >
                          {item.is_available ? "Available" : "Unavailable"}
                        </button>
                      </div>
                      <div className="p-3">
                        <p className="font-medium text-sm truncate">{item.name}</p>
                        <p className="text-xs text-char/50 mt-0.5">
                          {item.menu_item_variants && item.menu_item_variants.length > 0
                            ? `From ${formatMoney(
                                Math.min(...item.menu_item_variants.map((v) => v.price)),
                                restaurant.currency
                              )}`
                            : formatMoney(item.price, restaurant.currency)}
                        </p>
                        <div className="flex items-center justify-end gap-1 mt-2 -mr-1.5">
                          <button
                            onClick={() => {
                              setEditingItem(item);
                              setFormOpen(true);
                            }}
                            className="text-char/40 hover:text-char p-1.5 rounded-full hover:bg-char/5"
                            aria-label={`Edit ${item.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteItemTarget(item)}
                            className="text-chili/70 hover:text-chili p-1.5 rounded-full hover:bg-chili/5"
                            aria-label={`Delete ${item.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))
        )}
      </div>

      {formOpen && (
        <MenuItemForm
          restaurantId={restaurant.id}
          categories={categories}
          existing={editingItem}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            loadData();
          }}
        />
      )}

      <ConfirmModal
        isOpen={!!deleteCategoryTarget}
        title="Delete category?"
        description={`"${deleteCategoryTarget?.name}" will be removed. Items in it will become uncategorized, not deleted.`}
        confirmText="Delete category"
        isDanger
        loading={deleting}
        onConfirm={confirmDeleteCategory}
        onClose={() => setDeleteCategoryTarget(null)}
      />

      <ConfirmModal
        isOpen={!!deleteItemTarget}
        title="Remove item?"
        description={`"${deleteItemTarget?.name}" will be removed from the menu.`}
        confirmText="Remove item"
        isDanger
        loading={deleting}
        onConfirm={confirmDeleteItem}
        onClose={() => setDeleteItemTarget(null)}
      />
    </main>
  );
}