"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "@/components/admin/Toaster";
import { addFirstBox, addOpeningStock, blockedText, keepQuery, publishCheck, SOLD_OUT_UNTIL, stockHref, warnText } from "@/components/admin/editor/ProductBasics";
import { useLeaveGuard } from "@/components/admin/kit";
import AroniumProducts from "@/components/admin/shells/AroniumProducts";
import { adminApi, isAdminDemo } from "@/lib/admin-api";
import type { AdminCategory } from "@/lib/admin-data";
import { useAdminStyle } from "@/lib/admin-style";
import { errText } from "@/lib/orders-db";
import { slugify } from "@/lib/slug";

// Add a product, on one screen: its name, category, price and photos, then
// Add to shop (needs a name and a price) or Save as draft. It then opens in
// its panel on Products for anything else. The Aronium-style design adds it
// in its own New product slide-in over Products instead.
export default function NewProductPage() {
  const style = useAdminStyle();
  return <Suspense>{style === "aronium" ? <AroniumProducts startAdding /> : <NewProduct />}</Suspense>;
}

function NewProduct() {
  const router = useRouter();
  const api = adminApi();
  const preselect = useSearchParams().get("category") ?? "";
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [categoryId, setCategoryId] = useState(preselect);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  // how many there are now; empty: none yet (sold out until stock is added)
  const [opening, setOpening] = useState("");
  // comes in boxes of this many pieces ("" loose only); opening stock counted in boxes or pieces
  const [box, setBox] = useState("");
  const [openBy, setOpenBy] = useState<"pieces" | "boxes">("pieces");
  // sizes or colours from the start: both names at once (no "Default" left on the shop)
  const [sizes, setSizes] = useState<{ a: string; b: string } | null>(null);
  const perBox = sizes ? 0 : Number(box) >= 2 ? Number(box) : 0;
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState<"" | "live" | "draft">("");
  // a new category, named right here (a new shop has none yet)
  const [newCat, setNewCat] = useState<string | null>(null);
  async function addCategory() {
    const n = (newCat ?? "").trim();
    if (!n) return;
    let slug = slugify(n);
    for (let k = 2; categories.some((c) => c.slug === slug); k++) slug = `${slugify(n)}-${k}`;
    try {
      await api.createCategory({ slug, name: n, sort_order: categories.length });
      const cats = await api.listCategories();
      setCategories(cats);
      const made = cats.find((c) => c.slug === slug);
      if (made) setCategoryId(made.id);
      setNewCat(null);
      setErr("");
      toast(`Category ${n} added, on the shop`);
    } catch (x) {
      setErr(errText(x));
    }
  }
  const pick = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api
      .listCategories()
      // no category picked for you: a wrong default is easy to miss
      .then(setCategories)
      .catch((e) => setErr(errText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // typing in it asks before leaving the page
  useLeaveGuard(!saving && !!(name.trim() || price || opening || box || files.length || sizes?.a || sizes?.b));
  const p = Math.round((Number(price) || 0) * 100) / 100;
  const rule = publishCheck({ name, prices: [p], photos: files.length, hsn: "" });

  async function submit(live: boolean) {
    if (!name.trim()) return setErr("Give it a name first.");
    if (!categoryId) return setErr("Choose its category first.");
    if (live && !rule.ok) return setErr(blockedText(rule.missing) + " Or save it as a draft.");
    if (sizes && (!sizes.a.trim() || !sizes.b.trim())) return setErr("Name both sizes or colours, or remove them.");
    if (!sizes && box !== "" && !perBox) return setErr("A box holds 2 pieces or more. Clear the box field if it isn't sold in boxes.");
    setSaving(live ? "live" : "draft");
    setErr("");
    try {
      // a name already used gets the next free address (grinder, grinder-2, ...)
      let id = "";
      for (let n = 1; !id; n++) {
        try {
          id = await api.createProduct({ category_id: categoryId, slug: n === 1 ? slugify(name) : `${slugify(name)}-${n}`, name: name.trim(), description: "" });
        } catch (x) {
          if ((x as { code?: string }).code !== "23505" || n > 20) throw x;
        }
      }
      let made = await api.getProduct(id);
      if (made && !live) await api.setProductStatus(made, "draft");
      const v = made?.variants[0];
      if (v && (p > 0 || sizes)) await api.upsertVariant(id, { id: v.id, price: p, ...(sizes ? { label: sizes.a.trim() } : {}) });
      if (sizes) await api.upsertVariant(id, { label: sizes.b.trim(), price: p, is_visible: true, sort_order: 1 });
      // its box, from the start
      let boxNote = "";
      if (perBox) {
        try {
          await addFirstBox(api, id, v?.id, p, perBox);
          boxNote = ` Sold loose and in boxes of ${perBox}.`;
        } catch (x) {
          boxNote = ` The box of ${perBox} couldn't be added (${errText(x)}); add it on its page.`;
        }
      }
      for (let i = 0; i < files.length; i++) await api.uploadProductImage(id, files[i].file, i, null);
      made = await api.getProduct(id);
      if (made && live && made.status !== "published") await api.setProductStatus(made, "published");
      // the opening stock (as Add stock without a bill); none: it shows as sold out
      const qty = sizes ? 0 : (Number(opening) || 0) * (perBox && openBy === "boxes" ? perBox : 1);
      let stockNote = ` ${SOLD_OUT_UNTIL}`;
      if (qty > 0) {
        try {
          await addOpeningStock(v?.id, qty);
          stockNote = ` ${qty} in stock.`;
        } catch (x) {
          stockNote = ` The opening stock couldn't be added (${errText(x)}). ${SOLD_OUT_UNTIL}`;
        }
      }
      const noStock = stockNote.includes(SOLD_OUT_UNTIL);
      const full = `/admin/products/edit?id=${id}${isAdminDemo() ? "&demo=1" : ""}`;
      const head = live ? `${name.trim()} is on the shop.` : `${name.trim()} saved as a draft, not on the shop yet.`;
      const warn = live ? warnText(rule.recommended, "on its page") : "";
      toast(`${head}${boxNote}${stockNote}${warn ? ` ${warn}` : ""}`, {
        tone: noStock || (live && rule.noHsn) ? "info" : "ok",
        // one link: stock first (it can't sell without), else the HSN code
        link: noStock ? { label: "Add stock", href: stockHref(id) } : live && rule.noHsn ? { label: "Add the HSN code", href: full } : undefined,
      });
      router.push(keepQuery(`/admin/products?product=${id}`));
    } catch (x) {
      setErr(errText(x));
      setSaving("");
    }
  }

  return (
    <div style={{ maxWidth: 560 }}>
      <Link href="/admin/products" className="adm-back adm-only-narrow">
        ← Products
      </Link>
      <header className="adm-pagehead">
        <h1>Add a product</h1>
        <p>Name, category, price, boxes, stock and a photo. Add it to the shop now, or save it as a draft to finish later. More options and the rest are on its page afterwards.</p>
      </header>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit(true);
        }}
        className="adm-card"
        style={{ display: "grid", gap: 14 }}
      >
        <label className="adm-label">
          Name
          <input className="adm-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="RAW Classic King Size Slim" autoFocus />
        </label>
        <label className="adm-label">
          Category
          <select
            className="adm-input"
            value={newCat !== null ? "__new" : categoryId}
            required
            aria-invalid={!!err && !categoryId}
            onChange={(e) => {
              if (e.target.value === "__new") return setNewCat("");
              setNewCat(null);
              setCategoryId(e.target.value);
            }}
          >
            <option value="" disabled>
              {categories.length ? "Choose a category" : "No categories yet: add one"}
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            <option value="__new">+ New category…</option>
          </select>
        </label>
        {newCat !== null && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              className="adm-input"
              style={{ flex: "1 1 200px" }}
              autoFocus
              maxLength={60}
              aria-label="New category name"
              placeholder="New category's name"
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setNewCat(null);
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  void addCategory();
                }
              }}
            />
            <button type="button" className="adm-btn" disabled={!newCat.trim()} title={newCat.trim() ? undefined : "Type a name first"} onClick={() => void addCategory()}>
              Add category
            </button>
            <button type="button" className="adm-btn" onClick={() => setNewCat(null)}>
              Cancel
            </button>
          </div>
        )}
        <label className="adm-label">
          Selling price, ₹
          <input className="adm-input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1"))} placeholder="Needed to go on the shop" />
        </label>
        {sizes ? (
          <fieldset className="adm-label" style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 6 }}>
            <legend style={{ padding: 0 }}>Sizes or colours</legend>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input className="adm-input" style={{ flex: "1 1 140px" }} aria-label="First size or colour" placeholder="First, e.g. Red" maxLength={80} value={sizes.a} onChange={(e) => setSizes({ ...sizes, a: e.target.value })} autoFocus />
              <input className="adm-input" style={{ flex: "1 1 140px" }} aria-label="Second size or colour" placeholder="Second, e.g. Blue" maxLength={80} value={sizes.b} onChange={(e) => setSizes({ ...sizes, b: e.target.value })} />
              <button type="button" className="adm-btn" onClick={() => setSizes(null)}>
                Remove
              </button>
            </div>
            <small className="adm-muted">Both start at the price above. Add each one&apos;s stock, and more sizes or colours, on its page afterwards.</small>
          </fieldset>
        ) : (
          <button type="button" className="adm-btn" style={{ justifySelf: "start" }} onClick={() => setSizes({ a: "", b: "" })} title="Sizes, colours or packs, each with its own price and stock">
            + Sizes or colours
          </button>
        )}
        {!sizes && (
        <label className="adm-label">
          Comes in boxes of
          <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input className="adm-input" style={{ maxWidth: 120 }} inputMode="numeric" value={box} onChange={(e) => setBox(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="e.g. 50" aria-invalid={box !== "" && !perBox} />
            pieces
          </span>
          <small className="adm-muted">
            {perBox ? `Sold loose and as a box of ${perBox}${p > 0 ? ` at ₹${Math.round(p * perBox * 100) / 100}` : ""}. Change the box price or add more sizes on its page.` : box !== "" ? "A box holds 2 pieces or more." : "Optional. Empty: sold loose only."}
          </small>
        </label>
        )}
        {!sizes && (
        <label className="adm-label">
          Opening stock
          <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input className="adm-input" style={{ maxWidth: 160 }} inputMode="numeric" value={opening} onChange={(e) => setOpening(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="How many you have now" />
            {perBox ? (
              <select className="adm-input" style={{ maxWidth: 160 }} aria-label="Counted in" value={openBy} onChange={(e) => setOpenBy(e.target.value as "pieces" | "boxes")}>
                <option value="pieces">pieces</option>
                <option value="boxes">boxes of {perBox}</option>
              </select>
            ) : null}
          </span>
          <small className="adm-muted">
            {opening ? `${perBox && openBy === "boxes" ? `${Number(opening) * perBox} pieces. ` : ""}Counted in when it's added, without a bill.` : "Empty: it shows as sold out until you add stock."}
          </small>
        </label>
        )}
        <div className="adm-label">
          Photos
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            {files.map((f, i) => (
              <span key={f.url} style={{ position: "relative" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={f.url} alt="" width={64} height={64} style={{ objectFit: "cover", borderRadius: 8, display: "block" }} />
                <button type="button" className="adm-btn" aria-label="Remove this photo" style={{ position: "absolute", top: -8, right: -8, padding: "0 6px", minHeight: 0 }} onClick={() => setFiles((x) => x.filter((_, k) => k !== i))}>
                  ×
                </button>
              </span>
            ))}
            <button type="button" className="adm-btn" onClick={() => pick.current?.click()}>
              {files.length ? "+ More" : "+ Add photos"}
            </button>
          </div>
          <small className="adm-muted">Recommended: customers see a plain tile without one. The first is the main photo.</small>
          <input
            ref={pick}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const add = [...(e.target.files ?? [])].filter((f) => f.type.startsWith("image/")).map((file) => ({ file, url: URL.createObjectURL(file) }));
              setFiles((x) => [...x, ...add]);
              e.target.value = "";
            }}
          />
        </div>
        {err && <p className="adm-err" style={{ margin: 0 }}>{err}</p>}
        <div className="adm-actions">
          <button className="adm-btn pri" disabled={!!saving}>
            {saving === "live" ? "Adding" : "Add to shop"}
          </button>
          <button type="button" className="adm-btn" disabled={!!saving} onClick={() => void submit(false)}>
            {saving === "draft" ? "Saving" : "Save as draft"}
          </button>
        </div>
        <small className="adm-muted">The HSN code for invoices, more box sizes and options are added on its page.</small>
      </form>
    </div>
  );
}
