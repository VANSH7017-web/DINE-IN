"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/client";
import type { Restaurant } from "@/lib/types";

type StaffSession = {
  loading: boolean;
  restaurant: Restaurant | null;
  role: "owner" | "kitchen" | "waiter" | null;
  user: any | null;
};

/**
 * Confirms the signed-in user is staff of the restaurant matching `slug`.
 * Redirects to /admin/login if not authenticated or not authorized.
 */
export function useStaffSession(slug: string): StaffSession {
  const router = useRouter();
  const [state, setState] = useState<StaffSession>({
    loading: true,
    restaurant: null,
    role: null,
    user: null
  });

  useEffect(() => {
    let cancelled = false;

    async function check() {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        router.replace("/admin/login");
        return;
      }

      const { data: restaurant, error: restaurantError } = await supabase
        .from("restaurants")
        .select("*")
        .eq("slug", slug)
        .single();

      if (restaurantError || !restaurant) {
        router.replace("/admin/login");
        return;
      }

      const { data: staffRow, error: staffError } = await supabase
        .from("staff")
        .select("role")
        .eq("id", sessionData.session.user.id)
        .eq("restaurant_id", restaurant.id)
        .single();

      if (staffError || !staffRow) {
        router.replace("/admin/login");
        return;
      }

      if (!cancelled) {
        setState({ loading: false, restaurant, role: staffRow.role, user: sessionData.session.user });
      }
    }

    check();
    return () => {
      cancelled = true;
    };
  }, [slug, router]);

  return state;
}
