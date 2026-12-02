import type { FoodType } from "@/lib/types";

// Standard Indian food-labeling marks: green square+dot (veg), brown/maroon
// square+triangle (non-veg), brown/maroon square+oval (egg). "none" renders
// nothing — for items like drinks where the mark doesn't apply.
export function FoodTypeIcon({ type, className = "w-4 h-4" }: { type: FoodType; className?: string }) {
  if (type === "none") return null;

  const color = type === "veg" ? "#0f8a3e" : "#8b3a1f";

  return (
    <svg viewBox="0 0 16 16" className={className} aria-label={type.replace("_", " ")} role="img">
      <rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke={color} strokeWidth="1.4" />
      {type === "veg" && <circle cx="8" cy="8" r="3.4" fill={color} />}
      {type === "non_veg" && <path d="M8 3.5 L12.5 12 H3.5 Z" fill={color} />}
      {type === "egg" && <ellipse cx="8" cy="8.5" rx="3.2" ry="3.8" fill={color} />}
    </svg>
  );
}
