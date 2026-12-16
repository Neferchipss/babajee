"use client";

import Link from "next/link";
import { adminHref } from "@/lib/admin-style";

// A product counts stock from 0 when it's created, so until stock is added
// it shows as sold out on the shop. These say so, with a link that opens the
// product's add-stock form straight away (both designs read ?manage=).

type Opt = { id: string; track_stock: boolean; stock_qty: number; unit_variant_id?: string | null };

// Stock › the product, its add-stock form open (on that option, if given);
// ?demo and ?look ride along
export function addStockHref(productId: string, variantId?: string) {
  return adminHref(`/admin/inventory/stock?product=${productId}&manage=${productId}${variantId ? `&opt=${variantId}` : ""}`);
}

// counted, but nothing in stock: sold out on the shop
const soldOut = (vs: Opt[]) => vs.filter((v) => !v.unit_variant_id && v.track_stock && v.stock_qty <= 0);

// For the "product added" message: toast(`${name} is on the shop. ${note.text}`, { link: note.link })
export function newProductStockNote(p: { id: string; variants: Opt[] }): { text: string; link: { label: string; href: string } } | null {
  const empty = soldOut(p.variants);
  if (!empty.length) return null;
  return { text: "Counts stock: shows as sold out until you add stock.", link: { label: "Add stock", href: addStockHref(p.id, empty.length === 1 ? empty[0].id : undefined) } };
}

// The same, as a line on a page or panel
export function NewProductStockNote({ product, className }: { product: { id: string; variants: Opt[] }; className?: string }) {
  const note = newProductStockNote(product);
  if (!note) return null;
  return (
    <p className={className ?? "adm-small"} role="status">
      {note.text} <Link href={note.link.href}>{note.link.label}</Link>
    </p>
  );
}
