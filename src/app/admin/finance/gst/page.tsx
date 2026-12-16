"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import type { AdminCategory, AdminProduct } from "@/lib/admin-data";
import { adminApi } from "@/lib/admin-api";
import { applyTax, overwrites, taxChanges, taxSaid, undoTax, type TaxPatch } from "@/lib/gst-bulk";
import { Confirm, useLeaveGuard } from "@/components/admin/kit";
import { GST_BRACKETS } from "@/lib/gst";
import { errText, getSettings } from "@/lib/orders-db";
import AroniumGstHsn from "@/components/admin/shells/AroniumGstHsn";
import { useAdminStyle } from "@/lib/admin-style";
import "./tax.css";

// HSN codes and GST rates for the whole catalogue in one place: set them per
// category (all products, or only the ones still missing), then override any
// single product below. A tax invoice needs an HSN on every line, and each
// product's GST rate decides what is charged and claimed.
const HSN_OK = /^(\d{4}|\d{6}|\d{8})$/;
const PAGE = 200;

export default function TaxPage() {
  return useAdminStyle() === "aronium" ? <AroniumGstHsn /> : <TaxOriginal />;
}

function TaxOriginal() {
  const [cats, setCats] = useState<AdminCategory[]>([]);
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [shopRate, setShopRate] = useState(18);
  const [err, setErr] = useState("");
  const [only, setOnly] = useState<"missing" | "all">("missing");
  const [q, setQ] = useState("");
  // how many rows are drawn (more on "Show more"), and the ones saved just now,
  // which stay in the "missing" list so the change can be seen
  const [limit, setLimit] = useState(PAGE);
  const [touched, setTouched] = useState<Set<string>>(new Set());

  const load = () =>
    Promise.all([adminApi().listCategories(), adminApi().listProducts(), getSettings().catch(() => ({ gst_rate: 18 }))]).then(
      ([c, p, s]) => {
        setCats(c);
        setProducts(p.filter((x) => x.status !== "archived"));
        setShopRate(s.gst_rate);
      },
      (e) => setErr(errText(e)),
    );
  useEffect(() => {
    void load();
  }, []);

  // a product on the shop's default rate isn't missing anything; only an HSN code can be
  const missing = (p: AdminProduct) => !p.hsn;
  const shown = useMemo(() => {
    const words = q.trim().toLowerCase();
    return (products ?? []).filter((p) => (only === "all" || !!words || missing(p) || touched.has(p.id)) && (!words || p.name.toLowerCase().includes(words) || p.hsn.includes(words)));
  }, [products, only, q, touched]);

  const noHsn = (products ?? []).filter((p) => !p.hsn).length;
  const noRate = (products ?? []).filter((p) => p.gst_rate == null).length;

  // one product changed: keep the list in step without reloading everything
  const patchLocal = (id: string, patch: Partial<AdminProduct>) => {
    setTouched((t) => new Set(t).add(id));
    setProducts((l) => (l ?? []).map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  return (
    <div>
      <Link href="/admin/products" className="adm-back adm-only-narrow">
        ← Products
      </Link>
      <header className="adm-pagehead">
        <h1>GST &amp; HSN</h1>
        <p>HSN code and GST rate for every product. Set them per category, then change any single product below. Every line of a tax invoice needs an HSN code.</p>
      </header>
      {err && <p className="adm-err">{err}</p>}

      {products && (
        <p className="tax-status">
          <b>{noHsn}</b> of {products.length} products have no HSN code · {noRate} use the shop&apos;s default rate ({shopRate}%), set in{" "}
          <Link href="/admin/settings?t=gst">Settings › GST</Link>
        </p>
      )}

      <section className="adm-card tax-cats">
        <h2>By category</h2>
        <div className="tax-catlist">
          {cats.map((c) => (
            <CategoryRow key={c.id} cat={c} products={(products ?? []).filter((p) => p.category_id === c.id)} onDone={load} />
          ))}
        </div>
      </section>

      <section className="adm-card tax-prods">
        <div className="tax-head">
          <h2>Products</h2>
          <div className="adm-chips" role="group" aria-label="Which products">
            <button type="button" className={`adm-chip ${only === "missing" ? "is-on" : ""}`} aria-pressed={only === "missing"} onClick={() => setOnly("missing")}>
              Missing HSN
            </button>
            <button type="button" className={`adm-chip ${only === "all" ? "is-on" : ""}`} aria-pressed={only === "all"} onClick={() => setOnly("all")}>
              All
            </button>
          </div>
          <input className="adm-input" type="search" placeholder="Search any product or HSN" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
        </div>
        {q.trim() && only === "missing" && <p className="adm-muted adm-small">Searching every product, with or without an HSN code.</p>}
        {!products ? (
          <p className="adm-muted">Loading.</p>
        ) : shown.length === 0 ? (
          <p className="adm-muted">{only === "missing" ? "Every product has an HSN code." : "Nothing matches."}</p>
        ) : (
          <ul className="tax-list">
            {shown.slice(0, limit).map((p) => (
              <ProductRow key={p.id} p={p} shopRate={shopRate} onSaved={(patch) => patchLocal(p.id, patch)} />
            ))}
          </ul>
        )}
        {shown.length > limit && (
          <p className="adm-muted adm-small">
            Showing {limit} of {shown.length}.{" "}
            <button type="button" className="adm-link" onClick={() => setLimit((n) => n + PAGE)}>
              Show {Math.min(PAGE, shown.length - limit)} more
            </button>{" "}
            ·{" "}
            <button type="button" className="adm-link" onClick={() => setLimit(shown.length)}>
              Show all
            </button>
          </p>
        )}
      </section>
    </div>
  );
}

function CategoryRow({ cat, products, onDone }: { cat: AdminCategory; products: AdminProduct[]; onDone: () => Promise<unknown> }) {
  const hsns = [...new Set(products.map((p) => p.hsn).filter(Boolean))];
  const rates = [...new Set(products.map((p) => p.gst_rate).filter((r) => r != null))];
  const [hsn, setHsn] = useState(hsns.length === 1 ? hsns[0] : "");
  const [rate, setRate] = useState<string>(rates.length === 1 ? String(rates[0]) : "");
  const [busy, setBusy] = useState(false);
  const gaps = products.filter((p) => !p.hsn).length;
  const hsnBad = hsn !== "" && !HSN_OK.test(hsn);
  const ready = !hsnBad && (hsn !== "" || rate !== "");

  const patch: TaxPatch = { ...(hsn ? { hsn } : {}), ...(rate ? { gst_rate: Number(rate) } : {}) };
  const fills = ready ? taxChanges(products, patch, true).length : 0;
  const sets = ready ? taxChanges(products, patch, false).length : 0;
  const replaced = ready ? overwrites(products, patch) : 0;
  // "Set all" replaces codes products already have, so it asks first
  const [asking, setAsking] = useState(false);

  async function apply(onlyMissing: boolean) {
    if (!ready || busy) return;
    setAsking(false);
    setBusy(true);
    try {
      const { done, failed } = await applyTax(products, patch, onlyMissing);
      const undo = done.length
        ? async () => {
            const left = await undoTax(done);
            if (left.length) toastError(new Error(`${cat.name}: couldn't put back ${left.join(", ")}. Set ${left.length === 1 ? "it" : "them"} below.`));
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
  const why = !ready ? (hsnBad ? "Fix the HSN code first" : "Type an HSN code or pick a rate first") : busy ? "Saving" : "";

  return (
    <div className="tax-cat">
      <div className="tax-catname">
        <b>{cat.name}</b>
        <small>
          {products.length} product{products.length === 1 ? "" : "s"}
          {gaps ? ` · ${gaps} missing` : " · all set"}
        </small>
      </div>
      <input className="adm-input tax-hsn" inputMode="numeric" maxLength={8} placeholder="HSN" aria-label={`${cat.name} HSN code`} aria-invalid={hsnBad} value={hsn} onChange={(e) => setHsn(e.target.value.replace(/\D/g, ""))} />
      <select className="adm-input tax-rate" aria-label={`${cat.name} GST rate`} value={rate} onChange={(e) => setRate(e.target.value)}>
        <option value="">Rate…</option>
        {GST_BRACKETS.map((b) => (
          <option key={b} value={b}>
            {b}%
          </option>
        ))}
      </select>
      <div className="tax-catbtns">
        <button type="button" className="adm-btn" disabled={!!why || !fills} title={why || (!fills ? "Nothing is missing here: every product already has these" : `Fills ${fills} product${fills === 1 ? "" : "s"} still without them`)} onClick={() => apply(true)}>
          Fill missing{ready && fills ? ` (${fills})` : ""}
        </button>
        <button type="button" className="adm-btn" disabled={!!why || !sets} title={why || (!sets ? "Every product here already has these" : undefined)} onClick={() => (replaced ? setAsking(true) : apply(false))}>
          Set all {products.length}
        </button>
      </div>
      {hsnBad && <p className="adm-err tax-err">An HSN code is 4, 6 or 8 digits.</p>}
      <Confirm
        open={asking}
        danger={false}
        title={`Set ${[hsn && `HSN ${hsn}`, rate && `GST ${rate}%`].filter(Boolean).join(" and ")} on all of ${cat.name}?`}
        body={
          <p>
            {sets} of {products.length} product{products.length === 1 ? "" : "s"} will change. {replaced} already {replaced === 1 ? "has its" : "have their"} own different {hsn && rate ? "code or rate" : hsn ? "code" : "rate"}, which will be replaced. You can undo straight after. Orders already placed keep what they were charged.
          </p>
        }
        confirmLabel={`Change ${sets}`}
        busy={busy}
        onConfirm={() => void apply(false)}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}

function ProductRow({ p, shopRate, onSaved }: { p: AdminProduct; shopRate: number; onSaved: (patch: Partial<AdminProduct>) => void }) {
  const [hsn, setHsn] = useState(p.hsn);
  const [saved, setSaved] = useState("");
  const bad = hsn !== "" && !HSN_OK.test(hsn);
  // a code that can't be saved yet: leaving the page asks first
  useLeaveGuard(bad);

  async function save(patch: Partial<Pick<AdminProduct, "hsn" | "gst_rate">>) {
    try {
      await adminApi().updateProduct(p.id, patch);
      onSaved(patch);
      const said = "hsn" in patch ? (patch.hsn ? `HSN ${patch.hsn} saved` : "HSN cleared") : `GST ${patch.gst_rate == null ? `default (${shopRate}%)` : `${patch.gst_rate}%`} saved`;
      setSaved(said);
      toast(`${p.name}: ${said}`);
    } catch (e) {
      setSaved("");
      toastError(errText(e));
    }
  }

  return (
    <li className="tax-row">
      <span className="tax-name">
        {p.name}
        <small>{p.category_name}</small>
      </span>
      <input
        className="adm-input tax-hsn"
        inputMode="numeric"
        maxLength={8}
        placeholder="HSN"
        aria-label={`${p.name} HSN code`}
        aria-invalid={bad}
        value={hsn}
        onChange={(e) => (setHsn(e.target.value.replace(/\D/g, "")), setSaved(""))}
        onBlur={() => !bad && hsn !== p.hsn && save({ hsn })}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      />
      <select className="adm-input tax-rate" aria-label={`${p.name} GST rate`} value={p.gst_rate == null ? "" : String(p.gst_rate)} onChange={(e) => save({ gst_rate: e.target.value === "" ? null : Number(e.target.value) })}>
        <option value="">Default ({shopRate}%)</option>
        {GST_BRACKETS.map((b) => (
          <option key={b} value={b}>
            {b}%
          </option>
        ))}
      </select>
      {bad ? <span className="adm-err adm-small tax-msg">An HSN code is 4, 6 or 8 digits.</span> : saved ? <span className="adm-small tax-msg" style={{ color: "var(--adm-good, #167a43)" }}>✓ {saved}</span> : null}
    </li>
  );
}
