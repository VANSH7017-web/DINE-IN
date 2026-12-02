"use client";

import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase/client";
import type { MenuCategory, MenuItem, MenuItemVariant, FoodType } from "@/lib/types";
import { Spinner } from "@/components/ui/Spinner";
import { FoodTypeIcon } from "@/components/ui/FoodTypeIcon";

// A portion row being edited in the form. `id` is set only for variants that
// already exist in the DB (so we know which ones to update vs. insert).
type VariantRow = { id?: string; name: string; price: string };

export function MenuItemForm({
  restaurantId,
  categories,
  existing,
  onClose,
  onSaved
}: {
  restaurantId: string;
  categories: MenuCategory[];
  existing?: MenuItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [price, setPrice] = useState(existing ? String(existing.price) : "");
  const [categoryId, setCategoryId] = useState(existing?.category_id ?? categories[0]?.id ?? "");
  const [foodType, setFoodType] = useState<FoodType>(existing?.food_type ?? "veg");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(existing?.image_url ?? null);
  const [hsnSacCode, setHsnSacCode] = useState(existing?.hsn_sac_code ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [variants, setVariants] = useState<VariantRow[]>(
    (existing?.menu_item_variants ?? []).map((v: MenuItemVariant) => ({
      id: v.id,
      name: v.name,
      price: String(v.price)
    }))
  );
  const hasVariants = variants.length > 0;

  function addVariantRow() {
    setVariants((v) => [...v, { name: "", price: "" }]);
  }
  function updateVariantRow(index: number, field: "name" | "price", value: string) {
    setVariants((v) => v.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  }
  function removeVariantRow(index: number) {
    setVariants((v) => v.filter((_, i) => i !== index));
  }

  function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be under 5MB.");
      return;
    }
    setError(null);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Item name is required.");
      return;
    }

    const cleanVariants = variants
      .map((v) => ({ ...v, name: v.name.trim() }))
      .filter((v) => v.name || v.price);
    if (hasVariants) {
      for (const v of cleanVariants) {
        if (!v.name) {
          setError("Every portion needs a name, e.g. Full Plate.");
          return;
        }
        if (!Number(v.price) || Number(v.price) <= 0) {
          setError(`Enter a valid price for "${v.name}".`);
          return;
        }
      }
    }

    const priceNum = hasVariants ? Math.min(...cleanVariants.map((v) => Number(v.price))) : Number(price);
    if (!hasVariants && (!priceNum || priceNum <= 0)) {
      setError("Enter a valid price.");
      return;
    }

    setSaving(true);
    try {
      let imageUrl = existing?.image_url ?? null;

      if (imageFile) {
        const ext = imageFile.name.split(".").pop();
        const randomId = typeof crypto !== 'undefined' && crypto.randomUUID 
          ? crypto.randomUUID() 
          : Date.now().toString(36) + Math.random().toString(36).substring(2, 9);
        const path = `${restaurantId}/${randomId}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("menu-images")
          .upload(path, imageFile, { cacheControl: "3600", upsert: false });
        if (uploadError) throw uploadError;
        const { data: publicUrl } = supabase.storage.from("menu-images").getPublicUrl(path);
        imageUrl = publicUrl.publicUrl;
      }

      const payload = {
        restaurant_id: restaurantId,
        category_id: categoryId || null,
        name: name.trim(),
        description: description.trim() || null,
        price: priceNum,
        food_type: foodType,
        image_url: imageUrl,
        hsn_sac_code: hsnSacCode.trim() || null,
        updated_at: new Date().toISOString()
      };

      let menuItemId = existing?.id;

      if (existing) {
        const { error: updateError } = await supabase
          .from("menu_items")
          .update(payload)
          .eq("id", existing.id);
        if (updateError) throw updateError;
      } else {
        const { data: inserted, error: insertError } = await supabase
          .from("menu_items")
          .insert(payload)
          .select("id")
          .single();
        if (insertError) throw insertError;
        menuItemId = inserted.id;
      }

      if (menuItemId) {
        const { error: deleteVariantsError } = await supabase
          .from("menu_item_variants")
          .delete()
          .eq("menu_item_id", menuItemId);
        if (deleteVariantsError) throw deleteVariantsError;

        if (cleanVariants.length > 0) {
          const { error: variantsError } = await supabase.from("menu_item_variants").insert(
            cleanVariants.map((v, i) => ({
              menu_item_id: menuItemId,
              restaurant_id: restaurantId,
              name: v.name,
              price: Number(v.price),
              sort_order: i
            }))
          );
          if (variantsError) throw variantsError;
        }
      }

      toast.success(existing ? "Item updated." : "Item added to the menu.");
      onSaved();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save item.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6">
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-6 max-h-[92dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-display font-700 text-xl">
            {existing ? "Edit item" : "Add menu item"}
          </h2>
          <button type="button" onClick={onClose} className="text-char/40 hover:text-char text-2xl leading-none">
            &times;
          </button>
        </div>

        <label className="block text-sm mb-1 text-char/60">Photo</label>
        <label className="block mb-4 cursor-pointer">
          <div className="w-full h-40 rounded-xl bg-paper border border-dashed border-char/20 grid place-items-center overflow-hidden">
            {imagePreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imagePreview} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="text-char/40 text-sm">Tap to upload a real photo</span>
            )}
          </div>
          <input type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
        </label>

        <label className="block text-sm mb-1 text-char/60">Name</label>
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full mb-4 rounded-lg border border-char/15 px-4 py-2.5 outline-none focus:border-chili"
          placeholder="Butter Chicken"
        />

        <label className="block text-sm mb-1 text-char/60">Description</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full mb-4 rounded-lg border border-char/15 px-4 py-2.5 outline-none focus:border-chili resize-none"
          rows={2}
          placeholder="Slow-cooked in a tomato-butter gravy"
        />

        <div className={`grid gap-4 mb-4 ${hasVariants ? "grid-cols-1" : "grid-cols-2"}`}>
          {!hasVariants && (
            <div>
              <label className="block text-sm mb-1 text-char/60">Price</label>
              <input
                required={!hasVariants}
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full rounded-lg border border-char/15 px-4 py-2.5 outline-none focus:border-chili"
                placeholder="349"
              />
            </div>
          )}
          <div>
            <label className="block text-sm mb-1 text-char/60">Category</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-lg border border-char/15 px-4 py-2.5 outline-none focus:border-chili bg-white"
            >
              {categories.length === 0 && <option value="">No categories yet</option>}
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mb-4">
          <div className="flex items-center justify-between mb-1">
            <label className="block text-sm text-char/60">Portions (optional)</label>
            <button type="button" onClick={addVariantRow} className="text-xs font-semibold text-chili">
              + Add portion
            </button>
          </div>
          {variants.length === 0 ? (
            <p className="text-xs text-char/40">
              No portions — this item sells at a single price. Add portions like &ldquo;Full Plate&rdquo; /
              &ldquo;Half Plate&rdquo; if it needs more than one.
            </p>
          ) : (
            <div className="space-y-2">
              {variants.map((v, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    value={v.name}
                    onChange={(e) => updateVariantRow(i, "name", e.target.value)}
                    placeholder="Full Plate"
                    className="flex-1 rounded-lg border border-char/15 px-3 py-2 text-sm outline-none focus:border-chili"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={v.price}
                    onChange={(e) => updateVariantRow(i, "price", e.target.value)}
                    placeholder="349"
                    className="w-24 rounded-lg border border-char/15 px-3 py-2 text-sm outline-none focus:border-chili"
                  />
                  <button
                    type="button"
                    onClick={() => removeVariantRow(i)}
                    className="text-char/40 hover:text-chili px-1"
                    aria-label="Remove portion"
                  >
                    &times;
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mb-4">
          <label className="block text-sm mb-1 text-char/60">HSN/SAC Code <span className="text-char/30">(optional)</span></label>
          <input
            value={hsnSacCode}
            onChange={(e) => setHsnSacCode(e.target.value)}
            className="w-full rounded-lg border border-char/15 px-4 py-2.5 outline-none focus:border-chili font-mono text-sm"
            placeholder="9963"
          />
          <p className="text-xs text-char/40 mt-1">Restaurant services typically use SAC 9963. Verify the applicable code with your accountant.</p>
        </div>

        <label className="block text-sm mb-1 text-char/60">Type</label>
        <div className="grid grid-cols-4 gap-2 mb-6">
          {(["veg", "non_veg", "egg", "none"] as FoodType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFoodType(t)}
              className={`flex flex-col items-center gap-1 py-2 rounded-lg border text-xs font-medium ${
                foodType === t ? "border-chili bg-chili/10 text-chili" : "border-char/15 text-char/50"
              }`}
            >
              <FoodTypeIcon type={t} className="w-4 h-4" />
              {t === "veg" ? "Veg" : t === "non_veg" ? "Non-veg" : t === "egg" ? "Egg" : "None"}
            </button>
          ))}
        </div>
        {foodType === "none" && (
          <p className="text-xs text-char/40 -mt-4 mb-6">
            No mark will be shown next to this item, e.g. for drinks.
          </p>
        )}

        {error && <p className="text-chili text-sm mb-4">{error}</p>}

        <button
          disabled={saving}
          className="w-full bg-ink text-paper font-semibold py-3 rounded-full disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {saving && <Spinner className="w-4 h-4" />}
          {saving ? "Saving…" : existing ? "Save changes" : "Add item"}
        </button>
      </form>
    </div>
  );
}
