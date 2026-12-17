"use client";

import Link from "next/link";
import { errText } from "@/lib/orders-db";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import AdminCategoryBar from "@/components/admin/AdminCategoryBar";
import ProductTable, { type NewRow } from "@/components/admin/ProductTable";
import { toast, toastError } from "@/components/admin/Toaster";
import ProductEditor, { EditableName, EditablePrice, mainPrice, needsOf, needsWork, setMainPrice } from "@/components/admin/ProductEditor";
import "@/components/admin/admin-products.css";
import { adminApi, isAdminDemo } from "@/lib/admin-api";
import { Bin } from "@/components/admin/ui";
import { DeleteProductsDialog } from "@/components/admin/product/CatalogueDialogs";
import { setStatusMany, STATUS_WORD, undoStatusMany } from "@/components/admin/editor/ProductBasics";
import { sellOptions, type AdminCategory, type AdminProduct, type ProductStatus } from "@/lib/admin-data";
import { formatPrice } from "@/lib/currency";
import { photosFor } from "@/lib/product-photos";
import { slugify } from "@/lib/slug";
import { can, useStaff } from "@/lib/staff";
import { useAdminStyle } from "@/lib/admin-style";
import AroniumProducts from "@/components/admin/shells/AroniumProducts";

type Need = "all" | "photo" | "price" | "hidden" | "archived" | "low" | "out";

// stock, for products that track it: none left, or at its low mark (its
// own, or the shop's from Settings) or fewer of some option
let shopLowAt = 3;
const setShopLowAt = (n: number) => {
  shopLowAt = n;
};
const stockOf = (p: AdminProduct) => {
  // loose options only: a box runs out when its pieces do (0061)
  const t = p.variants.filter((v) => v.track_stock && v.is_visible && !v.unit_variant_id);
  const mark = p.low_stock_at ?? shopLowAt;
  return { out: t.length > 0 && t.some((v) => v.stock_qty <= 0), low: t.some((v) => v.stock_qty > 0 && v.stock_qty <= mark) };
};

// what each filter is, and what to do about it, for the page's head
type NeedCounts = { photo: number; price: number; hidden: number; low: number; out: number };
const NEED_HEAD: Record<Need, { title: string; note: (c: NeedCounts) => string }> = {
  all: {
    title: "",
    note: (c) =>
      c.price || c.photo
        ? `Tap a product to edit it. Still to do: ${[c.price && `${c.price} without a price (they can't be ordered)`, c.photo && `${c.photo} without a photo`].filter(Boolean).join(", ")}. The table view is quickest for prices and stock.`
        : "Tap a product to edit it. The table view is quickest for prices and stock.",
  },
  photo: { title: "No photo", note: () => "Customers see a plain tile for these. Open one and drop photos into its panel." },
  price: { title: "No price", note: () => "These can't be ordered until they have a selling price. Switch to the table view and type prices straight in." },
  hidden: { title: "Drafts", note: () => "Not on the shop yet. Tick them with Select and Put on the shop (each needs a selling price), or open one to finish it." },
  archived: { title: "Archived", note: () => "Retired products, kept with their orders. Set one to Draft or On the shop to bring it back." },
  low: { title: "Low stock", note: () => "Options at or under their low mark. Restock, then update the count." },
  out: { title: "Out of stock", note: () => "None left: the shop stops selling these until the count goes up." },
};

// The catalogue as the shop shows it: a grid of cards, by category. Each card
// says what the product still needs (a photo, a price, to be shown); open one
// and its editor slides in beside the grid, to fill it in and step to the next.
// The Aronium-style design shows it as Aronium's Products screen instead.
export default function ProductsAdminPage() {
  const style = useAdminStyle();
  return <Suspense>{style === "aronium" ? <AroniumProducts /> : <ProductsAdmin />}</Suspense>;
}

function ProductsAdmin() {
  const params = useSearchParams();
  const api = adminApi();
  // deleting a product: owners and admins only (the database refuses others)
  const mayDelete = can(useStaff().me?.role ?? null, "delete");
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [rows, setRows] = useState<AdminProduct[]>([]);
  // units each product has sold, all time (admin_units_sold, 0030)
  const [sold, setSold] = useState<Map<string, number> | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [cat, setCat] = useState(params.get("category") ?? "");
  const [need, setNeed] = useState<Need>((params.get("need") as Need | null) ?? "all");
  // the sidebar's Products › Low stock while already here: switch in place
  useEffect(() => {
    const go = (e: Event) => setNeed(((e as CustomEvent<{ need: string }>).detail.need || "all") as Need);
    window.addEventListener("adm-nav", go);
    return () => window.removeEventListener("adm-nav", go);
  }, []);
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(params.get("product"));
  const [selecting, setSelecting] = useState(false);
  // the category's own settings (name, on the shop, order) stay folded away until asked for
  // cards (the shop's look) or a sheet (rows and columns); remembered on this device
  const [view, setView] = useState<"cards" | "sheet">(() => {
    try {
      return localStorage.getItem("ap-view") === "sheet" ? "sheet" : "cards";
    } catch {
      return "cards";
    }
  });
  const pickView = (v: "cards" | "sheet") => {
    setView(v);
    try {
      localStorage.setItem("ap-view", v);
    } catch {}
  };
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  async function load() {
    try {
      const [cats, prods, settings] = await Promise.all([api.listCategories(), api.listProducts(), import("@/lib/orders-db").then((m) => m.getSettings()).catch(() => null)]);
      if (settings) setShopLowAt(settings.low_stock_at);
      setCategories(cats);
      setRows(prods);
      import("@/lib/orders-db")
        .then((m) => m.unitsSold())
        .then(setSold)
        .catch(() => setSold(new Map()));
    } catch (e) {
      setErr(errText(e));
      toastError(e);
    }
    setLoading(false);
  }
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the category and open product live in the address, so a link (or a reload) comes back to them
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (cat) q.set("category", cat);
    else q.delete("category");
    if (openId) q.set("product", openId);
    else q.delete("product");
    if (need !== "all") q.set("need", need);
    else q.delete("need");
    const next = `${window.location.pathname}${q.size ? `?${q}` : ""}`;
    if (next !== window.location.pathname + window.location.search) {
      window.history.replaceState(null, "", next + window.location.hash);
    }
  }, [cat, openId, need]);

  // archived products stay out of everything but their own filter
  const inCatAll = useMemo(() => (cat ? rows.filter((p) => p.category_id === cat) : rows), [rows, cat]);
  const archived = useMemo(() => inCatAll.filter((p) => p.status === "archived"), [inCatAll]);
  const inCat = useMemo(() => (need === "archived" ? archived : inCatAll.filter((p) => p.status !== "archived")), [inCatAll, archived, need]);
  const counts = useMemo(() => {
    const c = { photo: 0, price: 0, hidden: 0, low: 0, out: 0 };
    for (const p of inCat) {
      const n = needsOf(p);
      const s = stockOf(p);
      if (n.photo) c.photo++;
      if (n.price) c.price++;
      if (n.hidden) c.hidden++;
      if (s.low) c.low++;
      if (s.out) c.out++;
    }
    return c;
  }, [inCat]);
  const needList = [
    ["all", "Everything", inCat.length],
    ["photo", "No photo", counts.photo],
    ["price", "No price", counts.price],
    ["hidden", "Drafts", counts.hidden],
    ["archived", "Archived", archived.length],
    ["low", "Low stock", counts.low],
    ["out", "Out of stock", counts.out],
  ] as const;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inCat.filter((p) => (!q || `${p.name} ${p.brand} ${p.product_type} ${p.tags.join(" ")} ${p.variants.map((v) => `${v.sku ?? ""} ${v.barcode ?? ""}`).join(" ")}`.toLowerCase().includes(q)) && (need === "all" || need === "archived" || (need === "low" || need === "out" ? stockOf(p)[need] : needsOf(p)[need])));
  }, [inCat, query, need]);

  const open = openId ? rows.find((p) => p.id === openId) : undefined;
  const at = open ? shown.findIndex((p) => p.id === open.id) : -1;
  const nextNeeds = () => {
    const after = [...shown.slice(at + 1), ...shown.slice(0, Math.max(at, 0))];
    return after.find(needsWork);
  };

  function replace(p: AdminProduct) {
    setRows((rs) => rs.map((r) => (r.id === p.id ? p : r)));
  }

  // a product made on the sheet's empty row, with what was typed into it
  async function tableAdd(d: NewRow) {
    let slug = slugify(d.name);
    for (let n = 2; rows.some((r) => r.slug === slug); n++) slug = `${slugify(d.name)}-${n}`;
    const id = await api.createProduct({ category_id: d.categoryId, slug, name: d.name, description: "" });
    const made = await api.getProduct(id);
    const v = made?.variants[0];
    await Promise.all([
      d.brand || !d.visible ? api.updateProduct(id, { brand: d.brand, ...(d.visible ? {} : { status: "draft" as const }) }) : null,
      v && (d.price || !d.visible)
        ? api.upsertVariant(id, { id: v.id, price: d.price, is_visible: d.visible })
        : null,
    ]);
    const fresh = await api.getProduct(id);
    if (fresh) setRows((rs) => [fresh, ...rs]);
    setNeed("all");
    setQuery("");
    toast(`${d.name} ${d.visible ? "added, on the shop" : "added as a draft, not on the shop yet"}`);
  }

  // delete these products: the dialog checks first, and archives any that can't go
  const [deleting, setDeleting] = useState<AdminProduct[] | null>(null);

  async function bulk(status: ProductStatus, only?: AdminProduct) {
    setBulkBusy(true);
    try {
      // the one publish rule: any without a selling price are skipped and named
      const r = await setStatusMany(api, only ? [only] : rows.filter((x) => selected.has(x.id)), status);
      toast(r.message, {
        tone: r.skipped.length ? "info" : "ok",
        undo: r.changed.length
          ? async () => {
              try {
                toast(await undoStatusMany(api, r.changed));
                await load();
              } catch (e) {
                toastError(e);
              }
            }
          : undefined,
      });
      if (!only) setSelected(new Set(rows.filter((x) => r.skipped.includes(x.name) && selected.has(x.id)).map((x) => x.id)));
      await load();
    } catch (e) {
      setErr(errText(e));
      toastError(e);
    }
    setBulkBusy(false);
  }


  return (
    <div className={`ap ${open ? "ap--editing" : ""}`}>
      <header className="adm-pagehead">
        <h1>
          {[categories.find((c) => c.id === cat)?.name, NEED_HEAD[need].title].filter(Boolean).join(" · ") || "All products"}
          <span className="adm-pagehead-n">{loading ? "" : shown.length}</span>
        </h1>
        <p>{NEED_HEAD[need].note(counts)}</p>
      </header>
      {err && <p className="ap-err">{err}</p>}

      <AdminCategoryBar
        current={cat}
        onPick={(id) => {
          setCat(id);
          window.scrollTo({ top: 0, behavior: "instant" });
        }}
        categories={[{ id: "", slug: "all", name: "All", is_visible: true }, ...categories].map((c) => {
          const list = c.id ? rows.filter((p) => p.category_id === c.id) : rows;
          return { id: c.id, slug: c.slug, name: c.name, hidden: !c.is_visible, count: list.length, todo: list.filter((p) => needsOf(p).photo || needsOf(p).price).length };
        })}
        onAdd={async (name) => {
          let slug = slugify(name);
          for (let n = 2; categories.some((c) => c.slug === slug); n++) slug = `${slugify(name)}-${n}`;
          try {
            await api.createCategory({ slug, name, sort_order: categories.length });
            toast(`Category ${name} added`);
            const cats = await api.listCategories();
            setCategories(cats);
            const made = cats.find((c) => c.slug === slug);
            if (made) setCat(made.id);
          } catch (e) {
            setErr(errText(e));
      toastError(e);
          }
        }}
      />
      <div className="ap-tools">
        <div className="ap-searchrow">
          <input className="ap-search" type="search" placeholder="Search by name, brand, keyword, SKU or barcode" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search products" />
          {/* on a phone the filter buttons fold into this one box */}
          <select className="ap-need-select" value={need} onChange={(e) => setNeed(e.target.value as Need)} aria-label="Show">
            {needList.map(([id, label, n]) => (
              <option key={id} value={id}>
                {label} ({n})
              </option>
            ))}
          </select>
          <button type="button" className={`ap-chip ${selecting ? "is-on" : ""}`} onClick={() => (setSelecting((s) => !s), setSelected(new Set()))}>
            {selecting ? "Done" : "Select"}
          </button>
          {/* customers' reviews, waiting for approval and published */}
          <Link href="/admin/products/reviews" className="ap-chip adm-only-narrow">
            Reviews
          </Link>
          <Link href="/admin/products/collections" className="ap-chip adm-only-narrow">
            Collections
          </Link>
          <span className="ap-view" role="group" aria-label="View">
            <button type="button" aria-pressed={view === "cards"} title="Cards, as on the shop" onClick={() => pickView("cards")}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <rect x="3" y="3" width="6" height="6" rx="1.5" />
                <rect x="11" y="3" width="6" height="6" rx="1.5" />
                <rect x="3" y="11" width="6" height="6" rx="1.5" />
                <rect x="11" y="11" width="6" height="6" rx="1.5" />
              </svg>
              <span>Cards</span>
            </button>
            <button type="button" aria-pressed={view === "sheet"} title="A table, like a spreadsheet: type names and prices straight in, and add products on its first row. Remembered on this device." onClick={() => pickView("sheet")}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <rect x="3" y="3.5" width="14" height="13" rx="1.5" />
                <path d="M3 8h14M3 12.3h14M8 3.5v13" />
              </svg>
              <span>Quick edit table</span>
            </button>
          </span>
          {cat && (
            <Link className="ap-chip ap-gear" href={`/admin/products/categories?id=${cat}`} aria-label="Edit this category: its sub-categories, boxes and tax" title="Edit this category">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="10" cy="10" r="2.6" />
                <path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
              </svg>
            </Link>
          )}
        </div>
        <div className="ap-needs" role="group" aria-label="Show">
          {needList.map(([id, label, n]) => (
            <button key={id} type="button" aria-pressed={need === id} onClick={() => setNeed(id)}>
              {label} <small>{n}</small>
            </button>
          ))}
        </div>
      </div>

      {selecting && (
        <div className="ap-bulk" role="region" aria-label="Selected products">
          <span>{selected.size ? `${selected.size} selected` : "Tick products to put them on the shop, make them drafts, archive or delete them together"}</span>
          <button type="button" className="ap-chip" disabled={!selected.size || bulkBusy} onClick={() => bulk("published")}>
            Put on the shop
          </button>
          <button type="button" className="ap-chip" disabled={!selected.size || bulkBusy} onClick={() => bulk("draft")}>
            Make draft
          </button>
          <button type="button" className="ap-chip" disabled={!selected.size || bulkBusy} onClick={() => bulk("archived")}>
            Archive
          </button>
          {mayDelete && (
            <button type="button" className="ap-chip ap-chip-bad" disabled={!selected.size || bulkBusy} onClick={() => setDeleting(rows.filter((r) => selected.has(r.id)))}>
              Delete
            </button>
          )}
          <button type="button" className="ap-link" onClick={() => setSelected(new Set(shown.map((p) => p.id)))}>
            Select all {shown.length}
          </button>
        </div>
      )}

      <div className={`ap-split ${view === "sheet" ? "is-sheet" : ""}`}>
        {view === "sheet" ? (
          <ProductTable
            products={shown}
            categories={categories}
            api={api}
            selecting={selecting}
            selected={selected}
            openId={openId}
            onToggle={(id) =>
              setSelected((s) => {
                const n = new Set(s);
                if (n.has(id)) n.delete(id);
                else n.add(id);
                return n;
              })
            }
            onOpen={(id) => setOpenId(id === openId ? null : id)}
            onCreate={tableAdd}
            onDelete={mayDelete ? (p) => setDeleting([p]) : undefined}
            category={cat}
            sold={sold}
            onSave={async function onSave(id, work, msg, undo) {
              try {
                await work();
                const fresh = await api.getProduct(id);
                if (fresh) replace(fresh);
                toast(msg ?? `Saved · ${fresh?.name ?? "product"}`, undo ? { undo: () => void onSave(id, undo, `Undone · ${fresh?.name ?? "product"}`, undefined) } : {});
              } catch (e) {
                setErr(errText(e));
      toastError(e);
              }
            }}
          />
        ) : (
        <ul className="ap-grid">
          {!selecting && (
            <li>
              <QuickAdd categories={categories} cat={cat} />
            </li>
          )}
          {shown.map((p) => (
            <li key={p.id}>
              <Card
                product={p}
                sold={sold?.get(p.id) ?? 0}
                open={p.id === openId}
                selecting={selecting}
                checked={selected.has(p.id)}
                api={api}
                onDelete={mayDelete ? () => setDeleting([p]) : undefined}
                onPublish={bulkBusy ? undefined : () => void bulk("published", p)}
                onSave={async (work) => {
                  try {
                    await work();
                    const fresh = await api.getProduct(p.id);
                    if (fresh) replace(fresh);
                    toast(`Saved · ${fresh?.name ?? p.name}`);
                  } catch (e) {
                    setErr(errText(e));
      toastError(e);
                  }
                }}
                onClick={() => {
                  if (!selecting) return setOpenId(p.id === openId ? null : p.id);
                  setSelected((s) => {
                    const n = new Set(s);
                    if (n.has(p.id)) n.delete(p.id);
                    else n.add(p.id);
                    return n;
                  });
                }}
              />
            </li>
          ))}
          {!loading && shown.length === 0 && <li className="ap-empty">Nothing here{need !== "all" ? ": everything in view has it" : ""}.</li>}
        </ul>
        )}

        {open && (
          <ProductEditor
            key={open.id}
            product={open}
            categories={categories}
            api={api}
            onChanged={replace}
            onClose={() => setOpenId(null)}
            nav={{
              at: at + 1,
              of: shown.length,
              prev: at > 0 ? () => setOpenId(shown[at - 1].id) : undefined,
              next: at >= 0 && at < shown.length - 1 ? () => setOpenId(shown[at + 1].id) : undefined,
              nextNeeds: nextNeeds() ? () => setOpenId(nextNeeds()!.id) : undefined,
            }}
          />
        )}
      </div>

      <DeleteProductsDialog
        list={deleting}
        api={api}
        onClose={() => setDeleting(null)}
        onDone={({ gone, archived }) => {
          setDeleting(null);
          setSelected((s) => new Set([...s].filter((id) => !gone.includes(id) && !archived.includes(id))));
          if (openId && gone.includes(openId)) setOpenId(null);
          if (gone.length || archived.length) void load();
        }}
      />
    </div>
  );
}

function Card({
  product: p,
  sold,
  open,
  selecting,
  onDelete,
  checked,
  onClick,
  onSave,
  onPublish,
  api,
}: {
  api: ReturnType<typeof adminApi>;
  // a draft put on the shop straight from its card (as Aronium's row switch)
  onPublish?: () => void;
  product: AdminProduct;
  // units sold, all time
  sold: number;
  open: boolean;
  selecting: boolean;
  onDelete?: () => void;
  checked: boolean;
  onClick: () => void;
  // a change saved from the card itself (its name, its price), then the product re-read
  onSave: (work: () => Promise<unknown>) => Promise<void>;
}) {
  const n = needsOf(p);
  const st = stockOf(p);
  const photo = p.images[0]?.url ?? photosFor(p.slug)[0];
  const options = sellOptions(p);
  const prices = options.map((v) => v.price).filter((x) => x > 0);
  const lo = prices.length ? Math.min(...prices) : 0;
  const hi = prices.length ? Math.max(...prices) : 0;
  return (
    <div className={`apc ${open ? "is-open" : ""} ${checked ? "is-checked" : ""} ${p.is_visible ? "" : "is-hidden"}`}>
      {/* its status, where the shop's card has its heart: drafts and archived ones say so */}
      {p.status !== "published" && <span className={`apc-status is-${p.status}`}>{STATUS_WORD[p.status]}</span>}
      {!selecting && onDelete && (
        <button type="button" className="apc-bin" aria-label={`Delete ${p.name}`} title="Delete" onClick={onDelete}>
          <Bin />
        </button>
      )}
      {/* the picture opens the product's editor beside the grid */}
      <button type="button" className="apc-open" onClick={onClick} aria-pressed={selecting ? checked : open} aria-label={selecting ? `Select ${p.name}` : `Open ${p.name}`}>
      <span className="apc-img">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" loading="lazy" draggable={false} />
        ) : (
          <span className="apc-initial" aria-hidden="true">
            {p.name.trim().charAt(0).toUpperCase()}
          </span>
        )}
        <span className="apc-flags">
          {n.price && <i className="is-price">No price</i>}
          {n.photo && <i className="is-photo">No photo</i>}
          {st.out && <i className="is-out">Out of stock</i>}
          {!st.out && st.low && <i className="is-low">Low stock</i>}
        </span>
        {selecting && <span className={`apc-tick ${checked ? "is-on" : ""}`} aria-hidden="true" />}
      </span>
      </button>
      {/* name and price, edited right here; a product with options keeps its prices in the editor */}
      {options.length === 1 ? (
        <EditablePrice className="apc-price" value={options[0].price} label={`${p.name} price`} onSave={(price) => onSave(() => api.upsertVariant(p.id, { ...options[0], price }))} />
      ) : (
        <span className="apc-price-row">
          {/* the main price, which the options follow; some may have their own */}
          <EditablePrice className="apc-price" value={mainPrice(p)} label={`${p.name} main price`} onSave={(price) => onSave(() => setMainPrice(api, p, price))} />
          {lo !== hi && (
            <button type="button" className="apc-own" onClick={onClick} title={`Options from ${formatPrice(lo)} to ${formatPrice(hi)}`}>
              + own prices
            </button>
          )}
        </span>
      )}
      <EditableName className="apc-name" value={p.name} onSave={(name) => onSave(() => api.updateProduct(p.id, { name }))} />
      {p.status === "draft" && !selecting && (
        <button type="button" className="apc-live" disabled={!onPublish} title={onPublish ? "Needs a selling price" : "Busy saving; a moment"} onClick={onPublish}>
          Put on the shop
        </button>
      )}
      <span className="apc-meta">
        {[`${sold} sold`, options.length > 1 && `${options.length} options`, p.status === "draft" && "Draft", p.status === "archived" && "Archived"].filter(Boolean).join(" · ")}
      </span>
    </div>
  );
}

// The "Add a product" card: opens the add-product page straight away (name,
// type, price, then the full product page), carrying the open category.
function QuickAdd({ categories, cat }: { categories: AdminCategory[]; cat: string }) {
  const params = new URLSearchParams();
  if (cat) params.set("category", cat);
  if (isAdminDemo()) params.set("demo", "1");
  const href = `/admin/products/new${params.toString() ? `?${params}` : ""}`;
  return (
    <Link className="apc apc--add" href={href}>
      <span className="apc-img">
        <b aria-hidden="true">+</b>
      </span>
      <span className="apc-name">Add a product</span>
      <span className="apc-meta">{cat ? `to ${categories.find((c) => c.id === cat)?.name ?? "this category"}` : "Name, price and a photo, on one screen"}</span>
    </Link>
  );
}

// The open category's own settings, where its products are: its name, whether
// the shop shows it, and its place in the bar.
