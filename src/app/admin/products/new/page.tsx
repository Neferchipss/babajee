"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "@/components/admin/Toaster";
import { blockedText, publishCheck, warnText } from "@/components/admin/editor/ProductBasics";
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
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState<"" | "live" | "draft">("");
  const pick = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api
      .listCategories()
      .then((cats) => {
        setCategories(cats);
        if (!preselect && cats[0]) setCategoryId(cats[0].id);
      })
      .catch((e) => setErr(errText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const p = Math.round((Number(price) || 0) * 100) / 100;
  const rule = publishCheck({ name, prices: [p], photos: files.length, hsn: "" });

  async function submit(live: boolean) {
    if (!categoryId || !name.trim()) return setErr("Give it a name first.");
    if (live && !rule.ok) return setErr(blockedText(rule.missing) + " Or save it as a draft.");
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
      if (v && p > 0) await api.upsertVariant(id, { id: v.id, price: p });
      for (let i = 0; i < files.length; i++) await api.uploadProductImage(id, files[i].file, i, null);
      made = await api.getProduct(id);
      if (made && live && made.status !== "published") await api.setProductStatus(made, "published");
      const full = `/admin/products/edit?id=${id}${isAdminDemo() ? "&demo=1" : ""}`;
      if (live) {
        toast(`${name.trim()} is on the shop. ${warnText(rule.recommended, "on its page")}`.trim(), rule.noHsn ? { tone: "info", link: { label: "Add the HSN code", href: full } } : {});
      } else toast(`${name.trim()} saved as a draft, not on the shop yet`);
      router.push(`/admin/products?product=${id}${isAdminDemo() ? "&demo=1" : ""}`);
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
        <p>Name, category, price and a photo. Add it to the shop now, or save it as a draft to finish later. Options, boxes and the rest are on its page afterwards.</p>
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
          <select className="adm-input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="adm-label">
          Selling price, ₹
          <input className="adm-input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1"))} placeholder="Needed to go on the shop" />
        </label>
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
          <button className="adm-btn pri" disabled={!!saving || !categoryId}>
            {saving === "live" ? "Adding" : "Add to shop"}
          </button>
          <button type="button" className="adm-btn" disabled={!!saving || !categoryId} onClick={() => void submit(false)}>
            {saving === "draft" ? "Saving" : "Save as draft"}
          </button>
        </div>
        <small className="adm-muted">The HSN code for invoices, options and boxes are added on its page.</small>
      </form>
    </div>
  );
}
