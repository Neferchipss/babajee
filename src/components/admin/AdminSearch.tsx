"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { money, StatusPill, when } from "@/components/admin/ui";
import { listProducts, sellOptions, type AdminProduct } from "@/lib/admin-data";
import { listCustomers, listOrders, type Customer, type Order } from "@/lib/orders-db";
import { adminHref } from "@/lib/admin-style";
import { can, canOpen, useStaff, type StaffRole } from "@/lib/staff";
import { ALL_SECTIONS } from "./nav-data";
import { ARONIUM_MENU, SHOP_MENU } from "./shells/aronium-menu";

// One search box across the admin: orders (number, name, phone, email, city,
// pincode), products (name, category, options, SKU), customers and the admin
// pages themselves. Everything is fetched once on first use and searched in
// the browser, so results come as you type. Ctrl+K or / jumps to it.

type Hit = { key: string; group: string; href: string; title: string; meta?: string; order?: Order };

// names: the page's other names (Aronium calls Orders "Documents"); a name
// typed in full ranks the page first. Every menu and tab label of both
// designs is added below from the menus themselves, so a new menu entry is
// found by its own name without being listed here.
type PageHit = { title: string; href: string; words: string; names?: string[] };
const BASE_PAGES: PageHit[] = [
  { title: "Home", href: "/admin", words: "home today dashboard", names: ["Dashboard"] },
  { title: "Orders", href: "/admin/orders", words: "orders unpaid pack ship documents sales", names: ["Documents", "View documents", "All orders"] },
  { title: "Customer requests", href: "/admin/orders?tab=requests", words: "customer requests cancel return refund asked", names: ["Requests"] },
  { title: "On the way", href: "/admin/orders?tab=shipped", words: "shipped on the way in transit tracking" },
  { title: "Delivery problems", href: "/admin/orders?tab=problems", words: "delivery problems failed undelivered rto late" },
  { title: "Categories", href: "/admin/products/categories", words: "categories product groups sections", names: ["Product groups"] },
  { title: "Import from a sheet", href: "/admin/products/import", words: "import upload sheet csv excel bulk products", names: ["Import"] },
  { title: "New order", href: "/admin/orders/new", words: "new order create phone whatsapp counter manual draft" },
  { title: "Carts", href: "/admin/orders/carts", words: "carts abandoned active jar left recovery remind" },
  { title: "Products", href: "/admin/products", words: "products catalogue catalog items", names: ["Catalogue"] },
  { title: "Stock", href: "/admin/inventory/stock", words: "stock inventory count quantity add stock adjust levels" },
  { title: "Low stock", href: "/admin/inventory/stock?show=low", words: "low stock running out reorder restock" },
  { title: "Stock history", href: "/admin/inventory/history", words: "stock history movements changes log" },
  { title: "Suppliers", href: "/admin/inventory/suppliers", words: "suppliers vendors wholesalers" },
  { title: "Purchase bills", href: "/admin/inventory/purchases", words: "purchases bills suppliers buying opening stock in" },
  { title: "Counter sales (till)", href: "/admin/counter", words: "counter till pos walk-in sale cash register ring up" },
  { title: "Counter sales list", href: "/admin/orders?tab=counter", words: "counter sales receipts walk-in" },
  { title: "Invoices and credit notes", href: "/admin/finance/invoices", words: "invoices credit notes bills gst invoice" },
  { title: "GST returns and Tally", href: "/admin/finance/returns", words: "gst returns gstr tally export filing" },
  { title: "Messages", href: "/admin/support", words: "messages support contact inbox enquiries questions" },
  { title: "Banners", href: "/admin/storefront/banners", words: "banners banner slides hero homepage pictures storefront" },
  { title: "Pages and blog", href: "/admin/storefront/pages", words: "pages blog posts about policies terms privacy storefront" },
  { title: "FAQs", href: "/admin/storefront/pages?tab=faqs", words: "faq faqs questions answers help storefront" },
  { title: "Menus", href: "/admin/storefront/menus", words: "menus menu links navigation header footer storefront" },
  { title: "Storefront", href: "/admin/storefront", words: "storefront colours colors theme homepage sections design shop look" },
  { title: "Traffic", href: "/admin/analytics/traffic", words: "traffic visitors sources referrers devices pages" },
  { title: "Live view", href: "/admin/analytics/live", words: "live now visitors online real time" },
  { title: "Payment types", href: "/admin/payment-types", words: "payment types methods upi cash card till" },
  { title: "Tax rates", href: "/admin/tax-rates", words: "tax rates gst slabs" },
  { title: "Price lists", href: "/admin/price-lists", words: "price lists wholesale prices customer group" },
  { title: "Promotions", href: "/admin/promotions", words: "promotions discounts offers coupons sale" },
  { title: "Countries", href: "/admin/countries", words: "countries country states shipping regions" },
  { title: "Shipping and couriers", href: "/admin/settings?t=delivery", words: "shipping delivery charge free couriers settings", names: ["Shipping", "Delivery and couriers"] },
  { title: "Documentation", href: "/admin/help", words: "help documentation guide how to manual" },
  { title: "GST & HSN", href: "/admin/finance/gst", words: "gst hsn tax rate finance" },
  { title: "Admin design", href: "/admin/settings/design", words: "admin design theme look layout legacy aronium" },
  { title: "Add a product", href: "/admin/products/new", words: "new product add create" },
  { title: "Reviews", href: "/admin/products/reviews", words: "reviews ratings stars approve moderate feedback" },
  { title: "Collections", href: "/admin/products/collections", words: "collections gift ideas hand-picked lists featured staff picks" },
  { title: "Sign-ins", href: "/admin/customers/sign-ins", words: "sign-ins logins login history failed password security" },
  { title: "Team and roles", href: "/admin/settings/team", words: "admins team staff users access people roles security permissions", names: ["Users & security", "Users and security", "Users", "Staff", "Team"] },
  { title: "Activity log", href: "/admin/settings/activity", words: "activity log audit history changes who changed" },
  { title: "Customers", href: "/admin/customers", words: "customers people buyers" },
  { title: "Analytics", href: "/admin/analytics", words: "analytics stats sales profit visitors" },
  { title: "Reports", href: "/admin/analytics/reports", words: "reports reporting export csv download finance gst stock sales by product customer", names: ["Reporting"] },
  { title: "Settings", href: "/admin/settings", words: "settings store business gst rate tax state input credit bank company shop details address invoice", names: ["My company", "Shop settings", "Store"] },
];

type Data = { orders: Order[]; products: AdminProduct[]; customers: Customer[] };
let cache: { at: number; role: string; data: Promise<Data> } | null = null;

// fresh for a minute, so a new order shows without a reload. Only what the
// person's role may see is fetched: orders and customers for money roles,
// products for catalogue roles (0072, 0077).
function load(role: StaffRole | null): Promise<Data> {
  const key = role ?? "";
  if (!cache || cache.role !== key || Date.now() - cache.at > 60_000) {
    const money = can(role, "money");
    const data = Promise.all([money ? listOrders() : [], can(role, "catalog") ? listProducts() : [], money ? listCustomers() : []]).then(([orders, products, customers]) => ({ orders, products, customers }));
    data.catch(() => (cache = null));
    cache = { at: Date.now(), role: key, data };
  }
  return cache.data;
}

const fold = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

// the menus' own names, Legacy's tree and Aronium's entries and tabs
const MENU_NAMES: [string, string][] = [
  ...ALL_SECTIONS.flatMap((s) => [[s.label, s.href] as [string, string], ...(s.pages ?? []).map((p) => [p.label, p.href] as [string, string])]),
  ...[...ARONIUM_MENU, ...SHOP_MENU].flatMap((e) => [[e.label, e.href] as [string, string], ...(e.tabs ?? []).map((t) => [t.label, t.href] as [string, string])]),
];
const PAGES: PageHit[] = (() => {
  const out = BASE_PAGES.map((p) => ({ ...p, names: [...(p.names ?? [])] }));
  for (const [label, href] of MENU_NAMES) {
    const hit = out.find((p) => p.href === href);
    if (!hit) out.push({ title: label, href, words: "", names: [] });
    else if (![hit.title, ...hit.names].some((n) => fold(n) === fold(label))) hit.names.push(label);
  }
  return out;
})();
const digits = (s: string) => s.replace(/\D/g, "");

// every word typed must appear somewhere; a run of digits also matches a
// phone number written with spaces or a +91
function matches(words: string[], text: string, phone = "") {
  const t = fold(text);
  const p = digits(phone);
  return words.every((w) => t.includes(w) || (p && /^\d{3,}$/.test(w) && p.includes(w)));
}

function search(q: string, d: Data | null): Hit[] {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits: Hit[] = [];

  // pages, best first: a name typed in full, then a name that starts with
  // it, then one that holds it, then any of the page's words
  const typed = words.join(" ");
  const rank = (p: (typeof PAGES)[number]) => {
    const names = [p.title, ...(p.names ?? [])].map(fold);
    if (names.some((n) => n === typed)) return 0;
    if (names.some((n) => n.startsWith(typed))) return 1;
    if (names.some((n) => words.every((w) => n.includes(w)))) return 2;
    return 3;
  };
  const pages = PAGES.filter((p) => matches(words, `${p.title} ${(p.names ?? []).join(" ")} ${p.words}`))
    .map((p, i) => ({ p, i, r: rank(p) }))
    .sort((a, b) => a.r - b.r || a.i - b.i);
  for (const { p } of pages) hits.push({ key: `p${p.href}`, group: "Pages", href: p.href, title: p.title });
  if (!d) return hits;

  const orders = d.orders.filter((o) =>
    matches(words, `${o.order_number} ${o.contact_name} ${o.contact_email} ${o.address_city} ${o.address_state} ${o.address_pincode} ${o.status}`, o.contact_phone),
  );
  for (const o of orders.slice(0, 6))
    hits.push({ key: `o${o.id}`, group: "Orders", href: `/admin/orders/view?id=${o.id}`, title: `${o.order_number} · ${o.contact_name}`, meta: `${money(o.total)} · ${when(o.created_at)}`, order: o });

  const products = d.products.filter((p) =>
    matches(words, `${p.name} ${p.slug} ${p.brand} ${p.product_type} ${p.tags.join(" ")} ${p.category_name ?? ""} ${p.variants.map((v) => v.label).join(" ")}`),
  );
  for (const p of products.slice(0, 6)) {
    const options = sellOptions(p);
    const prices = options.map((v) => v.price).filter((x) => x > 0);
    const opts = options.length > 1 ? `${options.length} options` : "";
    hits.push({
      key: `r${p.id}`,
      group: "Products",
      href: `/admin/products/edit?id=${p.id}`,
      title: p.name,
      meta: [p.brand, p.category_name, prices.length ? money(Math.min(...prices)) : "No price", opts, p.is_visible ? "" : "Hidden"].filter(Boolean).join(" · "),
    });
  }

  const customers = d.customers.filter((c) => matches(words, `${c.full_name} ${c.email}`, c.phone));
  for (const c of customers.slice(0, 6))
    hits.push({
      key: `c${c.id}`,
      group: "Customers",
      href: `/admin/customers/view?id=${c.id}`,
      title: c.full_name || c.email || "No name",
      meta: [c.role === "admin" ? "Admin" : "", c.phone, `${c.orders} order${c.orders === 1 ? "" : "s"}`].filter(Boolean).join(" · "),
    });

  return hits;
}

export function AdminSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const list = useId();
  const { me } = useStaff();
  const role = me?.role ?? null;

  const hits = useMemo(() => search(q, data).filter((h) => h.group !== "Pages" || canOpen(role, h.href.split(/[?#]/)[0])), [q, data, role]);
  const cur = Math.min(at, Math.max(hits.length - 1, 0));

  function warm() {
    load(role)
      .then((d) => {
        setData(d);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }

  // Ctrl+K anywhere, or / when not already typing in a field
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest?.("input, textarea, select, [contenteditable]");
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, []);

  function go(h: Hit) {
    setOpen(false);
    setQ("");
    input.current?.blur();
    router.push(adminHref(h.href));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAt((cur + 1) % Math.max(hits.length, 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setAt((cur - 1 + hits.length) % Math.max(hits.length, 1));
    } else if (e.key === "Enter" && hits[cur]) {
      e.preventDefault();
      go(hits[cur]);
    } else if (e.key === "Escape") {
      if (q) setQ("");
      else input.current?.blur();
      setOpen(false);
    }
  }

  const show = open && q.trim() !== "";

  return (
    <div className="asr" ref={box}>
      <div className="asr-field">
        <svg viewBox="0 0 20 20" aria-hidden>
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4 4" />
        </svg>
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-expanded={show}
          aria-controls={list}
          aria-activedescendant={show && hits[cur] ? `${list}-${cur}` : undefined}
          aria-label="Search orders, products, customers and pages"
          placeholder="Search"
          value={q}
          autoComplete="off"
          spellCheck={false}
          onFocus={() => {
            warm();
            setOpen(true);
          }}
          onChange={(e) => {
            setQ(e.target.value);
            setAt(0);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
        <kbd aria-hidden>/</kbd>
      </div>

      {show && (
        <div className="asr-pop">
          <ul id={list} role="listbox" aria-label="Results">
            {hits.map((h, i) => {
              const head = i === 0 || hits[i - 1].group !== h.group;
              return (
                <li key={h.key} role="presentation">
                  {head && <div className="asr-group">{h.group}</div>}
                  <a
                    id={`${list}-${i}`}
                    role="option"
                    aria-selected={i === cur}
                    href={adminHref(h.href)}
                    className={i === cur ? "is-on" : ""}
                    onMouseMove={() => i !== cur && setAt(i)}
                    onClick={(e) => {
                      e.preventDefault();
                      go(h);
                    }}
                  >
                    <span className="asr-title">{h.title}</span>
                    {h.order && <StatusPill status={h.order.status} />}
                    {h.meta && <span className="asr-meta">{h.meta}</span>}
                  </a>
                </li>
              );
            })}
          </ul>
          {!data && !failed && <p className="asr-note">Searching…</p>}
          {failed && <p className="asr-note">Couldn&apos;t load orders and products. Pages only.</p>}
          {data && hits.length === 0 && <p className="asr-note">Nothing matches “{q.trim()}”.</p>}
        </div>
      )}
    </div>
  );
}
