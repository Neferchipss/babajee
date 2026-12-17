import { adminApi } from "@/lib/admin-api";
import { boxLabel } from "@/lib/admin-data";
import type { Candidate } from "./match";

// How a product's stock arrives in boxes. Its box sizes are kept with the
// product (product_box_sizes, 0065) and offered wherever it is stocked in. The
// first lot in a size makes the option's box (0061): the bill keeps the box
// price and its GST to the paisa, and the stock and the average buying price
// move on the loose pieces. A box made here is not on sale: selling by the box
// is its own switch, on the product.

// the biggest box the database takes (0065)
export const MAX_PIECES = 100000;

// the option's box of this many pieces, made (off sale) if it has none yet
export async function ensureBox(productId: string, unitId: string, pieces: number): Promise<Candidate> {
  const api = adminApi();
  const read = async () => {
    const p = await api.getProduct(productId);
    const unit = p?.variants.find((v) => v.id === unitId);
    if (!p || !unit) throw new Error("This product has changed. Reload the page and try again.");
    return { p, unit, box: p.variants.find((v) => v.unit_variant_id === unitId && v.pack_of === pieces) };
  };
  let now = await read();
  if (!now.box) {
    const many = now.p.variants.filter((v) => !v.unit_variant_id).length > 1;
    await api.upsertVariant(productId, {
      label: many ? `${now.unit.label} · ${boxLabel(pieces)}` : boxLabel(pieces),
      // what it would sell for if it's ever put on sale
      price: Math.round(now.unit.price * pieces * 100) / 100,
      is_visible: false,
      sort_order: now.p.variants.length,
      unit_variant_id: unitId,
      pack_of: pieces,
    });
    now = await read();
  }
  if (!now.box) throw new Error("The box couldn't be added. Try again.");
  return { variant_id: now.box.id, product: now.p.name, option: now.box.label, sku: now.box.sku, pack: pieces, product_id: productId, unit: unitId, sold: now.box.is_visible };
}

// Takes a size off the product's list; stock already added in it stays.
// Returns what puts it back.
export async function dropBoxSize(productId: string, pieces: number) {
  const api = adminApi();
  const was = (await api.listBoxSizes(productId)).find((s) => s.pieces === pieces);
  await api.deleteBoxSize(productId, pieces);
  return () => api.saveBoxSize(productId, was ?? { pieces });
}
