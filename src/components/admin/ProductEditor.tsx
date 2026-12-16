"use client";

import Link from "next/link";

import { errText, getSettings } from "@/lib/orders-db";
import ProductStock from "@/components/admin/stock/ProductStock";
import { askDiscard, Dialog } from "@/components/admin/ui";
import { useEffect, useRef, useState } from "react";
import { type AdminCategory, type AdminProduct } from "@/lib/admin-data";
import { toast, toastError } from "@/components/admin/Toaster";
import { Api, STATUSES, blockedText, factsOf, keepQuery, mainPrice, needsOf, publishCheck, warnText } from "./editor/ProductBasics";
import { AddPhotos, PhotoGroup } from "./editor/Photos";
import { useBoxes, usePhotoManager } from "./editor/useProductParts";
import { HsnField, Pricing } from "./editor/Pricing";
import { StockHistory } from "./editor/Details";

// the product list and table use these too
export { mainPrice, needsOf, needsWork, setMainPrice } from "./editor/ProductBasics";

// A product's name, edited where it is shown (on its card, as the editor's
// title): it reads as text and grows with it; Enter or leaving it saves.
export function EditableName({ value, onSave, className = "" }: { value: string; onSave: (name: string) => void; className?: string }) {
  const [v, setV] = useState(value);
  const [was, setWas] = useState(value);
  // Escape cancels: the blur that follows must not save what was typed
  const cancelled = useRef(false);
  if (value !== was) {
    setWas(value);
    setV(value);
  }
  return (
    <textarea
      className={`ape-inline ape-inline--name ${className}`}
      aria-label="Product name"
      rows={1}
      value={v}
      spellCheck={false}
      onChange={(e) => setV(e.target.value.replace(/\n/g, ""))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") {
          e.stopPropagation();
          cancelled.current = true;
          setV(value);
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        if (cancelled.current) {
          cancelled.current = false;
          return;
        }
        const t = v.trim();
        if (!t) setV(value);
        else if (t !== value) onSave(t);
      }}
    />
  );
}
// A price, edited where it is shown: ₹ and the amount; empty or 0 is no price yet.
export function EditablePrice({ value, onSave, label, className = "" }: { value: number; onSave: (price: number) => void; label: string; className?: string }) {
  const [v, setV] = useState(value ? String(value) : "");
  const [was, setWas] = useState(value);
  // Escape cancels: the blur that follows must not save what was typed
  const cancelled = useRef(false);
  if (value !== was) {
    setWas(value);
    setV(value ? String(value) : "");
  }
  return (
    <label className={`ape-inline-price ${className}`}>
      <i aria-hidden="true">₹</i>
      <input
        className="ape-inline"
        aria-label={label}
        inputMode="decimal"
        placeholder="Add price"
        value={v}
        onChange={(e) => setV(e.target.value.replace(/[^\d.]/g, ""))}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.stopPropagation();
            cancelled.current = true;
            setV(value ? String(value) : "");
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          if (cancelled.current) {
            cancelled.current = false;
            return;
          }
          if (Number(v) !== value) onSave(Number(v) || 0);
        }}
      />
    </label>
  );
}
// One product, edited in place, in the order a shopkeeper works: name and
// photos, then the price (buying price, GST, cost, selling price, profit),
// stock and category. Everything else (description, codes, HSN, Google
// listing, delete) waits under "More". Every field saves as you leave it;
// there is no Save button to forget.
export default function ProductEditor({
  product,
  categories,
  api,
  onChanged,
  onClose,
  nav,
  sheet = true,
}: {
  product: AdminProduct;
  categories: AdminCategory[];
  api: Api;
  // the product after a change, re-read from the database
  onChanged: (p: AdminProduct) => void;
  onClose?: () => void;
  nav?: { at: number; of: number; prev?: () => void; next?: () => void; nextNeeds?: () => void };
  sheet?: boolean;
}) {
  const [status, setStatus] = useState<"" | "saving" | "saved">("");
  const [err, setErr] = useState("");
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Add stock / Stock adjustment, in a dialog over the panel; the shop's GST slab for its form
  const [stockOpen, setStockOpen] = useState(false);
  // typing in the stock form: Escape, Done and the backdrop ask first
  const [stockTyped, setStockTyped] = useState(false);
  const closeStock = () => {
    if (!askDiscard(stockTyped)) return;
    setStockTyped(false);
    setStockOpen(false);
  };
  const [shopRate, setShopRate] = useState(18);
  useEffect(() => {
    getSettings().then((s) => setShopRate(s.gst_rate), () => {});
  }, []);

  async function run(work: () => Promise<unknown>) {
    setStatus("saving");
    setErr("");
    try {
      await work();
      const fresh = await api.getProduct(product.id);
      if (fresh) onChanged(fresh);
      setStatus("saved");
      clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setStatus(""), 1800);
      return true;
    } catch (e) {
      setStatus("");
      setErr(errText(e));
      toastError(e);
      return false;
    }
  }

  // Esc closes; Alt + arrows step through the products
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && onClose && !document.querySelector("dialog[open]")) onClose();
      if (e.altKey && e.key === "ArrowRight") nav?.next?.();
      if (e.altKey && e.key === "ArrowLeft") nav?.prev?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const { boxMode, setup: boxSetup, addBox, enable: enableBoxes } = useBoxes(product, categories, api, run);
  // the one publish rule: a name and a price are needed; a photo and an HSN code are warned about
  const fullHref = keepQuery(`/admin/products/edit?id=${product.id}`);
  async function changeStatus(s: (typeof STATUSES)[number][0]) {
    const c = publishCheck(factsOf(product));
    if (s === "published" && !c.ok) {
      toastError(blockedText(c.missing));
      return;
    }
    if ((await run(() => api.setProductStatus(product, s))) && s === "published" && c.recommended.length) toast(`${product.name} is on the shop. ${warnText(c.recommended, "below")}`, { tone: "info" });
  }
  const { many, uploading, addFiles, itemsOf, groupProps, dragRef } = usePhotoManager(product, api, run, (n) => toast(`${n} photo${n === 1 ? "" : "s"} added to ${product.name}`));
  const needs = needsOf(product);

  return (
    <div className={sheet ? "ape ape--sheet" : "ape"} role={sheet ? "dialog" : undefined} aria-label={sheet ? `Edit ${product.name}` : undefined}>
      <div className="ape-bar">
        {nav && (
          <div className="ape-nav">
            <button type="button" className="ape-icon" onClick={nav.prev} disabled={!nav.prev} aria-label="Previous product" title="Previous (Alt + ←)">
              ‹
            </button>
            <span className="ape-pos">
              {nav.at} of {nav.of}
            </span>
            <button type="button" className="ape-icon" onClick={nav.next} disabled={!nav.next} aria-label="Next product" title="Next (Alt + →)">
              ›
            </button>
            {nav.nextNeeds && (
              <button type="button" className="ape-chip" onClick={nav.nextNeeds}>
                Next that needs work
              </button>
            )}
          </div>
        )}
        <span className={`ape-status ape-status--${status || "idle"}`} role="status">
          {status === "saving" ? "Saving" : status === "saved" ? "Saved" : ""}
        </span>
        {sheet && (
          <Link className="ape-chip ape-full" href={fullHref}>
            Open full page
          </Link>
        )}
        {onClose && (
          <button type="button" className="ape-icon ape-close" onClick={onClose} aria-label="Close" title="Close (Esc)">
            ×
          </button>
        )}
      </div>

      <div className="ape-body">
        <div className="ape-title">
          <EditableName className="ape-name" value={product.name} onSave={(n) => run(() => api.updateProduct(product.id, { name: n }))} />
          {/* draft while it's being prepared, on the shop, or archived when retired */}
          <span className="ape-status" role="radiogroup" aria-label="Status">
            {STATUSES.map(([s, label, hint]) => (
              <button key={s} type="button" role="radio" aria-checked={product.status === s} title={hint} className={product.status === s ? `is-on is-${s}` : ""} onClick={() => product.status !== s && void changeStatus(s)}>
                {label}
              </button>
            ))}
          </span>
        </div>
        {(needs.photo || needs.price || !product.hsn) && (
          <div className="ape-summary">
            {needs.price && <em>Needs a selling price to go on the shop</em>}
            {needs.photo && <em>No photo yet (recommended)</em>}
            {!product.hsn && <em>No HSN code: invoices need it (below)</em>}
          </div>
        )}
        {err && <p className="ape-err">{err}</p>}

        {/* photos: drag any of them to reorder, or onto a size or colour below */}
        <section
          className={`ape-photos ${dragging ? "is-drag" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            if (!dragRef.current) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void addFiles([...e.dataTransfer.files]);
          }}
        >
          <h3 className="sr-only">{many ? "Photos of the product" : "Photos"}</h3>
          <PhotoGroup
            {...groupProps}
            group={null}
            items={itemsOf(null)}
            onFiles={(f) => addFiles(f, null)}
            add={
              <button type="button" className="ape-drop" onClick={() => fileInput.current?.click()} disabled={!!uploading}>
                {uploading ? (
                  <span>
                    Uploading {Math.min(uploading.done + 1, uploading.of)} of {uploading.of}
                  </span>
                ) : (
                  <>
                    <b aria-hidden="true">+</b>
                    <span>Add</span>
                  </>
                )}
              </button>
            }
          />
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              void addFiles([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </section>

        {/* stock, before the price: add stock, correct a count, what moved */}
        {/* stock is shown here; it changes in Inventory > Stock */}
        <section className="ape-fields">
          <h3>Stock</h3>
          <ul className="prd-stocklist">
            {product.variants
              .filter((v) => !v.unit_variant_id)
              .map((v) => (
                <li key={v.id}>
                  <span>{many ? v.label : "In stock"}</span>
                  <b>{v.track_stock ? v.stock_qty : "Not counted"}</b>
                </li>
              ))}
          </ul>
          <button type="button" className="ape-chip" onClick={() => setStockOpen(true)}>
            + Add or adjust stock
          </button>
        </section>

        <section className="ape-fields">
          <StockHistory variants={product.variants} />
        </section>

        {/* price: buying price, GST, cost price, selling price, profit (per size or colour when it has them) */}
        <Pricing
          product={product}
          onPatch={(patch) => run(() => api.updateProduct(product.id, patch))}
          onVariant={(v, patch) => run(() => api.upsertVariant(product.id, { ...v, ...patch }))}
          onDeleteVariant={(v) => run(() => api.deleteVariant(v.id))}
          boxes={boxMode ? { setup: boxSetup, onAdd: addBox } : null}
          onAdd={(label, renameFirst) =>
            run(async () => {
              const first = product.variants.find((v) => !v.unit_variant_id);
              if (renameFirst && first && renameFirst !== first.label) await api.upsertVariant(product.id, { id: first.id, label: renameFirst });
              await api.upsertVariant(product.id, { label, price: mainPrice(product), is_visible: true, sort_order: product.variants.length });
            })
          }
          photos={(v) => (
            <PhotoGroup
              {...groupProps}
              small
              group={v.id}
              items={itemsOf(v.id)}
              onFiles={(f) => addFiles(f, v.id)}
              add={<AddPhotos label={itemsOf(v.id).length ? "More" : `Photos of ${v.label}`} busy={!!uploading} onFiles={(f) => addFiles(f, v.id)} />}
            />
          )}
        />

        {/* boxes can be added to any product, without changing its category */}
        {!boxMode && (
          <button type="button" className="ape-chip" onClick={enableBoxes}>
            + Sell in boxes
          </button>
        )}

        {/* the HSN code, printed on invoices (the slab is under Price) */}
        <HsnField key={product.id + product.hsn} product={product} onSave={(hsn) => void run(() => api.updateProduct(product.id, { hsn }))} />

        {/* the rest (description, type and sub-categories, codes, collections,
            the search listing) is on the product's full page */}
        <p className="ape-hint ape-more">
          Description, type and sub-categories, codes, collections and the search listing are on the <Link href={fullHref}>full page</Link>.
        </p>
      </div>
      <Dialog open={stockOpen} onClose={() => (setStockTyped(false), setStockOpen(false))} dirty={stockTyped} wide>
        {stockOpen && (
          <div style={{ display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <b>{product.name}</b>
              <button type="button" className="adm-btn" onClick={closeStock}>
                Done
              </button>
            </div>
            <ProductStock product={product} rules={{ rate: product.gst_rate ?? shopRate }} onChanged={() => void run(async () => {})} onDirty={setStockTyped} />
          </div>
        )}
      </Dialog>
    </div>
  );
}
