// The buying price a new bill line starts with: the option's average buying
// price before GST. Loose pieces only (a box line waits for its typed price);
// null when none is known or it can't be read.
export async function startingPrice(variantId: string, pack = 1): Promise<number | null> {
  if (pack > 1) return null;
  try {
    const { getPurchases } = await import("@/lib/orders-db");
    const p = (await getPurchases([variantId])).get(variantId)?.purchase;
    return p == null || !Number.isFinite(p) || p < 0 ? null : Math.round(p * 100) / 100;
  } catch {
    return null;
  }
}
