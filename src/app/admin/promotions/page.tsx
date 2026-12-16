"use client";

import { Suspense } from "react";
import AroniumPromotions from "@/components/admin/shells/AroniumPromotions";
import { LegacyPromotions } from "@/components/admin/pricing/legacy";
import { useAdminStyle } from "@/lib/admin-style";

// Aronium's Management screen of the same name in the Aronium-style design
// (components/admin/shells/AroniumPromotions.tsx); a Legacy page with the same data
// and rules in Legacy (components/admin/pricing/legacy.tsx).
export default function Page() {
  // Aronium reads ?sale=1 (the menu's "% off sale") to open the sale panel at once
  return useAdminStyle() === "aronium" ? (
    <Suspense>
      <AroniumPromotions />
    </Suspense>
  ) : (
    <LegacyPromotions />
  );
}
