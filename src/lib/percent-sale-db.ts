import type { AdminProduct, AdminVariant } from "./admin-data";
import { adminApi, isAdminDemo } from "./admin-api";
import { db } from "./orders/core";
import { endSaleOf, saleOf } from "./percent-sale";

// The "% off" sale tool's saves (Promotions and its Sale tool, both designs).
// The database keeps what each option had before the tool started its sale
// (0096), so only those count as on sale and ending one puts back exactly
// that price. Before 0096 is applied, the older rule still works: a price
// below its MRP is on sale, and ending it goes back to the MRP.
export type SaleOpt = { p: AdminProduct; v: AdminVariant };
export type SaleBefore = { price: number; compare_at: number | null };
const nameOf = (o: SaleOpt) => (o.p.variants.filter((v) => !v.unit_variant_id).length > 1 ? `${o.p.name} · ${o.v.label}` : o.p.name);

// the demo's own memory of what the tool changed
const demoBefore = new Map<string, SaleBefore>();
const missing = (e: { code?: string } | null) => !!e && ["PGRST202", "PGRST204", "42703", "42883"].includes(e.code ?? "");

// the options the tool put on sale, with what they had before; null when the
// database doesn't keep that yet (then the older rule applies)
export async function toolSales(): Promise<Map<string, SaleBefore> | null> {
  if (isAdminDemo()) return new Map(demoBefore);
  const { data, error } = await (await db()).from("product_variants").select("id, sale_before_price, sale_before_compare").not("sale_before_price", "is", null);
  if (error) return null;
  return new Map(((data ?? []) as { id: string; sale_before_price: number; sale_before_compare: number | null }[]).map((r) => [r.id, { price: Number(r.sale_before_price), compare_at: r.sale_before_compare == null ? null : Number(r.sale_before_compare) }]));
}

// one by one, for the demo and for a database without 0096
async function oneByOne(list: SaleOpt[], change: (o: SaleOpt) => SaleBefore | null) {
  const failed: string[] = [];
  let done = 0;
  for (const o of list) {
    const next = change(o);
    if (!next) {
      failed.push(nameOf(o));
      continue;
    }
    try {
      await adminApi().upsertVariant(o.p.id, { id: o.v.id, price: next.price, compare_at: next.compare_at });
      done++;
    } catch {
      failed.push(nameOf(o));
    }
  }
  return { done, failed };
}

// start pct% off; how many went on sale and which didn't (no saving after rounding, or not saved)
export async function startSale(list: SaleOpt[], pct: number): Promise<{ done: number; failed: string[] }> {
  if (isAdminDemo())
    return oneByOne(list, (o) => {
      const before = demoBefore.get(o.v.id) ?? { price: o.v.price, compare_at: o.v.compare_at };
      const s = saleOf({ price: before.price, compare_at: null }, pct);
      if (s) demoBefore.set(o.v.id, before);
      return s;
    });
  const { data, error } = await (await db()).rpc("admin_start_sale", { p_variants: list.map((o) => o.v.id), p_pct: pct });
  if (missing(error)) return oneByOne(list, (o) => saleOf(o.v, pct));
  if (error) throw error;
  const ok = new Set(((data ?? []) as { variant_id: string; ok: boolean }[]).filter((r) => r.ok).map((r) => r.variant_id));
  return { done: ok.size, failed: list.filter((o) => !ok.has(o.v.id)).map(nameOf) };
}

// end the sale: back to the price before it (keep: keep today's price, with the old MRP back)
export async function endSale(list: SaleOpt[], keep = false): Promise<{ done: number; failed: string[] }> {
  if (isAdminDemo())
    return oneByOne(list, (o) => {
      const before = demoBefore.get(o.v.id);
      if (!before) return null;
      demoBefore.delete(o.v.id);
      const price = keep ? o.v.price : before.price;
      return { price, compare_at: before.compare_at != null && before.compare_at > price ? before.compare_at : null };
    });
  const { data, error } = await (await db()).rpc("admin_end_sale", { p_variants: list.map((o) => o.v.id), p_keep: keep });
  if (missing(error)) return oneByOne(list, (o) => (keep ? { price: o.v.price, compare_at: null } : endSaleOf(o.v)));
  if (error) throw error;
  const ok = new Set(((data ?? []) as { variant_id: string; ok: boolean }[]).filter((r) => r.ok).map((r) => r.variant_id));
  return { done: ok.size, failed: list.filter((o) => !ok.has(o.v.id)).map(nameOf) };
}

// "3 on sale. Not changed: A, B" for the notice after a batch
export function batchSaid(head: string, failed: string[], why = "") {
  if (!failed.length) return head;
  return `${head}. Not changed: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? ` and ${failed.length - 5} more` : ""}${why ? ` (${why})` : ""}.`;
}
