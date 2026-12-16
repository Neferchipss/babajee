import type { AdminProduct } from "./admin-data";
import { adminApi } from "./admin-api";

// HSN code and GST rate set on a whole category at once (GST & HSN page, both
// designs). What each product had before is kept, so the change can be shown
// first ("12 of 40 already have a different code") and undone afterwards.
export type TaxPatch = { hsn?: string; gst_rate?: number };
export type TaxBefore = { id: string; name: string; hsn: string; gst_rate: number | null };

// what the products will be, field by field: "only missing" fills a field only
// where it's empty, otherwise the field is set on every product
function next(p: AdminProduct, patch: TaxPatch, onlyMissing: boolean) {
  const hsn = patch.hsn != null && (!onlyMissing || !p.hsn) ? patch.hsn : p.hsn;
  const gst_rate = patch.gst_rate != null && (!onlyMissing || p.gst_rate == null) ? patch.gst_rate : p.gst_rate;
  return { hsn, gst_rate };
}

// the products the change would touch, with what each has now
export function taxChanges(products: AdminProduct[], patch: TaxPatch, onlyMissing: boolean): TaxBefore[] {
  return products
    .filter((p) => {
      const n = next(p, patch, onlyMissing);
      return n.hsn !== p.hsn || n.gst_rate !== p.gst_rate;
    })
    .map((p) => ({ id: p.id, name: p.name, hsn: p.hsn, gst_rate: p.gst_rate }));
}

// how many of them already have a code or rate of their own that would be
// replaced (not just filled in)
export function overwrites(products: AdminProduct[], patch: TaxPatch) {
  return products.filter((p) => (patch.hsn != null && p.hsn && p.hsn !== patch.hsn) || (patch.gst_rate != null && p.gst_rate != null && p.gst_rate !== patch.gst_rate)).length;
}

async function each<T>(xs: T[], run: (x: T) => Promise<void>) {
  const failed: T[] = [];
  for (let i = 0; i < xs.length; i += 8) {
    await Promise.all(
      xs.slice(i, i + 8).map((x) =>
        run(x).catch(() => {
          failed.push(x);
        }),
      ),
    );
  }
  return failed;
}

// set it, product by product; returns what changed (for Undo) and the names
// of any that didn't save
export async function applyTax(products: AdminProduct[], patch: TaxPatch, onlyMissing: boolean) {
  const before = taxChanges(products, patch, onlyMissing);
  const byId = new Map(products.map((p) => [p.id, p]));
  const failed = await each(before, async (b) => {
    const n = next(byId.get(b.id)!, patch, onlyMissing);
    await adminApi().updateProduct(b.id, { hsn: n.hsn, gst_rate: n.gst_rate });
  });
  const bad = new Set(failed.map((f) => f.id));
  return { done: before.filter((b) => !bad.has(b.id)), failed: failed.map((f) => f.name) };
}

// put back what they had
export async function undoTax(before: TaxBefore[]) {
  const failed = await each(before, (b) => adminApi().updateProduct(b.id, { hsn: b.hsn, gst_rate: b.gst_rate }));
  return failed.map((f) => f.name);
}

// the toast after a category change: how many changed, and any that didn't
export function taxSaid(cat: string, done: number, failed: string[]) {
  const head = done ? `${cat}: ${done} product${done === 1 ? "" : "s"} changed` : `${cat}: nothing needed changing`;
  return failed.length ? `${head}. Not saved: ${failed.slice(0, 4).join(", ")}${failed.length > 4 ? ` and ${failed.length - 4} more` : ""}. Try those again.` : head;
}
