// Admin reads and writes for the catalogue. Every call runs with the
// signed-in browser session, so the real gate is row-level security: only an
// account with role = 'admin' can see a hidden row or write anything here —
// see supabase/migrations/0003_catalogue.sql. A customer session gets an
// empty read and a rejected write no matter what this code does.
import { toNumber } from "./currency";
import { getSupabase } from "./supabase";
import { slugify } from "./slug";

// sold_in_boxes: its products are bought (and may be sold) in boxes (0061)
export type AdminCategory = { id: string; slug: string; name: string; sort_order: number; is_visible: boolean; tagline?: string | null; sold_in_boxes?: boolean };
export type AdminVariant = {
  id: string;
  label: string;
  price: number;
  stock_qty: number;
  // on: checkout refuses more than stock_qty and counts it down (supabase/migrations/0013)
  track_stock: boolean;
  is_visible: boolean;
  sort_order: number;
  // codes and the "was" price (0028); empty is null
  sku: string | null;
  barcode: string | null;
  compare_at: number | null;
  // a box (0061): the loose option it holds and how many; pack_of 1 and no
  // unit for a loose option. A box's stock is its loose option's pieces / pack_of.
  pack_of: number;
  unit_variant_id: string | null;
  // packed weight (grams) and size (cm), for shipping and the product page (0062)
  weight_g: number | null;
  length_cm: number | null;
  width_cm: number | null;
  height_cm: number | null;
};
// A photo uploaded from the admin, in the product-photos bucket
// (supabase/migrations/0012_product_photo_storage.sql). variant_id ties it to
// one option (a colour, a design); none means it shows the product as a whole.
export type AdminImage = {
  id: string;
  storage_path: string;
  url: string;
  variant_id: string | null;
  sort_order: number;
  // for a photo brought in from the shoot (public/products/...), the shoot file
  // it came from, so the shoot's copy is not offered again
  alt_text: string;
};
export type AdminProduct = {
  id: string;
  slug: string;
  name: string;
  description: string;
  // what Shopify calls vendor, product type and tags (0022)
  brand: string;
  product_type: string;
  tags: string[];
  // its search-engine listing; empty means made automatically (0026, lib/seo.ts)
  seo_title: string;
  seo_description: string;
  // its GST bracket (0, 5, 12, 18, 28 or 40); null = the shop's default rate.
  // HSN code for the invoice, may be empty (0030)
  gst_rate: number | null;
  // its sub-categories (0063), by id
  subcategory_ids: string[];
  // links to its videos, shown on its page (0062)
  video_urls: string[];
  // cess on top of GST, percent (0060; charged only with cess switched on)
  cess_rate: number;
  hsn: string;
  is_visible: boolean;
  // draft, on the shop, or archived (0041); is_visible follows it
  status: ProductStatus;
  // a label within its category, a filter chip on the shelf (0041)
  subcategory: string;
  // rows of the product page's specifications table (0041)
  specs: Spec[];
  // its own low-stock mark, or null for the shop's (0043)
  low_stock_at: number | null;
  // staff at the till may type a different price for it (0101), even when
  // Settings › Counter doesn't allow it for the whole shop
  price_change: boolean;
  sort_order: number;
  category_id: string;
  category_slug?: string;
  category_name?: string;
  variants: AdminVariant[];
  images: AdminImage[];
};

export type ProductStatus = "draft" | "published" | "archived";
export type Spec = { label: string; value: string };

export const PHOTO_BUCKET = "product-photos";

function db() {
  const sb = getSupabase();
  if (!sb) throw new Error("Not connected to the database.");
  return sb;
}

function toVariant(row: {
  id: string;
  label: string;
  price: unknown;
  stock_qty: unknown;
  track_stock?: boolean;
  is_visible: boolean;
  sort_order: number;
  sku?: string | null;
  barcode?: string | null;
  compare_at?: unknown;
  pack_of?: number | null;
  unit_variant_id?: string | null;
  weight_g?: unknown;
  length_cm?: unknown;
  width_cm?: unknown;
  height_cm?: unknown;
}): AdminVariant {
  return {
    ...row,
    price: toNumber(row.price),
    stock_qty: toNumber(row.stock_qty),
    track_stock: row.track_stock ?? false,
    sku: row.sku ?? null,
    barcode: row.barcode ?? null,
    compare_at: row.compare_at == null ? null : toNumber(row.compare_at),
    pack_of: row.pack_of ?? 1,
    unit_variant_id: row.unit_variant_id ?? null,
    weight_g: row.weight_g == null ? null : toNumber(row.weight_g),
    length_cm: row.length_cm == null ? null : toNumber(row.length_cm),
    width_cm: row.width_cm == null ? null : toNumber(row.width_cm),
    height_cm: row.height_cm == null ? null : toNumber(row.height_cm),
  };
}

export async function listCategories(): Promise<AdminCategory[]> {
  const { data, error } = await db()
    .from("categories")
    .select("id, slug, name, sort_order, is_visible, tagline, sold_in_boxes")
    .order("sort_order");
  if (error) throw error;
  return data ?? [];
}

export async function createCategory(input: { slug: string; name: string; sort_order: number }) {
  const { error } = await db().from("categories").insert(input);
  if (error) throw error;
}

// a category with no products left (the database refuses one that has any)
export async function deleteCategory(id: string) {
  const { error } = await db().from("categories").delete().eq("id", id);
  if (error) throw error.code === "23503" ? new Error("Move or delete its products first: a category with products can't be deleted.") : error;
}

// a category with products: they move to another and it goes, in one step
// (0098), so a failed delete never leaves them moved. Before 0098 is applied:
// the move, then the delete, and the move put back if the delete fails.
export async function deleteCategoryMoving(from: string, to: string, productIds: string[]) {
  const { error } = await db().rpc("admin_delete_category_moving", { p_from: from, p_to: to || null });
  if (!error) return;
  if (!(error.code === "PGRST202" || error.code === "42883" || /could not find the function/i.test(error.message ?? ""))) {
    throw error.message === "category_target" ? new Error("Pick another category to move its products to.") : error;
  }
  await moveProducts(productIds, to);
  try {
    await deleteCategory(from);
  } catch (e) {
    await moveProducts(productIds, from).catch(() => {});
    throw e;
  }
}

export async function updateCategory(id: string, patch: Partial<Pick<AdminCategory, "name" | "sort_order" | "is_visible" | "tagline" | "sold_in_boxes">>) {
  const { error } = await db().from("categories").update(patch).eq("id", id);
  if (error) throw error;
}

export async function listCategoriesWithCounts(): Promise<(AdminCategory & { count: number })[]> {
  const [cats, { data: prods, error }] = await Promise.all([listCategories(), db().from("products").select("category_id")]);
  if (error) throw error;
  const counts = new Map<string, number>();
  for (const p of prods ?? []) counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
  return cats.map((c) => ({ ...c, count: counts.get(c.id) ?? 0 }));
}

// Swap this category with its neighbour above/below in the list order.
export async function moveCategory(rows: AdminCategory[], id: string, direction: -1 | 1) {
  const i = rows.findIndex((r) => r.id === id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= rows.length) return;
  const a = rows[i];
  const b = rows[j];
  await Promise.all([updateCategory(a.id, { sort_order: b.sort_order }), updateCategory(b.id, { sort_order: a.sort_order })]);
}

const PRODUCT_COLUMNS =
  "id, slug, name, description, brand, product_type, tags, seo_title, seo_description, gst_rate, cess_rate, video_urls, hsn, is_visible, status, subcategory, specs, low_stock_at, sort_order, category_id, categories(slug, name), product_variants(id, label, price, stock_qty, track_stock, is_visible, sort_order, sku, barcode, compare_at, pack_of, unit_variant_id, weight_g, length_cm, width_cm, height_cm), product_images(id, storage_path, variant_id, sort_order, alt_text), product_subcategories(subcategory_id)";
// with products.price_change (0101); until it's applied, read without it
const PRODUCT_SELECT = `${PRODUCT_COLUMNS}, price_change`;
let priceChangeCol = true;
const NO_COLUMN = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42703" || /price_change/.test(e.message ?? ""));
async function selectProducts<T>(q: (cols: string) => PromiseLike<{ data: T; error: { code?: string; message?: string } | null }>) {
  if (priceChangeCol) {
    const r = await q(PRODUCT_SELECT);
    if (!NO_COLUMN(r.error)) return r;
    priceChangeCol = false;
  }
  return q(PRODUCT_COLUMNS);
}

type ProductRow = {
  id: string;
  slug: string;
  name: string;
  description: string;
  brand: string | null;
  product_type: string | null;
  tags: string[] | null;
  seo_title: string | null;
  seo_description: string | null;
  gst_rate: number | string | null;
  cess_rate?: number | string | null;
  video_urls?: string[] | null;
  hsn: string | null;
  is_visible: boolean;
  status?: ProductStatus | null;
  subcategory?: string | null;
  specs?: Spec[] | null;
  low_stock_at?: number | null;
  price_change?: boolean | null;
  sort_order: number;
  category_id: string;
  categories: { slug: string; name: string } | { slug: string; name: string }[] | null;
  product_variants: AdminVariant[] | null;
  product_images: Omit<AdminImage, "url">[] | null;
  product_subcategories?: { subcategory_id: string }[] | null;
};

const photoUrl = (path: string) => db().storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;

function toProduct(row: ProductRow): AdminProduct {
  const cat = Array.isArray(row.categories) ? row.categories[0] : row.categories;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    brand: row.brand ?? "",
    product_type: row.product_type ?? "",
    tags: row.tags ?? [],
    seo_title: row.seo_title ?? "",
    seo_description: row.seo_description ?? "",
    gst_rate: row.gst_rate == null ? null : Number(row.gst_rate),
    cess_rate: Number(row.cess_rate ?? 0),
    video_urls: row.video_urls ?? [],
    subcategory_ids: (row.product_subcategories ?? []).map((x) => x.subcategory_id),
    hsn: row.hsn ?? "",
    is_visible: row.is_visible,
    status: row.status ?? (row.is_visible ? "published" : "draft"),
    subcategory: row.subcategory ?? "",
    specs: Array.isArray(row.specs) ? row.specs : [],
    low_stock_at: row.low_stock_at ?? null,
    price_change: !!row.price_change,
    sort_order: row.sort_order,
    category_id: row.category_id,
    category_slug: cat?.slug,
    category_name: cat?.name,
    variants: (row.product_variants ?? [])
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(toVariant),
    images: (row.product_images ?? [])
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((i) => ({ ...i, url: photoUrl(i.storage_path) })),
  };
}

export async function listProducts(categoryId?: string): Promise<AdminProduct[]> {
  const { data, error } = await selectProducts((cols) => {
    const query = db().from("products").select(cols).order("sort_order");
    return categoryId ? query.eq("category_id", categoryId) : query;
  });
  if (error) throw error;
  return ((data ?? []) as unknown as ProductRow[]).map(toProduct);
}

export async function getProduct(id: string): Promise<AdminProduct | null> {
  const { data, error } = await selectProducts((cols) => db().from("products").select(cols).eq("id", id).maybeSingle());
  if (error) throw error;
  return data ? toProduct(data as unknown as ProductRow) : null;
}

// A new product counts its stock from the start (from 0), so it shows on
// Stock with the rest and adding stock is one step. Counting can be switched
// off on Stock for things that are never counted.
export async function createProduct(input: { category_id: string; slug: string; name: string; description: string }) {
  const track = true;
  const { data, error } = await db().from("products").insert({ ...input, is_visible: true }).select("id").single();
  if (error) throw error;
  const { error: variantError } = await db()
    .from("product_variants")
    .insert({ product_id: data.id, label: "Default", price: 0, stock_qty: 0, track_stock: track, is_visible: true, sort_order: 0 });
  if (variantError) throw variantError;
  return data.id as string;
}

export async function updateProduct(
  id: string,
  patch: Partial<Pick<AdminProduct, "name" | "description" | "brand" | "product_type" | "tags" | "seo_title" | "seo_description" | "gst_rate" | "cess_rate" | "video_urls" | "hsn" | "is_visible" | "status" | "subcategory" | "specs" | "low_stock_at" | "price_change" | "category_id" | "sort_order">>,
) {
  const { error } = await db().from("products").update(patch).eq("id", id);
  if (error) throw error;
}

// Most products have exactly one option ("Default"). Keeping product
// visibility and that one option's visibility as two separate switches is
// exactly the trap that leaves a product showing with nothing sellable on
// it (it happened on the real catalogue) — so for a single-option product,
// showing or hiding the product always carries its one option with it.
// A product with real choices (colour, size, ...) still needs each option
// set individually on its edit page, since those genuinely differ.
// A box only stocked in (added on a bill or on Add stock, never put on sale)
// isn't one of the choices: a product with one option and such a box is still
// a single-option product, here and on the product lists, till and phone orders.
export const sellOptions = <V extends Pick<AdminVariant, "unit_variant_id" | "is_visible">>(p: { variants: V[] }): V[] => p.variants.filter((v) => !v.unit_variant_id || v.is_visible);
export async function setProductVisibility(product: AdminProduct, visible: boolean) {
  await updateProduct(product.id, { is_visible: visible });
  if (sellOptions(product).length === 1) {
    await upsertVariant(product.id, { ...sellOptions(product)[0], is_visible: visible });
  }
}

// Draft, on the shop, or archived; a single-option product's one option
// follows, as with setProductVisibility above.
export async function setProductStatus(product: AdminProduct, status: ProductStatus) {
  await updateProduct(product.id, { status });
  if (sellOptions(product).length === 1) {
    await upsertVariant(product.id, { ...sellOptions(product)[0], is_visible: status === "published" });
  }
}

// --- sub-categories (0063) ------------------------------------------------------

// A category's sub-categories as tags, optionally in groups (filter rows on
// the shop: "Size", "Percs"). products: how many carry each.
export type SubGroup = { id: string; name: string; sort_order: number };
export type Subcategory = { id: string; slug: string; name: string; group_id: string | null; sort_order: number; is_visible: boolean; seo_title: string; seo_description: string; products: number };
export async function listSubcategories(categoryId: string): Promise<{ groups: SubGroup[]; tags: Subcategory[] }> {
  const [g, t] = await Promise.all([
    db().from("subcategory_groups").select("id, name, sort_order").eq("category_id", categoryId).order("sort_order").order("name"),
    db().from("subcategories").select("id, slug, name, group_id, sort_order, is_visible, seo_title, seo_description, product_subcategories(count)").eq("category_id", categoryId).order("sort_order").order("name"),
  ]);
  if (g.error) throw g.error;
  if (t.error) throw t.error;
  type Row = Omit<Subcategory, "products"> & { product_subcategories: { count: number }[] | null };
  return {
    groups: (g.data ?? []) as SubGroup[],
    tags: ((t.data ?? []) as Row[]).map(({ product_subcategories, ...r }) => ({ ...r, products: product_subcategories?.[0]?.count ?? 0 })),
  };
}

// a new sub-category, or changes to one; its address is made from its name
export async function saveSubcategory(categoryId: string, tag: Partial<Subcategory> & { id?: string; name?: string }): Promise<string> {
  const { id, products: _n, ...patch } = tag;
  void _n;
  if (id) {
    const { error } = await db().from("subcategories").update(patch).eq("id", id);
    if (error) throw subcategoryTaken(error);
    return id;
  }
  const name = (patch.name ?? "").trim();
  const { data, error } = await db()
    .from("subcategories")
    .insert({ category_id: categoryId, name, slug: patch.slug || slugify(name, { max: 60 }), group_id: patch.group_id ?? null, sort_order: patch.sort_order ?? 0 })
    .select("id")
    .single();
  if (error) throw subcategoryTaken(error);
  return data.id as string;
}
const subcategoryTaken = (e: { code?: string; message?: string }) =>
  e.code === "23505" && !/address/i.test(e.message ?? "") ? new Error("This category already has a sub-category with that name or address.") : e;

export async function deleteSubcategory(id: string) {
  const { error } = await db().from("subcategories").delete().eq("id", id);
  if (error) throw error;
}

export async function saveSubGroup(categoryId: string, group: { id?: string; name?: string; sort_order?: number }): Promise<string> {
  if (group.id) {
    const { id, ...patch } = group;
    const { error } = await db().from("subcategory_groups").update(patch).eq("id", id);
    if (error) throw error;
    return id;
  }
  const { data, error } = await db().from("subcategory_groups").insert({ category_id: categoryId, name: (group.name ?? "").trim(), sort_order: group.sort_order ?? 0 }).select("id").single();
  if (error) throw error.code === "23505" ? new Error("This category already has a group with that name.") : error;
  return data.id as string;
}

// a group gone: its tags stay, ungrouped
export async function deleteSubGroup(id: string) {
  const { error } = await db().from("subcategory_groups").delete().eq("id", id);
  if (error) throw error;
}

// a product's sub-categories, as a whole: the ones given, no others
export async function setProductSubcategories(productId: string, ids: string[]) {
  const { data, error } = await db().from("product_subcategories").select("subcategory_id").eq("product_id", productId);
  if (error) throw error;
  const have = new Set((data ?? []).map((r) => r.subcategory_id as string));
  const add = ids.filter((x) => !have.has(x));
  const drop = [...have].filter((x) => !ids.includes(x));
  if (add.length) {
    const { error: e } = await db().from("product_subcategories").insert(add.map((subcategory_id) => ({ product_id: productId, subcategory_id })));
    if (e) throw e;
  }
  if (drop.length) {
    const { error: e } = await db().from("product_subcategories").delete().eq("product_id", productId).in("subcategory_id", drop);
    if (e) throw e;
  }
}

// the subcategories already used in a category, most used first
export async function subcategoriesOf(categoryId: string): Promise<string[]> {
  const { data, error } = await db().from("products").select("subcategory").eq("category_id", categoryId).neq("subcategory", "");
  if (error) throw error;
  const n = new Map<string, number>();
  for (const r of (data ?? []) as { subcategory: string }[]) n.set(r.subcategory, (n.get(r.subcategory) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([s]) => s);
}

export async function bulkSetVisibility(products: AdminProduct[], ids: string[], visible: boolean) {
  if (ids.length === 0) return;
  await bulkSetProductVisibility(ids, visible);
  const singles = products.filter((p) => ids.includes(p.id) && sellOptions(p).length === 1);
  await Promise.all(singles.map((p) => upsertVariant(p.id, { ...sellOptions(p)[0], is_visible: visible })));
}

export async function bulkSetProductVisibility(ids: string[], visible: boolean) {
  if (ids.length === 0) return;
  const { error } = await db().from("products").update({ is_visible: visible }).in("id", ids);
  if (error) throw error;
}

// a SKU that's already on another option: say so plainly
const skuTaken = (e: { code?: string; message?: string }) =>
  e.code === "23505" && /sku/i.test(e.message ?? "") ? new Error("That SKU is already used by another option. Each SKU has to be different.") : e;

export async function upsertVariant(productId: string, variant: Partial<AdminVariant> & { id?: string }) {
  if (variant.id) {
    // stock_qty and track_stock are not written here: a stale copy would undo
    // sales and stock in. Stock moves only through the stock functions.
    const { id, stock_qty: _q, track_stock: _t, ...patch } = variant;
    void _q;
    void _t;
    const { error } = await db().from("product_variants").update(patch).eq("id", id);
    if (error) throw skuTaken(error);
  } else {
    // a new option counts stock (from 0), unless its product already has
    // loose options and none of them is counted (then it follows them).
    // A box follows its loose option (the database sets it, 0061).
    let track = variant.track_stock;
    if (track === undefined) {
      const { data, error } = await db().from("product_variants").select("track_stock").eq("product_id", productId).is("unit_variant_id", null);
      if (error) throw error;
      const loose = (data ?? []) as { track_stock: boolean }[];
      track = loose.length === 0 || loose.some((x) => x.track_stock);
    }
    const { error } = await db()
      .from("product_variants")
      .insert({
        product_id: productId,
        label: variant.label ?? "Option",
        price: variant.price ?? 0,
        stock_qty: track ? 0 : (variant.stock_qty ?? 0),
        track_stock: track,
        is_visible: variant.is_visible ?? true,
        sort_order: variant.sort_order ?? 0,
        // a box: the database gives it its stock from the loose option (0061)
        ...(variant.unit_variant_id ? { unit_variant_id: variant.unit_variant_id, pack_of: variant.pack_of ?? 2 } : {}),
      });
    if (error) throw error;
  }
}

// A product gone for good, with its options and photos. One that has been
// ordered can't go (the orders keep pointing at it): that fails with
// ProductOrdered, and hiding it is the way to take it off the shop.
export class ProductOrdered extends Error {
  constructor(name: string) {
    super(`${name} has orders or stock bills, so it can't be deleted. Archive it instead.`);
    this.name = "ProductOrdered";
  }
}

// Which of these products can't be deleted, and why: ordered, or on a stock
// bill (0091). Asked before the delete dialog's button, so it can offer
// "Archive instead" up front. Before 0091 is applied it knows nothing (an
// empty map) and the delete itself still refuses.
export type ProductUse = "ordered" | "bills";
export async function productUses(ids: string[]): Promise<Map<string, ProductUse>> {
  const out = new Map<string, ProductUse>();
  if (!ids.length) return out;
  const { data, error } = await db().rpc("admin_product_uses", { p_products: ids });
  if (error) return out;
  for (const r of (data ?? []) as { product_id: string; ordered: boolean; bills: boolean }[]) if (r.ordered || r.bills) out.set(r.product_id, r.ordered ? "ordered" : "bills");
  return out;
}

// Products to another category, together (their old sub-categories drop off, 0063)
export async function moveProducts(ids: string[], categoryId: string) {
  if (!ids.length) return;
  const { error } = await db().from("products").update({ category_id: categoryId }).in("id", ids);
  if (error) throw error;
}

export async function deleteProduct(product: AdminProduct) {
  const { error } = await db().rpc("admin_delete_product", { p_product: product.id });
  if (error) {
    if (error.message === "product_ordered" || /stock bills/i.test(error.message)) throw new ProductOrdered(product.name);
    throw error;
  }
  const paths = product.images.map((i) => i.storage_path).filter((p) => p && p !== "demo");
  if (paths.length) await db().storage.from(PHOTO_BUCKET).remove(paths);
}

export async function deleteVariant(id: string) {
  const { error } = await db().from("product_variants").delete().eq("id", id);
  if (error) throw error;
}

// --- box setup (0065) ----------------------------------------------------------

// A product's box sizes, each with the box's usual price (null: worked out
// from the pieces' price); each option ticks which it comes in.
export type BoxSize = { pieces: number; price: number | null; sort_order: number };
export const boxLabel = (pieces: number) => `Box of ${pieces}`;

export async function listBoxSizes(productId: string): Promise<BoxSize[]> {
  const { data, error } = await db().from("product_box_sizes").select("pieces, price, sort_order").eq("product_id", productId).order("sort_order").order("pieces");
  if (error) throw error;
  return (data ?? []).map((r) => ({ pieces: r.pieces as number, price: r.price == null ? null : toNumber(r.price), sort_order: r.sort_order as number }));
}

// every product's box sizes, by product: for the bill forms and the Stock list
export async function listAllBoxSizes(): Promise<Map<string, number[]>> {
  const out = new Map<string, number[]>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("product_box_sizes").select("product_id, pieces").order("product_id").order("pieces").range(from, from + 999);
    if (error) throw error;
    for (const r of data ?? []) out.set(r.product_id as string, [...(out.get(r.product_id as string) ?? []), r.pieces as number]);
    if ((data ?? []).length < 1000) return out;
  }
}

export async function saveBoxSize(productId: string, size: { pieces: number; price?: number | null; sort_order?: number }) {
  const { error } = await db().from("product_box_sizes").upsert({ product_id: productId, ...size }, { onConflict: "product_id,pieces" });
  if (error) throw error;
}

export async function deleteBoxSize(productId: string, pieces: number) {
  const { error } = await db().from("product_box_sizes").delete().eq("product_id", productId).eq("pieces", pieces);
  if (error) throw error;
}

// named sets of sizes, put on many products (or a category) at once
export type BoxPreset = { id: string; name: string; sizes: number[] };
export async function listBoxPresets(): Promise<BoxPreset[]> {
  const { data, error } = await db().from("box_presets").select("id, name, sizes").order("name");
  if (error) throw error;
  return (data ?? []) as BoxPreset[];
}

export async function saveBoxPreset(name: string, sizes: number[]): Promise<string> {
  const { data, error } = await db().from("box_presets").insert({ name: name.trim(), sizes }).select("id").single();
  if (error) throw error.code === "23505" ? new Error("There's already a preset with that name.") : error;
  return data.id as string;
}

export async function deleteBoxPreset(id: string) {
  const { error } = await db().from("box_presets").delete().eq("id", id);
  if (error) throw error;
}

// returns how many sizes were added (ones already there are left as they are)
export async function applyBoxPreset(id: string, to: { products?: string[]; category?: string }): Promise<number> {
  const { data, error } = await db().rpc("admin_apply_box_preset", { p_preset: id, p_products: to.products ?? null, p_category: to.category ?? null });
  if (error) throw error;
  return (data as number) ?? 0;
}

// --- photos ------------------------------------------------------------------

// A photo as the shop wants it: at most 1600 px on its longest side, WebP. A
// phone photo of 4-8 MB comes out at a few hundred KB, and uploads in a moment.
export async function preparePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/webp", 0.86));
  if (!blob) throw new Error("This picture could not be read. Try a JPG or PNG.");
  return blob;
}

export async function uploadProductImage(productId: string, file: File, sortOrder: number, variantId: string | null = null, altText = ""): Promise<string> {
  const blob = await preparePhoto(file);
  const path = `${productId}/${crypto.randomUUID()}.webp`;
  const up = await db().storage.from(PHOTO_BUCKET).upload(path, blob, { contentType: "image/webp", cacheControl: "31536000" });
  if (up.error) throw up.error;
  const { data, error } = await db()
    .from("product_images")
    .insert({ product_id: productId, storage_path: path, variant_id: variantId, sort_order: sortOrder, alt_text: altText })
    .select("id")
    .single();
  if (error) {
    await db().storage.from(PHOTO_BUCKET).remove([path]); // no orphan file
    throw error;
  }
  return data.id as string;
}

// A shoot photo (built into the site) made into one of the product's own, so it
// can be moved, reordered or removed like any other.
export async function importShootPhoto(productId: string, src: string, path: string, sortOrder: number, variantId: string | null) {
  const res = await fetch(src);
  if (!res.ok) throw new Error(`The shoot photo ${path} could not be read.`);
  const blob = await res.blob();
  const file = new File([blob], path.split("/").pop() ?? "photo.webp", { type: blob.type || "image/webp" });
  return uploadProductImage(productId, file, sortOrder, variantId, path);
}

export async function deleteProductImage(image: AdminImage) {
  const { error } = await db().from("product_images").delete().eq("id", image.id);
  if (error) throw error;
  await db().storage.from(PHOTO_BUCKET).remove([image.storage_path]);
}

// the photos in this order: the first is the one on the shelf
export async function reorderProductImages(ids: string[]) {
  await Promise.all(
    ids.map(async (id, i) => {
      const { error } = await db().from("product_images").update({ sort_order: i }).eq("id", id);
      if (error) throw error;
    }),
  );
}

export async function setImageVariant(id: string, variantId: string | null) {
  const { error } = await db().from("product_images").update({ variant_id: variantId }).eq("id", id);
  if (error) throw error;
}

// ---------------------------------------------------------------- bundles (0071)
// An option made of other products' options ("Starter kit" = 1 grinder + 2
// papers). Its stock is what its parts make and selling one takes the parts;
// the database does both. Here: what a bundle option holds.
export type BundlePart = { component_variant_id: string; qty: number; product: string; option: string; price: number; stock: number; track_stock: boolean };

export async function listBundle(variantId: string): Promise<BundlePart[]> {
  const { data, error } = await db()
    .from("bundle_items")
    .select("component_variant_id, qty, position, product_variants!bundle_items_component_variant_id_fkey(label, price, stock_qty, track_stock, products(name))")
    .eq("bundle_variant_id", variantId)
    .order("position");
  if (error) throw error;
  type V = { label: string; price: number; stock_qty: number; track_stock: boolean; products: { name: string } | { name: string }[] | null };
  return (data ?? []).map((r) => {
    const raw = (r as unknown as { product_variants: V | V[] | null }).product_variants;
    const v = Array.isArray(raw) ? raw[0] : raw;
    const prod = Array.isArray(v?.products) ? v?.products[0] : v?.products;
    return { component_variant_id: r.component_variant_id as string, qty: r.qty as number, product: prod?.name ?? "", option: v?.label ?? "", price: toNumber(v?.price ?? 0), stock: v?.stock_qty ?? 0, track_stock: !!v?.track_stock };
  });
}

// what the bundle holds, replacing what was there
export async function saveBundle(variantId: string, parts: { component_variant_id: string; qty: number }[]) {
  const sb = db();
  const keep = parts.map((p) => p.component_variant_id);
  const { data: had, error: e0 } = await sb.from("bundle_items").select("component_variant_id").eq("bundle_variant_id", variantId);
  if (e0) throw e0;
  const gone = (had ?? []).map((r) => r.component_variant_id as string).filter((id) => !keep.includes(id));
  if (gone.length) {
    const { error } = await sb.from("bundle_items").delete().eq("bundle_variant_id", variantId).in("component_variant_id", gone);
    if (error) throw error;
  }
  if (parts.length) {
    const { error } = await sb
      .from("bundle_items")
      .upsert(parts.map((p, position) => ({ bundle_variant_id: variantId, component_variant_id: p.component_variant_id, qty: p.qty, position })), { onConflict: "bundle_variant_id,component_variant_id" });
    if (error) throw error;
  }
}
