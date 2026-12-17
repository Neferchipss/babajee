// What stock-in starts on, so a box size is picked once and remembered.
// recent: box options stocked in, newest first. sizes: each product's box
// sizes, the first one made first.
export type BoxMemory = { recent: string[]; sizes: Map<string, number[]> };
type Box = { id: string; unit?: string | null; pack?: number };

// How many pieces an option's next stock starts with: the box it last came in;
// else the one any option of the product last came in; else the first size
// made for the product; 1 (loose) when it has no boxes. A size taken off the
// product's list is never started on. boxes: the product's own.
export function usualPack(unitId: string, productId: string, boxes: Box[], memory: BoxMemory): number {
  const sizes = memory.sizes.get(productId) ?? [];
  const on = new Map(boxes.filter((b) => b.unit && sizes.includes(b.pack ?? 1)).map((b) => [b.id, b]));
  const past = memory.recent.flatMap((id) => on.get(id) ?? []);
  return (past.find((b) => b.unit === unitId) ?? past[0])?.pack ?? sizes[0] ?? 1;
}
