"use client";

// What the admin pages call: the real database (admin-data.ts), or, on a
// developer's machine with ?demo=1 in the address, an in-memory catalogue
// made from the stock sheet, so the screens can be tried without an admin
// login. The demo never exists in a production build.
import * as real from "./admin-data";
import type { AdminCategory, AdminImage, AdminProduct, AdminVariant, BoxPreset, BoxSize, SubGroup, Subcategory } from "./admin-data";
import { CATEGORIES } from "./catalog-data";
import { slugify } from "./slug";

export const isAdminDemo = () =>
  process.env.NODE_ENV !== "production" && typeof window !== "undefined" && new URLSearchParams(window.location.search).has("demo");

type Api = Pick<
  typeof real,
  | "listCategories"
  | "createCategory"
  | "updateCategory"
  | "moveCategory"
  | "deleteCategory"
  | "deleteCategoryMoving"
  | "listProducts"
  | "getProduct"
  | "createProduct"
  | "updateProduct"
  | "deleteProduct"
  | "productUses"
  | "moveProducts"
  | "setProductVisibility"
  | "setProductStatus"
  | "bulkSetVisibility"
  | "upsertVariant"
  | "deleteVariant"
  | "uploadProductImage"
  | "deleteProductImage"
  | "reorderProductImages"
  | "setImageVariant"
  | "importShootPhoto"
  | "listBoxSizes"
  | "listAllBoxSizes"
  | "saveBoxSize"
  | "deleteBoxSize"
  | "listBoxPresets"
  | "saveBoxPreset"
  | "deleteBoxPreset"
  | "applyBoxPreset"
  | "listSubcategories"
  | "saveSubcategory"
  | "deleteSubcategory"
  | "saveSubGroup"
  | "deleteSubGroup"
  | "setProductSubcategories"
  | "listBundle"
  | "saveBundle"
>;

let demo: Api | null = null;

export function adminApi(): Api {
  if (!isAdminDemo()) return real;
  return (demo ??= makeDemo());
}

function makeDemo(): Api {
  const uid = () => crypto.randomUUID();
  const cats: AdminCategory[] = CATEGORIES.map((c, i) => ({ id: c.slug, slug: c.slug, name: c.name, sort_order: i, is_visible: true }));
  let products: AdminProduct[] = CATEGORIES.flatMap((c) =>
    c.products.map((p, i) => ({
      id: uid(),
      slug: p.slug,
      name: p.name,
      description: p.unitsPerBox ? `${p.unitsPerBox} per box` : "",
      brand: "",
      product_type: "",
      tags: [],
      seo_title: "",
      seo_description: "",
      gst_rate: null,
      cess_rate: 0,
      video_urls: [],
      subcategory_ids: [],
      hsn: "",
      is_visible: i % 5 !== 3,
      status: i % 5 !== 3 ? ("published" as const) : ("draft" as const),
      subcategory: "",
      specs: [],
      low_stock_at: null,
      price_change: false,
      sort_order: i,
      category_id: c.slug,
      category_slug: c.slug,
      category_name: c.name,
      variants: (p.variants.length ? p.variants : [{ label: "Default" }]).map((v, j) => ({
        id: uid(),
        label: v.label,
        price: i % 4 === 1 ? 0 : 420,
        stock_qty: 12,
        track_stock: i % 3 === 0,
        is_visible: i % 5 !== 3,
        sort_order: j,
        sku: null,
        barcode: null,
        compare_at: null,
        pack_of: 1,
        unit_variant_id: null,
        weight_g: null,
        length_cm: null,
        width_cm: null,
        height_cm: null,
      })),
      images: [] as AdminImage[],
    })),
  );
  // every seventh sample product counts as ordered, so it can't be deleted
  const soldIds = new Set(products.filter((_, i) => i % 7 === 2).map((p) => p.id));
  const copy = <T,>(x: T): T => structuredClone(x);
  const find = (id: string) => products.find((p) => p.id === id)!;
  const wait = () => new Promise((r) => setTimeout(r, 120));
  let boxSizes: (BoxSize & { product_id: string })[] = [];
  const bundles = new Map<string, { component_variant_id: string; qty: number }[]>();
  let boxPresets: BoxPreset[] = [];
  let subGroups: (SubGroup & { category_id: string })[] = [];
  let subTags: (Omit<Subcategory, "products"> & { category_id: string })[] = [];
  const api: Api = {
    async listCategories() {
      return copy(cats);
    },
    async createCategory(input) {
      cats.push({ id: input.slug, ...input, is_visible: true });
    },
    async updateCategory(id, patch) {
      Object.assign(cats.find((c) => c.id === id)!, patch);
    },
    async deleteCategory(id) {
      if (products.some((p) => p.category_id === id)) throw new Error("Move or delete its products first: a category with products can't be deleted.");
      const at = cats.findIndex((c) => c.id === id);
      if (at >= 0) cats.splice(at, 1);
    },
    async deleteCategoryMoving(from, to, productIds) {
      if (productIds.length && (!to || to === from || !cats.some((c) => c.id === to))) throw new Error("Pick another category to move its products to.");
      for (const id of productIds) await api.updateProduct(id, { category_id: to, subcategory_ids: [] } as never);
      await api.deleteCategory(from);
    },
    async moveCategory(_rows, id, direction) {
      const i = cats.findIndex((c) => c.id === id);
      const j = i + direction;
      if (i < 0 || j < 0 || j >= cats.length) return;
      [cats[i], cats[j]] = [cats[j], cats[i]];
      cats.forEach((c, k) => (c.sort_order = k));
    },
    async listProducts(categoryId?: string) {
      await wait();
      return copy(categoryId ? products.filter((p) => p.category_id === categoryId) : products);
    },
    async getProduct(id: string) {
      const p = products.find((x) => x.id === id);
      return p ? copy(p) : null;
    },
    async createProduct(input) {
      const cat = cats.find((c) => c.id === input.category_id)!;
      const id = uid();
      products = [
        {
          id,
          ...input,
          status: "published",
          subcategory: "",
          specs: [],
          low_stock_at: null,
          price_change: false,
          brand: "",
          product_type: "",
          tags: [],
          seo_title: "",
          seo_description: "",
          gst_rate: null,
          cess_rate: 0,
      video_urls: [],
      subcategory_ids: [],
          hsn: "",
          is_visible: true,
          sort_order: -1,
          category_slug: cat.slug,
          category_name: cat.name,
          // counted from 0 from the start, as the real one does
          variants: [{ id: uid(), label: "Default", price: 0, stock_qty: 0, track_stock: true, is_visible: true, sort_order: 0, sku: null, barcode: null, compare_at: null, pack_of: 1, unit_variant_id: null, weight_g: null, length_cm: null, width_cm: null, height_cm: null }],
          images: [],
        },
        ...products,
      ];
      return id;
    },
    async updateProduct(id, patch) {
      const p = find(id);
      Object.assign(p, patch);
      if (patch.category_id) {
        const cat = cats.find((c) => c.id === patch.category_id)!;
        p.category_slug = cat.slug;
        p.category_name = cat.name;
      }
    },
    async setProductVisibility(product, visible) {
      const p = find(product.id);
      p.is_visible = visible;
      p.status = visible ? "published" : p.status === "archived" ? "archived" : "draft";
      if (real.sellOptions(p).length === 1) real.sellOptions(p)[0].is_visible = visible;
    },
    async setProductStatus(product, status) {
      const p = find(product.id);
      p.status = status;
      p.is_visible = status === "published";
      if (real.sellOptions(p).length === 1) real.sellOptions(p)[0].is_visible = p.is_visible;
    },
    async bulkSetVisibility(_all, ids, visible) {
      for (const id of ids) await api.setProductVisibility(find(id), visible);
    },
    async upsertVariant(productId, variant) {
      const p = find(productId);
      if (variant.id) {
        const { stock_qty: _q, track_stock: _t, ...patch } = variant;
        void _q;
        void _t;
        Object.assign(p.variants.find((v) => v.id === variant.id)!, patch);
      }
      else {
        // counts stock (from 0) unless the product's loose options all don't, as the real one does
        const loose = p.variants.filter((v) => !v.unit_variant_id);
        const track = variant.track_stock ?? (loose.length === 0 || loose.some((v) => v.track_stock));
        const unit = variant.unit_variant_id ? p.variants.find((v) => v.id === variant.unit_variant_id) : undefined;
        const pack = unit ? (variant.pack_of ?? 2) : 1;
        p.variants.push({
          id: uid(), label: "Option", price: 0, is_visible: true, sort_order: p.variants.length, unit_variant_id: null, ...variant,
          pack_of: pack,
          ...(unit ? { track_stock: unit.track_stock, stock_qty: Math.floor(unit.stock_qty / pack) } : { track_stock: track, stock_qty: track ? 0 : (variant.stock_qty ?? 0) }),
        } as AdminVariant);
      }
    },
    async deleteProduct(product) {
      // the demo's sold ones (every seventh) can't go, as ordered ones can't
      if (soldIds.has(product.id)) throw new real.ProductOrdered(product.name);
      products = products.filter((p) => p.id !== product.id);
    },
    async productUses(ids) {
      return new Map(ids.filter((id) => soldIds.has(id)).map((id) => [id, "ordered" as const]));
    },
    async moveProducts(ids, categoryId) {
      for (const id of ids) await api.updateProduct(id, { category_id: categoryId, subcategory_ids: [] } as never);
    },
    // sub-categories (0063), in memory
    async listSubcategories(categoryId) {
      return {
        groups: copy(subGroups.filter((g) => g.category_id === categoryId)).sort((a, b) => a.sort_order - b.sort_order),
        tags: subTags
          .filter((t) => t.category_id === categoryId)
          .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
          .map(({ category_id: _c, ...t }) => (void _c, { ...t, products: products.filter((p) => p.subcategory_ids.includes(t.id)).length })),
      };
    },
    async saveSubcategory(categoryId, tag) {
      const { products: _n, ...rest } = tag;
      void _n;
      if (rest.id) {
        Object.assign(subTags.find((t) => t.id === rest.id)!, rest);
        return rest.id;
      }
      const name = (rest.name ?? "").trim();
      if (subTags.some((t) => t.category_id === categoryId && t.name.toLowerCase() === name.toLowerCase())) throw new Error("This category already has a sub-category with that name or address.");
      const id = uid();
      subTags.push({ id, category_id: categoryId, slug: slugify(name, { max: 60 }), name, group_id: rest.group_id ?? null, sort_order: rest.sort_order ?? subTags.length, is_visible: true, seo_title: "", seo_description: "" });
      return id;
    },
    async deleteSubcategory(id) {
      subTags = subTags.filter((t) => t.id !== id);
      for (const p of products) p.subcategory_ids = p.subcategory_ids.filter((x) => x !== id);
    },
    async saveSubGroup(categoryId, group) {
      if (group.id) {
        Object.assign(subGroups.find((g) => g.id === group.id)!, group);
        return group.id;
      }
      const id = uid();
      subGroups.push({ id, category_id: categoryId, name: (group.name ?? "").trim(), sort_order: group.sort_order ?? subGroups.length });
      return id;
    },
    async deleteSubGroup(id) {
      subGroups = subGroups.filter((g) => g.id !== id);
      for (const t of subTags) if (t.group_id === id) t.group_id = null;
    },
    async setProductSubcategories(productId, ids) {
      find(productId).subcategory_ids = [...ids];
    },
    // bundles (0071), in memory: stock is what the parts make
    async listBundle(variantId) {
      return (bundles.get(variantId) ?? []).map((b) => {
        const p = products.find((x) => x.variants.some((v) => v.id === b.component_variant_id));
        const v = p?.variants.find((x) => x.id === b.component_variant_id);
        return { component_variant_id: b.component_variant_id, qty: b.qty, product: p?.name ?? "", option: v?.label ?? "", price: v?.price ?? 0, stock: v?.stock_qty ?? 0, track_stock: !!v?.track_stock };
      });
    },
    async saveBundle(variantId, parts) {
      bundles.set(variantId, parts.map((p) => ({ ...p })));
      const own = products.flatMap((p) => p.variants).find((v) => v.id === variantId);
      if (own) {
        const made = parts.map((p) => {
          const v = products.flatMap((x) => x.variants).find((x) => x.id === p.component_variant_id);
          return v?.track_stock ? Math.floor((v.stock_qty ?? 0) / p.qty) : Infinity;
        });
        own.stock_qty = parts.length && made.some(Number.isFinite) ? Math.min(...made.filter(Number.isFinite)) : 0;
        own.track_stock = made.some(Number.isFinite);
      }
    },
    // box setup (0065), in memory
    async listBoxSizes(productId) {
      return copy(boxSizes.filter((b) => b.product_id === productId)).sort((a, b) => a.sort_order - b.sort_order || a.pieces - b.pieces).map(({ product_id: _p, ...b }) => (void _p, b));
    },
    async listAllBoxSizes() {
      const out = new Map<string, number[]>();
      for (const b of [...boxSizes].sort((a, z) => a.pieces - z.pieces)) out.set(b.product_id, [...(out.get(b.product_id) ?? []), b.pieces]);
      return out;
    },
    async saveBoxSize(productId, size) {
      const had = boxSizes.find((b) => b.product_id === productId && b.pieces === size.pieces);
      if (had) Object.assign(had, size);
      else boxSizes.push({ product_id: productId, price: null, sort_order: boxSizes.length, ...size });
    },
    async deleteBoxSize(productId, pieces) {
      boxSizes = boxSizes.filter((b) => !(b.product_id === productId && b.pieces === pieces));
    },
    async listBoxPresets() {
      return copy(boxPresets).sort((a, b) => a.name.localeCompare(b.name));
    },
    async saveBoxPreset(name, sizes) {
      if (boxPresets.some((p) => p.name.toLowerCase() === name.trim().toLowerCase())) throw new Error("There's already a preset with that name.");
      const id = uid();
      boxPresets.push({ id, name: name.trim(), sizes: [...sizes] });
      return id;
    },
    async deleteBoxPreset(id) {
      boxPresets = boxPresets.filter((p) => p.id !== id);
    },
    async applyBoxPreset(id, to) {
      const pr = boxPresets.find((p) => p.id === id)!;
      const ids = to.products ?? products.filter((p) => p.category_id === to.category).map((p) => p.id);
      let n = 0;
      for (const pid of ids)
        pr.sizes.forEach((pieces, i) => {
          if (boxSizes.some((b) => b.product_id === pid && b.pieces === pieces)) return;
          boxSizes.push({ product_id: pid, pieces, price: null, sort_order: i });
          n++;
        });
      return n;
    },
    async deleteVariant(id) {
      for (const p of products) p.variants = p.variants.filter((v) => v.id !== id);
    },
    async uploadProductImage(productId, file, sortOrder, variantId = null, altText = "") {
      await wait();
      const blob = await real.preparePhoto(file);
      const id = uid();
      find(productId).images.push({ id, storage_path: "demo", url: URL.createObjectURL(blob), variant_id: variantId, sort_order: sortOrder, alt_text: altText });
      find(productId).images.sort((a, b) => a.sort_order - b.sort_order);
      return id;
    },
    async importShootPhoto(productId, src, path, sortOrder, variantId) {
      const blob = await (await fetch(src)).blob();
      return api.uploadProductImage(productId, new File([blob], "shoot.webp", { type: blob.type }), sortOrder, variantId, path);
    },
    async deleteProductImage(image) {
      for (const p of products) p.images = p.images.filter((i) => i.id !== image.id);
    },
    async reorderProductImages(ids) {
      for (const p of products) for (const i of p.images) if (ids.includes(i.id)) i.sort_order = ids.indexOf(i.id);
      for (const p of products) p.images.sort((a, b) => a.sort_order - b.sort_order);
    },
    async setImageVariant(id, variantId) {
      for (const p of products) for (const i of p.images) if (i.id === id) i.variant_id = variantId;
    },
  };
  return api;
}
