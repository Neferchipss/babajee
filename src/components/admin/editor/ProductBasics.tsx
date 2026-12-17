"use client";

import { isAdminDemo, type adminApi } from "@/lib/admin-api";
import { boxLabel, type AdminProduct, type ProductStatus } from "@/lib/admin-data";
import { photosFor } from "@/lib/product-photos";
import { addStockHref } from "@/components/admin/stock/NewProductStockNote";

export type Api = ReturnType<typeof adminApi>;
// What a product still needs before it can sell: a photo, a price, to be shown.
export function needsOf(p: AdminProduct) {
  return {
    photo: p.images.length === 0 && photosFor(p.slug).length === 0,
    price: !p.variants.some((v) => v.price > 0),
    hidden: p.status === "draft",
  };
}
// The one set of words for a product's status, in both admin designs:
// Draft, On the shop, Archived; the action that shows one is "Put on the shop".
export const STATUSES: [ProductStatus, string, string][] = [
  ["draft", "Draft", "Being prepared: not on the shop yet"],
  ["published", "On the shop", "Customers can see and buy it"],
  ["archived", "Archived", "Retired: off the shop and out of the everyday list, kept with its orders"],
];
export const STATUS_WORD: Record<ProductStatus, string> = { draft: "Draft", published: "On the shop", archived: "Archived" };
export const STATUS_DONE: Record<ProductStatus, string> = { draft: "made drafts", published: "put on the shop", archived: "archived" };

// The one publish rule, on every route (full page, panels, cards, table, bulk,
// import): a name and a selling price are needed to go on the shop; a photo
// and an HSN code are recommended (warned about, never blocking). The HSN
// code is printed on invoices, so a product without one says so plainly.
export type PublishFacts = { name: string; prices: number[]; photos: number; hsn: string };
export const factsOf = (p: AdminProduct): PublishFacts => ({
  name: p.name,
  prices: p.variants.filter((v) => !v.unit_variant_id).map((v) => v.price),
  photos: p.images.length + photosFor(p.slug).length,
  hsn: p.hsn,
});
export function publishCheck(f: PublishFacts) {
  const missing = [!f.name.trim() && "a name", !f.prices.some((x) => x > 0) && "a selling price"].filter(Boolean) as string[];
  const recommended = [!f.photos && "a photo", !f.hsn.trim() && "an HSN code"].filter(Boolean) as string[];
  return { ok: missing.length === 0, missing, recommended, noHsn: !f.hsn.trim() };
}
const and = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
// "To put it on the shop it still needs a selling price."
export const blockedText = (missing: string[], name?: string) => `To put ${name ?? "it"} on the shop, it still needs ${and(missing)}.`;
// "It has no photo or HSN code yet. Invoices need the HSN code: add it under Tax."
export const warnText = (recommended: string[], where = "under Tax") =>
  recommended.length
    ? `It has no ${recommended.map((x) => x.replace(/^an? /, "")).join(" or ")} yet.${recommended.includes("an HSN code") ? ` Invoices need the HSN code: add it ${where}.` : ""}`
    : "";

// Several products to one status. Putting them on the shop follows the
// publish rule: any without a name or price are skipped and named; the rest
// go. Returns what to tell the person, and the products it changed as they
// were (for Undo: undoStatusMany puts each back).
export async function setStatusMany(api: Api, list: AdminProduct[], status: ProductStatus): Promise<{ done: number; message: string; skipped: string[]; changed: AdminProduct[] }> {
  const skipped: string[] = [];
  const changed: AdminProduct[] = [];
  let done = 0;
  let noHsn = 0;
  for (const p of list) {
    if (status === "published") {
      const c = publishCheck(factsOf(p));
      if (!c.ok) {
        skipped.push(p.name);
        continue;
      }
      if (c.noHsn) noHsn++;
    }
    if (p.status !== status) {
      await api.setProductStatus(p, status);
      changed.push(p);
    }
    done++;
  }
  const parts = [`${done} product${done === 1 ? "" : "s"} ${STATUS_DONE[status]}.`];
  if (skipped.length) parts.push(`${skipped.length} skipped: no selling price yet (${skipped.slice(0, 3).join(", ")}${skipped.length > 3 ? "…" : ""}).`);
  if (noHsn) parts.push(`${noHsn} ha${noHsn === 1 ? "s" : "ve"} no HSN code yet; invoices need it.`);
  return { done, message: parts.join(" "), skipped, changed };
}
// Undo for setStatusMany: each changed product back to the status it had.
export async function undoStatusMany(api: Api, changed: AdminProduct[]) {
  for (const p of changed) await api.setProductStatus(p, p.status);
  return `Undone: ${changed.length} product${changed.length === 1 ? "" : "s"} back as ${changed.length === 1 ? STATUS_WORD[changed[0].status].toLowerCase() : "they were"}.`;
}
// A new product's opening stock: the count it starts with, posted as a quick
// stock in with no price (as Add stock without a bill). Empty or 0 adds none.
export async function addOpeningStock(variantId: string | undefined, qty: number) {
  if (!variantId || !(qty > 0)) return;
  if (isAdminDemo()) throw new Error("the demo doesn't keep stock");
  const m = await import("@/lib/stock-in/db");
  await m.postReceipt({ kind: "quick", notes: "Opening stock, with the new product", lines: [{ variant_id: variantId, qty: Math.round(qty), unit_price: null, gst_rate: null }] });
}
// A new product that comes in boxes of `pieces`: the box size, and the box
// itself as an option of its one loose option, sold to customers at the
// pieces' price x the pieces (as "+ Sell in boxes" does on its page). One
// tap on its page stops selling the box.
export async function addFirstBox(api: Api, productId: string, unitId: string | undefined, unitPrice: number, pieces: number) {
  if (!unitId || !(pieces >= 2)) return;
  const n = Math.round(pieces);
  await api.saveBoxSize(productId, { pieces: n, price: null, sort_order: 0 });
  await api.upsertVariant(productId, { label: boxLabel(n), price: Math.round(unitPrice * n * 100) / 100, is_visible: unitPrice > 0, sort_order: 1, unit_variant_id: unitId, pack_of: n });
}
// What a new product's message says about its stock: none counted in yet
// shows as sold out.
export const SOLD_OUT_UNTIL = "Shows as sold out until you add stock.";
// An admin address that keeps this page's ?demo and ?look (trying the demo,
// or a design without saving it, carries on across the link).
export function keepQuery(href: string) {
  if (typeof window === "undefined") return href;
  const here = new URLSearchParams(window.location.search);
  const [path, q = ""] = href.split("?");
  const u = new URLSearchParams(q);
  for (const k of ["demo", "look"]) if (here.has(k) && !u.has(k)) u.set(k, here.get(k) ?? "");
  return u.size ? `${path}?${u}` : path;
}
// Stock, on the product with its add-stock form open (NewProductStockNote's link)
export const stockHref = (id: string, variantId?: string) => keepQuery(addStockHref(id, variantId));

export const needsWork = (p: AdminProduct) => Object.values(needsOf(p)).some(Boolean);
// A product's main price: the one its options share (the most common; a price
// over none). Options follow it unless one is given a price of its own.
export function mainPrice(p: AdminProduct): number {
  const tally = new Map<number, number>();
  for (const v of p.variants) if (v.price > 0 && !v.unit_variant_id) tally.set(v.price, (tally.get(v.price) ?? 0) + 1);
  let best = 0;
  let n = 0;
  for (const [price, k] of tally) if (k > n) [best, n] = [price, k];
  return best;
}
// The main price changed: every option on the old main price, or with none
// yet, moves with it; an option with its own price keeps it.
export async function setMainPrice(api: Api, p: AdminProduct, price: number) {
  const old = mainPrice(p);
  await Promise.all(p.variants.filter((v) => !v.unit_variant_id && (v.price === old || v.price === 0)).map((v) => api.upsertVariant(p.id, { ...v, price })));
}
