"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { adminApi } from "@/lib/admin-api";
import { boxLabel } from "@/lib/admin-data";
import { dropBoxSize, ensureBox, MAX_PIECES } from "@/lib/stock-in/boxes";
import type { Candidate } from "@/lib/stock-in/match";
import { boxMemory } from "@/lib/stock-in/db";
import { type BoxMemory, usualPack } from "@/lib/stock-in/usual";
import { toast, toastError } from "@/components/admin/Toaster";
import { fillStartingPrice, type Line } from "./LineEditor";
import "./boxpick.css";

const sorted = (sizes: number[]) => [...new Set(sizes)].sort((a, b) => a - b);

// How this stock comes: loose, or in one of the product's box sizes. "+ Add
// box" types how many pieces a box holds; it is saved on that product and
// picked at once. The same control on Add stock and on a bill's line, in both
// designs.
export function BoxPick({
  pack,
  sizes,
  taken,
  sold,
  name,
  busy,
  onPick,
  onAdd,
  onRemove,
}: {
  pack: number; // 1: loose
  sizes: number[];
  taken?: Set<number>; // already another line of this bill
  sold?: Set<number>; // boxes customers can buy: taken off on the product, not here
  name: string;
  busy?: boolean;
  onPick: (pack: number) => void;
  onAdd: (pack: number) => Promise<boolean>;
  onRemove: (pack: number) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const n = Number(text);
  const have = sizes.includes(n);
  const ok = Number.isInteger(n) && n >= 2 && n <= MAX_PIECES;
  const why = text === "" ? "Type how many pieces are in a box" : !ok ? `A box holds 2 to ${MAX_PIECES.toLocaleString("en-IN")} pieces` : taken?.has(n) ? `${boxLabel(n)} is already on this bill` : "";
  const close = () => (setAdding(false), setText(""));
  async function add() {
    if (why || busy) return;
    if (have) onPick(n);
    else if (!(await onAdd(n))) return;
    close();
  }
  return (
    <div className="bxp">
      <div className="bxp-row" role="radiogroup" aria-label={`How ${name} comes`}>
        {[1, ...sorted([...sizes, ...(pack > 1 ? [pack] : [])])].map((s) => {
          const dup = s !== pack && !!taken?.has(s);
          return (
            <button key={s} type="button" role="radio" aria-checked={s === pack} className={`bxp-chip ${s === pack ? "is-on" : ""}`} disabled={busy || dup} title={dup ? "Already another line on this bill" : undefined} onClick={() => s !== pack && onPick(s)}>
              {s === 1 ? "Loose" : boxLabel(s)}
            </button>
          );
        })}
        <button type="button" className="bxp-chip is-add" aria-expanded={adding} disabled={busy} onClick={() => (adding ? close() : setAdding(true))}>
          {adding ? "Close" : "+ Add box"}
        </button>
      </div>
      {adding && (
        <div className="bxp-new">
          <label>
            <span>Pieces in a box</span>
            <input
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={text}
              placeholder="e.g. 50"
              onChange={(e) => setText(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  // adds the box, not the stock
                  e.preventDefault();
                  void add();
                } else if (e.key === "Escape") {
                  // closes this, not the dialog around it
                  e.preventDefault();
                  e.stopPropagation();
                  close();
                }
              }}
            />
          </label>
          <button type="button" className="bxp-chip is-on" disabled={busy || !!why} title={why || undefined} onClick={() => void add()}>
            {busy ? "Saving" : have ? `Use ${boxLabel(n)}` : ok ? `Save ${boxLabel(n)}` : "Save box"}
          </button>
          <small>{text !== "" && why ? why : "Saved for this product only. Customers don't see it."}</small>
          {sizes.length > 0 && (
            <div className="bxp-saved">
              <span>Saved:</span>
              {sorted(sizes).map((s) => (
                <button key={s} type="button" className="bxp-chip" disabled={busy || sold?.has(s)} aria-label={`Remove ${boxLabel(s)}`} title={sold?.has(s) ? "Customers can buy this box: take it off on the product's page" : "Take it off the list. Stock already added stays."} onClick={() => onRemove(s)}>
                  {boxLabel(s)} ×
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Saving and removing a size, with its notices. put: the list on screen.
export async function saveSize(productId: string, pieces: number) {
  await adminApi().saveBoxSize(productId, { pieces });
  toast(`${boxLabel(pieces)} saved for this product`);
}
export async function removeSize(productId: string, pieces: number, put: (f: (sizes: number[]) => number[]) => void) {
  try {
    const back = await dropBoxSize(productId, pieces);
    put((s) => s.filter((x) => x !== pieces));
    toast(`${boxLabel(pieces)} taken off the list. Stock already added stays.`, { undo: () => void back().then(() => put((s) => sorted([...s, pieces])), toastError) });
  } catch (e) {
    toastError(e);
  }
}

// A bill's lines in boxes: picking a size turns the line into that box of the
// same option (its price starts again, as it is now for a box). startOn: what
// a product added to the bill starts as: the box it last came in (usual.ts).
// Shared by both designs' bill forms.
export function useLineBoxes({ catalogue, onMade, lines, onChange, priceId }: { catalogue: Candidate[]; onMade: (c: Candidate) => void; lines: Line[]; onChange: (f: (prev: Line[]) => Line[]) => void; priceId: (variant_id: string) => string }) {
  const [memory, setMemory] = useState<BoxMemory | null>(null);
  const [busy, setBusy] = useState("");
  // a product added before this is read waits for it
  const reading = useRef<Promise<BoxMemory> | null>(null);
  useEffect(() => {
    const none = (e: unknown): BoxMemory => (toastError(e), { recent: [], sizes: new Map() });
    reading.current = boxMemory().catch(none);
    void reading.current.then(setMemory);
  }, []);
  const byId = useMemo(() => new Map(catalogue.map((c) => [c.variant_id, c])), [catalogue]);
  const unitOf = (c: Candidate) => c.unit ?? c.variant_id;
  const put = (productId: string) => (f: (s: number[]) => number[]) => setMemory((m) => (m ? { ...m, sizes: new Map(m.sizes).set(productId, f(m.sizes.get(productId) ?? [])) } : m));
  // a box used on this bill is the one to start on if it's added again
  const used = (id: string) => setMemory((m) => (m ? { ...m, recent: [id, ...m.recent.filter((x) => x !== id)] } : m));

  // A box found by its own code stays that box; with no boxes, loose.
  async function startOn(c: Candidate): Promise<Candidate> {
    if (c.unit || !c.product_id) return c;
    const m = memory ?? (await reading.current);
    if (!m) return c;
    const family = catalogue.filter((x) => x.product_id === c.product_id);
    const pack = usualPack(
      c.variant_id,
      c.product_id,
      family.map((x) => ({ id: x.variant_id, unit: x.unit, pack: x.pack })),
      m,
    );
    if (pack === 1) return c;
    const have = family.find((x) => x.unit === c.variant_id && x.pack === pack);
    if (have) return have;
    try {
      const made = await ensureBox(c.product_id, c.variant_id, pack);
      onMade(made);
      return made;
    } catch (e) {
      toastError(e);
      return c;
    }
  }


  async function turn(from: Candidate, pack: number) {
    const unit = unitOf(from);
    let to = pack === 1 ? byId.get(unit) : catalogue.find((c) => c.unit === unit && c.pack === pack);
    if (!to) {
      to = await ensureBox(from.product_id!, unit, pack);
      onMade(to);
    }
    const id = to.variant_id;
    if (pack > 1) used(id);
    onChange((ls) => (ls.some((l) => l.variant_id === id) ? ls : ls.map((l) => (l.variant_id === from.variant_id ? { ...l, variant_id: id, unit_price: NaN } : l))));
    setTimeout(() => (document.getElementById(priceId(id)) as HTMLInputElement | null)?.select(), 0);
    fillStartingPrice(id, pack, onChange, priceId(id));
  }
  async function run(id: string, work: () => Promise<unknown>) {
    setBusy(id);
    try {
      await work();
      return true;
    } catch (e) {
      toastError(e);
      return false;
    } finally {
      setBusy("");
    }
  }

  // the picker for one line, or null for a line whose product isn't known
  const boxPick = (line: Line) => {
    const c = byId.get(line.variant_id);
    const productId = c?.product_id;
    if (!c || !productId) return null;
    const unit = unitOf(c);
    const family = catalogue.filter((x) => x.unit === unit);
    const others = lines.filter((l) => l.variant_id !== line.variant_id).map((l) => byId.get(l.variant_id));
    return (
      <BoxPick
        pack={c.pack ?? 1}
        sizes={memory?.sizes.get(productId) ?? []}
        taken={new Set(others.filter((x) => x && unitOf(x) === unit).map((x) => x!.pack ?? 1))}
        sold={new Set(family.filter((x) => x.sold).map((x) => x.pack ?? 1))}
        name={c.product}
        busy={busy !== ""}
        onPick={(pack) => void run(line.variant_id, () => turn(c, pack))}
        onAdd={(pack) =>
          run(line.variant_id, async () => {
            await saveSize(productId, pack);
            put(productId)((s) => sorted([...s, pack]));
            await turn(c, pack);
          })
        }
        onRemove={(pack) => void removeSize(productId, pack, put(productId))}
      />
    );
  };
  return { boxPick, startOn };
}

// What the search of a bill offers: the options. A box is picked on its line,
// so it is only found by its own code.
export const pickable = (c: Candidate) => !c.unit || !!c.sku;
