"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import type { AdminProduct, AdminVariant } from "@/lib/admin-data";
import { toast, toastError } from "@/components/admin/Toaster";
import { askDiscard } from "@/components/admin/ui";
import { adminHref } from "@/lib/admin-style";
import { formatPrice } from "@/lib/currency";
import { dayLabel } from "@/lib/dates";
import { GST_BRACKETS } from "@/lib/gst";
import { nextAverage } from "@/lib/stock-in/average";
import type { Supplier } from "@/lib/stock-in/db";
import { paisa, priceOf, priceTyping } from "@/lib/stock-in/price";
import { ensureBox } from "@/lib/stock-in/boxes";
import { boxMemory } from "@/lib/stock-in/db";
import { startingPrice } from "@/lib/stock-in/last-price";
import { type BoxMemory, usualPack } from "@/lib/stock-in/usual";
import { adminApi } from "@/lib/admin-api";
import { BoxPick, removeSize, saveSize } from "./BoxPick";
import "./stock.css";

const BRACKETS = GST_BRACKETS;
const today = () => new Date().toLocaleDateString("en-CA");
const NEW_SUPPLIER = "__new";

type Open = { id: string; mode: "add" | "correct" } | null;

// Stock of a product, option by option: the count, the average buying price,
// and the two ways to change it. Adding stock posts a receipt (a bill when it
// has a supplier and a bill number); correcting a count needs a reason.
// Boxes (0061) aren't rows of their own: adding stock lets you pick loose
// pieces or one of the product's box sizes, and add a size there and then.
// focus: show just that option, with
// its form open (a Stock row); a product with one option opens straight on
// Add stock too, and so does one with several when one of them has no stock
// yet (a new product: its first stock is the opening count).
// onDirty: told when something typed here isn't saved yet, so the dialog
// around it can ask before closing (pass it on as the Dialog's `dirty`).
// Without onDirty the form guards itself: Escape on the dialog it sits in
// asks first. unit: open Add stock on that box size (a row's "Add boxes"):
// how many pieces, or a box option's id.
export default function ProductStock({
  product,
  rules,
  onChanged,
  focus,
  start,
  unit,
  onDirty,
}: {
  product: AdminProduct;
  rules: { rate: number };
  onChanged: () => void;
  focus?: string;
  start?: "add" | "correct";
  unit?: string;
  onDirty?: (dirty: boolean) => void;
}) {
  const loose = product.variants.filter((v) => !v.unit_variant_id && (!focus || v.id === focus));
  const [open, setOpen] = useState<Open>(() => {
    const empty = loose.find((v) => !v.track_stock || v.stock_qty <= 0);
    const first = focus && loose.length ? focus : loose.length === 1 ? loose[0].id : empty?.id;
    return first ? { id: first, mode: start ?? "add" } : null;
  });
  const [avg, setAvg] = useState<Map<string, number | null>>(new Map());
  const [avgRead, setAvgRead] = useState(false);
  const ids = product.variants.map((v) => v.id).join(",");
  const counts = product.variants.map((v) => `${v.stock_qty}${v.track_stock ? "t" : "u"}`).join(",");
  const many = product.variants.filter((v) => !v.unit_variant_id).length > 1;
  const boxesOf = (v: AdminVariant) => product.variants.filter((b) => b.unit_variant_id === v.id).sort((a, b) => a.pack_of - b.pack_of);
  // the product's box sizes; until they're read, the boxes its options have
  const [read, setRead] = useState<number[] | null>(null);
  const sizes = read ?? [...new Set(product.variants.filter((b) => b.unit_variant_id).map((b) => b.pack_of))].sort((x, y) => x - y);
  const putSizes = (f: (s: number[]) => number[]) => setRead((s) => f(s ?? sizes));
  useEffect(() => {
    let live = true;
    adminApi()
      .listBoxSizes(product.id)
      .then((s) => live && setRead(s.map((x) => x.pieces).sort((x, y) => x - y)), () => {});
    return () => {
      live = false;
    };
  }, [product.id]);
  // what came in before, for the size to start on (usual.ts); read again when
  // a count moves. The form waits for it, so the size can't change under what's
  // being typed; unread, it starts loose.
  const [memory, setMemory] = useState<BoxMemory | null>(null);
  useEffect(() => {
    let live = true;
    boxMemory(product.id).then(
      (m) => live && setMemory(m),
      () => live && setMemory((m) => m ?? { recent: [], sizes: new Map() }),
    );
    return () => {
      live = false;
    };
  }, [product.id, counts]);
  const made = memory?.sizes.get(product.id) ?? [];
  const usual = (v: AdminVariant) =>
    usualPack(
      v.id,
      product.id,
      product.variants.map((b) => ({ id: b.id, unit: b.unit_variant_id, pack: b.pack_of })),
      // sizes added or taken off here since it was read
      { recent: memory?.recent ?? [], sizes: new Map([[product.id, read ? [...made.filter((n) => read.includes(n)), ...read.filter((n) => !made.includes(n))] : made]]) },
    );
  const askedPack = unit ? (product.variants.find((b) => b.id === unit)?.pack_of ?? (Number(unit) > 1 ? Number(unit) : 1)) : null;
  // full boxes of the biggest size + loose pieces, for a product that comes in boxes
  const asBoxes = (v: AdminVariant) => {
    const big = Math.max(0, ...sizes);
    if (!big || !v.track_stock || v.stock_qty < big) return "";
    const full = Math.floor(v.stock_qty / big);
    const rest = v.stock_qty - full * big;
    return `= ${full} box${full === 1 ? "" : "es"} of ${big}${rest ? ` + ${rest} loose` : ""}`;
  };

  // the average buying price lives with the costs; read again when a count moves
  useEffect(() => {
    let live = true;
    import("@/lib/orders-db")
      .then((m) => m.getPurchases(ids ? ids.split(",") : []))
      .then((c) => live && (setAvg(new Map([...c].map(([id, p]) => [id, p.purchase]))), setAvgRead(true)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [ids, counts]);

  // typed and not saved, per open form
  const [typed, setTyped] = useState(false);
  const dirty = typed;
  const onDirtyRef = useRef(onDirty);
  useEffect(() => {
    onDirtyRef.current = onDirty;
  });
  useEffect(() => {
    onDirtyRef.current?.(dirty);
  }, [dirty]);
  // closed with nothing kept: the dialog around it isn't holding anything
  useEffect(() => () => onDirtyRef.current?.(false), []);
  // nobody listening: Escape on the dialog around this asks first
  const self = useRef<HTMLElement>(null);
  const dirtyRef = useRef(dirty);
  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);
  const guarded = !!onDirty;
  useEffect(() => {
    if (guarded) return;
    const d = self.current?.closest("dialog");
    if (!d) return;
    const cancel = (e: Event) => {
      if (!askDiscard(dirtyRef.current)) e.preventDefault();
    };
    d.addEventListener("cancel", cancel);
    return () => d.removeEventListener("cancel", cancel);
  }, [guarded]);
  // switching to the other form (or another option) drops what was typed: ask
  const pick = (id: string, mode: "add" | "correct") => {
    if (open?.id === id && open.mode === mode) return;
    if (!askDiscard(dirty)) return;
    setTyped(false);
    setOpen({ id, mode });
  };
  const done = () => {
    setTyped(false);
    // a single option stays open for the next lot; a list folds away
    if (!focus && loose.length > 1) setOpen(null);
    onChanged();
  };

  return (
    <section className="ape-fields stk" ref={self}>
      <h3>Stock</h3>
      <ul className="stk-list">
        {loose.map((v) => {
          const a = avg.get(v.id);
          const boxes = boxesOf(v);
          const mode = open?.id === v.id ? open.mode : null;
          return (
            <li key={v.id} className="stk-opt">
              <div className="stk-head">
                <span className="stk-name">{many ? v.label : "In stock"}</span>
                <b className={`stk-count ${v.track_stock ? (v.stock_qty <= 0 ? "is-out" : "") : "is-none"}`}>{v.track_stock ? v.stock_qty : "Not counted yet"}</b>
              </div>
              {asBoxes(v) && <small className="stk-avg">{asBoxes(v)}</small>}
              {v.track_stock && v.stock_qty < 0 && (
                <p className="stk-neg" role="alert">
                  Below zero: {Math.abs(v.stock_qty)} more sold than were counted in. Add the stock that came in, or count it again with a stock adjustment.
                </p>
              )}
              <small className="stk-avg">
                {a != null ? `Purchase price ${formatPrice(a, { paise: true })} (excl. GST), average` : "No buying price yet"}
                {sizes.length > 0 ? ` · comes in ${sizes.map((s) => `boxes of ${s}`).join(", ")}` : ""}
              </small>
              <div className="stk-tabs" role="tablist" aria-label={`Change the stock of ${many ? v.label : product.name}`}>
                <button type="button" role="tab" aria-selected={mode === "add"} className={mode === "add" ? "is-on" : ""} onClick={() => pick(v.id, "add")}>
                  + Add stock
                </button>
                <button type="button" role="tab" aria-selected={mode === "correct"} className={mode === "correct" ? "is-on" : ""} onClick={() => pick(v.id, "correct")}>
                  Stock adjustment
                </button>
              </div>
              {mode === "add" && askedPack === null && !memory && <p className="stk-avg">Loading</p>}
              {mode === "add" && (askedPack !== null || memory) && <AddStock key={`add-${v.id}`} product={product} variant={v} boxes={boxes} sizes={sizes} onSizes={putSizes} startPack={askedPack ?? usual(v)} average={a ?? null} opening={avgRead && a == null && (!v.track_stock || v.stock_qty === 0)} defaultRate={product.gst_rate ?? rules.rate} onDone={done} onTyped={setTyped} />}
              {mode === "correct" && <CorrectCount key={`fix-${v.id}`} variant={v} boxSizes={[...sizes].sort((a, b) => b - a)} onDone={done} onTyped={setTyped} />}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// opening: nothing ever came in for this option (no count, no buying price),
// so what's typed is its opening stock: how many are on the shelf now
function AddStock({ product, variant: v, boxes, sizes, onSizes, startPack, average, opening, defaultRate, onDone, onTyped }: { product: AdminProduct; variant: AdminVariant; boxes: AdminVariant[]; sizes: number[]; onSizes: (f: (s: number[]) => number[]) => void; startPack: number; average: number | null; opening?: boolean; defaultRate: number; onDone: () => void; onTyped: (typed: boolean) => void }) {
  // how it came: loose (1), or so many pieces to a box
  const [pack, setPack] = useState(startPack);
  const [saving, setSaving] = useState(false);
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  // the typed price is for one piece, or for all the pieces together
  const [per, setPer] = useState<"each" | "all">("each");
  // the typed price has GST added on top of it, or already inside it
  const [incl, setIncl] = useState(false);
  const [rate, setRate] = useState(defaultRate);
  const [supplier, setSupplier] = useState("");
  const [newName, setNewName] = useState("");
  const [billNo, setBillNo] = useState("");
  const [date, setDate] = useState(today());
  const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
  const [busy, setBusy] = useState(false);
  // the bill typed for the last lot stays for the next one: not "unsaved" until it changes
  const [kept, setKept] = useState("");
  const billKey = `${supplier}|${newName.trim()}|${billNo.trim()}`;
  // a price filled in from the last box like it: not typed work until changed
  const [filled, setFilled] = useState("");
  const typedNow = qty !== "" || (price.trim() !== "" && price !== filled) || (billKey !== "||" && billKey !== kept);
  useEffect(() => {
    onTyped(typedNow);
  }, [typedNow, onTyped]);

  useEffect(() => {
    let live = true;
    import("@/lib/stock-in/db")
      .then((m) => m.listSuppliers())
      .then((s) => live && setSuppliers(s.filter((x) => x.active)))
      .catch(() => live && setSuppliers([]));
    return () => {
      live = false;
    };
  }, []);

  // the option's own box of that size: made when its first lot is added
  const boxId = boxes.find((b) => b.pack_of === pack)?.id ?? "";
  const box = pack > 1;
  // lots added on this form: the next one starts at the same box's price again
  const [lots, setLots] = useState(0);
  const priceNow = useRef(price);
  useEffect(() => {
    priceNow.current = price;
  }, [price]);
  useEffect(() => {
    if (!boxId || pack <= 1) return;
    let live = true;
    void startingPrice(boxId, pack).then((last) => {
      if (!live || last == null || priceNow.current.trim() !== "") return;
      setPer("each");
      setIncl(false);
      setFilled(String(last));
      setPrice(String(last));
    });
    return () => {
      live = false;
    };
  }, [boxId, pack, lots]);
  const choose = (n: number) => {
    // a price each is for the other size: what a piece cost isn't what a box
    // cost. A total is for the whole lot, so it stays.
    if (n !== pack && per === "each") {
      setPrice("");
      setFilled("");
    }
    setPack(n);
  };
  const addSize = async (n: number) => {
    setSaving(true);
    try {
      await saveSize(product.id, n);
      onSizes((s) => [...new Set([...s, n])].sort((x, y) => x - y));
      choose(n);
      return true;
    } catch (e) {
      toastError(e);
      return false;
    } finally {
      setSaving(false);
    }
  };
  const unitWord = box ? `box${Number(qty) === 1 ? "" : "es"} of ${pack}` : "";
  const q = Math.round(Number(qty));
  // pieces into stock: a box adds its pieces (0061)
  const pieces = q * pack;
  const noPrice = price.trim() === "";
  const typed = priceOf(price);
  // the database keeps one piece's (or one box's) price, to the paisa
  const typedEach = per === "each" ? typed : q > 0 ? typed / q : NaN;
  // stock and profit work on the price before GST, so take the GST out when it's inside
  const p = paisa(incl ? (typedEach * 100) / (100 + rate) : typedEach);
  const priced = !noPrice && Number.isFinite(p) && p >= 0;
  const hasSupplier = supplier === NEW_SUPPLIER ? newName.trim() !== "" : supplier !== "";
  const bill = hasSupplier && billNo.trim() !== "";
  // half a bill (a supplier without a number, or the other way round) isn't posted as no bill
  const halfBill = !bill && (hasSupplier || billNo.trim() !== "");
  // no bill: the price may be left out (0088); a bill needs it
  const valid = q > 0 && (priced || (noPrice && !bill)) && !halfBill;
  const why =
    q <= 0
      ? "Type how many came in."
      : halfBill
        ? hasSupplier
          ? "Type the bill number, or clear the supplier to add it without a bill."
          : "Choose the supplier, or clear the bill number to add it without a bill."
        : bill && noPrice
          ? "Type the price from the bill."
          : !noPrice && !priced
            ? "Check the price."
            : "";
  const held = v.track_stock ? v.stock_qty : 0;
  const preview = valid && priced ? nextAverage(held, average, pieces, paisa(p / pack)) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      const m = await import("@/lib/stock-in/db");
      let supplierId: string | null = supplier && supplier !== NEW_SUPPLIER ? supplier : null;
      if (bill && supplier === NEW_SUPPLIER) supplierId = await m.saveSupplier({ name: newName.trim() });
      const rid = await m.postReceipt({
        kind: bill ? "bill" : "quick",
        supplier_id: bill ? supplierId : null,
        bill_no: bill ? billNo.trim() : "",
        bill_date: date || undefined,
        lines: [
          {
            variant_id: box ? boxId || (await ensureBox(product.id, v.id, pack)).variant_id : v.id,
            qty: q,
            unit_price: priced ? p : null,
            gst_rate: rate,
          },
        ],
      });
      // one line was posted: more on the receipt means it joined a bill already posted
      const joined = bill
        ? await m.getReceipt(rid).then(
            (r) => (r.lines.length > 1 ? r : null),
            () => null,
          )
        : null;
      const what = box ? `${q} ${unitWord} (${pieces} pieces)` : `${q}`;
      // its receipt, to open; one of its own (not joined to a bill) can be undone
      const link = { label: bill ? "Open the bill" : "Open the receipt", href: adminHref(`/admin/inventory/purchases/bill?id=${rid}`) };
      const undo = joined
        ? undefined
        : async () => {
            try {
              await m.voidReceipt(rid);
              toast(`Undone: ${what} taken back off stock`);
              onDone();
            } catch (x) {
              toastError(x);
            }
          };
      toast(
        joined
          ? `Added ${what} to bill ${joined.bill_no} (posted ${dayLabel(new Date(joined.created_at).toLocaleDateString("en-CA"))})`
          : bill
            ? `Added ${what} to bill ${billNo.trim()}`
            : `Added ${what} to stock${priced ? "" : ". No price given, so the buying price stays as it was."}`,
        { link, undo: undo && (() => void undo()) },
      );
      setQty("");
      setPrice("");
      setFilled("");
      setLots((n) => n + 1);
      setKept(billKey);
      setBusy(false);
      onDone();
    } catch (x) {
      toastError(x);
      setBusy(false);
    }
  }

  // rupees, with paise only when there are some
  const r = (x: number) => formatPrice(x, { paise: Math.round(x * 100) % 100 !== 0 });
  const before = priced ? paisa(q * p) : 0;
  const gst = paisa((before * rate) / 100);
  const from = Math.max(held, 0);
  const claimable = bill && !!(suppliers ?? []).find((s) => s.id === supplier)?.gstin;
  const per1 = box ? "box" : "piece";

  return (
    <form className="stk-form" onSubmit={submit}>
      {/* 0. how it came: loose, or a box size (added here, kept on the product) */}
      <div className="ape-field">
        <span>How it comes</span>
        <BoxPick
          pack={pack}
          sizes={sizes}
          sold={new Set(product.variants.filter((b) => b.unit_variant_id && b.is_visible).map((b) => b.pack_of))}
          name={product.name}
          busy={busy || saving}
          onPick={choose}
          onAdd={addSize}
          onRemove={(n) => void removeSize(product.id, n, onSizes).then(() => n === pack && choose(1))}
        />
      </div>
      {/* 1. how many, and what they cost */}
      <div className="stk-row">
        <label className="ape-field stk-qty">
          <span>{opening ? (box ? "Opening stock: boxes you have" : "Opening stock: how many you have") : box ? "How many boxes" : "How many"}</span>
          <input inputMode="numeric" value={qty} placeholder="0" autoFocus onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))} />
        </label>
        <div className="ape-field stk-price">
          <span id={`stk-p-${v.id}`}>
            {`Price ${incl ? "incl." : "excl."} GST`}
            {noPrice && !bill ? " (optional)" : ""}
          </span>
          <div className="stk-pricebox">
            <input aria-labelledby={`stk-p-${v.id}`} inputMode="decimal" value={price} placeholder="₹0" onChange={(e) => priceTyping(e.target.value) && setPrice(e.target.value)} />
            <div className="stk-seg" role="group" aria-label="The price is for">
              <button type="button" className={per === "each" ? "is-on" : ""} aria-pressed={per === "each"} onClick={() => setPer("each")}>
                each
              </button>
              <button type="button" className={per === "all" ? "is-on" : ""} aria-pressed={per === "all"} onClick={() => setPer("all")}>
                total
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. GST: only matters once there's a price (the product's rate, exclusive) */}
      {!noPrice && (
        <div className="ape-field stk-gst">
          <span id={`stk-g-${v.id}`}>GST</span>
          <div className="stk-gstrow">
            <select aria-labelledby={`stk-g-${v.id}`} value={rate} onChange={(e) => setRate(Number(e.target.value))}>
              {BRACKETS.map((b) => (
                <option key={b} value={b}>
                  {b}%
                </option>
              ))}
            </select>
            <div className="stk-seg stk-seg--alone" role="group" aria-label="Is the price inclusive or exclusive of GST?">
              <button type="button" className={!incl ? "is-on" : ""} aria-pressed={!incl} onClick={() => setIncl(false)}>
                Exclusive
              </button>
              <button type="button" className={incl ? "is-on" : ""} aria-pressed={incl} onClick={() => setIncl(true)}>
                Inclusive
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. the supplier bill, only when there is one */}
      <details className="stk-bill" open={supplier !== "" || billNo !== ""}>
        <summary>From a supplier bill? {bill ? <b>{billNo.trim()}</b> : <small>add it to claim the GST</small>}</summary>
        <div className="stk-bill-body">
          <label className="ape-field">
            <span>Supplier</span>
            <select value={supplier} onChange={(e) => setSupplier(e.target.value)}>
              <option value="">Choose…</option>
              {(suppliers ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value={NEW_SUPPLIER}>New supplier…</option>
            </select>
          </label>
          {supplier === NEW_SUPPLIER && (
            <label className="ape-field">
              <span>New supplier name</span>
              <input value={newName} placeholder="Supplier name" onChange={(e) => setNewName(e.target.value)} />
            </label>
          )}
          <div className="stk-grid">
            <label className="ape-field">
              <span>Bill no.</span>
              <input value={billNo} placeholder="e.g. 4471" onChange={(e) => setBillNo(e.target.value)} />
            </label>
            <label className="ape-field">
              <span>Bill date</span>
              <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>
          {bill && !claimable && <p className="ape-hint stk-hint">This supplier has no GSTIN, so the GST can&apos;t be claimed.</p>}
        </div>
      </details>

      {/* 4. what happens, in three lines */}
      {valid && !priced && (
        <dl className="stk-sumcard" aria-live="polite">
          <div>
            <dt>Stock</dt>
            <dd>
              {v.track_stock ? held : "not counted"} → <b>{from + pieces}</b>
              {!v.track_stock && <small>Counting starts with this.</small>}
            </dd>
          </div>
          <div>
            <dt>Purchase price</dt>
            <dd>
              {average != null ? <b>{r(average)}</b> : "Not set"}
              <small>No price given, so it stays as it is. Type one to work out the average.</small>
            </dd>
          </div>
        </dl>
      )}
      {valid && preview != null && (
        <dl className="stk-sumcard" aria-live="polite">
          <div>
            <dt>You pay</dt>
            <dd>
              <b>{r(paisa(before + gst))}</b>
              <small>
                {r(before)} excl. GST + {r(gst)} GST
              </small>
              <small>
                {r(p)} per {per1} excl. GST{q > 1 ? ` × ${q}` : ""}
                {paisa(Math.abs(paisa(q * typedEach) - (incl ? paisa(before + gst) : before))) > 0
                  ? ` · ${Math.round(Math.abs(paisa(q * typedEach) - (incl ? paisa(before + gst) : before)) * 100)} paise off from rounding`
                  : ""}
              </small>
              {gst > 0 && <small>{claimable ? "GST can be claimed" : "GST can't be claimed"}</small>}
            </dd>
          </div>
          <div>
            <dt>Stock</dt>
            <dd>
              {v.track_stock ? held : "not counted"} → <b>{from + pieces}</b>
            </dd>
          </div>
          <div>
            <dt>Purchase price</dt>
            <dd>
              {average != null && from > 0 ? `${r(average)} → ` : ""}
              <b>{r(preview)}</b>
              {from > 0 && average != null ? (
                <details className="stk-how">
                  <summary>How?</summary>
                  <small>
                    ({from} units × {r(average)} + {pieces} units × {r(paisa(p / pack))}) ÷ {from + pieces} units
                  </small>
                </details>
              ) : (
                <small>{from > 0 ? "no earlier price, so it's this price" : "nothing in stock before, so it's this price"}</small>
              )}
            </dd>
          </div>
        </dl>
      )}

      <div className="stk-submit">
        <button className="stk-go" disabled={!valid || busy} title={why || undefined}>
          {busy ? "Adding" : q > 0 ? (box ? `Add ${q} ${unitWord} (${pieces} pieces)` : `Add ${q} to stock`) : "Add stock"}
        </button>
      </div>
      {/* a button that can't be used says why */}
      {why && <p className={`stk-why ${q <= 0 ? "is-soft" : ""}`}>{why}</p>}
    </form>
  );
}

// A new count, with its reason. An option that comes in boxes is counted as
// it sits on the shelf: so many boxes of each size, plus the loose pieces;
// the count saved is the pieces in all of them (0061).
function CorrectCount({ variant: v, boxSizes, onDone, onTyped }: { variant: AdminVariant; boxSizes: number[]; onDone: () => void; onTyped: (typed: boolean) => void }) {
  const [count, setCount] = useState("");
  const [boxes, setBoxes] = useState<Record<number, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const byBox = boxSizes.length > 0;
  const inBoxes = boxSizes.reduce((n, size) => n + (Number(boxes[size]) || 0) * size, 0);
  const typed = byBox ? boxSizes.some((size) => (boxes[size] ?? "") !== "") || count.trim() !== "" : count.trim() !== "";
  const total = (Number(count) || 0) + (byBox ? inBoxes : 0);
  const valid = typed && note.trim() !== "";
  const typedNow = typed || note.trim() !== "";
  useEffect(() => {
    onTyped(typedNow);
  }, [typedNow, onTyped]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    try {
      const m = await import("@/lib/stock-in/db");
      await m.correctStock(v.id, total, note.trim());
      // a count that was kept before can be put back
      const was = v.track_stock ? v.stock_qty : null;
      toast(`Stock adjusted to ${total}`, {
        undo:
          was == null
            ? undefined
            : () =>
                void m.correctStock(v.id, was, "Undone").then(
                  () => (toast(`Stock put back to ${was}`), onDone()),
                  (x) => toastError(x),
                ),
      });
      setCount("");
      setBoxes({});
      setNote("");
      setBusy(false);
      onDone();
    } catch (x) {
      toastError(x);
      setBusy(false);
    }
  }

  return (
    <form className="stk-form" onSubmit={submit}>
      {byBox &&
        boxSizes.map((size, i) => (
          <label key={size} className="ape-field">
            <span>Full boxes of {size}</span>
            <input
              inputMode="numeric"
              value={boxes[size] ?? ""}
              placeholder="0"
              autoFocus={i === 0}
              onChange={(e) =>
                setBoxes({
                  ...boxes,
                  [size]: e.target.value.replace(/\D/g, ""),
                })
              }
            />
          </label>
        ))}
      <label className="ape-field">
        <span>{byBox ? "Loose pieces" : "New count"}</span>
        <input
          inputMode="numeric"
          value={count}
          placeholder={byBox ? "0" : v.track_stock ? String(v.stock_qty) : "0"}
          autoFocus={!byBox}
          onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))}
        />
      </label>
      {byBox && typed && (
        <p className="stk-total">
          = <b>{total}</b> pieces{v.track_stock ? ` (now ${v.stock_qty})` : ""}
        </p>
      )}
      <label className="ape-field">
        <span>Reason</span>
        <input value={note} placeholder="e.g. counted the shelf, 2 broken" onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="stk-submit">
        <button className="stk-go" disabled={!valid || busy} title={!typed ? "Type the count" : !note.trim() ? "Say why the count changed" : undefined}>
          {busy ? "Saving" : "Save adjustment"}
        </button>
      </div>
      {!valid && <p className="stk-why is-soft">{!typed ? "Type the count you have now." : "Say why the count changed."}</p>}
    </form>
  );
}
