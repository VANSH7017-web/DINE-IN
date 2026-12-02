"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDown, Check, Filter } from "lucide-react";
import type { MenuCategory } from "@/lib/types";

export function CategoryDropdown({
  categories,
  activeCategory,
  onSelectCategory,
}: {
  categories: MenuCategory[];
  activeCategory: string;
  onSelectCategory: (categoryId: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const selectedCategory = categories.find((c) => c.id === activeCategory);
  const selectedLabel = activeCategory === "all" ? "All categories" : selectedCategory?.name ?? "Category";

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative shrink-0" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="bg-white border border-char/15 rounded-full px-3.5 py-2 text-sm font-medium text-char flex items-center gap-1.5 shadow-xs hover:border-char/30 active:scale-95 transition"
      >
        <Filter className="w-3.5 h-3.5 text-chili" />
        <span className="max-w-[120px] truncate">{selectedLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-char/50 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-52 bg-white/95 backdrop-blur-md border border-char/15 rounded-2xl shadow-xl py-1.5 z-50 animate-fadeIn">
          <button
            type="button"
            onClick={() => {
              onSelectCategory("all");
              setIsOpen(false);
            }}
            className={`w-full text-left px-3.5 py-2 text-sm flex items-center justify-between transition ${
              activeCategory === "all"
                ? "bg-chili/10 text-chili font-semibold"
                : "text-char/80 hover:bg-char/5 font-medium"
            }`}
          >
            <span>All categories</span>
            {activeCategory === "all" && <Check className="w-4 h-4 text-chili" />}
          </button>

          <div className="my-1 border-t border-char/10" />

          {categories.map((category) => {
            const isSelected = activeCategory === category.id;
            return (
              <button
                key={category.id}
                type="button"
                onClick={() => {
                  onSelectCategory(category.id);
                  setIsOpen(false);
                }}
                className={`w-full text-left px-3.5 py-2 text-sm flex items-center justify-between transition ${
                  isSelected
                    ? "bg-chili/10 text-chili font-semibold"
                    : "text-char/80 hover:bg-char/5 font-medium"
                }`}
              >
                <span className="truncate">{category.name}</span>
                {isSelected && <Check className="w-4 h-4 text-chili shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
