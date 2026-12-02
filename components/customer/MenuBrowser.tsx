"use client";

import { MenuItemCard } from "./MenuItemCard";
import type { MenuCategory, MenuItem } from "@/lib/types";

export function MenuBrowser({
  categories,
  items,
  currency,
  searchQuery,
  activeCategory
}: {
  categories: MenuCategory[];
  items: MenuItem[];
  currency: string;
  searchQuery: string;
  activeCategory: string;
}) {
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const isMatch = (item: MenuItem, categoryName: string) => {
    if (!normalizedQuery) return true;
    const nameMatch = item.name.toLowerCase().includes(normalizedQuery);
    const descMatch = item.description?.toLowerCase().includes(normalizedQuery) ?? false;
    const catMatch = categoryName.toLowerCase().includes(normalizedQuery);
    return nameMatch || descMatch || catMatch;
  };

  const visibleCategories = categories;

  const hasAnyItems = visibleCategories.some((c) => {
    return items.some((item) => item.category_id === c.id && isMatch(item, c.name));
  });

  if (!hasAnyItems) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center px-6">
        <h3 className="font-display font-600 text-xl text-char mb-2">No items found</h3>
        <p className="text-char/60 text-sm">Try searching for another dish</p>
      </div>
    );
  }

  return (
    <div className="mt-4 flex flex-col gap-8 pb-8">
      {visibleCategories.map((category) => {
        const categoryItems = items.filter(
          (item) => item.category_id === category.id && isMatch(item, category.name)
        );

        if (categoryItems.length === 0) return null;

        return (
          <div id={`category-${category.id}`} key={category.id} className={normalizedQuery ? "" : "pt-4 border-t border-char/10 first:pt-0 first:border-0"}>
            {!normalizedQuery && <h2 className="font-display font-700 text-[22px] text-char mb-2">{category.name}</h2>}
            <div className="flex flex-col gap-5">
              {categoryItems.map((item) => (
                <MenuItemCard key={item.id} item={item} currency={currency} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
