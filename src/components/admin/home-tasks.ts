import type { HomeCounts } from "@/lib/orders-db";

// What needs the shop today, for the admin home in every design: one line
// ("7 things need you: 3 customer requests, 1 to pack") and the list of jobs,
// each a link to the page where it is done.
export type HomeTask = { n: number; text: string; href: string };

export function homeTasks(c: HomeCounts | null): HomeTask[] {
  if (!c) return [];
  return [
    { n: c.requests, text: "customers asking to cancel or return", href: "/admin/orders?tab=requests" },
    { n: c.unpaid, text: "orders waiting for payment", href: "/admin/orders?tab=pending" },
    { n: c.to_pack, text: "paid orders to pack", href: "/admin/orders?tab=paid" },
    { n: c.to_ship, text: "packed orders to ship", href: "/admin/orders?tab=packed" },
    { n: c.in_transit, text: "orders on their way", href: "/admin/orders?tab=shipped" },
    { n: c.out_of_stock, text: "tracked options out of stock", href: "/admin/inventory/stock?show=out" },
    { n: c.low_stock, text: "tracked options running low", href: "/admin/inventory/stock?show=low" },
    { n: c.unpriced, text: "options with no price, which can't be ordered", href: "/admin/products?need=price" },
  ].map((t) => ({ ...t, n: t.n ?? 0 }));
}

// orders and requests waiting on the shop (on the way needs nothing yet)
export function needsLine(c: HomeCounts | null): string {
  if (!c) return "Loading.";
  const needs = c.requests + c.unpaid + c.to_pack + c.to_ship + c.out_of_stock + c.low_stock;
  if (!needs) return "All clear. Nothing needs you right now.";
  const parts: [number, string][] = [
    [c.requests, c.requests === 1 ? "customer request" : "customer requests"],
    [c.unpaid, "unpaid"],
    [c.to_pack, "to pack"],
    [c.to_ship, "to ship"],
    [c.out_of_stock, "out of stock"],
    [c.low_stock, "low on stock"],
  ];
  return `${needs} thing${needs === 1 ? "" : "s"} need${needs === 1 ? "s" : ""} you: ${parts
    .filter(([n]) => n)
    .map(([n, t]) => `${n} ${t}`)
    .join(", ")}.`;
}

export function hello() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}
