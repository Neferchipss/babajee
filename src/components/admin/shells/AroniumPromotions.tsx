"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { Dialog, money } from "@/components/admin/ui";
import { adminApi } from "@/lib/admin-api";
import type { AdminCategory, AdminProduct, AdminVariant } from "@/lib/admin-data";
import { dealFor } from "@/lib/deal";
import { errText } from "@/lib/orders-db";
import { can, useStaff } from "@/lib/staff";
import { ArEmpty, ArGrid, ArIcon, ArScreen, ArSwitch, ArToolbar, stdMenu, Tick, useArKeys, type ArCol } from "./aronium-kit";
import { ArHelp, ArInfo, ArPanel } from "./aronium-help";
import SaleTool from "@/components/admin/pricing/SaleTool";
import { batchSaid, endSale, toolSales, type SaleBefore } from "@/lib/percent-sale-db";
import { askDiscard } from "@/components/admin/ui";
import { useLeaveGuard } from "@/components/admin/kit";
import { ArConfirm } from "./aronium-d-kit";

// Management • Promotions, as Aronium has it: the offers running in the shop,
// and a full-screen editor (name, active, start and end, days of the week,
// a product picker on the left, the items on offer on the right).
// Babajee's offer is a price below the MRP: an option whose "was" price
// (compare_at, 0028) is above what it sells for shows struck through on the
// shop with the saving. So the editor's items are options with their MRP;
// saving sets those MRPs, and taking an item out (or Delete) clears its MRP.
// "% off sale" is the one-step way: pick products or a category, type the
// percentage, and the price drops with the price before struck through;
// End sale puts back the price it had before the sale (never the MRP). The editor below sets MRPs by hand
// and never changes the price. Babajee's offers have no name or dates (they
// run until ended), so those fields show but can't be set.
type Row = { p: AdminProduct; v: AdminVariant; before?: SaleBefore | null };
const key = (r: Row) => r.v.id;
const loose = (p: AdminProduct) => p.variants.filter((v) => !v.unit_variant_id);
const label = (r: Row) => (loose(r.p).length > 1 ? `${r.p.name} · ${r.v.label}` : r.p.name);

export default function AroniumPromotions() {
  const api = adminApi();
  const may = can(useStaff().me?.role ?? null, "catalog");
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [cats, setCats] = useState<AdminCategory[]>([]);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ start: Row[] } | null>(null);
  const [del, setDel] = useState<Row | null>(null);
  const [help, setHelp] = useState(false);
  // ?sale=1 (the menu's "% off sale") opens the sale panel straight away
  const router = useRouter();
  const params = useSearchParams();
  const want = params.get("sale") === "1";
  const [selling, setSellingState] = useState(want);
  const [wanted, setWanted] = useState(want);
  if (want !== wanted) {
    setWanted(want);
    if (want) setSellingState(true);
  }
  const setSelling = (on: boolean) => {
    setSellingState(on);
    // closing drops ?sale=1, so the menu entry opens the panel again next time
    if (!on && want) {
      const rest = new URLSearchParams(params.toString());
      rest.delete("sale");
      router.replace(`/admin/promotions${rest.size ? `?${rest}` : ""}`);
    }
  };
  const [toolDirty, setToolDirty] = useState(false);
  const [sales, setSales] = useState<Map<string, SaleBefore> | null>(null);
  const [endAll, setEndAll] = useState(false);

  const load = () =>
    Promise.all([api.listProducts(), api.listCategories(), toolSales().catch(() => null)]).then(
      ([p, c, s]) => {
        setProducts(p);
        setCats(c);
        setSales(s);
        setErr("");
      },
      (e) => setErr(errText(e)),
    );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // a % off sale (with 0096: the tool remembers the price before), or an MRP shown above the price
  const rows: Row[] = useMemo(
    () => (products ?? []).flatMap((p) => loose(p).filter((v) => sales?.has(v.id) || dealFor(v.price, v.compare_at ?? undefined)).map((v) => ({ p, v, before: sales ? (sales.get(v.id) ?? null) : undefined }))),
    [products, sales],
  );
  // what ending puts back: the price before the tool's sale; before 0096, the MRP
  const tool = (r: Row) => r.before !== null;
  const backTo = (r: Row) => (r.before ? r.before.price : (r.v.compare_at ?? r.v.price));
  const toolRows = rows.filter(tool);
  const picked = rows.find((r) => key(r) === sel) ?? null;
  const group = (p: AdminProduct) => cats.find((c) => c.id === p.category_id)?.name ?? "";
  const off = (r: Row) => (r.v.compare_at ? Math.round((1 - r.v.price / r.v.compare_at) * 100) : 0);
  useLeaveGuard(selling && toolDirty);

  // a product's offer is edited together: all its options on offer
  const editRow = (r: Row) => setEditing({ start: rows.filter((x) => x.p.id === r.p.id) });
  const add = may ? () => setEditing({ start: [] }) : undefined;
  const editSel = may && picked ? () => editRow(picked) : undefined;
  const delSel = may && picked ? () => setDel(picked) : undefined;
  useArKeys({ add, edit: editSel, del: delSel, refresh: () => void load() });

  // a tool sale ends back at the price before it (keep: today's price stays);
  // an MRP-only offer just stops showing the MRP, its price untouched
  async function end(list: Row[], keep: boolean) {
    try {
      const sale = list.filter(tool);
      const mrp = list.filter((r) => !tool(r));
      const failed: string[] = [];
      let done = 0;
      if (sale.length) {
        const got = await endSale(sale, keep);
        done += got.done;
        failed.push(...got.failed);
      }
      const cleared: Row[] = [];
      for (const r of mrp) {
        try {
          await api.upsertVariant(r.p.id, { id: r.v.id, compare_at: null });
          cleared.push(r);
          done++;
        } catch {
          failed.push(label(r));
        }
      }
      await load();
      const one = list.length === 1 && done === 1 ? list[0] : null;
      const head = one ? (tool(one) && !keep ? `${label(one)}: sale ended, back to ${money(backTo(one))}` : `${label(one)}: offer ended, still ${money(one.v.price)}`) : `Ended on ${done} of ${list.length} item${list.length === 1 ? "" : "s"}`;
      // an MRP taken off can be put back while the notice shows
      const undo = cleared.length
        ? () =>
            void Promise.all(cleared.map((r) => api.upsertVariant(r.p.id, { id: r.v.id, compare_at: r.v.compare_at })))
              .then(load)
              .then(() => toast(cleared.length === 1 ? `${label(cleared[0])}: MRP shown again` : `MRP shown again on ${cleared.length} items`), toastError)
        : undefined;
      if (failed.length) toastError(new Error(batchSaid(head, failed, "try them again")));
      else toast(head, { undo });
    } catch (e) {
      toastError(e);
    }
  }

  const cols: ArCol<Row>[] = [
    { k: "name", label: "Name", render: (r) => r.p.name, sort: (r) => r.p.name },
    { k: "opt", label: "Option", render: (r) => (loose(r.p).length > 1 ? r.v.label : ""), sort: (r) => r.v.label },
    { k: "group", label: "Group", render: (r) => group(r.p), sort: (r) => group(r.p) },
    { k: "kind", label: "Kind", render: (r) => (tool(r) ? "% off sale" : "MRP shown"), sort: (r) => (tool(r) ? 0 : 1) },
    { k: "mrp", label: "Regular price", right: true, render: (r) => money(tool(r) ? backTo(r) : (r.v.compare_at ?? 0)), sort: (r) => r.v.compare_at ?? 0 },
    { k: "price", label: "Promotion price", right: true, render: (r) => money(r.v.price), sort: (r) => r.v.price },
    { k: "off", label: "Discount", right: true, render: (r) => `${off(r)}%`, sort: off },
    { k: "on", label: "Active", center: true, render: (r) => <Tick on={r.p.status === "published" && r.v.is_visible} /> },
  ];
  const menu = (r: Row | null) =>
    stdMenu({
      add,
      addLabel: "Add promotion",
      edit: may ? () => r && editRow(r) : undefined,
      del: may ? () => r && setDel(r) : undefined,
      refresh: () => void load(),
      has: !!r,
    });

  return (
    <ArScreen>
      <ArToolbar
        tools={[
          { icon: "refresh", label: "Refresh", onClick: () => void load() },
          { icon: "percent", label: "% off sale", disabled: !may || !products, onClick: () => setSelling(true), title: may ? "Pick products, type the percentage: the price drops, the regular price shows struck through" : "Only catalogue staff change prices" },
          { icon: "add", label: "Add promotion", disabled: !add, onClick: add },
          { icon: "edit", label: "Edit", disabled: !editSel, onClick: editSel },
          { icon: "del", label: "End sale", disabled: !delSel, onClick: delSel, title: !may ? "Only catalogue staff change prices" : !picked ? "Select a row first" : undefined },
          { icon: "del", label: `End all${toolRows.length ? ` (${toolRows.length})` : ""}`, disabled: !may || !toolRows.length, onClick: () => setEndAll(true), title: !may ? "Only catalogue staff change prices" : !toolRows.length ? "No % off sales running" : "End every % off sale: each goes back to its price before" },
          { icon: "help", label: "Help", onClick: () => setHelp(true) },
        ]}
      />
      {err && <p className="adm-err">{err}</p>}
      {products && !rows.length ? (
        <ArEmpty title="No promotions" action={may ? "Start a % off sale" : undefined} onAction={may ? () => setSelling(true) : undefined} />
      ) : (
        <ArGrid cols={cols} rows={rows} keyOf={key} sel={sel} onSel={setSel} onOpen={(r) => may && editRow(r)} menu={menu} />
      )}

      {editing && products && (
        <PromoEditor
          products={products}
          cats={cats}
          start={editing.start}
          onClose={() => setEditing(null)}
          onSaved={async (n) => {
            setEditing(null);
            await load();
            toast(n ? `Promotion saved: ${n} item${n === 1 ? "" : "s"} on offer` : "Promotion saved");
          }}
        />
      )}

      <ArPanel open={selling} title="% off sale" width="wide" dirty={toolDirty} onClose={() => (setSelling(false), setToolDirty(false))}>
        {selling && products && (
          <SaleTool
            products={products}
            cats={cats}
            aronium
            sales={sales}
            onDirty={setToolDirty}
            onCancel={() => askDiscard(toolDirty) && (setSelling(false), setToolDirty(false))}
            onDone={async () => {
              setSelling(false);
              await load();
            }}
          />
        )}
      </ArPanel>

      <Dialog open={del !== null} onClose={() => setDel(null)}>
        {del && (
          <form
            className="ara-dlg"
            method="dialog"
            onSubmit={(e) => {
              e.preventDefault();
              setDel(null);
              setSel(null);
              void end([del], false);
            }}
          >
            <h2>End the {tool(del) ? "sale" : "offer"} on {label(del)}?</h2>
            <p className="ara-help">
              {tool(del)
                ? `End sale puts back its price from before the sale, ${money(backTo(del))}. Or keep selling at ${money(del.v.price)} and stop showing the old price struck through.`
                : `It keeps selling at ${money(del.v.price)}; the shop stops showing the MRP of ${money(del.v.compare_at ?? 0)} struck through.`}
            </p>
            <div className="ara-btns">
              {tool(del) ? <button className="adm-btn bad">End sale: back to {money(backTo(del))}</button> : null}
              <button
                type={tool(del) ? "button" : "submit"}
                className="adm-btn"
                onClick={(e) => {
                  if (!tool(del)) return;
                  e.preventDefault();
                  setDel(null);
                  setSel(null);
                  void end([del], true);
                }}
              >
                {tool(del) ? `Keep ${money(del.v.price)}` : "Stop showing MRP"}
              </button>
              <button type="button" className="adm-btn" onClick={() => setDel(null)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </Dialog>

      <ArConfirm open={endAll} title={`End all ${toolRows.length} % off sales?`} yes="End all" onYes={() => void end(toolRows, false)} onClose={() => setEndAll(false)}>
        Each goes back to the price it had before its sale. Options that only show an MRP stay as they are.
      </ArConfirm>

      <ArHelp open={help} onClose={() => setHelp(false)} title="Promotions">
        <p>An offer in Babajee is a price below the MRP. Give an option a regular price (MRP) above what it sells for, and the shop shows the MRP struck through with the saving.</p>
        <p>% off sale is the quick way: pick products (or tick a whole category), type the percentage, and Start sale. Each sells for that much less, rounded to the rupee, with its price before struck through. End sale (or End all) puts back the price it had before the sale; it never raises a price to the MRP.</p>
        <p>Add promotion opens the editor for setting MRPs by hand: pick products on the left, add them with ▶, and type each one&apos;s regular price; the price itself doesn&apos;t change there.</p>
      </ArHelp>
    </ArScreen>
  );
}

// The full-screen promotion editor, Aronium's: it covers the whole admin,
// menu included, with its own "← New promotion … ×" bar.
type Item = { p: AdminProduct; v: AdminVariant; mrp: string };
type Mode = "all" | "barcode" | "code" | "name";
const MODES: { id: Mode; icon: string; label: string }[] = [
  { id: "all", icon: "star", label: "Search everything" },
  { id: "barcode", icon: "barcode", label: "Search by barcode" },
  { id: "code", icon: "hash", label: "Search by code (SKU)" },
  { id: "name", icon: "tag", label: "Search by name" },
];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const NO_DATES = "Babajee's offers have no name or dates: they run until you end them";

function PromoEditor({ products, cats, start, onClose, onSaved }: { products: AdminProduct[]; cats: AdminCategory[]; start: Row[]; onClose: () => void; onSaved: (n: number) => Promise<void> }) {
  const api = adminApi();
  const [items, setItems] = useState<Item[]>(() => start.map((r) => ({ ...r, mrp: String(r.v.compare_at ?? "") })));
  const [cat, setCat] = useState("");
  const [mode, setMode] = useState<Mode>("all");
  const [q, setQ] = useState("");
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const s = q.trim().toLowerCase();
  const choices = products
    .filter((p) => p.status !== "archived" && (!cat || p.category_id === cat))
    .flatMap((p) => loose(p).map((v) => ({ p, v })))
    .filter(({ p, v }) => {
      if (items.some((i) => i.v.id === v.id)) return false;
      if (!s) return !!cat;
      if (mode === "barcode") return (v.barcode ?? "").toLowerCase().includes(s);
      if (mode === "code") return (v.sku ?? "").toLowerCase().includes(s);
      if (mode === "name") return `${p.name} ${v.label}`.toLowerCase().includes(s);
      return `${p.name} ${v.label} ${v.sku ?? ""} ${v.barcode ?? ""}`.toLowerCase().includes(s);
    })
    .slice(0, 300);
  const addTicked = () => {
    const add = choices.filter((c) => ticked.has(c.v.id)).map((c) => ({ ...c, mrp: c.v.compare_at && c.v.compare_at > c.v.price ? String(c.v.compare_at) : "" }));
    setItems([...items, ...add]);
    setTicked(new Set());
  };
  const bad = (i: Item) => !(Number(i.mrp) > i.v.price);
  const startIds = new Set(start.map((r) => r.v.id));
  const removed = start.filter((r) => !items.some((i) => i.v.id === r.v.id));
  const changed = removed.length > 0 || items.some((i) => !startIds.has(i.v.id) || Number(i.mrp) !== (i.v.compare_at ?? 0));
  const ok = changed && items.every((i) => !bad(i)) && !busy;
  const why = busy ? "Saving" : !changed ? "Nothing changed yet: add products with ▶ or change an MRP" : items.some(bad) ? "Each regular price (MRP) has to be above its promotion price" : "";
  // typed or picked but not saved: closing asks first, and so does leaving the page
  const dirty = (changed || ticked.size > 0) && !busy;
  useLeaveGuard(dirty);
  const close = () => askDiscard(dirty) && onClose();
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !busy && close();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  });

  async function save() {
    setBusy(true);
    const failed: string[] = [];
    const jobs = [
      ...items.filter((i) => Number(i.mrp) !== (i.v.compare_at ?? 0)).map((i) => ({ r: i as Row, compare_at: Math.round(Number(i.mrp) * 100) / 100 })),
      ...removed.map((r) => ({ r, compare_at: null })),
    ];
    for (const j of jobs) {
      try {
        await api.upsertVariant(j.r.p.id, { id: j.r.v.id, compare_at: j.compare_at });
      } catch {
        failed.push(label(j.r));
      }
    }
    if (failed.length) {
      toastError(new Error(batchSaid(`${jobs.length - failed.length} of ${jobs.length} saved`, failed, "try Save again")));
      setBusy(false);
      return;
    }
    await onSaved(items.length);
  }

  return (
    <div className="arpe" role="dialog" aria-label={start.length ? "Edit promotion" : "New promotion"}>
      <header className="arpe-bar">
        <button type="button" className="arpe-ico" aria-label="Back" onClick={close}>
          <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M16.5 10h-13M8.5 5 3.5 10l5 5" />
          </svg>
        </button>
        <h1>{start.length ? `Edit promotion · ${start[0].p.name}` : "New promotion"}</h1>
        <button type="button" className="arpe-ico" aria-label="Close" onClick={close}>
          <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4.5 4.5l11 11M15.5 4.5l-11 11" />
          </svg>
        </button>
      </header>

      <div className="arpe-head">
        <div className="arpe-row">
          <input className="adm-input arpe-name" placeholder="Promotion name" disabled title={NO_DATES} aria-label="Promotion name" />
          <ArSwitch on label="Active" disabled title="An offer is active while its MRP is set" />
        </div>
        <div className="arpe-row">
          {["Start", "End"].map((w) => (
            <label key={w} className="arpe-when" title={NO_DATES}>
              <span>{w}</span>
              <span className="arpe-dt">
                <input className="adm-input" placeholder="Select a date" disabled aria-label={`${w} date`} />
                <ArIcon name="calendar" size={18} />
                <select className="adm-input" disabled aria-label={`${w} hour`}>
                  <option>00</option>
                </select>
                :
                <select className="adm-input" disabled aria-label={`${w} minute`}>
                  <option>00</option>
                </select>
              </span>
            </label>
          ))}
        </div>
        <div className="arpe-row arpe-days" title={NO_DATES}>
          <label>
            <input type="checkbox" checked disabled readOnly /> All days
          </label>
          {DAYS.map((d) => (
            <label key={d}>
              <input type="checkbox" disabled /> {d}
            </label>
          ))}
        </div>
      </div>

      <div className="arpe-body">
        <aside className="arpe-pick">
          <div className="arp-search">
            {MODES.map((m) => (
              <button key={m.id} type="button" className={mode === m.id ? "is-on" : ""} aria-pressed={mode === m.id} aria-label={m.label} title={m.label} onClick={() => setMode(m.id)}>
                <ArIcon name={m.icon} size={18} />
              </button>
            ))}
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Product name" aria-label="Find products" />
          </div>
          <div className="arp-tree arpe-tree">
            <button type="button" className={`arp-root ${cat ? "" : "is-on"}`} onClick={() => setCat("")}>
              <ArIcon name="folder" size={16} />
              Products
            </button>
            <ul>
              {cats.map((c) => (
                <li key={c.id}>
                  <button type="button" className={c.id === cat ? "is-on" : ""} onClick={() => setCat(c.id)}>
                    <ArIcon name="folder" size={16} />
                    <span>{c.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <ul className="arpe-choices" aria-label="Products to add">
            {choices.map((c) => (
              <li key={c.v.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={ticked.has(c.v.id)}
                    onChange={() =>
                      setTicked((t) => {
                        const n = new Set(t);
                        if (n.has(c.v.id)) n.delete(c.v.id);
                        else n.add(c.v.id);
                        return n;
                      })
                    }
                  />
                  <span>{label(c)}</span>
                  <small>{money(c.v.price)}</small>
                </label>
              </li>
            ))}
            {!choices.length && <li className="arpe-hint">{cat || s ? "Nothing more to add here." : "Pick a group or search to list products."}</li>}
          </ul>
        </aside>
        <button type="button" className="arpe-add" aria-label="Add the ticked products" title={ticked.size ? "Add" : "Tick products on the left first"} disabled={!ticked.size} onClick={addTicked}>
          ▶
        </button>
        <section className="arpe-items">
          {items.length ? (
            <table className="adm-table aro-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="r">Promotion price</th>
                  <th className="r">Regular price (MRP)</th>
                  <th className="r">Discount</th>
                  <th aria-label="Remove" />
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.v.id}>
                    <td>{label(i)}</td>
                    <td className="r">{money(i.v.price)}</td>
                    <td className="r">
                      <input
                        className={`adm-input arpe-mrp ${bad(i) ? "is-bad" : ""}`}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        value={i.mrp}
                        aria-label={`${label(i)} regular price`}
                        title={bad(i) ? "Has to be above the promotion price" : undefined}
                        onChange={(e) => setItems(items.map((x) => (x.v.id === i.v.id ? { ...x, mrp: e.target.value } : x)))}
                      />
                    </td>
                    <td className="r">{bad(i) ? "" : `${Math.round((1 - i.v.price / Number(i.mrp)) * 100)}%`}</td>
                    <td className="r">
                      <button type="button" className="arpe-x" aria-label={`Take ${label(i)} out`} onClick={() => setItems(items.filter((x) => x.v.id !== i.v.id))}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="arpe-empty">
              <ArInfo>No items added to promotion.</ArInfo>
            </div>
          )}
        </section>
      </div>

      <footer className="arpe-foot">
        <button type="button" className="ara-panel-btn" disabled={!ok} title={why || undefined} onClick={() => void save()}>
          <span aria-hidden="true">✓</span> {busy ? "Saving" : "Save"}
        </button>
        {why && !busy && <span className="arc-note">{why}</span>}
        <button type="button" className="ara-panel-btn is-danger" disabled={busy} onClick={close}>
          <span aria-hidden="true">✕</span> Cancel
        </button>
      </footer>
    </div>
  );
}
