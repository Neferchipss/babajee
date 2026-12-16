"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { askDiscard, Dialog, money } from "@/components/admin/ui";
import { STATES } from "@/lib/addresses";
import { customersCsv, download } from "@/lib/orders-csv";
import { AddedButError, addCustomerWithBusiness, customerAccount, customerFlags, deleteSegment, errText, listCustomers, listSegments, owedByCustomer, phoneHit, samePhone, saveSegment, updateCustomer, type Customer, type CustomerAccount, type Segment } from "@/lib/orders-db";
import { GroupBuilder, SEGMENTS } from "@/components/admin/customer/groups";
import { useAuth } from "@/lib/auth";
import { blankRule, describe, meetsAll, type Rule } from "@/lib/customer-groups";
import { listSuppliers, saveSupplier, type Supplier } from "@/lib/stock-in/db";
import { ArGrid, ArIcon, ArScreen, ArSwitch, ArToolbar, Tick, useArKeys, useArMenu, type ArCol, type ArMenuItem } from "./aronium-kit";
import { ArField, ArPanel } from "./aronium-help";
import { InfoBox, NotKept, PanelTabs, SecTitle, Stepper } from "./aronium-b-kit";
import "./aronium-screens-b.css";

// Customers & suppliers in the Aronium-style design, as Aronium's: one grid
// of everyone the shop sells to or buys from, one search box (name, phone,
// email, city or tag, like Legacy's), and a toolbar. A click on a customer
// opens their page; a supplier opens in the panel on a double-click. Add and Edit slide Aronium's "customer / supplier"
// panel in from the right with its four tabs (General, Discounts, Loyalty
// cards, Payment terms); what Babajee keeps is editable, the rest is shown
// greyed with why. Babajee's extras: the customer groups down the left (the
// ready-made ones and the shop's own, built from rules, like Products' group
// tree), a Tags column with tag search, and Orders and Spent.
type Row = { key: string; kind: "customer" | "supplier"; c?: Customer; s?: Supplier };
type Tab = "general" | "discounts" | "loyalty" | "terms";
const TABS = [
  ["general", "General"],
  ["discounts", "Discounts"],
  ["loyalty", "Loyalty cards"],
  ["terms", "Payment terms"],
] as const;

export default function AroniumCustomers() {
  const router = useRouter();
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [err, setErr] = useState("");
  // ?q= opens the list already searched (Reporting › Unpaid sales links here by phone)
  const sp = useSearchParams();
  const [q, setQ] = useState(() => sp.get("q") ?? "");
  const [sel, setSel] = useState<string | null>(null);
  // what each customer owes on account at the till
  const [owed, setOwed] = useState<Map<string, number>>(new Map());
  const [panel, setPanel] = useState<{ row: Row | null } | null>(null);
  const [removing, setRemoving] = useState<Supplier | null>(null);
  const { user } = useAuth();
  const [groups, setGroups] = useState<Segment[]>([]);
  const [seg, setSeg] = useState("all");
  const [building, setBuilding] = useState<{ id?: string; name: string; rules: Rule[] } | null>(null);
  const [dropping, setDropping] = useState<Segment | null>(null);
  const [groupDirty, setGroupDirty] = useState(false);
  // each customer's GSTIN and status, for the Tax number and Active columns
  const [flags, setFlags] = useState<Map<string, { gstin: string; status: string }>>(new Map());
  const tree = useArMenu();

  const load = () =>
    Promise.all([listCustomers(), listSuppliers().catch(() => [] as Supplier[]), listSegments().catch(() => [] as Segment[])]).then(
      ([c, s, g]) => {
        setCustomers(c);
        setSuppliers(s);
        setGroups(g);
        setErr("");
        customerFlags().then(setFlags, () => setFlags(new Map()));
        owedByCustomer().then(setOwed);
      },
      (e) => setErr(errText(e)),
    );
  useEffect(() => {
    void load();
  }, []);

  const rows: Row[] = useMemo(
    () => [...(customers ?? []).map((c) => ({ key: `c${c.id}`, kind: "customer" as const, c })), ...suppliers.map((s) => ({ key: `s${s.id}`, kind: "supplier" as const, s }))],
    [customers, suppliers],
  );
  // the group picked on the left: everyone, suppliers, a ready-made group or one of the shop's own
  const own = groups.find((g) => g.id === seg);
  const inGroup = (r: Row) => {
    if (seg === "all") return true;
    if (seg === "suppliers") return r.kind === "supplier";
    if (!r.c) return false;
    if (seg === "owes") return (owed.get(r.c.id) ?? 0) > 0;
    if (own) return meetsAll(r.c, own.rules);
    return (SEGMENTS.find((x) => x.id === seg) ?? SEGMENTS[0]).match(r.c);
  };
  const countOf = (m: (c: Customer) => boolean) => (customers ?? []).filter(m).length;
  // one box over everything, as in Legacy: name, email, city, state, tag, and phone by its digits
  const words = q.trim().toLowerCase();
  const hit = (r: Row) => {
    if (!words) return true;
    const text = r.c ? [r.c.full_name, r.c.email, r.c.city, r.c.state, ...r.c.tags] : [r.s!.name, r.s!.gstin ?? ""];
    if (text.some((x) => (x ?? "").toLowerCase().includes(words))) return true;
    const phone = (r.c ? r.c.phone : r.s!.phone) ?? "";
    return phoneHit(phone, words);
  };
  const shown = rows.filter((r) => inGroup(r) && hit(r));
  const picked = shown.find((r) => r.key === sel) ?? null;

  const nameOf = (r: Row) => (r.c ? r.c.full_name || r.c.email : r.s!.name);
  const cols: ArCol<Row>[] = [
    { k: "code", label: "Code", render: (r) => (r.c ? r.c.id.slice(0, 6).toUpperCase() : "") },
    { k: "name", label: "Name", render: (r) => nameOf(r) + (r.c?.is_test ? " (test)" : ""), sort: nameOf },
    { k: "tax", label: "Tax number", render: (r) => (r.c ? flags.get(r.c.id)?.gstin : r.s?.gstin) || "(none)", sort: (r) => (r.c ? flags.get(r.c.id)?.gstin : r.s?.gstin) ?? "" },
    { k: "addr", label: "Address", render: (r) => (r.c ? [r.c.city, r.c.state].filter(Boolean).join(", ") || "(none)" : "(none)") },
    { k: "country", label: "Country", render: () => "India" },
    { k: "phone", label: "Phone number", render: (r) => (r.c ? r.c.phone : r.s!.phone) || "(none)" },
    { k: "email", label: "Email", render: (r) => r.c?.email || "(none)" },
    { k: "active", label: "Active", center: true, render: (r) => (r.c ? flags.get(r.c.id)?.status === "blocked" ? "Blocked" : <Tick on={(flags.get(r.c.id)?.status ?? "active") === "active"} /> : <Tick on={r.s!.active} />) },
    { k: "customer", label: "Customer", center: true, render: (r) => <Tick on={r.kind === "customer" && r.c?.role !== "admin"} /> },
    { k: "supplier", label: "Supplier", center: true, render: (r) => <Tick on={r.kind === "supplier"} /> },
    { k: "tags", label: "Tags", render: (r) => (r.c?.tags.length ? <span className="arb-tags">{r.c.tags.map((t) => <i key={t}>{t}</i>)}</span> : "") },
    { k: "orders", label: "Orders", right: true, render: (r) => (r.c ? r.c.orders : ""), sort: (r) => r.c?.orders ?? -1 },
    { k: "spent", label: "Spent", right: true, render: (r) => (r.c ? money(r.c.spent) : ""), sort: (r) => r.c?.spent ?? -1 },
    ...(owed.size ? [{ k: "owes", label: "Owes", right: true, render: (r: Row) => (r.c && (owed.get(r.c.id) ?? 0) > 0 ? <b style={{ color: "#f0a43a" }}>{money(owed.get(r.c.id) ?? 0)}</b> : ""), sort: (r: Row) => (r.c ? (owed.get(r.c.id) ?? 0) : -1) }] : []),
  ];
  const owingCount = (customers ?? []).filter((c) => (owed.get(c.id) ?? 0) > 0).length;
  const shownCustomers = shown.flatMap((r) => (r.c ? [r.c] : []));

  const add = () => setPanel({ row: null });
  // a customer opens on their own page (everything is edited there); a supplier in the panel
  const page = (id: string) => router.push(`/admin/customers/view?id=${id}`);
  const edit = (r: Row | null) => (r?.c ? page(r.c.id) : r && setPanel({ row: r }));
  // one click on a customer's row opens their page (the row is selected first by the grid)
  const clicked = useRef<string | null>(null);
  const del = (r: Row | null) => r?.s && r.s.active && setRemoving(r.s);
  useArKeys({ add, refresh: () => void load(), edit: () => edit(picked), del: () => del(picked) });
  // Aronium: Add | Edit | Delete | Refresh, each its own group
  const menu = (r: Row | null): ArMenuItem[] => [
    { label: "Add", key: "Ctrl+N", onClick: add },
    "-",
    { label: "Edit", disabled: !r, onClick: () => edit(r) },
    "-",
    { label: "Delete", key: "Del", disabled: !r?.s?.active, onClick: () => del(r) },
    "-",
    { label: "Refresh", key: "F5", onClick: () => void load() },
  ];

  async function saveGroup(g: { id?: string; name: string; rules: Rule[] }) {
    try {
      const saved = await saveSegment(g, user?.id ?? null);
      setGroups((gs) => (g.id ? gs.map((x) => (x.id === saved.id ? saved : x)) : [...gs, saved]));
      setSeg(saved.id);
      setBuilding(null);
      toast(g.id ? `Group "${saved.name}" saved` : `Group "${saved.name}" created`);
    } catch (e) {
      toastError(e);
    }
  }
  async function removeGroup(g: Segment) {
    try {
      await deleteSegment(g.id);
      setGroups((gs) => gs.filter((x) => x.id !== g.id));
      setSeg("all");
      setBuilding(null);
      setDropping(null);
      toast(`Group "${g.name}" deleted`);
    } catch (e) {
      toastError(e);
    }
  }
  const newGroup = () => setBuilding({ name: "", rules: [blankRule()] });
  const editGroup = () => own && setBuilding({ id: own.id, name: own.name, rules: own.rules });
  // like Products' group tree: New group, Edit group | Delete group | Refresh
  const groupMenu = (): ArMenuItem[] => [
    { label: "New group", onClick: newGroup },
    { label: "Edit group", disabled: !own, onClick: editGroup },
    "-",
    { label: "Delete group", disabled: !own, onClick: () => own && setDropping(own) },
    "-",
    { label: "Refresh", key: "F5", onClick: () => void load() },
  ];
  const allTags = [...new Set((customers ?? []).flatMap((c) => c.tags))].sort();

  return (
    <ArScreen>
      <ArToolbar
        tools={[
          { icon: "refresh", label: "Refresh", onClick: () => void load() },
          { icon: "add", label: "Add", onClick: add },
          { icon: "edit", label: "Edit", disabled: !picked, reason: "Pick someone in the list first", onClick: () => edit(picked) },
          { icon: "del", label: "Delete", disabled: !picked?.s?.active, onClick: () => del(picked), title: "Suppliers only: set inactive" },
          { icon: "import", label: "Import", disabled: true, reason: "Customers join by signing up on the shop; there is no import yet" },
          {
            icon: "export",
            label: "Export",
            disabled: !shownCustomers.length,
            reason: "No customers shown to export",
            title: `Saves the ${shownCustomers.length} customer${shownCustomers.length === 1 ? "" : "s"} shown as a spreadsheet`,
            onClick: () => {
              download(`babajee-customers-${seg === "all" ? "everyone" : seg === "owes" ? "owe-money" : (own?.name ?? SEGMENTS.find((x) => x.id === seg)?.label ?? seg).toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`, customersCsv(shownCustomers));
              toast(`Exported ${shownCustomers.length} customer${shownCustomers.length === 1 ? "" : "s"}`);
            },
          },
          { icon: "help", label: "Sign-ins", href: "/admin/customers/sign-ins", title: "Who signed in, and when" },
          { icon: "folderAdd", label: "New group", onClick: newGroup, title: "A customer group made from rules" },
          { icon: "folderEdit", label: "Edit group", disabled: !own, reason: "Pick one of your own groups on the left first", onClick: editGroup },
          { icon: "del", label: "Delete group", disabled: !own, reason: "Pick one of your own groups on the left first", onClick: () => own && setDropping(own) },
        ]}
      />
      {err && <p className="adm-err">{err}</p>}
      <div className="ars-body">
      <nav className="arp-tree" aria-label="Customer groups" onContextMenu={(e) => tree.open(e, groupMenu())}>
        {tree.node}
        <button type="button" className={`arp-root ${seg === "all" ? "is-on" : ""}`} onClick={() => setSeg("all")}>
          <ArIcon name="folder" size={16} />
          Everyone
        </button>
        <ul>
          {SEGMENTS.filter((x) => x.id !== "all").map((x) => (
            <li key={x.id}>
              <button type="button" className={seg === x.id ? "is-on" : ""} onClick={() => setSeg(x.id)}>
                <ArIcon name="folder" size={16} />
                <span>{x.label}</span>
                <small>{countOf(x.match)}</small>
              </button>
            </li>
          ))}
          {owingCount > 0 && (
            <li>
              <button type="button" className={seg === "owes" ? "is-on" : ""} title="Customers who owe money on sales on account at the till" onClick={() => setSeg("owes")}>
                <ArIcon name="folder" size={16} />
                <span>Owe money</span>
                <small>{owingCount}</small>
              </button>
            </li>
          )}
          <li>
            <button type="button" className={seg === "suppliers" ? "is-on" : ""} onClick={() => setSeg("suppliers")}>
              <ArIcon name="folder" size={16} />
              <span>Suppliers</span>
              <small>{suppliers.length}</small>
            </button>
          </li>
        </ul>
        <p className="arb-treehead">Your groups</p>
        <ul>
          {groups.map((g) => (
            <li key={g.id}>
              <button type="button" className={seg === g.id ? "is-on" : ""} title={g.rules.map(describe).join(" · ")} onClick={() => setSeg(g.id)} onDoubleClick={() => setBuilding({ id: g.id, name: g.name, rules: g.rules })}>
                <ArIcon name="folder" size={16} />
                <span>{g.name}</span>
                <small>{countOf((c) => meetsAll(c, g.rules))}</small>
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="arb-treeadd" onClick={newGroup}>
              + New group
            </button>
          </li>
        </ul>
      </nav>
      <section className="arp-list">
      <div className="arp-search ars-cs-search">
        <input type="search" placeholder="Search by name, phone, email, city or tag" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search customers and suppliers" />
        <ArIcon name="search" size={20} />
        <span className="arp-count">
          Count: <b>{customers ? shown.length : "…"}</b>
        </span>
      </div>
      <div
        onClick={(e) => {
          const k = clicked.current;
          clicked.current = null;
          const t = e.target as HTMLElement;
          if (!k || !t.closest("tbody tr") || t.closest("a, button, input, select")) return;
          const r = shown.find((x) => x.key === k);
          if (r?.c) page(r.c.id);
        }}
      >
        <ArGrid
          cols={cols}
          rows={shown}
          keyOf={(r) => r.key}
          sel={sel}
          onSel={(k) => {
            clicked.current = k;
            setSel(k);
          }}
          onOpen={edit}
          menu={menu}
        />
      </div>
      </section>
      </div>

      {building && (
        <div className="arb-slide" role="dialog" aria-label={building.id ? "Edit group" : "New group"}>
          <header>
            <h2>{building.id ? `Edit group "${building.name}"` : "New group"}</h2>
            <button type="button" aria-label="Close" onClick={() => askDiscard(groupDirty) && (setBuilding(null), setGroupDirty(false))}>
              <ArIcon name="open" size={22} />
            </button>
          </header>
          <div className="arb-slide-body">
            <GroupBuilder
              start={building}
              rows={customers ?? []}
              tags={allTags}
              cities={[...new Set((customers ?? []).map((c) => c.city).filter(Boolean))].sort()}
              states={[...new Set((customers ?? []).map((c) => c.state).filter(Boolean))].sort()}
              onCancel={() => (setBuilding(null), setGroupDirty(false))}
              onDirty={setGroupDirty}
              onSave={saveGroup}
              onDelete={building.id ? () => removeGroup(groups.find((g) => g.id === building.id)!) : undefined}
            />
          </div>
        </div>
      )}
      <Dialog open={dropping !== null} onClose={() => setDropping(null)}>
        {dropping && (
          <form
            method="dialog"
            onSubmit={(e) => {
              e.preventDefault();
              void removeGroup(dropping);
            }}
          >
            <h2>Delete group &quot;{dropping.name}&quot;?</h2>
            <p className="adm-muted" style={{ margin: 0 }}>
              Only the group goes; its customers stay.
            </p>
            <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="adm-btn" onClick={() => setDropping(null)}>
                Cancel
              </button>
              <button className="adm-btn bad">Delete</button>
            </div>
          </form>
        )}
      </Dialog>

      {panel && (
        <PartyPanel
          key={panel.row?.key ?? "new"}
          row={panel.row}
          customers={customers ?? []}
          onOpenPage={page}
          onClose={() => setPanel(null)}
          onSaved={(msg, newId, warn) => {
            setPanel(null);
            toast(msg, warn ? { tone: "bad" } : undefined);
            // a new customer: straight to their page, as in Legacy
            if (newId) page(newId);
            else void load();
          }}
        />
      )}
      <Dialog open={removing !== null} onClose={() => setRemoving(null)}>
        {removing && (
          <form
            method="dialog"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await saveSupplier({ id: removing.id, active: false });
                toast(`${removing.name} set inactive`);
                setRemoving(null);
                void load();
              } catch (x) {
                toastError(x);
              }
            }}
          >
            <h2>Delete {removing.name}?</h2>
            <p className="adm-muted" style={{ margin: 0 }}>
              The supplier is set inactive and kept with its bills. Switch Active back on in Edit to bring it back.
            </p>
            <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="adm-btn" onClick={() => setRemoving(null)}>
                Cancel
              </button>
              <button className="adm-btn bad">Delete</button>
            </div>
          </form>
        )}
      </Dialog>
    </ArScreen>
  );
}

// Aronium's "New customer / supplier" panel; Edit opens the same with the
// row's details. A customer's account (name, GSTIN, active) is saved here;
// their addresses, phone and email are on the customer's own page.
function PartyPanel({ row, customers, onClose, onSaved, onOpenPage }: { row: Row | null; customers: Customer[]; onClose: () => void; onSaved: (msg: string, newId?: string, warn?: boolean) => void; onOpenPage: (id: string) => void }) {
  const isNew = !row;
  const [tab, setTab] = useState<Tab>("general");
  const [isCustomer, setIsCustomer] = useState(row ? row.kind === "customer" : true);
  const [acct, setAcct] = useState<CustomerAccount | null>(null);
  const c = row?.c;
  const s = row?.s;
  const [d, setD] = useState({
    name: c?.full_name ?? s?.name ?? "",
    gstin: s?.gstin ?? "",
    business: "",
    phone: c?.phone ?? s?.phone ?? "",
    email: c?.email ?? "",
    street: "",
    area: "",
    tags: "",
    city: c?.city ?? "",
    state: c?.state ?? "",
    pincode: "",
    notes: s?.notes ?? "",
    active: s ? s.active : true,
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // the form as it started, to tell typing apart
  const [start, setStart] = useState(() => JSON.stringify(d));
  // a customer's account details (first and last name, GSTIN, status)
  useEffect(() => {
    if (!c) return;
    customerAccount(c.id).then((a) => {
      setAcct(a);
      if (!a) return;
      // the form and its starting point take the same details, so loading isn't "typed"
      const fill = <T extends { name: string }>(x: T) => ({ ...x, name: [a.first_name, a.last_name].filter(Boolean).join(" ") || x.name, gstin: a.gstin || "", active: a.status === "active" });
      setD(fill);
      setStart((was) => JSON.stringify(fill(JSON.parse(was))));
    });
  }, [c]);
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD({ ...d, [k]: v });
  const editingCustomer = !!c;
  const lockKind = !isNew;
  // adding a customer whose phone number is already a customer's: open theirs instead
  const same = isNew && isCustomer ? samePhone(customers, d.phone) : null;
  const gstBad = isNew && isCustomer && d.gstin.trim() !== "" && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(d.gstin.trim().toUpperCase());

  async function save() {
    if (!d.name.trim()) return;
    setBusy(true);
    setErr("");
    try {
      if (isNew && isCustomer) {
        const id = await addCustomerWithBusiness(
          {
            name: d.name.trim(),
            phone: d.phone.trim(),
            email: d.email.trim(),
            // any part of the address is kept, street or not
            address: d.city.trim() || d.state || d.street.trim() || d.area.trim() || d.pincode.trim() ? { line1: d.street.trim(), line2: d.area.trim(), city: d.city.trim(), state: d.state, pincode: d.pincode.trim() } : null,
            tags: d.tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          },
          d.gstin.trim() || d.business.trim() ? { name: d.business.trim() || d.name.trim(), gstin: d.gstin } : null,
        );
        onSaved(`${d.name.trim()} added`, id);
      } else if (isNew || s) {
        await saveSupplier({ ...(s ? { id: s.id } : {}), name: d.name.trim(), phone: d.phone.trim(), gstin: d.gstin.trim().toUpperCase(), notes: d.notes, active: d.active });
        onSaved(`${d.name.trim()} saved`);
      } else if (c) {
        const [first, ...rest] = d.name.trim().split(/\s+/);
        await updateCustomer(c.id, { first_name: first ?? "", last_name: rest.join(" "), gstin: d.gstin.trim().toUpperCase(), ...(d.gstin.trim() ? { customer_type: "business" as const } : {}), status: d.active ? "active" : acct?.status === "blocked" ? "blocked" : "inactive" });
        onSaved(`${d.name.trim()} saved`);
      }
    } catch (x) {
      // added, but the business details failed: open their page with the warning
      if (x instanceof AddedButError) return onSaved(x.message, x.id, true);
      setErr(errText(x));
      setBusy(false);
    }
  }

  const title = isNew ? "New customer / supplier" : `Edit "${c?.full_name || c?.email || s?.name}"`;
  // typed but not saved: ×, Cancel and Escape ask first
  const dirty = !busy && JSON.stringify(d) !== start && (!c || acct !== null);
  const newCustomer = isNew && isCustomer;
  const pinBad = newCustomer && d.pincode !== "" && !/^[1-9][0-9]{5}$/.test(d.pincode);
  const why = busy
    ? "Saving"
    : !d.name.trim()
      ? "Type a name first"
      : newCustomer && !d.phone.trim() && !d.email.trim()
        ? "Type a phone number or an email"
        : pinBad
          ? "A pin code is 6 digits, like 411001"
          : same ? `${same.full_name || "Someone"} already has this phone number: open their page instead` : gstBad ? "Fix the GSTIN first (15 characters)" : undefined;
  return (
    <ArPanel open title={title} onClose={onClose} onSave={() => void save()} canSave={!why} saveReason={why} dirty={dirty}>
      <PanelTabs tabs={TABS} on={tab} onPick={setTab} />
      {c?.is_test && <InfoBox tone="bad">This is a test account used to try the shop. We strongly suggest you do not modify it.</InfoBox>}
      {tab === "general" && (
        <div className="arb-fields">
          <SecTitle>General info</SecTitle>
          <ArField label="Name">
            <input className={`adm-input ${d.name.trim() ? "" : "is-required"}`} autoFocus={isNew} value={d.name} onChange={(e) => set("name", e.target.value)} />
          </ArField>
          {c && (
            <ArField label="Code">
              <input className="adm-input is-short" value={c.id.slice(0, 6).toUpperCase()} readOnly disabled title="Made by the shop: it can't be changed" />
            </ArField>
          )}
          {isNew && isCustomer && (
            <ArField label="Business name">
              <input className="adm-input" value={d.business} placeholder="For a business customer" onChange={(e) => set("business", e.target.value)} />
            </ArField>
          )}
          <ArField label="Tax number (GSTIN)" invalid={gstBad}>
            <input className="adm-input is-mid" value={d.gstin} maxLength={15} placeholder={isCustomer ? "A business customer's GSTIN" : undefined} onChange={(e) => set("gstin", e.target.value.toUpperCase().replace(/\s/g, ""))} />
            {gstBad && <small>A GSTIN is 15 characters, like 27ABCDE1234F1Z5.</small>}
          </ArField>
          {newCustomer && (
            <>
              <ArField label="Street name">
                <input className="adm-input" value={d.street} placeholder="Optional: flat, building, street" onChange={(e) => set("street", e.target.value)} />
              </ArField>
              <ArField label="Area">
                <input className="adm-input" value={d.area} placeholder="Area or locality" onChange={(e) => set("area", e.target.value)} />
              </ArField>
              <ArField label="City">
                <input className="adm-input is-mid" value={d.city} placeholder="Pune" onChange={(e) => set("city", e.target.value)} />
              </ArField>
              <ArField label="State / Province">
                <select className="adm-input is-mid" value={d.state} onChange={(e) => set("state", e.target.value)}>
                  <option value="">—</option>
                  {STATES.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </select>
              </ArField>
              <ArField label="Postal code" invalid={pinBad}>
                <input className="adm-input is-short" value={d.pincode} inputMode="numeric" maxLength={6} placeholder="411001" onChange={(e) => set("pincode", e.target.value.replace(/\D/g, ""))} />
                {pinBad && <small>A pin code is 6 digits, like 411001.</small>}
              </ArField>
            </>
          )}
          <ArField label="Phone number">
            <input className="adm-input is-mid" type="tel" value={d.phone} onChange={(e) => set("phone", e.target.value)} disabled={editingCustomer} />
            {same && (
              <small>
                {same.full_name || "Someone"} already has this number.{" "}
                <button type="button" className="arb-link" onClick={() => onOpenPage(same.id)}>
                  Open {same.full_name || "their page"}
                </button>
              </small>
            )}
          </ArField>
          <ArField label="Email">
            <input className="adm-input is-mid" type="email" value={d.email} placeholder={newCustomer ? "Optional, if there's a phone number" : undefined} onChange={(e) => set("email", e.target.value)} disabled={editingCustomer || !isCustomer} />
          </ArField>
          {newCustomer && (
            <ArField label="Tags">
              <input className="adm-input" value={d.tags} placeholder="Optional: wholesale, regular" onChange={(e) => set("tags", e.target.value)} />
            </ArField>
          )}
          {!isCustomer && (
            <ArField label="Notes">
              <textarea className="adm-input" value={d.notes} onChange={(e) => set("notes", e.target.value)} />
            </ArField>
          )}
          <div className="arb-toggles">
            {!newCustomer && <ArSwitch on={d.active} onChange={(v) => set("active", v)} label="Active" />}
            <ArSwitch on={isCustomer} onChange={(v) => !lockKind && setIsCustomer(v)} label="Customer" />
            <ArSwitch on={!isCustomer} onChange={(v) => !lockKind && setIsCustomer(!v)} label="Supplier" />
          </div>
          {editingCustomer && (
            <p className="arf-note">
              Addresses, phone and email are kept on the customer&apos;s page.{" "}
              <button type="button" className="arb-link" onClick={() => onOpenPage(c!.id)}>
                Open the customer&apos;s page
              </button>
            </p>
          )}
        </div>
      )}
      {tab === "discounts" && (
        <div className="arb-fields">
          <SecTitle>Set customer discounts for products or product groups</SecTitle>
          <InfoBox>Babajee has no per-customer discounts. Offers on products are under Promotions.</InfoBox>
          <p>
            <Link href="/admin/promotions" className="arb-link">
              Open Promotions
            </Link>
          </p>
        </div>
      )}
      {tab === "loyalty" && (
        <div className="arb-fields">
          <SecTitle>Enter customer loyalty cards</SecTitle>
          <div className="arb-inline">
            <input className="adm-input is-mid" placeholder="Card number" disabled />
            <button type="button" className="ara-panel-btn" disabled>
              + Add card
            </button>
            <button type="button" className="ara-panel-btn" disabled>
              Delete
            </button>
          </div>
          <NotKept why="Babajee has no loyalty cards." />
        </div>
      )}
      {tab === "terms" && (
        <div className="arb-fields">
          <InfoBox>Use due date period to set number of days before transaction must be paid for each unpaid sale assigned to this customer.</InfoBox>
          <ArField label="Due date period">
            <Stepper value={0} disabled label="days" after="days" />
            <NotKept why="Unpaid orders follow the shop's hold time (My company › Void reasons)." />
          </ArField>
          <NotKept why="Tax exemption isn't kept; a GSTIN on the customer makes their invoices B2B." />
          <ArField label="Price list">
            <select className="adm-input is-mid" disabled>
              <option>(none)</option>
            </select>
          </ArField>
        </div>
      )}
      {err && <p className="adm-err">{err}</p>}
    </ArPanel>
  );
}
