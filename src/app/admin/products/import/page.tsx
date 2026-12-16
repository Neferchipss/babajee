"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { isAdminDemo, adminApi } from "@/lib/admin-api";
import type { AdminCategory, AdminProduct } from "@/lib/admin-data";
import { errText } from "@/lib/orders-db";
import { FIELD_LABELS, noStockNote, planImport, planSummary, type ImportField, type ImportPlan } from "@/lib/product-import";
import { keepQuery } from "@/components/admin/editor/ProductBasics";
import { downloadTemplate, runImport, type ImportResult } from "@/lib/product-import-run";
import { useAdminStyle } from "@/lib/admin-style";
import AroniumImport from "@/components/admin/shells/AroniumImport";
import { readSheet } from "@/lib/stock-in/sheet";

// Products > Import from a sheet: add products and update prices, stock,
// codes, GST and more from an .xlsx or .csv, one row per option. The sheet is
// read here in the browser, matched to the shop (lib/product-import.ts), and
// shown as a plan; nothing is written until "Apply" is pressed. New products
// come in on the shop or as drafts, as picked; missing categories can be made.
export default function ImportPage() {
  return useAdminStyle() === "aronium" ? <AroniumImport /> : <ImportOriginal />;
}

function ImportOriginal() {
  const api = adminApi();
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [cats, setCats] = useState<AdminCategory[]>([]);
  const [file, setFile] = useState("");
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [err, setErr] = useState("");
  const [going, setGoing] = useState<{ done: number; of: number } | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [rows, setRows] = useState<string[][] | null>(null);
  // new products: on the shop (those with a price) or drafts; categories the sheet names but the shop lacks: made
  const [live, setLive] = useState(true);
  const [makeCats, setMakeCats] = useState(false);

  const load = () => Promise.all([api.listProducts(), api.listCategories()]).then(([p, c]) => (setProducts(p), setCats(c)));
  useEffect(() => {
    load().catch((e) => setErr(errText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function pick(f: File | undefined) {
    if (!f || !products) return;
    setErr("");
    setResult(null);
    try {
      const read = readSheet({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      setFile(f.name);
      setRows(read);
      setPlan(planImport(read, products, cats, { makeCategories: makeCats }));
    } catch (e) {
      setPlan(null);
      setErr(e instanceof Error ? e.message : errText(e));
    }
  }

  async function apply() {
    if (!plan) return;
    setErr("");
    let res: ImportResult;
    // a failure says so in plain words and never leaves the button on "Saving x of y"
    try {
      res = await runImport(api, plan, (done, of) => setGoing({ done, of }), { live });
    } catch (e) {
      const msg = `The import stopped before it finished (${errText(e)}). Check the products list, then try again for anything missing.`;
      setErr(msg);
      toastError(msg);
      await load().catch(() => {});
      return;
    } finally {
      setGoing(null);
    }
    const stockNote = noStockNote(plan);
    setResult(res);
    setPlan(null);
    if (res.failed.length) toastError(`${res.failed.length} row${res.failed.length === 1 ? "" : "s"} didn't go in: see the list`);
    else toast(`Import done: ${res.ok} change${res.ok === 1 ? "" : "s"}.${stockNote ? ` ${stockNote}` : ""}`, stockNote ? { tone: "info", link: { label: "Add stock", href: keepQuery("/admin/inventory/stock") } } : {});
    await load().catch(() => {});
  }

  const count = plan ? plan.updates.length + plan.newOptions.length + plan.newProducts.length : 0;
  const shownFields = (Object.keys(FIELD_LABELS) as ImportField[]).filter((f) => plan && !plan.unmapped.includes(f));

  return (
    <div className="imp">
      <Link href="/admin/products" className="adm-back adm-only-narrow">
        ← Products
      </Link>
      <header className="adm-pagehead">
        <h1>Import from a sheet</h1>
        <p>
          Add products, or update prices, stock, codes, GST and more, from an Excel (.xlsx) or .csv file with one row per option. You see exactly what will change before
          anything is saved. New products go on the shop (if they have a price) or in as drafts, as you choose. Empty cells are left alone, never wiped.
        </p>
      </header>
      {err && <p className="adm-err">{err}</p>}

      <section className="adm-card imp-pick">
        <label className="adm-btn pri imp-file">
          {products ? "Choose a sheet" : "Loading the shop…"}
          <input type="file" accept=".xlsx,.csv" disabled={!products || !!going} onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        <button type="button" className="adm-btn" onClick={() => downloadTemplate(cats)} disabled={!cats.length}>
          Download a template
        </button>
        <p className="adm-muted adm-small" style={{ margin: 0 }}>
          Columns can be in any order and use the usual names: Product (or Item name), Category, Option (or Size, Colour), Selling price, MRP (or Was price), Stock (or Qty), SKU,
          Barcode, Brand, HSN, GST %, Buying price (or Cost), Weight (g), Tags, Description. A row is matched by its SKU first, then by name and option.
        </p>
      </section>

      {plan && (
        <section className="adm-card imp-plan">
          <div className="imp-head">
            <div>
              <h2>{file}</h2>
              <p className="adm-small" style={{ margin: 0 }}>
                {planSummary(plan)}
              </p>
              {noStockNote(plan) && (
                <p className="adm-small" style={{ margin: "4px 0 0" }}>
                  {noStockNote(plan)}
                </p>
              )}
              <p className="adm-muted adm-small" style={{ margin: "4px 0 0" }}>
                Columns found: {shownFields.map((f) => FIELD_LABELS[f]).join(", ") || "none"}
              </p>
            </div>
            <div className="adm-actions">
              <button type="button" className="adm-btn pri" disabled={!count || !!going} onClick={apply}>
                {going ? `Saving ${going.done} of ${going.of}` : `Apply ${count} change${count === 1 ? "" : "s"}`}
              </button>
              <button type="button" className="adm-btn" disabled={!!going} onClick={() => setPlan(null)}>
                Cancel
              </button>
            </div>
          </div>

          <div className="adm-stack" style={{ gap: 6, margin: "8px 0" }}>
            {plan.newProducts.length > 0 && (
              <label className="adm-small" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={live} onChange={(e) => setLive(e.target.checked)} />
                Put new products on the shop (those with a selling price; the rest come in as drafts)
              </label>
            )}
            {plan.missingCategories.length > 0 && (
              <label className="adm-small" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={makeCats}
                  onChange={(e) => {
                    setMakeCats(e.target.checked);
                    if (rows && products) setPlan(planImport(rows, products, cats, { makeCategories: e.target.checked }));
                  }}
                />
                Create missing categories: {plan.missingCategories.join(", ")}
              </label>
            )}
          </div>
          {plan.problems.length > 0 && (
            <details className="imp-block" open>
              <summary>
                {plan.problems.length} note{plan.problems.length === 1 ? "" : "s"}: a row with a mistake is skipped; a stock count for an uncounted option starts it counting
              </summary>
              <ul className="imp-list">
                {plan.problems.map((p, i) => (
                  <li key={i}>
                    <b>Row {p.row}</b> {p.message}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {plan.updates.length > 0 && (
            <details className="imp-block" open>
              <summary>{plan.updates.length} to update</summary>
              <div className="rpt-scroll">
                <table className="adm-table imp-table">
                  <thead>
                    <tr>
                      <th>Row</th>
                      <th>Product</th>
                      <th>Changes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.updates.map((u) => (
                      <tr key={u.row}>
                        <td className="adm-muted">{u.row}</td>
                        <td>
                          {u.name}
                          {u.option !== "Default" && <span className="adm-muted"> · {u.option}</span>}
                        </td>
                        <td className="adm-small">
                          {u.changes.map((c) => (
                            <div key={c.field}>
                              {FIELD_LABELS[c.field]}: <s className="adm-muted">{c.from}</s> → <b>{c.to}</b>
                            </div>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          {plan.newOptions.length > 0 && (
            <details className="imp-block" open>
              <summary>{plan.newOptions.length} new options on products already in the shop</summary>
              <ul className="imp-list">
                {plan.newOptions.map((o) => (
                  <li key={o.row}>
                    <b>Row {o.row}</b> {o.name} · {o.option || "new option"}
                    {o.variant.price != null ? ` · ₹${o.variant.price}` : ""}
                    {o.stock != null ? ` · ${o.stock} in stock` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {plan.newProducts.length > 0 && (
            <details className="imp-block" open>
              <summary>
                {plan.newProducts.length} new products ({live ? "on the shop if priced, else drafts" : "as drafts"})
              </summary>
              <ul className="imp-list">
                {plan.newProducts.map((n) => (
                  <li key={n.key}>
                    <b>
                      Row{n.rows.length > 1 ? "s" : ""} {n.rows.join(", ")}
                    </b>{" "}
                    {n.name} <span className="adm-muted">in {n.categoryName}{n.categoryId.startsWith("new:") ? " (new category)" : ""}</span>
                    {" · "}
                    {n.options.map((o) => `${o.label === "Default" ? "" : `${o.label} `}${o.variant.price != null ? `₹${o.variant.price}` : "no price"}`).join(", ")}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {isAdminDemo() && <p className="adm-muted adm-small">Demo: stock counts and buying prices are not saved here.</p>}
        </section>
      )}

      {result && (
        <section className="adm-card">
          <h2 style={{ marginTop: 0 }}>Done</h2>
          <p>
            {result.ok} saved{result.live ? `, ${result.live} new on the shop` : ""}
            {result.drafts.length ? `, ${result.drafts.length} new as drafts` : ""}
            {result.failed.length ? `, ${result.failed.length} didn't go in:` : "."}
          </p>
          {result.failed.length > 0 && (
            <ul className="imp-list">
              {result.failed.map((f, i) => (
                <li key={i}>
                  <b>{f.what}</b> {f.why}
                </li>
              ))}
            </ul>
          )}
          {result.drafts.length > 0 && (
            <Link className="adm-btn" href="/admin/products?need=hidden">
              See the drafts
            </Link>
          )}
        </section>
      )}
    </div>
  );
}
