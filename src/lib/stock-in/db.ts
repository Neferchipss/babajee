import { getSupabase } from "../supabase";
import { adminApi, isAdminDemo } from "../admin-api";
import type { Candidate } from "./match";
import type { BoxMemory } from "./usual";

// Stock in: suppliers, bills and purchase GST (migration 0050). Admins only.
export type Supplier = { id: string; name: string; gstin: string; phone: string; notes: string; active: boolean; created_at: string };

export type ReceiptKind = "bill" | "opening" | "quick";
export type ReceiptStatus = "posted" | "void";

export type ReceiptRow = {
  id: string;
  kind: ReceiptKind;
  status: ReceiptStatus;
  supplier_id: string | null;
  supplier: string | null;
  bill_no: string;
  bill_date: string;
  lines: number;
  qty: number;
  taxable: number;
  gst: number;
};

export type ReceiptLine = {
  id: string;
  variant_id: string;
  product: string;
  option: string;
  qty: number;
  unit_price: number;
  gst_rate: number;
  gst: number;
  cgst: number;
  sgst: number;
  igst: number;
  claimable: boolean;
};

export type Receipt = {
  id: string;
  kind: ReceiptKind;
  status: ReceiptStatus;
  supplier_id: string | null;
  supplier: string | null;
  supplier_gstin: string | null;
  bill_no: string;
  bill_date: string;
  notes: string;
  created_at: string;
  voided_at: string | null;
  lines: ReceiptLine[];
};

type PostReceiptInput = {
  kind: ReceiptKind;
  supplier_id?: string | null;
  bill_no?: string;
  bill_date?: string;
  notes?: string;
  // unit_price null: no price given, only for "quick" (no bill) (0088)
  // gst_rate null: the product's own slab (or the shop's)
  lines: { variant_id: string; qty: number; unit_price: number | null; gst_rate: number | null }[];
};

function db() {
  const sb = getSupabase();
  if (!sb) throw new Error("Not connected to the database.");
  return sb;
}

export async function listSuppliers(): Promise<Supplier[]> {
  const { data, error } = await db().rpc("admin_suppliers");
  if (error) throw error;
  return (data ?? []) as Supplier[];
}

// Adds a supplier, or updates it when s.id is set. Returns the supplier id.
export async function saveSupplier(s: Partial<Supplier>): Promise<string> {
  const { data, error } = await db().rpc("admin_save_supplier", { p: s });
  if (error) throw error;
  return data as string;
}

// Returns the receipt id. Posting a bill whose supplier and number are already
// posted adds the lines to that bill.
export async function postReceipt(input: PostReceiptInput): Promise<string> {
  const { data, error } = await db().rpc("admin_post_receipt", {
    p_kind: input.kind,
    p_supplier: input.supplier_id ?? null,
    p_bill_no: input.bill_no ?? "",
    p_bill_date: input.bill_date ?? null,
    p_notes: input.notes ?? "",
    p_lines: input.lines,
  });
  if (error) throw error;
  return data as string;
}

export async function voidReceipt(id: string) {
  const { error } = await db().rpc("admin_void_receipt", { p_receipt: id });
  if (error) throw error;
}

// stock counting on or off for one loose option (0078); a reason goes in the history
export async function setCounting(variant_id: string, on: boolean, note = "") {
  const { error } = await db().rpc("admin_set_counting", { p_variant: variant_id, p_on: on, p_note: note });
  if (error) throw error;
}

export async function correctStock(variant_id: string, count: number, note: string) {
  const { error } = await db().rpc("admin_correct_stock", { p_variant: variant_id, p_count: count, p_note: note });
  if (error) throw error;
}

// from / to are bill dates (YYYY-MM-DD); null leaves that end open.
export async function listReceipts(from: string | null, to: string | null): Promise<ReceiptRow[]> {
  const { data, error } = await db().rpc("admin_receipts", { p_from: from, p_to: to });
  if (error) throw error;
  return (data ?? []) as ReceiptRow[];
}

export async function getReceipt(id: string): Promise<Receipt> {
  const { data, error } = await db().rpc("admin_receipt", { p_id: id });
  if (error) throw error;
  if (!data) throw new Error("Receipt not found.");
  return data as Receipt;
}

// How many options are not counting stock yet.
export async function uncounted(): Promise<number> {
  const { data, error } = await db().rpc("admin_uncounted");
  if (error) throw error;
  return (data ?? 0) as number;
}

// Switches counting on for every option, starting each from 0 (an old count
// that wasn't 0 is logged as a correction); returns how many it changed.
export async function trackAllStock(): Promise<number> {
  const { data, error } = await db().rpc("admin_track_all_stock");
  if (error) throw error;
  return (data ?? 0) as number;
}

// Bill numbers by receipt id, for labelling stock movements.
export async function billNumbers(ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const { data, error } = await db().from("stock_receipts").select("id, bill_no").in("id", ids);
  if (error) throw error;
  return new Map(((data ?? []) as { id: string; bill_no: string }[]).map((r) => [r.id, r.bill_no]));
}

// Every option, for matching bill lines to the shop's products.
export async function stockCatalogue(): Promise<Candidate[]> {
  if (isAdminDemo())
    return (await adminApi().listProducts()).flatMap((p) =>
      p.variants.map((v) => ({ variant_id: v.id, product: p.name, option: v.label === "Default" ? "" : v.label, sku: v.sku, pack: v.pack_of, product_id: p.id, unit: v.unit_variant_id, sold: v.is_visible })),
    );
  type Row = { id: string; label: string | null; sku: string | null; pack_of?: number | null; product_id: string; unit_variant_id?: string | null; is_visible: boolean; products: { name: string } | { name: string }[] | null };
  // PostgREST caps a response at max_rows (1000 by default), so read in pages
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("product_variants").select("id, label, sku, pack_of, product_id, unit_variant_id, is_visible, products(name)").order("id").range(from, from + 999);
    if (error) throw error;
    const page = (data ?? []) as unknown as Row[];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows.map((r) => {
    const p = Array.isArray(r.products) ? r.products[0] : r.products;
    return {
      variant_id: r.id,
      product: p?.name ?? "",
      option: !r.label || r.label === "Default" ? "" : r.label,
      sku: r.sku || null,
      pack: r.pack_of ?? 1,
      product_id: r.product_id,
      unit: r.unit_variant_id ?? null,
      sold: r.is_visible,
    };
  });
}

// What one box of this option cost on its last posted bill (before GST).
export async function lastBoxPrice(variantId: string): Promise<number | null> {
  const { data, error } = await db()
    .from("stock_receipt_lines")
    .select("unit_price, stock_receipts!inner(status)")
    .eq("variant_id", variantId)
    .eq("priced", true)
    .eq("stock_receipts.status", "posted")
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  return data?.length ? Number(data[0].unit_price) : null;
}

// What stock came in by the box, to start the next lot the same way (usual.ts):
// for one product, or for all of them.
export async function boxMemory(productId?: string): Promise<BoxMemory> {
  if (isAdminDemo()) return { recent: [], sizes: await adminApi().listAllBoxSizes() };
  const readSizes = async () => {
    const sizes: BoxMemory["sizes"] = new Map();
    for (let from = 0; ; from += 1000) {
      let q = db().from("product_box_sizes").select("product_id, pieces");
      if (productId) q = q.eq("product_id", productId);
      const { data, error } = await q.order("created_at").order("sort_order").order("pieces").order("product_id").range(from, from + 999);
      if (error) throw error;
      for (const r of data ?? []) sizes.set(r.product_id as string, [...(sizes.get(r.product_id as string) ?? []), r.pieces as number]);
      if ((data ?? []).length < 1000) return sizes;
    }
  };
  const readRecent = async () => {
    const recent = new Set<string>();
    // the newest 5,000 box lines: an older product starts on its first size
    for (let from = 0; from < 5000; from += 1000) {
      let q = db()
        .from("stock_receipt_lines")
        .select("variant_id, stock_receipts!inner(status), product_variants!inner(product_id, unit_variant_id)")
        .eq("stock_receipts.status", "posted")
        .not("product_variants.unit_variant_id", "is", null);
      if (productId) q = q.eq("product_variants.product_id", productId);
      const { data, error } = await q.order("created_at", { ascending: false }).order("id").range(from, from + 999);
      if (error) throw error;
      for (const r of data ?? []) recent.add(r.variant_id as string);
      if ((data ?? []).length < 1000) break;
    }
    return [...recent];
  };
  const [sizes, recent] = await Promise.all([readSizes(), readRecent()]);
  return { sizes, recent };
}

// Input tax credit per month (0051): GST on claimable bills, and the part
// that can be claimed now because the bill is ticked as in GSTR-2B.
export type ItcMonth = { month: string; on_bills: number; in_2b: number | null; cgst: number | null; sgst: number | null; igst: number | null; not_in_2b_bills: number };
export async function itc(from: string, to: string): Promise<ItcMonth[]> {
  const { data, error } = await db().rpc("admin_itc", { p_from: from, p_to: to });
  if (error) throw error;
  return (data ?? []) as ItcMonth[];
}

// supplier bills still unpaid 180 days after their date: their credit must be reversed
export type UnpaidBill = { id: string; bill_no: string; bill_date: string; supplier: string | null; days: number; gst: number | null; in_2b: boolean };
export async function unpaidBills(days = 180): Promise<UnpaidBill[]> {
  const { data, error } = await db().rpc("admin_unpaid_bills", { p_days: days });
  if (error) throw error;
  return (data ?? []) as UnpaidBill[];
}

// the ticks on a supplier bill: in GSTR-2B (and which month's), and paid on
type ReceiptFlags = { in_2b: boolean; in_2b_month: string | null; paid_on: string | null };
export async function getReceiptFlags(id: string): Promise<ReceiptFlags> {
  const { data, error } = await db().from("stock_receipts").select("in_2b, in_2b_month, paid_on").eq("id", id).maybeSingle();
  if (error) throw error;
  return { in_2b: !!data?.in_2b, in_2b_month: (data?.in_2b_month as string | null) ?? null, paid_on: (data?.paid_on as string | null) ?? null };
}
// in2bMonth: any day of that month (YYYY-MM-DD); null means the bill's own month
export async function setReceiptFlags(id: string, f: ReceiptFlags) {
  const { error } = await db().rpc("admin_set_receipt_flags", { p_receipt: id, p_in_2b: f.in_2b, p_2b_month: f.in_2b ? f.in_2b_month : null, p_paid_on: f.paid_on });
  if (error) throw error;
}
