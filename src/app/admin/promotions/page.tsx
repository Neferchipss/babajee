"use client";

import AroniumPromotions from "@/components/admin/shells/AroniumPromotions";
import { LegacyPromotions } from "@/components/admin/pricing/legacy";
import { useAdminStyle } from "@/lib/admin-style";

// Aronium's Management screen of the same name in the Aronium-style design
// (components/admin/shells/AroniumPromotions.tsx); a Legacy page with the same data
// and rules in Legacy (components/admin/pricing/legacy.tsx).
export default function Page() {
  return useAdminStyle() === "aronium" ? <AroniumPromotions /> : <LegacyPromotions />;
}
