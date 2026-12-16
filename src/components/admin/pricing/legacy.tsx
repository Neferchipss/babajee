"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { money } from "@/components/admin/ui";
import { adminApi } from "@/lib/admin-api";
import { STATES } from "@/lib/addresses";
import type { AdminCategory, AdminProduct, AdminVariant } from "@/lib/admin-data";
import { GST_BRACKETS } from "@/lib/gst";
import { stateCode } from "@/lib/invoice";
import { errText, getCosts, getSettings, type StoreSettings } from "@/lib/orders-db";
import { dealFor } from "@/lib/deal";
import { savePaymentTypes } from "@/lib/payment-types";
import { batchSaid, endSale, toolSales, type SaleBefore } from "@/lib/percent-sale-db";
import { Confirm, useLeaveGuard } from "@/components/admin/kit";
import { changedPrice, type PriceChange } from "@/lib/percent-sale";
import { can, useStaff } from "@/lib/staff";
import SaleTool from "./SaleTool";

// Payment types, Tax rates, Price lists, Promotions and Countries in the
// Legacy design: the same data and rules as the Aronium screens
// (components/admin/shells/Aronium*.tsx), drawn with Legacy's page head,
// cards and tables.

function Head({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <header className="adm-pagehead">
      <h1>{title}</h1>
      <p>{children}</p>
    </header>
  );
}

// ---------------------------------------------------------------- Payment types
// The one place the shop's ways to pay are kept (store_settings.payment_methods):
// Mark paid lists them in this order, and so does the till unless it keeps a
// shorter list of its own (Settings › Counter).
export function LegacyPaymentTypes() {
  const may = can(useStaff().me?.role ?? null, "settings");
  const [list, setList] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<{ was: string; name: string } | null>(null);
  const [dropping, setDropping] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getSettings().then(
      (s) => setList(s.payment_methods),
      (e) => setErr(errText(e)),
    );
  }, []);
  async function save(next: string[], msg: string, change?: { was: string; now: string | null }) {
    setBusy(true);
    try {
      const also = await savePaymentTypes(next, change);
      setList(next);
      toast(msg + (also ? `.${also}` : ""));
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }
  const taken = (n: string, except?: string) => (list ?? []).some((x) => x.toLowerCase() === n.trim().toLowerCase() && x !== except);
  const move = (i: number, d: -1 | 1) => {
    if (!list) return;
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    void save(next, `${list[i]} moved ${d < 0 ? "up" : "down"}`);
  };
  return (
    <div>
      <Head title="Payment types">The ways a customer can pay, in the order Mark paid and the till offer them. This is the one place to add, rename or remove them.</Head>
      {err && <p className="adm-err">{err}</p>}
      {!may && <p className="adm-muted adm-small">Only owners and admins change payment types.</p>}
      <section className="adm-card">
        {!list ? (
          <p className="adm-muted">Loading.</p>
        ) : !list.length ? (
          <p className="adm-empty">No payment types yet. Add one below.</p>
        ) : (
          <table className="adm-table">
            <tbody>
              {list.map((m, i) => (
                <tr key={m}>
                  <td style={{ width: 32 }} className="adm-muted">
                    {i + 1}
                  </td>
                  <td>
                    {editing?.was === m ? (
                      <input className="adm-input" autoFocus value={editing.name} aria-label={`New name for ${m}`} onChange={(e) => setEditing({ was: m, name: e.target.value })} />
                    ) : (
                      <b>{m}</b>
                    )}
                  </td>
                  <td className="r" style={{ whiteSpace: "nowrap" }}>
                    {!may ? null : editing?.was === m ? (
                      <>
                        <button
                          type="button"
                          className="adm-btn pri"
                          disabled={busy || !editing.name.trim() || taken(editing.name, m)}
                          title={taken(editing.name, m) ? "Already a payment type" : undefined}
                          onClick={() => {
                            void save(list.map((x) => (x === m ? editing.name.trim() : x)), `${editing.name.trim()} saved`, { was: m, now: editing.name.trim() });
                            setEditing(null);
                          }}
                        >
                          Save
                        </button>{" "}
                        <button type="button" className="adm-btn" onClick={() => setEditing(null)}>
                          Cancel
                        </button>
                      </>
                    ) : dropping === m ? (
                      <>
                        <span className="adm-small">Remove {m}? It goes from Mark paid and the till. Orders already paid this way keep it. </span>
                        <button
                          type="button"
                          className="adm-btn bad"
                          disabled={busy}
                          onClick={() => {
                            void save(list.filter((x) => x !== m), `${m} removed`, { was: m, now: null });
                            setDropping(null);
                          }}
                        >
                          Remove
                        </button>{" "}
                        <button type="button" className="adm-btn" onClick={() => setDropping(null)}>
                          Keep
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" className="adm-link" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${m} up`}>
                          ↑
                        </button>{" "}
                        <button type="button" className="adm-link" disabled={busy || i === list.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${m} down`}>
                          ↓
                        </button>{" "}
                        <button type="button" className="adm-link" onClick={() => setEditing({ was: m, name: m })}>
                          Rename
                        </button>{" "}
                        <button type="button" className="adm-link" onClick={() => setDropping(m)}>
                          Remove
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {may && list && (
          <form
            className="adm-actions"
            style={{ marginTop: 12 }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim() || taken(name)) return;
              void save([...list, name.trim()], `${name.trim()} added`);
              setName("");
            }}
          >
            <input className="adm-input" style={{ maxWidth: 260 }} placeholder="New payment type, like Card" aria-label="New payment type" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="adm-btn pri" disabled={busy || !name.trim() || taken(name)} title={taken(name) ? "Already a payment type" : undefined}>
              Add
            </button>
          </form>
        )}
      </section>
      <p className="adm-muted adm-small">
        The till uses this list unless it keeps its own shorter one (<Link href="/admin/settings?t=counter">Settings › Counter</Link>). Bank and UPI details for customers are in <Link href="/admin/settings?t=payments">Settings › Payments</Link>.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- Tax rates
// The GST slabs, set by law: how each splits, and how many products use it.
export function LegacyTaxRates() {
  const [s, setS] = useState<StoreSettings | null>(null);
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    Promise.all([getSettings(), adminApi().listProducts()]).then(
      ([a, p]) => {
        setS(a);
        setProducts(p.filter((x) => x.status !== "archived"));
      },
      (e) => setErr(errText(e)),
    );
  }, []);
  const def = s?.gst_rate ?? 18;
  return (
    <div>
      <Head title="Tax rates">The GST slabs, set by law. In your own state a slab is charged as CGST + SGST (half each); to another state as IGST. A product&apos;s slab follows its HSN code.</Head>
      {err && <p className="adm-err">{err}</p>}
      <section className="adm-card adm-tablecard">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Slab</th>
              <th className="r">CGST</th>
              <th className="r">SGST / UTGST</th>
              <th className="r">IGST</th>
              <th className="r">Products</th>
            </tr>
          </thead>
          <tbody>
            {GST_BRACKETS.map((r) => (
              <tr key={r}>
                <td>
                  <b>GST {r}%</b>
                  {r === def && <span className="adm-muted adm-small"> · the shop&apos;s default</span>}
                </td>
                <td className="r">{r / 2}%</td>
                <td className="r">{r / 2}%</td>
                <td className="r">{r}%</td>
                <td className="r">{products ? products.filter((p) => (p.gst_rate ?? def) === r).length : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="adm-small">
        <Link href="/admin/finance/gst">Set each product&apos;s HSN code and slab (GST &amp; HSN) →</Link> · <Link href="/admin/settings?t=gst">The default slab and cess (Settings › GST) →</Link>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- Price lists
// Every option's price, with what it cost and the markup; type a new price
// and press Enter (or leave the box) to save it.
type Opt = { p: AdminProduct; v: AdminVariant };
const loose = (p: AdminProduct) => p.variants.filter((v) => !v.unit_variant_id);
const optName = (o: Opt) => (loose(o.p).length > 1 ? `${o.p.name} · ${o.v.label}` : o.p.name);

export function LegacyPriceLists() {
  const api = adminApi();
  const may = can(useStaff().me?.role ?? null, "catalog");
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [cats, setCats] = useState<AdminCategory[]>([]);
  const [costs, setCosts] = useState<Map<string, number>>(new Map());
  const [err, setErr] = useState("");
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(200);
  const load = () =>
    Promise.all([api.listProducts(), api.listCategories()]).then(
      ([p, c]) => {
        setProducts(p);
        setCats(c);
        getCosts(p.flatMap((x) => x.variants.map((v) => v.id))).then(setCosts, () => setCosts(new Map()));
      },
      (e) => setErr(errText(e)),
    );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const rows = useMemo(() => {
    const w = q.trim().toLowerCase();
    return (products ?? [])
      .filter((p) => p.status !== "archived" && (!cat || p.category_id === cat))
      .flatMap((p) => loose(p).map((v) => ({ p, v })))
      .filter(({ p, v }) => !w || `${p.name} ${v.label} ${v.sku ?? ""} ${v.barcode ?? ""} ${p.brand}`.toLowerCase().includes(w));
  }, [products, cat, q]);
  async function setPrices(list: { o: Opt; price: number }[]) {
    const failed: string[] = [];
    for (const { o, price } of list) {
      try {
        await api.upsertVariant(o.p.id, { id: o.v.id, price });
      } catch {
        failed.push(optName(o));
      }
    }
    await load();
    const head = `${list.length - failed.length} of ${list.length} price${list.length === 1 ? "" : "s"} changed`;
    if (failed.length) toastError(new Error(batchSaid(head, failed, "try them again")));
    else toast(head);
  }
  async function setPrice(o: Opt, price: number) {
    try {
      await api.upsertVariant(o.p.id, { ...o.v, price });
      setProducts((list) => (list ?? []).map((p) => (p.id === o.p.id ? { ...p, variants: p.variants.map((v) => (v.id === o.v.id ? { ...v, price } : v)) } : p)));
      toast(`${optName(o)}: ${money(price)}`);
    } catch (e) {
      toastError(e);
    }
  }
  return (
    <div>
      <Head title="Price lists">Every option&apos;s price, with what it cost and the markup. Type a new price and press Enter, or change all those shown by a percentage. For a sale (say 20% off) that ends in one click, use <Link href="/admin/promotions">Promotions</Link>.</Head>
      {err && <p className="adm-err">{err}</p>}
      <div className="adm-toolbar">
        <select className="adm-input" style={{ width: "auto" }} aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All categories</option>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input className="adm-input" type="search" placeholder="Search product, SKU or barcode" aria-label="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {may && products && <BulkPrice rows={rows} onApply={setPrices} />}
      <section className="adm-card adm-tablecard">
        {!products ? (
          <p className="adm-muted">Loading.</p>
        ) : !rows.length ? (
          <p className="adm-empty">Nothing matches.</p>
        ) : (
          <table className="adm-table">
            <thead>
              <tr>
                <th>Product</th>
                <th className="r" data-hide-sm>
                  Cost
                </th>
                <th className="r" data-hide-sm>
                  Markup
                </th>
                <th className="r">Price</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((o) => {
                const c = costs.get(o.v.id);
                const m = c && c > 0 && o.v.price > 0 ? ((o.v.price - c) / c) * 100 : null;
                return (
                  <tr key={o.v.id}>
                    <td>
                      {optName(o)}
                      {o.v.compare_at != null && o.v.compare_at > o.v.price && <span className="adm-muted adm-small"> · on sale, MRP {money(o.v.compare_at)}</span>}
                    </td>
                    <td className="r adm-muted" data-hide-sm>
                      {c != null ? money(c) : "–"}
                    </td>
                    <td className="r adm-muted" data-hide-sm>
                      {m == null ? "–" : `${m.toFixed(1)}%`}
                    </td>
                    <td className="r">
                      <PriceBox key={`${o.v.id}-${o.v.price}`} o={o} disabled={!may} onSave={(n) => void setPrice(o, n)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {rows.length > limit && (
          <p className="adm-muted adm-small">
            Showing {limit} of {rows.length}.{" "}
            <button type="button" className="adm-link" onClick={() => setLimit(rows.length)}>
              Show all
            </button>
          </p>
        )}
      </section>
    </div>
  );
}
function PriceBox({ o, disabled, onSave }: { o: Opt; disabled: boolean; onSave: (n: number) => void }) {
  const [v, setV] = useState(String(o.v.price));
  const [shout, setShout] = useState(false);
  const n = Math.round(Number(v) * 100) / 100;
  const ok = v.trim() !== "" && n > 0;
  return (
    <span style={{ display: "inline-grid", justifyItems: "end", gap: 2 }}>
      <input
        className="adm-input"
        style={{ width: 100, textAlign: "right" }}
        inputMode="decimal"
        aria-label={`${optName(o)} price`}
        aria-invalid={shout && !ok}
        title={disabled ? "Only catalogue staff change prices" : undefined}
        disabled={disabled}
        value={v}
        onChange={(e) => (setV(e.target.value.replace(/[^\d.]/g, "")), setShout(false))}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setV(String(o.v.price));
            setShout(false);
          }
        }}
        onBlur={() => (ok ? n !== o.v.price && onSave(n) : setShout(true))}
      />
      {shout && !ok && <small className="adm-err">Type a price above ₹0 (Esc puts back {money(o.v.price)}). Not saved.</small>}
    </span>
  );
}

// Change prices by a percentage, for every option shown (the same rule as the
// Aronium design's Edit prices): up or down, then rounded if you like
function BulkPrice({ rows, onApply }: { rows: Opt[]; onApply: (list: { o: Opt; price: number }[]) => Promise<void> }) {
  const [up, setUp] = useState(false);
  const [by, setBy] = useState("");
  const [to, setTo] = useState(0);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const c: PriceChange = { up, by: Number(by) || 0, to, higher: up };
  const list = rows.filter((o) => o.v.price > 0).map((o) => ({ o, price: changedPrice(o.v.price, c) })).filter((x) => x.price > 0 && x.price !== x.o.v.price);
  const why = !c.by && !to ? "Type a percentage first" : !list.length ? "Nothing shown would change" : "";
  return (
    <div className="adm-actions" style={{ flexWrap: "wrap", gap: 8, margin: "8px 0" }}>
      <span className="adm-small">Change the prices shown:</span>
      <select className="adm-input" style={{ width: "auto" }} aria-label="Up or down" value={up ? "up" : "down"} onChange={(e) => setUp(e.target.value === "up")}>
        <option value="down">Lower by</option>
        <option value="up">Raise by</option>
      </select>
      <input className="adm-input" style={{ width: 70 }} inputMode="numeric" aria-label="Percent" placeholder="%" value={by} onChange={(e) => setBy(e.target.value.replace(/[^\d.]/g, "").slice(0, 5))} />
      %
      <select className="adm-input" style={{ width: "auto" }} aria-label="Round to" value={to} onChange={(e) => setTo(Number(e.target.value))}>
        {[0, 1, 5, 10, 50, 100].map((r) => (
          <option key={r} value={r}>
            {r ? `rounded to ₹${r}` : "not rounded"}
          </option>
        ))}
      </select>
      <button type="button" className="adm-btn" disabled={!!why || busy} title={why || undefined} onClick={() => setAsking(true)}>
        {list.length ? `Change ${list.length} price${list.length === 1 ? "" : "s"}…` : "Change prices…"}
      </button>
      <Confirm
        open={asking}
        danger={false}
        title={`${up ? "Raise" : "Lower"} ${list.length} price${list.length === 1 ? "" : "s"} by ${c.by}%?`}
        body={
          <>
            <p>
              {list
                .slice(0, 4)
                .map((x) => `${optName(x.o)}: ${money(x.o.v.price)} → ${money(x.price)}`)
                .join("; ")}
              {list.length > 4 ? `; and ${list.length - 4} more.` : "."}
            </p>
            <p className="adm-muted adm-small">For a sale with the old price struck through, use Promotions instead: it can be ended in one click.</p>
          </>
        }
        confirmLabel={`Change ${list.length}`}
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          await onApply(list);
          setBusy(false);
          setAsking(false);
          setBy("");
        }}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}

// ---------------------------------------------------------------- Promotions
// What's on sale: sales the % off tool started (End sale puts back the price
// they had before it), and options that simply show an MRP above their price
// (Stop showing MRP leaves the price alone). The tool starts a sale on picked
// products.
type SaleRow = Opt & { before: SaleBefore | null };
export function LegacyPromotions() {
  const api = adminApi();
  const may = can(useStaff().me?.role ?? null, "catalog");
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [cats, setCats] = useState<AdminCategory[]>([]);
  const [sales, setSales] = useState<Map<string, SaleBefore> | null>(null);
  const [err, setErr] = useState("");
  const [ending, setEnding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toolDirty, setToolDirty] = useState(false);
  useLeaveGuard(toolDirty);
  const load = () =>
    Promise.all([api.listProducts(), api.listCategories(), toolSales().catch(() => null)]).then(
      ([p, c, s]) => {
        setProducts(p);
        setCats(c);
        setSales(s);
      },
      (e) => setErr(errText(e)),
    );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const all = (products ?? []).flatMap((p) => loose(p).map((v) => ({ p, v })));
  // with 0096: only the tool's sales; before it, any price below its MRP
  const onSale: SaleRow[] = sales ? all.filter((o) => sales.has(o.v.id)).map((o) => ({ ...o, before: sales.get(o.v.id)! })) : all.filter((o) => dealFor(o.v.price, o.v.compare_at ?? undefined)).map((o) => ({ ...o, before: null }));
  const mrpOnly = sales ? all.filter((o) => !sales.has(o.v.id) && dealFor(o.v.price, o.v.compare_at ?? undefined)) : [];
  const backTo = (o: SaleRow) => (o.before ? o.before.price : (o.v.compare_at ?? o.v.price));
  async function end(list: SaleRow[], keep: boolean) {
    setBusy(true);
    try {
      const { done, failed } = await endSale(list, keep);
      const head = list.length === 1 && done === 1 ? `${optName(list[0])}: ${keep ? `sale ended, still ${money(list[0].v.price)}` : `sale ended, back to ${money(backTo(list[0]))}`}` : `Sale ended on ${done} item${done === 1 ? "" : "s"}${keep ? "" : ", their prices from before the sale back"}`;
      if (failed.length) toastError(new Error(batchSaid(head, failed, "try them again")));
      else toast(head);
      setEnding(null);
      await load();
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }
  async function dropMrp(o: Opt) {
    setBusy(true);
    try {
      await api.upsertVariant(o.p.id, { id: o.v.id, compare_at: null });
      // acts at once, so it can be put back while the notice shows
      const was = o.v.compare_at;
      toast(`${optName(o)}: MRP no longer shown, still ${money(o.v.price)}`, {
        undo: () =>
          void api
            .upsertVariant(o.p.id, { id: o.v.id, compare_at: was })
            .then(load)
            .then(() => toast(`${optName(o)}: MRP shown again`), toastError),
      });
      setEnding(null);
      await load();
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }
  return (
    <div>
      <Head title="Promotions">Pick products, type the percentage, and start a sale: the price drops and the price before shows struck through. End sale puts back the price it had before the sale.</Head>
      {err && <p className="adm-err">{err}</p>}
      {may && products && (
        <section className="adm-card">
          <h2>Start a % off sale</h2>
          <SaleTool products={products} cats={cats} sales={sales} onDone={load} onDirty={setToolDirty} />
        </section>
      )}
      {!may && <p className="adm-muted adm-small">Only catalogue staff change prices.</p>}
      <section className="adm-card adm-tablecard">
        <div className="adm-actions" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>On sale now {products && <span className="adm-pagehead-n">{onSale.length}</span>}</h2>
          {may && onSale.length > 1 && (
            <span>
              {ending === "all" ? (
                <>
                  <span className="adm-small">End all {onSale.length}? Each goes back to its price from before the sale. </span>
                  <button type="button" className="adm-btn bad" disabled={busy} onClick={() => void end(onSale, false)}>
                    Yes, end all
                  </button>{" "}
                  <button type="button" className="adm-btn" onClick={() => setEnding(null)}>
                    Keep them
                  </button>
                </>
              ) : (
                <button type="button" className="adm-btn" onClick={() => setEnding("all")}>
                  End all
                </button>
              )}
            </span>
          )}
        </div>
        {!products ? (
          <p className="adm-muted">Loading.</p>
        ) : !onSale.length ? (
          <p className="adm-empty">Nothing on sale.</p>
        ) : (
          <table className="adm-table">
            <thead>
              <tr>
                <th>Product</th>
                <th className="r">Before the sale</th>
                <th className="r">Sale price</th>
                <th className="r">Off</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {onSale.map((o) => (
                <tr key={o.v.id}>
                  <td>{optName(o)}</td>
                  <td className="r">
                    <s className="adm-muted">{money(backTo(o))}</s>
                  </td>
                  <td className="r">
                    <b>{money(o.v.price)}</b>
                  </td>
                  <td className="r">{backTo(o) > 0 ? `${Math.round((1 - o.v.price / backTo(o)) * 100)}%` : ""}</td>
                  <td className="r" style={{ whiteSpace: "nowrap" }}>
                    {!may ? null : ending === o.v.id ? (
                      <>
                        <button type="button" className="adm-btn bad" disabled={busy} onClick={() => void end([o], false)}>
                          Back to {money(backTo(o))}
                        </button>{" "}
                        <button type="button" className="adm-btn" disabled={busy} onClick={() => void end([o], true)} title="Keep the sale price as the new price, stop showing the old one struck through">
                          Keep {money(o.v.price)}
                        </button>{" "}
                        <button type="button" className="adm-link" onClick={() => setEnding(null)}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <button type="button" className="adm-link" onClick={() => setEnding(o.v.id)}>
                        End sale
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {mrpOnly.length > 0 && (
        <section className="adm-card adm-tablecard">
          <h2>Shown below their MRP {<span className="adm-pagehead-n">{mrpOnly.length}</span>}</h2>
          <p className="adm-muted adm-small">Not a sale from the tool: these options have an MRP above their price, so the shop shows the MRP struck through. Their price stays as it is either way.</p>
          <table className="adm-table">
            <tbody>
              {mrpOnly.map((o) => (
                <tr key={o.v.id}>
                  <td>{optName(o)}</td>
                  <td className="r">
                    <s className="adm-muted">{money(o.v.compare_at ?? 0)}</s> <b>{money(o.v.price)}</b>
                  </td>
                  <td className="r">
                    {may && (
                      <button type="button" className="adm-link" disabled={busy} onClick={() => void dropMrp(o)}>
                        Stop showing MRP
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Countries
// Babajee delivers within India: the states and union territories an address
// can be in, with the GST state code invoices and returns use.
export function LegacyCountries() {
  return (
    <div>
      <Head title="Countries and states">Babajee delivers within India only. These are the states and union territories an address can be in, with the GST state code invoices and returns use.</Head>
      <section className="adm-card adm-tablecard">
        <table className="adm-table">
          <thead>
            <tr>
              <th>State or union territory</th>
              <th className="r">GST state code</th>
            </tr>
          </thead>
          <tbody>
            {STATES.map((s) => (
              <tr key={s}>
                <td>{s}</td>
                <td className="r">{stateCode(s)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
