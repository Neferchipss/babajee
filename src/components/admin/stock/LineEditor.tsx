"use client";

import { type ReactNode, useMemo, useState } from "react";
import { formatPrice } from "@/lib/currency";
import { GST_BRACKETS } from "@/lib/gst";
import type { Candidate } from "@/lib/stock-in/match";
import { paisa, priceOf, priceTyping } from "@/lib/stock-in/price";
import { toast } from "@/components/admin/Toaster";
import { startingPrice } from "@/lib/stock-in/last-price";
import { pickable, useLineBoxes } from "./BoxPick";
import "./stockin.css";

// unit_price is NaN until a price has been typed: "not entered" is not the same as 0
export type Line = { variant_id: string; qty: number; unit_price: number; gst_rate: number };
export const priceEntered = (l: Line) => Number.isFinite(l.unit_price) && l.unit_price >= 0;

const BRACKETS: readonly number[] = GST_BRACKETS;

// What a set of lines comes to: the price before GST, the GST, and the total.
export function lineTotals(lines: Line[]) {
  let taxable = 0;
  let gst = 0;
  for (const l of lines) {
    const t = paisa(l.qty * (priceEntered(l) ? l.unit_price : 0));
    taxable += t;
    gst += paisa((t * l.gst_rate) / 100);
  }
  taxable = paisa(taxable);
  gst = paisa(gst);
  return { taxable, gst, total: paisa(taxable + gst) };
}

export const lineName = (c: Candidate | undefined) => (c ? (c.option ? `${c.product}, ${c.option}` : c.product) : "Unknown option");

// The lines of a bill: type to find an option (product, option or SKU), Enter
// adds the top match with quantity 1 and puts the cursor in its price; Enter
// in the price goes back to the search for the next line. Remove takes a line
// off at once, with Undo on the message.
export const FIND_ID = "sti-find-q";
const priceId = (variant_id: string) => `sti-price-${variant_id}`;
const focusSoon = (id: string) => setTimeout(() => (document.getElementById(id) as HTMLInputElement | null)?.select?.(), 0);

// A new line starts at the option's last buying price, when one is known: the
// price box holds it selected, so typing the bill's price replaces it. Shared
// by both designs' bill forms.
export function fillStartingPrice(variant_id: string, pack: number, onChange: (f: (prev: Line[]) => Line[]) => void, inputId: string) {
  void startingPrice(variant_id, pack).then((p) => {
    if (p == null) return;
    onChange((ls) => ls.map((l) => (l.variant_id === variant_id && !priceEntered(l) ? { ...l, unit_price: p } : l)));
    // still in its price box with nothing typed: select the filled price
    setTimeout(() => {
      const el = document.getElementById(inputId) as HTMLInputElement | null;
      if (el && document.activeElement === el && el.value === String(p)) el.select();
    }, 0);
  });
}
export default function LineEditor({
  catalogue,
  lines,
  onChange,
  onMade,
  gstOf,
  noteOf,
}: {
  catalogue: Candidate[];
  lines: Line[];
  onChange: (l: Line[] | ((prev: Line[]) => Line[])) => void;
  // a box made while typing this bill, to add to the catalogue
  onMade: (c: Candidate) => void;
  gstOf: (variant_id: string) => number;
  // a warning to show on a line, if any
  noteOf?: (variant_id: string) => string | null;
}) {
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(catalogue.map((c) => [c.variant_id, c])), [catalogue]);

  const { boxPick, startOn } = useLineBoxes({ catalogue, onMade, lines, onChange, priceId });

  const found = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return catalogue
      .filter((c) => {
        if (!pickable(c)) return false;
        const hay = `${c.product} ${c.option} ${c.sku ?? ""}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 8);
  }, [q, catalogue]);

  // it starts in the box it last came in, or loose
  const add = async (picked: Candidate) => {
    setQ("");
    const c = await startOn(picked);
    const id = c.variant_id;
    onChange((ls) => (ls.some((l) => l.variant_id === id) ? ls.map((l) => (l.variant_id === id ? { ...l, qty: l.qty + 1 } : l)) : [...ls, { variant_id: id, qty: 1, unit_price: NaN, gst_rate: gstOf(c.unit ?? id) }]));
    fillStartingPrice(id, c.pack ?? 1, onChange, priceId(id));
    focusSoon(priceId(id));
  };
  const remove = (i: number) => {
    const gone = lines[i];
    onChange(lines.filter((_, k) => k !== i));
    toast(`Removed ${lineName(byId.get(gone.variant_id))}`, {
      undo: () => onChange((ls) => (ls.some((l) => l.variant_id === gone.variant_id) ? ls : [...ls.slice(0, i), gone, ...ls.slice(i)])),
    });
  };
  const patch = (i: number, p: Partial<Line>) => onChange(lines.map((l, k) => (k === i ? { ...l, ...p } : l)));
  const t = lineTotals(lines);

  return (
    <div className="sti-lines">
      <div className="sti-find">
        <label className="adm-label">
          Add a product
          <input
            id={FIND_ID}
            className="adm-input"
            value={q}
            placeholder="Type a product, option or SKU"
            autoComplete="off"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (found[0]) void add(found[0]);
              }
            }}
          />
        </label>
        {q.trim() !== "" && (
          <ul className="sti-hits" aria-label="Matching products">
            {found.length === 0 && <li className="adm-muted adm-small sti-none">Nothing matches.</li>}
            {found.map((c) => (
              <li key={c.variant_id}>
                <button type="button" onClick={() => void add(c)}>
                  <span>{lineName(c)}</span>
                  {c.sku && <small className="adm-muted">{c.sku}</small>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {lines.length === 0 ? (
        <p className="adm-muted adm-small">No products yet. Search above and press Enter to add the first match.</p>
      ) : (
        <ul className="sti-rows">
          {lines.map((l, i) => (
            <Row key={l.variant_id} line={l} boxes={boxPick(l)} pack={byId.get(l.variant_id)?.pack ?? 1} name={lineName(byId.get(l.variant_id))} note={noteOf?.(l.variant_id) ?? null} onPatch={(p) => patch(i, p)} onRemove={() => remove(i)} />
          ))}
        </ul>
      )}

      {lines.length > 0 && (
        <div className="sti-totals" aria-live="polite">
          <div>
            <span>Before GST</span>
            <b>{formatPrice(t.taxable, { paise: true })}</b>
          </div>
          <div>
            <span>GST</span>
            <b>{formatPrice(t.gst, { paise: true })}</b>
          </div>
          <div className="is-total">
            <span>Total</span>
            <b>{formatPrice(t.total, { paise: true })}</b>
          </div>
          {lines.some((l) => !priceEntered(l)) && <p className="adm-small sti-voidnote">Type a price for every line.</p>}
          <p className="adm-muted adm-small">Prices start at the last buying price, when there is one. Check them and the total against the paper bill.</p>
        </div>
      )}
    </div>
  );
}

function Row({ line, boxes, name, pack, note, onPatch, onRemove }: { line: Line; boxes: ReactNode; name: string; pack: number; note: string | null; onPatch: (p: Partial<Line>) => void; onRemove: () => void }) {
  // the price is typed as text so "12." and "0.5" survive while typing
  const [price, setPrice] = useState(priceEntered(line) ? String(line.unit_price) : "");
  // a price set from outside (an uploaded sheet) shows in the box
  if (!Object.is(priceOf(price), line.unit_price)) setPrice(priceEntered(line) ? String(line.unit_price) : "");
  return (
    <li className="sti-row">
      <div className="sti-row-head">
        <span className="sti-row-name">
          {name}
        </span>
        <button type="button" className="adm-btn sti-x" aria-label={`Remove ${name}`} onClick={onRemove}>
          Remove
        </button>
      </div>
      {note && <p className="adm-small sti-voidnote" style={{ margin: 0 }}>{note}</p>}
      {boxes}
      {pack > 1 && line.qty > 0 && (
        <p className="adm-small adm-muted sti-pieces">
          = {(line.qty * pack).toLocaleString("en-IN")} pieces into stock
          {priceEntered(line) ? ` · ${formatPrice(line.unit_price / pack, { paise: true })} per piece before GST` : ""}
        </p>
      )}
      <div className="sti-row-grid">
        <label className="adm-label">
          {pack > 1 ? "Boxes" : "Qty"}
          <input
            className="adm-input"
            inputMode="numeric"
            value={line.qty ? String(line.qty) : ""}
            placeholder="0"
            onChange={(e) => onPatch({ qty: Number(e.target.value.replace(/\D/g, "")) })}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              focusSoon(priceId(line.variant_id));
            }}
          />
        </label>
        <label className="adm-label">
          {pack > 1 ? "Price per box before GST" : "Price before GST"}
          <input
            id={priceId(line.variant_id)}
            className="adm-input"
            inputMode="decimal"
            value={price}
            placeholder="₹0"
            onChange={(e) => {
              const v = e.target.value;
              if (!priceTyping(v)) return;
              setPrice(v);
              onPatch({ unit_price: priceOf(v) });
            }}
            onKeyDown={(e) => {
              // the next line, not the Post button
              if (e.key !== "Enter") return;
              e.preventDefault();
              focusSoon(FIND_ID);
            }}
          />
        </label>
        <label className="adm-label">
          GST
          <select className="adm-input" value={line.gst_rate} onChange={(e) => onPatch({ gst_rate: Number(e.target.value) })}>
            {[...new Set([...BRACKETS, line.gst_rate])]
              .sort((a, b) => a - b)
              .map((b) => (
                <option key={b} value={b}>
                  {b}%
                </option>
              ))}
          </select>
        </label>
      </div>
    </li>
  );
}
