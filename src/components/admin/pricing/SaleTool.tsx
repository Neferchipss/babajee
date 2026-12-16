"use client";

import { useEffect, useMemo, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { money } from "@/components/admin/ui";
import type { AdminCategory, AdminProduct, AdminVariant } from "@/lib/admin-data";
import { saleOf, type Priced } from "@/lib/percent-sale";
import { batchSaid, startSale, type SaleBefore } from "@/lib/percent-sale-db";

// "20% off" in one flow, in both designs: pick products (or a whole
// category), type the percentage, and each option sells for that less its
// regular price, with the regular price shown struck through. Ending the sale
// (Promotions › End sale) puts back the price it had before the sale. The
// search box ticks everything it finds with Enter.
type Opt = { p: AdminProduct; v: AdminVariant };
const loose = (p: AdminProduct) => p.variants.filter((v) => !v.unit_variant_id);
const nameOf = (o: Opt) => (loose(o.p).length > 1 ? `${o.p.name} · ${o.v.label}` : o.p.name);

export default function SaleTool({ products, cats, aronium, sales, onDone, onCancel, onDirty }: { products: AdminProduct[]; cats: AdminCategory[]; aronium?: boolean; sales?: Map<string, SaleBefore> | null; onDone: () => unknown; onCancel?: () => void; onDirty?: (dirty: boolean) => void }) {
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [pct, setPct] = useState("20");
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const all = useMemo(() => products.filter((p) => p.status !== "archived").flatMap((p) => loose(p).map((v) => ({ p, v }))), [products]);
  const words = q.trim().toLowerCase();
  const shown = all.filter((o) => (!cat || o.p.category_id === cat) && (!words || `${o.p.name} ${o.v.label} ${o.v.sku ?? ""} ${o.v.barcode ?? ""}`.toLowerCase().includes(words)));
  const n = Number(pct);
  // the price it sells for when not on a tool sale (with 0096); else the older rule
  const base = (v: AdminVariant): Priced => {
    const b = sales?.get(v.id);
    return b ? { price: b.price, compare_at: null } : sales ? { price: v.price, compare_at: null } : v;
  };
  const regularOf = (v: AdminVariant) => (base(v).compare_at != null && base(v).compare_at! > base(v).price ? base(v).compare_at! : base(v).price);
  const picked = all.filter((o) => ticked.has(o.v.id));
  const plan = picked.map((o) => ({ o, sale: saleOf(base(o.v), n) }));
  const ok = plan.filter((x) => x.sale);
  const why = !(n >= 1 && n <= 90) ? "Type a percentage from 1 to 90" : !picked.length ? "Tick the products to put on sale" : !ok.length ? "No saving on these after rounding" : "";
  const flip = (id: string) =>
    setTicked((t) => {
      const next = new Set(t);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allShownOn = shown.length > 0 && shown.every((o) => ticked.has(o.v.id));

  async function start() {
    setBusy(true);
    try {
      const { done, failed } = await startSale(
        ok.map((x) => x.o),
        n,
      );
      const head = `${n}% off ${done} item${done === 1 ? "" : "s"}: on sale now, regular price shown struck through`;
      if (failed.length) toastError(new Error(batchSaid(head, failed, "no saving after rounding, or not saved: try them again")));
      else toast(head);
      setTicked(new Set());
      onDirty?.(false);
      await onDone();
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }
  const tickShown = () =>
    setTicked((t) => {
      const next = new Set(t);
      for (const o of shown) if (allShownOn) next.delete(o.v.id);
      else next.add(o.v.id);
      return next;
    });
  useEffect(() => {
    onDirty?.(ticked.size > 0);
  }, [ticked, onDirty]);

  const btn = (pri = false) => (aronium ? `arc-btn${pri ? " is-pri" : ""}` : `adm-btn${pri ? " pri" : ""}`);
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <select className="adm-input" style={{ width: "auto" }} aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          className="adm-input"
          style={{ flex: "1 1 180px" }}
          type="search"
          placeholder="Find a product, SKU or barcode (Enter ticks them)"
          aria-label="Find products"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && shown.length) {
              e.preventDefault();
              if (!allShownOn) tickShown();
            }
          }}
        />
        <button type="button" className={btn()} disabled={!shown.length} title={!shown.length ? "Nothing matches the search" : undefined} onClick={tickShown}>
          {allShownOn ? "Untick these" : cat || words ? `Tick all ${shown.length} shown` : `Tick all ${shown.length}`}
        </button>
        {ticked.size > 0 && (
          <button type="button" className={btn()} onClick={() => setTicked(new Set())}>
            Clear {ticked.size} ticked
          </button>
        )}
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 260, overflow: "auto", border: "1px solid var(--adm-line, #ddd)", borderRadius: 6 }} aria-label="Products">
        {shown.slice(0, 400).map((o) => {
          const s = saleOf(base(o.v), n);
          return (
            <li key={o.v.id} style={{ padding: "6px 10px", borderTop: "1px solid var(--adm-line, #eee)" }}>
              <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer" }}>
                <input type="checkbox" checked={ticked.has(o.v.id)} onChange={() => flip(o.v.id)} />
                <span style={{ flex: 1 }}>{nameOf(o)}</span>
                <span className={aronium ? "arc-grey" : "adm-muted adm-small"}>
                  {s ? (
                    <>
                      <s>{money(regularOf(o.v))}</s> {money(s.price)}
                    </>
                  ) : (
                    money(o.v.price)
                  )}
                </span>
              </label>
            </li>
          );
        })}
        {!shown.length && <li style={{ padding: 10 }}>Nothing matches.</li>}
        {shown.length > 400 && <li style={{ padding: 10 }}>Showing 400 of {shown.length}: pick a category or search to narrow it.</li>}
      </ul>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input className="adm-input" style={{ width: 70 }} inputMode="numeric" aria-label="Percent off" value={pct} onChange={(e) => setPct(e.target.value.replace(/[^\d]/g, "").slice(0, 2))} />% off
        </label>
        <button type="button" className={btn(true)} disabled={busy || !!why} title={why || undefined} onClick={() => void start()}>
          {busy ? "Saving…" : `Start sale${ok.length ? ` on ${ok.length}` : ""}`}
        </button>
        {onCancel && (
          <button type="button" className={btn()} onClick={onCancel}>
            Cancel
          </button>
        )}
        <span className={aronium ? "arc-note" : "adm-muted adm-small"}>
          {why || `${ok.length} ticked: each sells for ${n}% less, rounded to the rupee, with its regular price struck through. End the sale any time to put today's price back.`}
        </span>
      </div>
    </div>
  );
}
