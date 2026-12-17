// The buying price a new line starts with, before GST: for loose pieces the
// option's average, for a box what that box cost last time. null when none is
// known or it can't be read.
export async function startingPrice(variantId: string, pack = 1): Promise<number | null> {
  try {
    const p = pack > 1 ? await (await import("./db")).lastBoxPrice(variantId) : (await (await import("@/lib/orders-db")).getPurchases([variantId])).get(variantId)?.purchase;
    return p == null || !Number.isFinite(p) || p < 0 ? null : Math.round(p * 100) / 100;
  } catch {
    return null;
  }
}
