import type { HomeCounts } from "@/lib/orders-db";

// What needs the shop today, for the admin home in every design: one line
// ("4 things need you: 1 to pack, 2 to ship, 1 customer request") and the
// list of jobs, each a link to the page where it is done.
export type HomeTask = { n: number; text: string; href: string; short: string };

// the line and the list count the same jobs, orders first: to pack, to ship,
// customers asking. Orders on the way and orders waiting for the customer to
// pay need nothing from the shop yet, so neither counts.
export function homeTasks(c: HomeCounts | null): HomeTask[] {
  if (!c) return [];
  return [
    { n: c.to_pack, text: "paid orders to pack", href: "/admin/orders?tab=paid", short: "to pack" },
    { n: c.to_ship, text: "packed orders to ship", href: "/admin/orders?tab=packed", short: "to ship" },
    { n: c.requests, text: "customers asking to cancel or return", href: "/admin/orders?tab=requests", short: c.requests === 1 ? "customer request" : "customer requests" },
    { n: c.out_of_stock, text: "tracked options out of stock", href: "/admin/inventory/stock?show=out", short: "out of stock" },
    { n: c.low_stock, text: "tracked options running low", href: "/admin/inventory/stock?show=low", short: "low on stock" },
  ].map((t) => ({ ...t, n: t.n ?? 0 }));
}

// the catalogue's own to-do, on a quieter line of its own: options with no
// price can't be ordered, but they aren't today's work
export function catalogueNote(c: HomeCounts | null): HomeTask | null {
  const n = c?.unpriced ?? 0;
  return n ? { n, text: `${n} product option${n === 1 ? " has" : "s have"} no price, so ${n === 1 ? "it can't" : "they can't"} be ordered`, href: "/admin/products?need=price", short: "with no price" } : null;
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
