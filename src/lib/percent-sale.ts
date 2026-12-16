// A "20% off" sale in one go (Promotions, both designs): each option picked
// keeps its regular price as the MRP shown struck through, and sells for that
// less the percentage, to the rupee. Ending the sale puts the regular price
// back and takes the struck-through MRP away, so it undoes itself.
// An option already on offer counts its MRP as the regular price, so a second
// sale is off the regular price, not off the sale price.

export type Priced = { price: number; compare_at: number | null };

// the price it normally sells for
export const regularOf = (v: Priced) => (v.compare_at != null && v.compare_at > v.price ? v.compare_at : v.price);

// the sale price: the regular price less pct%, to the rupee, at least ₹1
export function salePrice(regular: number, pct: number) {
  return Math.max(1, Math.round(regular * (1 - pct / 100)));
}

// what to save on one option for pct% off; null when it can't go on sale
// (no price, a percentage outside 1-90, or no saving after rounding)
export function saleOf(v: Priced, pct: number): Priced | null {
  const regular = regularOf(v);
  if (!(regular > 0) || !(pct >= 1 && pct <= 90)) return null;
  const price = salePrice(regular, pct);
  return price < regular ? { price, compare_at: regular } : null;
}

// ending the sale: back to the regular price, no struck-through MRP
export function endSaleOf(v: Priced): Priced {
  return { price: regularOf(v), compare_at: null };
}

// Edit prices (Price lists, both designs): up or down by pct%, then rounded
// to the next (higher) or previous (lower) multiple of `to` rupees (0: to the
// paisa). Never below ₹0.
export type PriceChange = { up: boolean; by: number; to: number; higher: boolean };
export function changedPrice(price: number, c: PriceChange) {
  const x = price * (1 + ((c.up ? 1 : -1) * c.by) / 100);
  if (!c.to) return Math.max(0, Math.round(x * 100) / 100);
  return Math.max(0, (c.higher ? Math.ceil(x / c.to - 1e-9) : Math.floor(x / c.to + 1e-9)) * c.to);
}
