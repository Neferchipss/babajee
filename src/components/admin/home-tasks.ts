import type { HomeCounts } from "@/lib/orders-db";

// What needs the shop today, for the admin home in every design: one line
// ("7 things need you: 3 customer requests, 1 to pack") and the list of jobs,
// each a link to the page where it is done.
export type HomeTask = { n: number; text: string; href: string; short: string };

// the line and the list count the same jobs, so "All clear" never sits above
// a job (orders on the way need nothing yet, so neither shows them)
export function homeTasks(c: HomeCounts | null): HomeTask[] {
  if (!c) return [];
  return [
    { n: c.requests, text: "customers asking to cancel or return", href: "/admin/orders?tab=requests", short: c.requests === 1 ? "customer request" : "customer requests" },
    { n: c.unpaid, text: "orders waiting for payment", href: "/admin/orders?tab=pending", short: "unpaid" },
    { n: c.to_pack, text: "paid orders to pack", href: "/admin/orders?tab=paid", short: "to pack" },
    { n: c.to_ship, text: "packed orders to ship", href: "/admin/orders?tab=packed", short: "to ship" },
    { n: c.out_of_stock, text: "tracked options out of stock", href: "/admin/inventory/stock?show=out", short: "out of stock" },
    { n: c.low_stock, text: "tracked options running low", href: "/admin/inventory/stock?show=low", short: "low on stock" },
    { n: c.unpriced, text: "options with no price, which can't be ordered", href: "/admin/products?need=price", short: "with no price" },
  ].map((t) => ({ ...t, n: t.n ?? 0 }));
}

export function needsLine(c: HomeCounts | null): string {
  if (!c) return "Loading.";
  const jobs = homeTasks(c).filter((t) => t.n);
  const needs = jobs.reduce((s, t) => s + t.n, 0);
  if (!needs) return "All clear. Nothing needs you right now.";
  return `${needs} thing${needs === 1 ? "" : "s"} need${needs === 1 ? "s" : ""} you: ${jobs.map((t) => `${t.n} ${t.short}`).join(", ")}.`;
}

export function hello() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}
