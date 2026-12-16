"use client";

// Staff roles (migration 0072) on the admin screens: who sees which page. The database enforces the same limits; this
// keeps people from opening pages their role can't use.
import { useCallback, useEffect, useState } from "react";
import { isAdminDemo } from "./admin-api";
import { useAuth } from "./auth";
import { getSupabase } from "./supabase";

export type StaffRole = "owner" | "admin" | "accounts" | "storefront" | "frontend";
export type Area = "staff" | "money" | "catalog" | "content" | "look" | "settings" | "settings_view" | "team" | "export" | "delete";

export const ROLES: { id: StaffRole; label: string; about: string }[] = [
  { id: "owner", label: "Owner", about: "Everything, including the team and who is an owner or admin." },
  { id: "admin", label: "Admin", about: "Everything except owners and admins: can add store account, storefront and front-end staff." },
  { id: "accounts", label: "Store account", about: "Orders, customers, stock, purchases, prices and costs, GST, profit and reports. Not settings, the team or deleting products." },
  { id: "storefront", label: "Storefront manager", about: "Everything about products: details, photos, prices, GST, buying prices, stock, boxes, purchase bills and suppliers; categories, collections, reviews; and the shop's banners, pages, blog, FAQs, menus and SEO. No orders, customers, money reports or settings." },
  { id: "frontend", label: "Front-end UI", about: "The shop's look only: banners, homepage sections, menus and theme." },
];
export const roleLabel = (r: string | null | undefined) => ROLES.find((x) => x.id === r)?.label ?? "Staff";

const CAN: Record<Area, StaffRole[]> = {
  staff: ["owner", "admin", "accounts", "storefront", "frontend"],
  money: ["owner", "admin", "accounts"],
  catalog: ["owner", "admin", "accounts", "storefront"],
  content: ["owner", "admin", "storefront"],
  look: ["owner", "admin", "storefront", "frontend"],
  settings: ["owner", "admin"],
  // the store account sees GST and Delivery, read only
  settings_view: ["owner", "admin", "accounts"],
  team: ["owner", "admin"],
  export: ["owner", "admin"],
  delete: ["owner", "admin"],
};
export const can = (role: StaffRole | null, area: Area) => !!role && CAN[area].includes(role);

// which area an admin page belongs to (the longest matching path wins)
const PAGES: [string, Area][] = [
  ["/admin/orders", "money"],
  // the counter till: the staff who take orders (0085)
  ["/admin/counter", "money"],
  ["/admin/customers", "money"],
  ["/admin/analytics", "money"],
  ["/admin/inventory", "catalog"],
  ["/admin/finance", "money"],
  ["/admin/products", "catalog"],
  ["/admin/storefront/pages", "content"],
  ["/admin/storefront", "look"],
  ["/admin/support", "money"],
  ["/admin/settings/team", "staff"],
  ["/admin/settings/design", "staff"],
  ["/admin/settings/activity", "money"],
  ["/admin/settings", "settings_view"],
  // the Aronium-style design's own screens (components/admin/shells)
  ["/admin/price-lists", "catalog"],
  ["/admin/promotions", "catalog"],
  ["/admin/tax-rates", "catalog"],
  ["/admin/payment-types", "settings_view"],
  // the guide to the admin: everyone on the staff
  ["/admin/help", "staff"],
  ["/admin/countries", "settings_view"],
  ["/admin", "staff"],
];
function areaOf(path: string): Area {
  // the page itself: a link's #section or ?filter doesn't change whose page it is
  const p = path.split(/[?#]/)[0].replace(/\/$/, "") || "/";
  const hit = PAGES.filter(([pre]) => p === pre || p.startsWith(`${pre}/`)).sort((a, b) => b[0].length - a[0].length)[0];
  return hit ? hit[1] : "settings";
}
export const canOpen = (role: StaffRole | null, path: string) => can(role, areaOf(path));

// failed: the check itself didn't go through (offline, a server error). That
// is never read as Owner: the admin says "Couldn't check your access. Retry".
type Me = { role: StaffRole | null; active: boolean; failed?: boolean };
const FAILED: Me = { role: null, active: false, failed: true };
// a database without 0072 has no my_staff: every admin is an owner, as before
const noStaffTable = (e: { code?: string; message?: string }) => e.code === "PGRST202" || e.code === "42883" || /could not find the function/i.test(e.message ?? "");

// the signed-in person's role
export function useStaff(): { me: Me | null; reload: () => void } {
  const { status, profile, user } = useAuth();
  const [got, setGot] = useState<{ key: string; me: Me } | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const demo = typeof window !== "undefined" && isAdminDemo();
  const staff = !demo && status === "in" && profile?.role === "admin";
  const key = `${user?.id ?? ""}:${tick}`;
  useEffect(() => {
    if (!staff) return;
    let live = true;
    const sb = getSupabase();
    const done = (me: Me) => {
      if (live) setGot({ key, me });
    };
    if (!sb) {
      queueMicrotask(() => done(FAILED));
      return;
    }
    Promise.resolve(sb.rpc("my_staff")).then(
      ({ data, error }) => done(error ? (noStaffTable(error) ? { role: "owner", active: true } : FAILED) : ((data as Me | null) ?? { role: null, active: false })),
      () => done(FAILED),
    );
    return () => {
      live = false;
    };
  }, [staff, key]);
  if (demo) {
    const r = new URLSearchParams(window.location.search).get("role") as StaffRole | null;
    return { me: { role: ROLES.some((x) => x.id === r) ? r : "owner", active: true }, reload };
  }
  if (status !== "in" || !profile) return { me: null, reload };
  if (profile.role !== "admin") return { me: { role: null, active: false }, reload };
  return { me: got?.key === key ? got.me : null, reload };
}

// ---------------------------------------------------------------- the team
export type StaffMember = { id: string; name: string; email: string; role: StaffRole; last_sign_in: string | null; joined: string; me: boolean };

export async function setStaff(email: string, role: StaffRole | null) {
  const sb = getSupabase();
  if (!sb) throw new Error("Not connected to the database.");
  const { error } = await sb.rpc("admin_set_staff", { p_email: email, p_role: role });
  if (error) throw error;
}
