"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useLeaveGuard } from "@/components/admin/kit";
import { toast, toastError } from "@/components/admin/Toaster";
import type { AdminCategory, AdminProduct } from "@/lib/admin-data";
import { adminApi } from "@/lib/admin-api";
import { applyTax, overwrites, taxChanges, taxSaid, undoTax, type TaxPatch } from "@/lib/gst-bulk";
import { ArConfirm } from "./aronium-d-kit";
import { GST_BRACKETS } from "@/lib/gst";
import { errText, getSettings } from "@/lib/orders-db";
import { ArEmpty, ArGrid, ArIcon, ArScreen, ArSwitch, ArToolbar, menuOf, useArKeys, useArMenu, type ArCol } from "./aronium-kit";
import { ArHelp, ArInfo } from "./aronium-help";
import "./aronium-screens-b.css";
import "./aronium-screens-c.css";

// Management • Tax rates • Product taxes (HSN), on Aronium's Products layout:
// the product groups down the left, the search row and the grid on the
// right, each product's HSN code and GST slab edited in the grid. A group's
// HSN code, slab, or both are set with Fill missing or Set on all (which asks
// first when it replaces codes, and can be undone). A product without its own
// slab uses the shop's default, from Settings.
const HSN_OK = /^(\d{4}|\d{6}|\d{8})$/;
const PAGE = 300;

export default function AroniumGstHsn() {
  const tree = useArMenu();
  const [cats, setCats] = useState<AdminCategory[]>([]);
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [shopRate, setShopRate] = useState(18);
  const [err, setErr] = useState("");
  const [missing, setMissing] = useState(true);
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string>("");
  const [sel, setSel] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  // saved just now: kept in the "missing only" list so the change shows, with what was saved
  const [saved, setSaved] = useState<Map<string, string>>(new Map());

  const load = () =>
    Promise.all([adminApi().listCategories(), adminApi().listProducts(), getSettings().catch(() => ({ gst_rate: 18 }))]).then(
      ([c, p, s]) => {
        setCats(c);
        setProducts(p.filter((x) => x.status !== "archived"));
        setShopRate(s.gst_rate);
        setErr("");
      },
      (e) => setErr(errText(e)),
    );
  useEffect(() => {
    void load();
  }, []);
  useArKeys({ refresh: () => void load() });

  // a product on the shop's default slab isn't missing anything; only an HSN code can be
  const gap = (p: AdminProduct) => !p.hsn;
  const inGroup = useMemo(() => (products ?? []).filter((p) => !group || p.category_id === group), [products, group]);
  const shown = useMemo(() => {
    const w = q.trim().toLowerCase();
    return inGroup.filter((p) => (!missing || !!w || gap(p) || saved.has(p.id)) && (!w || p.name.toLowerCase().includes(w) || p.hsn.includes(w)));
  }, [inGroup, missing, q, saved]);
  const noHsn = (products ?? []).filter((p) => !p.hsn).length;
  const noRate = (products ?? []).filter((p) => p.gst_rate == null).length;
  const cat = cats.find((c) => c.id === group) ?? null;
  const patchLocal = (id: string, patch: Partial<AdminProduct>) => setProducts((l) => (l ?? []).map((p) => (p.id === id ? { ...p, ...patch } : p)));
  async function save(p: AdminProduct, patch: Partial<Pick<AdminProduct, "hsn" | "gst_rate">>) {
    try {
      await adminApi().updateProduct(p.id, patch);
      patchLocal(p.id, patch);
      const said = "hsn" in patch ? (patch.hsn ? `HSN ${patch.hsn} saved` : "HSN cleared") : `GST ${patch.gst_rate == null ? `default (${shopRate}%)` : `${patch.gst_rate}%`} saved`;
      setSaved((m) => new Map(m).set(p.id, said));
      toast(`${p.name}: ${said}`);
    } catch (e) {
      toastError(errText(e));
    }
  }

  const cols: ArCol<AdminProduct>[] = [
    { k: "name", label: "Name", render: (p) => p.name, sort: (p) => p.name },
    { k: "group", label: "Group", render: (p) => p.category_name, sort: (p) => p.category_name ?? "" },
    { k: "hsn", label: "HSN code", render: (p) => <HsnCell key={p.id + p.hsn} p={p} onSave={(hsn) => save(p, { hsn })} />, sort: (p) => p.hsn },
    {
      k: "rate",
      label: "GST slab",
      render: (p) => (
        <select className="adm-input arc-rate" aria-label={`${p.name} GST slab`} value={p.gst_rate == null ? "" : String(p.gst_rate)} onChange={(e) => save(p, { gst_rate: e.target.value === "" ? null : Number(e.target.value) })}>
          <option value="">Default ({shopRate}%)</option>
          {GST_BRACKETS.map((b) => (
            <option key={b} value={b}>
              GST {b}%
            </option>
          ))}
        </select>
      ),
      sort: (p) => p.gst_rate ?? -1,
    },
    { k: "split", label: "CGST + SGST", right: true, render: (p) => `${(p.gst_rate ?? shopRate) / 2}% + ${(p.gst_rate ?? shopRate) / 2}%` },
    { k: "igst", label: "IGST", right: true, render: (p) => `${p.gst_rate ?? shopRate}%` },
    { k: "saved", label: "", render: (p) => (saved.has(p.id) ? <span className="arc-pos">✓ {saved.get(p.id)}</span> : "") },
  ];

  return (
    <ArScreen className="arc">
      <ArToolbar
        tools={[
          { icon: "refresh", label: "Refresh", onClick: () => void load() },
          { icon: "percent", label: "Tax rates", href: "/admin/tax-rates", title: "The GST slabs" },
          { icon: "help", label: "Help", onClick: () => setHelp(true) },
        ]}
      >
        <span className="ars-tool-switch">
          <ArSwitch on={missing} onChange={setMissing} label="Missing HSN only" />
        </span>
      </ArToolbar>
      {err && <p className="adm-err">{err}</p>}
      {products && (
        <ArInfo>
          {noHsn} of {products.length} products have no HSN code · {noRate} use the shop&apos;s default slab ({shopRate}%), set in <Link href="/admin/settings?view=shop&t=gst">Shop settings › GST</Link>. Every line of a tax invoice needs an HSN code.
        </ArInfo>
      )}
      <div className="ars-body">
        <nav className="arp-tree" aria-label="Product groups" onContextMenu={(e) => tree.open(e, menuOf([{ label: "Refresh", key: "F5", onClick: () => void load() }]))}>
          {tree.node}
          <button type="button" className={`arp-root ${!group ? "is-on" : ""}`} onClick={() => setGroup("")}>
            <ArIcon name="folder" size={16} />
            Products
          </button>
          <ul>
            {cats.map((c) => {
              const mine = (products ?? []).filter((p) => p.category_id === c.id);
              const gaps = mine.filter(gap).length;
              return (
                <li key={c.id}>
                  <button type="button" className={group === c.id ? "is-on" : ""} onClick={() => setGroup(c.id)} title={gaps ? `${gaps} missing` : "All set"}>
                    <ArIcon name="folder" size={16} />
                    <span>{c.name}</span>
                    <small>{gaps ? `${gaps} missing` : "✓"}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <section className="arp-list">
          {cat && <GroupBand key={cat.id} cat={cat} products={inGroup} onDone={load} />}
          <div className="arp-search ars-cs-search">
            <input type="search" placeholder="Search any product or HSN" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
            <ArIcon name="search" size={20} />
            {q.trim() && missing && <span className="arc-note">Searching every product</span>}
            <span className="arp-count">
              Products count: <b>{products ? shown.length : "…"}</b>
            </span>
          </div>
          {!products ? (
            <p className="arc-note arc-pane">Loading.</p>
          ) : !shown.length ? (
            <ArEmpty title={q.trim() ? "Nothing matches" : missing ? "Every product here has an HSN code" : "Nothing matches"} />
          ) : (
            <ArGrid cols={cols} rows={shown.slice(0, limit)} keyOf={(p) => p.id} sel={sel} onSel={setSel} className="arc-grid" />
          )}
          {shown.length > limit && (
            <div className="arc-more">
              <span className="arc-note">Showing {limit} of {shown.length}.</span>
              <button type="button" className="arc-btn" onClick={() => setLimit((n) => n + PAGE)}>
                Show {Math.min(PAGE, shown.length - limit)} more
              </button>
              <button type="button" className="arc-btn" onClick={() => setLimit(shown.length)}>
                Show all
              </button>
            </div>
          )}
        </section>
      </div>

      <ArHelp open={help} onClose={() => setHelp(false)} title="Product taxes (HSN)">
        <p>Each product&apos;s HSN code and GST slab. A tax invoice needs an HSN code on every line, and the slab decides what is charged and claimed.</p>
        <p>For a whole group, type an HSN code, pick a slab, or both: Fill missing fills only the products still without them; Set on all sets every product in the group, asks first if it replaces codes they already have, and can be undone from the notice that follows.</p>
        <p>To find a product that already has a code, type its name in the search box: the search looks through every product, not only the missing ones.</p>
        <p>To change one product, edit its HSN code (saved when you press Enter or leave the box; a tick shows what was saved) or pick its slab in the grid. Default means the shop&apos;s default slab, from Shop settings. Orders already placed keep what they were charged.</p>
      </ArHelp>
    </ArScreen>
  );
}

function HsnCell({ p, onSave }: { p: AdminProduct; onSave: (hsn: string) => void }) {
  const [hsn, setHsn] = useState(p.hsn);
  const bad = hsn !== "" && !HSN_OK.test(hsn);
  // a code that can't be saved yet: leaving the page asks first
  useLeaveGuard(bad);
  return (
    <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
    <input
      className="adm-input arc-hsn"
      inputMode="numeric"
      maxLength={8}
      placeholder="HSN"
      aria-label={`${p.name} HSN code`}
      aria-invalid={bad}
      title={bad ? "An HSN code is 4, 6 or 8 digits." : undefined}
      value={hsn}
      onChange={(e) => setHsn(e.target.value.replace(/\D/g, ""))}
      onBlur={() => !bad && hsn !== p.hsn && onSave(hsn)}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
      {bad && <small className="arc-neg">An HSN code is 4, 6 or 8 digits.</small>}
    </span>
  );
}

// the selected group's band: its HSN code and slab, set together on the
// products still missing them or on all of them
function GroupBand({ cat, products, onDone }: { cat: AdminCategory; products: AdminProduct[]; onDone: () => Promise<unknown> }) {
  const hsns = [...new Set(products.map((p) => p.hsn).filter(Boolean))];
  const rates = [...new Set(products.map((p) => p.gst_rate).filter((r) => r != null))];
  const [hsn, setHsn] = useState(hsns.length === 1 ? hsns[0] : "");
  const [rate, setRate] = useState<string>(rates.length === 1 ? String(rates[0]) : "");
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const gaps = products.filter((p) => !p.hsn).length;
  const hsnBad = hsn !== "" && !HSN_OK.test(hsn);
  // an HSN code, a slab, or both (the same as the ordinary design)
  const ready = !hsnBad && (hsn !== "" || rate !== "");
  const patch: TaxPatch = { ...(hsn ? { hsn } : {}), ...(rate ? { gst_rate: Number(rate) } : {}) };
  const fills = ready ? taxChanges(products, patch, true).length : 0;
  const sets = ready ? taxChanges(products, patch, false).length : 0;
  const replaced = ready ? overwrites(products, patch) : 0;
  const why = !ready ? (hsnBad ? "Fix the HSN code first" : "Type an HSN code or pick a slab first") : busy ? "Saving" : "";

  async function apply(onlyMissing: boolean) {
    if (!ready || busy) return;
    setAsking(false);
    setBusy(true);
    try {
      const { done, failed } = await applyTax(products, patch, onlyMissing);
      const undo = done.length
        ? async () => {
            const left = await undoTax(done);
            if (left.length) toastError(new Error(`${cat.name}: couldn't put back ${left.join(", ")}. Set ${left.length === 1 ? "it" : "them"} in the grid.`));
            else toast(`${cat.name}: put back as it was`);
            await onDone();
          }
        : undefined;
      if (failed.length) toastError(new Error(taxSaid(cat.name, done.length, failed)));
      else toast(taxSaid(cat.name, done.length, failed), { undo });
      await onDone();
    } catch (e) {
      toastError(errText(e));
    }
    setBusy(false);
  }

  return (
    <div className="arc-pane">
      <div className="arc-inline">
        <b>{cat.name}</b>
        <span className="arc-grey">
          {products.length} product{products.length === 1 ? "" : "s"}
          {gaps ? ` · ${gaps} missing` : " · all set"}
        </span>
      </div>
      <div className="arc-inline">
        <input className="adm-input is-short" inputMode="numeric" maxLength={8} placeholder="HSN code" aria-label={`${cat.name} HSN code`} aria-invalid={hsnBad} value={hsn} onChange={(e) => setHsn(e.target.value.replace(/\D/g, ""))} />
        <select className="adm-input is-short" aria-label={`${cat.name} GST slab`} value={rate} onChange={(e) => setRate(e.target.value)}>
          <option value="">Slab: leave as is</option>
          {GST_BRACKETS.map((b) => (
            <option key={b} value={b}>
              GST {b}%
            </option>
          ))}
        </select>
        <button type="button" className="arc-btn" disabled={!!why || !fills} title={why || (!fills ? "Nothing is missing here: every product already has these" : `Fills ${fills} product${fills === 1 ? "" : "s"} still without them`)} onClick={() => apply(true)}>
          Fill missing{ready && fills ? ` (${fills})` : ""}
        </button>
        <button type="button" className="arc-btn" disabled={!!why || !sets} title={why || (!sets ? "Every product here already has these" : undefined)} onClick={() => (replaced ? setAsking(true) : apply(false))}>
          Set on all {products.length}
        </button>
      </div>
      {hsnBad && <p className="adm-err">An HSN code is 4, 6 or 8 digits.</p>}
      {!hsnBad && why && <p className="arc-note">{why} to fill or set this group.</p>}
      <ArConfirm
        open={asking}
        danger={false}
        title={`Set ${[hsn && `HSN ${hsn}`, rate && `GST ${rate}%`].filter(Boolean).join(" and ")} on all of ${cat.name}?`}
        yes={`Change ${sets}`}
        onYes={() => void apply(false)}
        onClose={() => setAsking(false)}
      >
        {sets} of {products.length} product{products.length === 1 ? "" : "s"} will change. {replaced} already {replaced === 1 ? "has its" : "have their"} own different {hsn && rate ? "code or slab" : hsn ? "code" : "slab"}, which will be replaced. You can undo straight after. Orders already placed keep what they were charged.
      </ArConfirm>
    </div>
  );
}
