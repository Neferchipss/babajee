"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { useLeaveGuard } from "@/components/admin/kit";
import { money } from "@/components/admin/ui";
import { STATES } from "@/lib/addresses";
import { bill, costOf, GST_BRACKETS, unitProfit } from "@/lib/gst";
import { getCouriers, getDeliveryRules, getSettings, saveCouriers, saveDeliveryRules, saveSettings, type StoreSettings } from "@/lib/orders-db";
import { can, useStaff } from "@/lib/staff";
import { downloadAllData } from "@/lib/export-all";
import AroniumCompany from "@/components/admin/shells/AroniumCompany";
import CounterSettings from "@/components/admin/counter/CounterSettings";
import { useAdminStyle } from "@/lib/admin-style";
import { useSearchParams } from "next/navigation";
import { plainError } from "@/lib/plain-error";

// Store rules the owner can change without a code change, one topic at a
// time (?t=): business details, payments and bank, delivery and couriers,
// GST, orders and returns, stock, the counter till, data. Each topic saves on its own (a dot
// marks a topic with unsaved changes). Owners and admins change them; the
// store account sees GST and Delivery, read only.
const TOPICS = [
  ["business", "Business details"],
  ["payments", "Payments and bank"],
  ["delivery", "Delivery and couriers"],
  ["gst", "GST"],
  ["orders", "Orders, returns and carts"],
  ["stock", "Low stock"],
  ["counter", "Counter (till)"],
  ["data", "Data export"],
] as const;
type Topic = (typeof TOPICS)[number][0];

const VIEW_ONLY: Topic[] = ["gst", "delivery"];
type Saved = Partial<Record<Topic, string>>;

function SettingsPageOriginal() {
  // owners and admins change settings (useStaff treats a database without
  // staff roles as an owner); until the role is known, nothing is editable
  const me = useStaff().me;
  const editable = !!me && can(me.role, "settings");
  const topics = TOPICS.filter(([id]) => editable || VIEW_ONLY.includes(id));
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  // which part of the form a problem is about, so it shows by that field too
  const [errAt, setErrAt] = useState("");
  const askedT = useSearchParams().get("t");
  const [asked, setTopicState] = useState<Topic>(() => {
    const t = askedT;
    return (TOPICS.find(([id]) => id === t)?.[0] ?? "business") as Topic;
  });
  const topic: Topic = topics.some(([id]) => id === asked) ? asked : topics[0][0];
  // the menu's Settings › Shipping while already here: switch topic in place
  useEffect(() => {
    const go = (e: Event) => {
      const t = (e as CustomEvent<{ t: string }>).detail.t;
      setTopicState((TOPICS.find(([id]) => id === t)?.[0] ?? "business") as Topic);
      setErr("");
      setErrAt("");
      setMsg("");
    };
    window.addEventListener("adm-nav", go);
    return () => window.removeEventListener("adm-nav", go);
  }, []);
  const setTopic = (t: Topic) => {
    setTopicState(t);
    // a message is about the topic it came from
    setErr("");
    setErrAt("");
    setMsg("");
    const u = new URLSearchParams(window.location.search);
    u.set("t", t);
    window.history.replaceState(null, "", `${window.location.pathname}?${u}`);
  };
  const [bank, setBank] = useState({ bank_account_name: "", bank_account_number: "", bank_ifsc: "", bank_upi_id: "" });
  const [ship, setShip] = useState("");
  const [free, setFree] = useState("");
  // the couriers (0079) and delivery-problem rules (0081), on the Delivery tab and saved with it;
  // null where this shop's database doesn't hold them yet
  const [couriers, setCouriers] = useState("");
  const [hasCouriers, setHasCouriers] = useState(false);
  const [reasons, setReasons] = useState("");
  const [late, setLate] = useState("7");
  const [hasRules, setHasRules] = useState(false);
  const [rate, setRate] = useState("18");
  const [inclusive, setInclusive] = useState(true);
  const [credit, setCredit] = useState(false);
  const [cess, setCess] = useState(false);
  const [home, setHome] = useState("");
  const [returnDays, setReturnDays] = useState("7");
  const [unpaidHours, setUnpaidHours] = useState("48");
  const [methods, setMethods] = useState("UPI, Bank transfer, Cash");
  const [lowAt, setLowAt] = useState("3");
  const [abandonHours, setAbandonHours] = useState("1");
  const [expireDays, setExpireDays] = useState("30");
  // the shop's own details, for invoices
  const [store, setStore] = useState({ store_name: "Babajee", legal_name: "", gstin: "", store_address: "", store_phone: "", store_email: "", invoice_prefix: "BJ", invoice_note: "" });
  const [loaded, setLoaded] = useState(false);
  // each topic's fields as they are on screen, and as last saved
  const raw: Record<Topic, unknown> = {
    business: store,
    payments: { methods, unpaidHours, bank },
    delivery: { ship, free, couriers, reasons, late },
    gst: { rate, inclusive, credit, cess, home },
    orders: { returnDays, abandonHours, expireDays },
    stock: { lowAt },
    // the till saves its own settings (CounterSettings)
    counter: null,
    data: null,
  };
  const [saved, setSaved] = useState<Saved>({});
  const dirtyOf = (t: Topic) => loaded && t !== "data" && t !== "counter" && saved[t] !== undefined && JSON.stringify(raw[t]) !== saved[t];
  const snapshot = () => setSaved(Object.fromEntries(TOPICS.map(([id]) => [id, JSON.stringify(raw[id])])) as Saved);
  // put a topic back as it was last saved
  function discard(t: Topic) {
    const v = JSON.parse(saved[t] ?? "null");
    if (!v) return;
    if (t === "business") setStore(v);
    if (t === "payments") {
      setMethods(v.methods);
      setUnpaidHours(v.unpaidHours);
      setBank(v.bank);
    }
    if (t === "delivery") {
      setShip(v.ship);
      setFree(v.free);
      setCouriers(v.couriers);
      setReasons(v.reasons);
      setLate(v.late);
    }
    if (t === "gst") {
      setRate(v.rate);
      setInclusive(v.inclusive);
      setCredit(v.credit);
      setCess(v.cess);
      setHome(v.home);
    }
    if (t === "orders") {
      setReturnDays(v.returnDays);
      setAbandonHours(v.abandonHours);
      setExpireDays(v.expireDays);
    }
    if (t === "stock") setLowAt(v.lowAt);
    setErr("");
    setErrAt("");
  }

  useEffect(() => {
    Promise.all([getSettings(), getCouriers().catch(() => null), getDeliveryRules().catch(() => null)])
      .then(([s, c, r]) => {
        setCouriers((c ?? []).join(", "));
        setHasCouriers(c !== null);
        if (r) {
          setReasons(r.fail_reasons.join(", "));
          setLate(String(r.late_days));
        }
        setHasRules(!!r);
        setShip(String(s.shipping));
        setFree(s.free_shipping_over == null ? "" : String(s.free_shipping_over));
        setRate(String(s.gst_rate));
        setInclusive(s.gst_inclusive);
        setCredit(s.gst_input_credit);
        setCess(s.cess_enabled);
        setHome(s.store_state);
        setReturnDays(String(s.return_days));
        setUnpaidHours(String(s.unpaid_hours));
        setMethods(s.payment_methods.join(", "));
        setLowAt(String(s.low_stock_at));
        setAbandonHours(String(s.cart_abandon_hours));
        setExpireDays(String(s.cart_expire_days));
        setStore({
          store_name: s.store_name,
          legal_name: s.legal_name,
          gstin: s.gstin,
          store_address: s.store_address,
          store_phone: s.store_phone,
          store_email: s.store_email,
          invoice_prefix: s.invoice_prefix,
          invoice_note: s.invoice_note,
        });
        setBank({ bank_account_name: s.bank_account_name, bank_account_number: s.bank_account_number, bank_ifsc: s.bank_ifsc, bank_upi_id: s.bank_upi_id });
        setLoaded(true);
      })
      .catch((e) => setErr(plainError(e, "Couldn't load the settings. Check the internet connection and try again.")));
  }, []);
  // what came from the database is the saved state of every topic
  const [snapped, setSnapped] = useState(false);
  if (loaded && !snapped) {
    setSnapped(true);
    snapshot();
  }

  // this topic's fields, checked, as the database takes them
  // problem: what's wrong, at: the field it's about. A payments problem in one
  // field (a mistyped IFSC) doesn't hold back the others: they save, and that
  // field stays unsaved with its message.
  function patchOf(t: Topic): { patch?: Partial<StoreSettings>; problem?: string; at?: string; partial?: boolean } {
    if (t === "business") {
      const gstin = store.gstin.trim().toUpperCase();
      if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return { problem: "That GSTIN doesn't look right: it's 15 characters, like 27ABCDE1234F1Z5.", at: "gstin" };
      const prefix = store.invoice_prefix.trim().toUpperCase();
      if (!/^[A-Z0-9]{1,5}$/.test(prefix)) return { problem: "The invoice prefix is 1 to 5 letters or numbers, like BJ.", at: "prefix" };
      return { patch: { ...store, store_name: store.store_name.trim() || "Babajee", gstin, invoice_prefix: prefix } };
    }
    if (t === "payments") {
      const patch: Partial<StoreSettings> = { bank_account_name: bank.bank_account_name.trim(), bank_account_number: bank.bank_account_number.replace(/\s/g, "") };
      const problems: [string, string][] = [];
      const hold = Math.round(Number(unpaidHours) || 0);
      if (hold < 0 || hold > 720) problems.push(["hold", "Unpaid orders can be held for 0 to 720 hours (30 days)."]);
      else patch.unpaid_hours = hold;
      const payMethods = [...new Set(methods.split(",").map((m) => m.trim()).filter(Boolean))];
      if (!payMethods.length || payMethods.some((m) => m.length > 40) || payMethods.length > 8) problems.push(["methods", "List 1 to 8 payment methods, separated by commas, each up to 40 characters."]);
      else patch.payment_methods = payMethods;
      const ifsc = bank.bank_ifsc.trim().toUpperCase();
      if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) problems.push(["ifsc", "That IFSC doesn't look right: 11 characters, like HDFC0001234."]);
      else patch.bank_ifsc = ifsc;
      const upi = bank.bank_upi_id.trim();
      if (upi && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upi)) problems.push(["upi", "That UPI ID doesn't look right: like babajee@okhdfcbank."]);
      else patch.bank_upi_id = upi;
      if (!problems.length) return { patch };
      return { patch, problem: problems.map((x) => x[1]).join(" "), at: problems[0][0], partial: true };
    }
    if (t === "delivery") {
      const list = couriers.split(",").map((x) => x.trim()).filter(Boolean);
      if (hasCouriers && (list.length > 20 || list.some((x) => x.length > 40))) return { problem: "Up to 20 couriers, each up to 40 characters.", at: "couriers" };
      const why = reasons.split(",").map((x) => x.trim()).filter(Boolean);
      if (hasRules && (!why.length || why.length > 12 || why.some((x) => x.length > 60))) return { problem: "List 1 to 12 reasons a delivery can fail, each up to 60 characters.", at: "reasons" };
      const days = Math.round(Number(late) || 0);
      if (hasRules && (days < 1 || days > 60)) return { problem: "Late is 1 to 60 days after shipping.", at: "late" };
      return { patch: { shipping: Number(ship) || 0, free_shipping_over: free.trim() === "" ? null : Number(free) } };
    }
    if (t === "gst") {
      const r = Number(rate);
      if (!(r >= 0 && r <= 40)) return { problem: "GST rate must be between 0 and 40%." };
      return { patch: { gst_rate: r, gst_inclusive: inclusive, gst_input_credit: credit, cess_enabled: cess, store_state: home } };
    }
    if (t === "orders") {
      const days = Math.round(Number(returnDays) || 0);
      if (days < 0 || days > 90) return { problem: "Returns can be open for 0 to 90 days." };
      const abandon = Math.round(Number(abandonHours) || 0);
      const expire = Math.round(Number(expireDays) || 0);
      if (abandon < 1 || abandon > 720 || expire < 0 || expire > 365) return { problem: "A cart is abandoned after 1 to 720 hours, and cleared after 0 (never) to 365 days." };
      return { patch: { return_days: days, cart_abandon_hours: abandon, cart_expire_days: expire } };
    }
    if (t === "stock") return { patch: { low_stock_at: Math.min(10000, Math.round(Number(lowAt) || 0)) } };
    return {};
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setErrAt("");
    setMsg("");
    const { patch, problem, at, partial } = patchOf(topic);
    if (problem && !partial) {
      setErrAt(at ?? "");
      return setErr(problem);
    }
    if (!patch) return;
    try {
      if (topic === "delivery") {
        // the three parts save together; a part that fails is named, in shop words
        const parts: [string, () => Promise<unknown>][] = [["the delivery charge", () => saveSettings(patch)]];
        if (hasCouriers) parts.push(["the courier list", () => saveCouriers([...new Set(couriers.split(",").map((x) => x.trim()).filter(Boolean))])]);
        if (hasRules) parts.push(["the failed-delivery reasons and late days", () => saveDeliveryRules({ fail_reasons: [...new Set(reasons.split(",").map((x) => x.trim()).filter(Boolean))], late_days: Math.round(Number(late) || 0) })]);
        const done = await Promise.allSettled(parts.map(([, run]) => run()));
        const failed = parts.filter((_, k) => done[k].status === "rejected").map(([name]) => name);
        if (failed.length) {
          const first = done.find((d) => d.status === "rejected") as PromiseRejectedResult;
          const said = `${failed.length === parts.length ? "Nothing was saved" : `Saved, except ${failed.join(" and ")}`}: ${plainError(first.reason)}`;
          setErr(said);
          toastError(said);
          return;
        }
      } else await saveSettings(patch);
      const label = TOPICS.find(([id]) => id === topic)![1];
      if (partial) {
        // what saved is now the saved state; the field with the problem keeps its old saved value, so it still shows as unsaved
        const before = JSON.parse(saved.payments ?? "null");
        const now = raw.payments as { methods: string; unpaidHours: string; bank: typeof bank };
        const keep = {
          methods: patch.payment_methods ? now.methods : before?.methods,
          unpaidHours: patch.unpaid_hours !== undefined ? now.unpaidHours : before?.unpaidHours,
          bank: { ...now.bank, bank_ifsc: patch.bank_ifsc !== undefined ? now.bank.bank_ifsc : before?.bank.bank_ifsc, bank_upi_id: patch.bank_upi_id !== undefined ? now.bank.bank_upi_id : before?.bank.bank_upi_id },
        };
        setSaved((v) => ({ ...v, payments: JSON.stringify(keep) }));
        setErrAt(at ?? "");
        setErr(`The rest is saved. ${problem}`);
        return;
      }
      setSaved((v) => ({ ...v, [topic]: JSON.stringify(raw[topic]) }));
      setMsg(`${label} saved. New orders use them from now on.`);
      toast(`${label} saved`);
    } catch (x) {
      setErr(plainError(x));
      toastError(x);
    }
  }
  // leaving with unsaved typing on any topic asks first
  useLeaveGuard(editable && loaded && TOPICS.some(([id]) => dirtyOf(id)));
  // a problem shows by its field as well as by the Save button
  const fieldErr = (at: string) => (err && errAt === at ? <span className="adm-err adm-small" role="alert" style={{ margin: 0 }}>{err.replace(/^The rest is saved\. /, "")}</span> : null);

  // a worked example with the rule as it stands on screen
  const g = { rate: Number(rate) || 0, inclusive, credit };
  const ex = bill([{ gross: 1000, rate: g.rate }], 0, inclusive);
  const exCost = costOf(500, g.rate);
  const u = unitProfit(1000, exCost, g);

  return (
    <div>
      <h1 className="sr-only">Settings</h1>
      {err && !editable && <p className="adm-err">{err}</p>}

      <header className="adm-pagehead">
        <h1>Store settings</h1>
        <p>{editable ? "Pick a topic, change what you need, then Save at the bottom of the screen. Each topic saves on its own." : "GST and delivery, as set by the owner. Read only: owners and admins change them."}</p>
      </header>
      <div className="adm-chips" role="tablist" aria-label="Settings topics" style={{ marginBottom: 16 }}>
        {topics.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={topic === id} className={`adm-chip ${topic === id ? "is-on" : ""}`} onClick={() => setTopic(id)}>
            {label}
            {dirtyOf(id) && <span className="set-dirty" aria-label="unsaved changes" />}
          </button>
        ))}
      </div>
      {/* who can use the admin, and everything they changed (phones: the sidebar has them) */}
      <div className="adm-chips adm-only-narrow" style={{ marginBottom: 16 }}>
        <Link href="/admin/settings/team" className="adm-chip">
          Team and roles →
        </Link>
        <Link href="/admin/settings/activity" className="adm-chip">
          Activity log →
        </Link>
      </div>

      <form className="adm-stack" style={{ maxWidth: 560 }} onSubmit={save} hidden={topic === "data"}>
        <fieldset className="set-fields" disabled={!editable}>
        {topic === "business" && (
        <section className="adm-card" style={{ display: "grid", gap: 16 }}>
            <h2 id="set-store" style={{ margin: 0, scrollMarginTop: 140 }}>Business details (for invoices)</h2>
            <p className="adm-muted adm-small" style={{ margin: "-8px 0 0" }}>
              Printed on every invoice.
            </p>
            <label className="adm-label">
              Shop name
              <input className="adm-input" value={store.store_name} disabled={!loaded} onChange={(e) => setStore({ ...store, store_name: e.target.value })} />
            </label>
            <label className="adm-label">
              Legal name, as registered for GST
              <input className="adm-input" value={store.legal_name} disabled={!loaded} placeholder="The business's registered name" onChange={(e) => setStore({ ...store, legal_name: e.target.value })} />
            </label>
            <label className="adm-label">
              GSTIN
              <input
                className="adm-input"
                value={store.gstin}
                disabled={!loaded}
                placeholder="27ABCDE1234F1Z5"
                maxLength={15}
                spellCheck={false}
                onChange={(e) => setStore({ ...store, gstin: e.target.value.toUpperCase().replace(/\s/g, "") })}
              />
              {fieldErr("gstin")}
              <span className="adm-muted adm-small">Leave empty until the shop is registered: invoices then say &ldquo;Invoice&rdquo; instead of &ldquo;Tax invoice&rdquo;, with no GSTIN. Supplier bills still split their GST by state, taking the shop&apos;s state below (Maharashtra, 27) until a GSTIN is entered.</span>
            </label>
            <label className="adm-label">
              Address
              <textarea className="adm-input" rows={3} value={store.store_address} disabled={!loaded} placeholder={"Shop no., building, street\nArea, city, pincode"} onChange={(e) => setStore({ ...store, store_address: e.target.value })} />
            </label>
            <div className="set-two">
              <label className="adm-label">
                Phone
                <input className="adm-input" type="tel" value={store.store_phone} disabled={!loaded} onChange={(e) => setStore({ ...store, store_phone: e.target.value })} />
              </label>
              <label className="adm-label">
                Email
                <input className="adm-input" type="email" value={store.store_email} disabled={!loaded} onChange={(e) => setStore({ ...store, store_email: e.target.value })} />
              </label>
            </div>
            <div className="set-two">
              <label className="adm-label">
                Invoice number prefix
                <input className="adm-input" value={store.invoice_prefix} disabled={!loaded} maxLength={5} onChange={(e) => setStore({ ...store, invoice_prefix: e.target.value.toUpperCase() })} />
                <span className="adm-muted adm-small">Numbers run {store.invoice_prefix || "BJ"}/26-27/0001, 0002… and start again each April.</span>
                {fieldErr("prefix")}
              </label>
              <label className="adm-label" style={{ gridColumn: "1 / -1" }}>
                Terms and conditions
                <textarea className="adm-input" rows={3} value={store.invoice_note} disabled={!loaded} placeholder="Your terms, one per line" onChange={(e) => setStore({ ...store, invoice_note: e.target.value })} />
                <span className="adm-muted adm-small">Printed on every invoice, beside the bank details from Payments and bank.</span>
              </label>
            </div>
          </section>
        )}

        {topic === "delivery" && (
        <section className="adm-card" style={{ display: "grid", gap: 16 }}>
            <h2 id="set-delivery" style={{ margin: 0, scrollMarginTop: 140 }}>Shipping charges</h2>
            <label className="adm-label">
              Shipping charges per order (₹)
              <input className="adm-input" inputMode="decimal" value={ship} disabled={!loaded} onChange={(e) => setShip(e.target.value.replace(/[^\d.]/g, ""))} />
            </label>
            <label className="adm-label">
              Free delivery on orders of (₹)
              <input className="adm-input" inputMode="decimal" value={free} disabled={!loaded} placeholder="Leave empty for never" onChange={(e) => setFree(e.target.value.replace(/[^\d.]/g, ""))} />
            </label>
          </section>
        )}
        {topic === "delivery" && (
          <section className="adm-card" style={{ display: "grid", gap: 16 }}>
            <h2 style={{ margin: 0 }}>Couriers</h2>
            {!hasCouriers && loaded ? (
              <p className="adm-muted adm-small" style={{ margin: 0 }}>
                The courier list can&apos;t be kept on this shop yet. Until it can, the ship form remembers the couriers typed in it.
              </p>
            ) : (
              <label className="adm-label">
                The couriers you use, separated by commas
                <input className="adm-input" value={couriers} disabled={!loaded} onChange={(e) => setCouriers(e.target.value)} placeholder="Delhivery, DTDC, Blue Dart, India Post" />
                <span className="adm-muted adm-small">Offered when an order is marked shipped. Any other name can still be typed there.</span>
                {fieldErr("couriers")}
              </label>
            )}
          </section>
        )}
        {topic === "delivery" && (
          <section className="adm-card" style={{ display: "grid", gap: 16 }}>
            <h2 style={{ margin: 0 }}>Delivery problems</h2>
            {!hasRules && loaded ? (
              <p className="adm-muted adm-small" style={{ margin: 0 }}>
                These can&apos;t be changed on this shop yet. Until they can, the standard reasons and 7 days are used.
              </p>
            ) : (
              <>
                <label className="adm-label">
                  Reasons a delivery can fail, separated by commas
                  <input className="adm-input" value={reasons} disabled={!loaded} onChange={(e) => setReasons(e.target.value)} />
                  <span className="adm-muted adm-small">The choices when you record a failed delivery on an order. Orders already marked keep the reason they were given.</span>
                  {fieldErr("reasons")}
                </label>
                <label className="adm-label">
                  Days after shipping before an order counts as late
                  <input className="adm-input" inputMode="numeric" value={late} disabled={!loaded} onChange={(e) => setLate(e.target.value.replace(/\D/g, ""))} />
                  <span className="adm-muted adm-small">Late orders are listed in Analytics › Reports › Late deliveries, to chase with the courier.</span>
                  {fieldErr("late")}
                </label>
              </>
            )}
          </section>
        )}

        {topic === "gst" && (
        <section className="adm-card" style={{ display: "grid", gap: 16 }}>
            <h2 id="set-gst" style={{ margin: 0, scrollMarginTop: 140 }}>GST</h2>
            <label className="adm-label">
              Default GST bracket
              <select className="adm-input" value={rate} disabled={!loaded} onChange={(e) => setRate(e.target.value)}>
                {!(GST_BRACKETS as readonly number[]).includes(Number(rate)) && <option value={rate}>{rate}%</option>}
                {GST_BRACKETS.map((b) => (
                  <option key={b} value={String(b)}>
                    {b}%
                  </option>
                ))}
              </select>
              <span className="adm-muted adm-small">For products that don&apos;t have their own bracket. Set each product&apos;s bracket on the product page (Tax card), or for a whole type in Finance › GST &amp; HSN.</span>
            </label>
  
            <label className="adm-label">
              State the shop is registered in
              <select className="adm-input" value={home} disabled={!loaded} onChange={(e) => setHome(e.target.value)}>
                <option value="">Not set</option>
                {STATES.map((st) => (
                  <option key={st}>{st}</option>
                ))}
              </select>
              <span className="adm-muted adm-small">Sales inside this state split into CGST and SGST in the GST report. Sales to other states are IGST.</span>
            </label>
  
            <div className="adm-label">
              Shelf prices
              <div className="adm-seg" role="group" aria-label="Shelf prices">
                <button type="button" className={inclusive ? "is-on" : ""} aria-pressed={inclusive} disabled={!loaded} onClick={() => setInclusive(true)}>
                  Include GST
                </button>
                <button type="button" className={!inclusive ? "is-on" : ""} aria-pressed={!inclusive} disabled={!loaded} onClick={() => setInclusive(false)}>
                  GST added at checkout
                </button>
              </div>
              <span className="adm-muted adm-small">
                A {money(1000)} cart: {inclusive ? `the customer pays ${money(ex.total)}, of which ${money(ex.tax)} is GST.` : `GST of ${money(ex.tax)} is added, so the customer pays ${money(ex.total)}.`}
              </span>
            </div>
  
            <div className="adm-label">
              Input tax credit (ITC)
              <button type="button" className={`adm-switch ${credit ? "is-on" : ""}`} aria-pressed={credit} disabled={!loaded} onClick={() => setCredit(!credit)}>
                <i aria-hidden />
                {credit ? "Claim input tax credit" : "Not claiming input tax credit"}
              </button>
              <span className="adm-muted adm-small">
                {credit
                  ? "GST paid on purchases is set off against GST collected on sales, so Net GST payable is lower."
                  : "All GST collected on sales is payable. Turn this on if the shop is GST-registered and claims ITC."}{" "}
                Example at {g.rate}%: purchase price {money(500)} + GST = cost price {money(exCost)}, selling price {money(u.sale)} incl. GST: gross profit {money(u.profit)}, net profit
                after GST {money(u.kept)}.
              </span>
            </div>
  
            <div className="adm-label">
              Cess
              <button type="button" className={`adm-switch ${cess ? "is-on" : ""}`} aria-pressed={cess} disabled={!loaded} onClick={() => setCess(!cess)}>
                <i aria-hidden />
                {cess ? "Charging cess" : "No cess"}
              </button>
              <span className="adm-muted adm-small">
                {cess
                  ? "Products with a cess rate (set on each product page, Tax card) carry it on top of GST: on the bill, the invoice and the GST returns. Orders already placed keep what they were charged."
                  : "Off: no cess is charged anywhere, whatever is set on a product. Turn it on only if your products attract a compensation cess (ask your CA)."}
              </span>
            </div>
          </section>
        )}

        {topic === "orders" && (
        <section className="adm-card" style={{ display: "grid", gap: 16 }}>
            <h2 id="set-carts" style={{ margin: 0, scrollMarginTop: 140 }}>Carts</h2>
            <label className="adm-label">
              Hours before a cart counts as abandoned
              <input className="adm-input" inputMode="numeric" value={abandonHours} disabled={!loaded} onChange={(e) => setAbandonHours(e.target.value.replace(/\D/g, ""))} />
              <span className="adm-muted adm-small">
                A signed-in customer&apos;s cart left this long with no order shows under Orders → Carts → Abandoned, ready for a WhatsApp reminder you send yourself. Nothing is sent automatically.
              </span>
            </label>
            <label className="adm-label">
              Days before an untouched cart is cleared
              <input className="adm-input" inputMode="numeric" value={expireDays} disabled={!loaded} onChange={(e) => setExpireDays(e.target.value.replace(/\D/g, ""))} />
              <span className="adm-muted adm-small">
                {Number(expireDays) > 0
                  ? `Every night, carts nobody has changed for ${Number(expireDays)} day${Number(expireDays) === 1 ? "" : "s"} are emptied. Stock is never held by a cart, so this only tidies the list.`
                  : "0 means carts are never cleared."}
              </span>
            </label>
          </section>
        )}

        {topic === "payments" && (
          <>
        <section className="adm-card" style={{ display: "grid", gap: 16 }}>
              <h2 id="set-pay" style={{ margin: 0, scrollMarginTop: 140 }}>Payment</h2>
              <label className="adm-label">
                Ways customers can pay
                <input className="adm-input" value={methods} disabled={!loaded} maxLength={300} onChange={(e) => setMethods(e.target.value)} />
                <span className="adm-muted adm-small">
                  Separated by commas. These are the choices in &ldquo;Mark paid&rdquo; (with Other always there), and how payments are grouped in reports. The till&apos;s payment buttons are set on <Link href="/admin/payment-types">Payment types</Link>.
                </span>
                {fieldErr("methods")}
              </label>
              <label className="adm-label">
                Hours an unpaid order is held for payment
                <input className="adm-input" inputMode="numeric" value={unpaidHours} disabled={!loaded} onChange={(e) => setUnpaidHours(e.target.value.replace(/\D/g, ""))} />
                <span className="adm-muted adm-small">
                  {Number(unpaidHours) > 0
                    ? `An order not marked paid within ${Number(unpaidHours)} hour${Number(unpaidHours) === 1 ? "" : "s"} cancels itself: its items go back into stock and the customer gets the cancelled email. The order emails tell customers this deadline.`
                    : "0 means unpaid orders are never cancelled automatically: they hold their stock until you mark them paid or cancel them."}
                </span>
                {fieldErr("hold")}
              </label>
            </section>
        <section className="adm-card" style={{ display: "grid", gap: 16 }}>
              <h2 style={{ margin: 0 }}>Bank and UPI</h2>
              <p className="adm-muted adm-small" style={{ margin: "-8px 0 0" }}>
                For customers who pay by bank transfer or UPI. Kept with the shop&apos;s settings; check them twice, a wrong digit sends money elsewhere.
              </p>
              <label className="adm-label">
                Account name
                <input className="adm-input" value={bank.bank_account_name} disabled={!loaded} autoComplete="off" onChange={(e) => setBank({ ...bank, bank_account_name: e.target.value })} />
              </label>
              <div className="set-two">
                <label className="adm-label">
                  Account number
                  <input className="adm-input" inputMode="numeric" value={bank.bank_account_number} disabled={!loaded} autoComplete="off" maxLength={20} onChange={(e) => setBank({ ...bank, bank_account_number: e.target.value.replace(/[^\d]/g, "") })} />
                </label>
                <label className="adm-label">
                  IFSC
                  <input className="adm-input" value={bank.bank_ifsc} disabled={!loaded} autoComplete="off" maxLength={11} spellCheck={false} onChange={(e) => setBank({ ...bank, bank_ifsc: e.target.value.toUpperCase().replace(/\s/g, "") })} />
                  {fieldErr("ifsc")}
                </label>
              </div>
              <label className="adm-label">
                UPI ID
                <input className="adm-input" value={bank.bank_upi_id} disabled={!loaded} autoComplete="off" spellCheck={false} placeholder="babajee@okhdfcbank" onChange={(e) => setBank({ ...bank, bank_upi_id: e.target.value.replace(/\s/g, "") })} />
                {fieldErr("upi")}
              </label>
            </section>
          </>
        )}
        {topic === "orders" && (
        <section className="adm-card" style={{ display: "grid", gap: 16 }}>
            <h2 id="set-returns" style={{ margin: 0, scrollMarginTop: 140 }}>Returns</h2>
            <label className="adm-label">
              Days after delivery a customer can ask for a return
              <input className="adm-input" inputMode="numeric" value={returnDays} disabled={!loaded} onChange={(e) => setReturnDays(e.target.value.replace(/\D/g, ""))} />
              <span className="adm-muted adm-small">
                {Number(returnDays) > 0
                  ? `Customers see "Ask for a return" on a delivered order for ${Number(returnDays)} day${Number(returnDays) === 1 ? "" : "s"}. You accept or decline each request.`
                  : "0 means no returns: the button doesn't show."}{" "}
                Unpaid orders can always be cancelled by the customer; a paid one sends you a cancellation request.
              </span>
            </label>
          </section>
        )}

        {topic === "stock" && (
        <section className="adm-card" style={{ display: "grid", gap: 16 }}>
            <h2 id="set-stock" style={{ margin: 0, scrollMarginTop: 140 }}>Low stock</h2>
            <label className="adm-label">
              An option is low at this many or fewer left
              <input className="adm-input" inputMode="numeric" value={lowAt} disabled={!loaded} onChange={(e) => setLowAt(e.target.value.replace(/\D/g, ""))} />
              <span className="adm-muted adm-small">
                For products that count stock. The admin shows an alert, and a notification while it&apos;s open, when an option reaches it. A product can set its own number on its page, like 10 for papers that sell fast.
              </span>
            </label>
            <NotifyToggle />
          </section>
        )}

        </fieldset>
        {/* always in reach at the bottom of the screen, for this topic */}
        {editable && (dirtyOf(topic) || msg || err) && (
          <div className="adm-actions set-save">
            {err && (
              <p className="adm-err adm-small" role="alert" style={{ margin: 0, flexBasis: "100%" }}>
                {err}
              </p>
            )}
            {dirtyOf(topic) ? (
              <>
                <span className="adm-small" style={{ alignSelf: "center" }}>
                  Unsaved changes
                </span>
                <button type="button" className="adm-btn" onClick={() => discard(topic)}>
                  Discard
                </button>
                <button className="adm-btn pri" disabled={!loaded}>
                  Save {TOPICS.find(([id]) => id === topic)![1].toLowerCase()}
                </button>
              </>
            ) : (
              <span className="adm-muted adm-small" style={{ alignSelf: "center" }}>
                {msg}
              </span>
            )}
          </div>
        )}
      </form>

      {topic === "counter" && <CounterSettings editable={editable} />}
      {topic === "data" && <DataExport />}
    </div>
  );
}

// every table as raw CSV in one zip, for analysis (src/lib/export-all.ts)
function DataExport() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function go() {
    setBusy(true);
    setNote("Starting");
    try {
      await downloadAllData(setNote);
      setNote("");
      toast("Data downloaded");
    } catch (e) {
      setNote("");
      toastError(e);
    }
    setBusy(false);
  }
  return (
    <section className="adm-card" style={{ display: "grid", gap: 12, maxWidth: 560, marginTop: 16 }}>
      <h2 id="set-data" style={{ margin: 0, scrollMarginTop: 140 }}>Data export</h2>
      <p className="adm-muted adm-small" style={{ margin: 0 }}>
        Everything the shop has recorded, one CSV file per table in a zip, with a README describing every column: orders, customers, products,
        stock history, visits, searches, sign-ins and the activity log. It holds every customer&apos;s name, phone and address, so keep the file
        private. Each download is written to the activity log.
      </p>
      <button type="button" className="adm-btn" style={{ justifySelf: "start" }} disabled={busy} onClick={go}>
        {busy ? "Preparing…" : "Download all data"}
      </button>
      {note && <span className="adm-muted adm-small">{note}</span>}
    </section>
  );
}


// Browser notifications for low stock, in this browser, while the admin is open.
function NotifyToggle() {
  const [state, setState] = useState<string>(() => (typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported"));
  if (state === "unsupported") return <p className="adm-muted adm-small" style={{ margin: 0 }}>This browser can&apos;t show notifications; alerts show inside the admin.</p>;
  if (state === "granted") return <p className="adm-muted adm-small" style={{ margin: 0 }}>Notifications are on in this browser.</p>;
  if (state === "denied") return <p className="adm-muted adm-small" style={{ margin: 0 }}>Notifications are blocked for this site in the browser&apos;s settings; alerts still show inside the admin.</p>;
  return (
    <button type="button" className="adm-btn" style={{ justifySelf: "start" }} onClick={() => Notification.requestPermission().then(setState)}>
      Notify me in this browser
    </button>
  );
}

// The Aronium-style design shows this page as its My company screen.
export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsByStyle />
    </Suspense>
  );
}
function SettingsByStyle() {
  const style = useAdminStyle();
  if (style !== "aronium") return <SettingsPageOriginal />;
  return <AroniumCompany shopPage={<SettingsPageOriginal />} />;
}
