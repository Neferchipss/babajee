"use client";

import AroniumPriceLists from "@/components/admin/shells/AroniumPriceLists";
import { LegacyPriceLists } from "@/components/admin/pricing/legacy";
import { useAdminStyle } from "@/lib/admin-style";

// Aronium's Management screen of the same name in the Aronium-style design
// (components/admin/shells/AroniumPriceLists.tsx); a Legacy page with the same data
// and rules in Legacy (components/admin/pricing/legacy.tsx).
export default function Page() {
  return useAdminStyle() === "aronium" ? <AroniumPriceLists /> : <LegacyPriceLists />;
}
