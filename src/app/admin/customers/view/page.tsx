"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import CustomerActivity from "@/components/admin/CustomerActivity";
import { toast, toastError } from "@/components/admin/Toaster";
import { money, StatusPill, when } from "@/components/admin/ui";
import { Confirm, useLeaveGuard } from "@/components/admin/kit";
import { useAuth } from "@/lib/auth";
import { customerAccount, customerDetail, customerSaved, errText, getCustomer, issueCreditNotes, issueInvoicesNamed, ordersWithCreditNotes, setCustomerTags, updateCustomer, type Customer, type CustomerAccount, type CustomerAddress, type CustomerNote, type CustomerSaved, type Order } from "@/lib/orders-db";
import { deviceOf, loginEvents, type LoginEvent } from "@/lib/logins";
import SupportHistory from "@/components/admin/SupportHistory";
import { ageOf, dobLabel } from "@/lib/age";
import { useAdminStyle } from "@/lib/admin-style";
import AroniumCustomerView from "@/components/admin/shells/AroniumCustomerView";
import CustomerCredit from "@/components/admin/counter/CustomerCredit";
import { AddressEditor, ContactEditor } from "@/components/admin/customer/contact";

// One customer: what they have spent, their orders, saved addresses and the
// staff's private notes about them.
export default function CustomerViewPage() {
  const style = useAdminStyle();
  return <Suspense>{style === "aronium" ? <AroniumCustomerView /> : <CustomerViewOriginal />}</Suspense>;
}

function CustomerViewOriginal() {
  const id = useSearchParams().get("id") ?? "";
  const { user } = useAuth();
  const [c, setC] = useState<Customer | null | undefined>(undefined);
  const [d, setD] = useState<{ orders: Order[]; addresses: CustomerAddress[]; notes: CustomerNote[] } | null>(null);
  const [err, setErr] = useState("");
  // what they saved for later (empty until the table exists, or for guests)
  const [saved, setSaved] = useState<CustomerSaved[]>([]);
  // their latest sign-ins and failed attempts (0040)
  const [logins, setLogins] = useState<LoginEvent[] | null>(null);
  // orders that already have a credit note (only those get a Credit note link)
  const [noted, setNoted] = useState<Set<string>>(new Set());
  // issuing a tax document asks first, as on Invoices: it can't be undone
  const [issuing, setIssuing] = useState<{ order: Order; doc: "invoice" | "cn" } | null>(null);
  const [issueBusy, setIssueBusy] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([getCustomer(id), customerDetail(id)])
        .then(([one, detail]) => {
          setC(one);
          setD(detail);
          const refunded = detail.orders.filter((o) => o.invoice_number && (o.order_refunds ?? []).length > 0).map((o) => o.id);
          ordersWithCreditNotes(refunded).then(setNoted);
        })
        .catch((e) => setErr(errText(e))),
    [id],
  );
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    customerSaved(id).then(setSaved, () => setSaved([]));
    loginEvents({ profile: id, limit: 8 }).then(setLogins, () => setLogins([]));
  }, [id]);

  if (c === undefined) return <p className="adm-muted">{err || "Loading."}</p>;
  if (c === null)
    return (
      <div>
        <Link href="/admin/customers" className="adm-back">
          ← Customers
        </Link>
        <p className="adm-muted">No customer with this account.</p>
      </div>
    );

  const live = d?.orders.filter((o) => o.status !== "cancelled" && o.status !== "refunded") ?? [];
  // their orders by where they are (0066)
  const by = (test: (o: Order) => boolean) => (d?.orders ?? []).filter(test).length;
  const counts = [
    ["Awaiting payment", by((o) => o.status === "pending")],
    ["In progress", by((o) => ["paid", "packed", "shipped"].includes(o.status))],
    ["Delivered", by((o) => o.status === "delivered")],
    ["Cancelled", by((o) => o.status === "cancelled")],
    ["Refunded or returned", by((o) => o.status === "refunded" || (o.order_refunds ?? []).some((r) => r.returned))],
  ] as const;
  const aov = live.length ? live.reduce((n, o) => n + o.total, 0) / live.length : 0;

  const digits = (c.phone ?? "").replace(/\D/g, "");
  const wa = digits.length === 10 ? `91${digits}` : digits.length === 12 && digits.startsWith("91") ? digits : "";
  return (
    <div>
      <Link href="/admin/customers" className="adm-back">
        ← Customers
      </Link>
      <header className="adm-head">
        <div className="grow">
          <h1 className={c.role === "admin" ? "is-admin" : ""}>
            {c.full_name || c.email}
            {c.role === "admin" && <span className="adm-role">Admin</span>}
            {c.is_test && <span className="adm-role is-test" title="A seeded test account: it can't sign in">Test</span>}
          </h1>
          <p className="adm-sub">
            {c.date_of_birth ? `${ageOf(c.date_of_birth)} years old (born ${dobLabel(c.date_of_birth)}) · ` : ""}
            Customer since {when(c.joined).toLowerCase()}
          </p>
        </div>
        {/* get in touch, or take an order for them, from the top of the page */}
        <div className="adm-actions">
          {wa && (
            <a className="adm-btn" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">
              WhatsApp
            </a>
          )}
          {c.phone && (
            <a className="adm-btn" href={`tel:${c.phone.replace(/\s/g, "")}`}>
              Call
            </a>
          )}
          {c.email && (
            <a className="adm-btn" href={`mailto:${c.email}`}>
              Email
            </a>
          )}
          <Link className="adm-btn pri" href={`/admin/orders/new?customer=${c.id}`}>
            New order
          </Link>
        </div>
      </header>
      {err && <p className="adm-err">{err}</p>}

      <div className="adm-metrics" style={{ marginBottom: 16 }}>
        <div className="adm-metric">
          <div className="lab">Amount spent</div>
          <div className="val">{money(c.spent)}</div>
        </div>
        <div className="adm-metric">
          <div className="lab">Orders</div>
          <div className="val">{c.orders}</div>
        </div>
        <div className="adm-metric">
          <div className="lab">Average order value</div>
          <div className="val">{aov ? money(Math.round(aov)) : "–"}</div>
        </div>
        <div className="adm-metric">
          <div className="lab">Last order</div>
          <div className="val" style={{ fontSize: "1.05rem" }}>
            {c.last_order ? when(c.last_order) : "Never"}
          </div>
        </div>
      </div>

      <p className="adm-small adm-muted cv-counts">
        {counts.map(([label, n]) => (
          <span key={label}>
            {label} <b>{n}</b>
          </span>
        ))}
      </p>

      <div className="adm-two">
        <div className="adm-stack">
          <section className="adm-card">
            <h2>Orders</h2>
            {!d?.orders.length ? (
              <p className="adm-muted adm-small">No orders yet.</p>
            ) : (
              <div className="cus-orders">
                {d.orders.map((o) => (
                  <div key={o.id} className="cus-order">
                    <Link href={`/admin/orders/view?id=${o.id}`} className="cus-order-main">
                      <strong>{o.order_number}</strong>
                      <br />
                      <small className="adm-muted">
                        {when(o.created_at)} · {money(o.total)}
                      </small>
                    </Link>
                    <span className="cus-order-end">
                      <StatusPill status={o.status} />
                      {/* the printable invoice once it has a number; a paid order without one asks before issuing it */}
                      {o.invoice_number ? (
                        <Link className="adm-link cus-doc" href={`/admin/orders/print?ids=${o.id}&doc=invoice`} target="_blank">
                          Invoice
                        </Link>
                      ) : (
                        o.paid_total != null &&
                        o.status !== "cancelled" && (
                          <button type="button" className="adm-link cus-doc" onClick={() => setIssuing({ order: o, doc: "invoice" })}>
                            Issue invoice
                          </button>
                        )
                      )}
                      {o.invoice_number &&
                        (o.order_refunds ?? []).length > 0 &&
                        (noted.has(o.id) ? (
                          <Link className="adm-link cus-doc" href={`/admin/orders/print?ids=${o.id}&doc=cn`} target="_blank">
                            Credit note
                          </Link>
                        ) : (
                          <button type="button" className="adm-link cus-doc" onClick={() => setIssuing({ order: o, doc: "cn" })}>
                            Issue credit note
                          </button>
                        ))}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <Confirm
            open={!!issuing}
            danger={false}
            title={issuing?.doc === "cn" ? `Issue a credit note for ${issuing.order.order_number}, dated today?` : `Issue an invoice for ${issuing?.order.order_number ?? ""}, dated today?`}
            body={
              <p>
                {issuing?.doc === "cn"
                  ? "Credit notes are tax documents. It gets the next credit note number and today's date, can't be changed or deleted afterwards, and counts in this month's GST return."
                  : "Invoices are tax documents. It gets the next invoice number and today's date, can't be changed or deleted afterwards, and counts in this month's GST return, not the month the order was placed."}
              </p>
            }
            confirmLabel={issuing?.doc === "cn" ? "Issue credit note" : "Issue invoice"}
            busy={issueBusy}
            onConfirm={async () => {
              if (!issuing) return;
              const { order, doc } = issuing;
              setIssueBusy(true);
              try {
                if (doc === "cn") {
                  const notes = await issueCreditNotes([order.id]);
                  if (!notes.some((n) => n.order_id === order.id)) throw new Error(`No credit note was issued for ${order.order_number}. Open the order to check its refund.`);
                  toast(`Credit note issued for ${order.order_number}, dated today`, { link: { label: "Print it", href: `/admin/orders/print?ids=${order.id}&doc=cn` } });
                } else {
                  const { issued } = await issueInvoicesNamed([order.id]);
                  if (!issued) throw new Error(`No invoice was issued for ${order.order_number}. Open the order to check it's paid and not cancelled.`);
                  toast(`Invoice issued for ${order.order_number}, dated today`, { link: { label: "Print it", href: `/admin/orders/print?ids=${order.id}&doc=invoice` } });
                }
                setIssuing(null);
                await load();
              } catch (e) {
                toastError(e);
              }
              setIssueBusy(false);
            }}
            onCancel={() => setIssuing(null)}
          />

          <CustomerActivity id={id} orders={d?.orders ?? []} saved={saved} />

          <SupportHistory customerId={c.id} email={c.email} userId={user?.id} notes={d?.notes ?? []} orders={d?.orders ?? []} onChange={load} />
        </div>

        <div className="adm-stack">
          <section className="adm-card">
            <h2>Tags</h2>
            <CustomerTags
              key={c.id + c.tags.join("|")}
              tags={c.tags}
              onChange={(tags, undo) =>
                setCustomerTags(c.id, tags)
                  .then(load)
                  .then(() =>
                    undo
                      ? toast(`Tag "${undo.tag}" removed`, { undo: () => void setCustomerTags(c.id, undo.before).then(load).then(() => toast("Tag put back"), toastError) })
                      : toast("Tags saved"),
                  )
                  .catch((x) => (setErr(errText(x)), toastError(x)))
              }
            />
            <p className="adm-muted adm-small" style={{ margin: "8px 0 0" }}>
              For grouping customers: wholesale, regular, café owner. Only staff see them.
            </p>
          </section>
          <AccountCard id={c.id} onSaved={load} />
          <CustomerCredit id={c.id} />
          <section className="adm-card">
            <h2>Contact</h2>
            <ContactEditor key={c.phone + c.email} c={c} onSaved={load} />
          </section>
          <section className="adm-card">
            <h2>Addresses</h2>
            <AddressEditor c={c} addresses={d?.addresses ?? []} onChanged={load} />
          </section>
          <section className="adm-card">
            <h2>Sign-ins</h2>
            {!logins ? (
              <p className="adm-muted adm-small">Loading.</p>
            ) : !logins.length ? (
              <p className="adm-muted adm-small">None recorded yet.</p>
            ) : (
              <ul className="adm-small" style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
                {logins.map((l) => (
                  <li key={l.id} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                    <span>
                      {l.ok ? "Signed in" : <span style={{ color: "var(--adm-bad)" }}>{l.reason || "Failed attempt"}</span>}
                      <span className="adm-muted"> · {deviceOf(l.user_agent)}</span>
                    </span>
                    <span className="adm-muted" style={{ whiteSpace: "nowrap" }}>{when(l.at)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/admin/customers/sign-ins" className="adm-link adm-small" style={{ display: "inline-block", marginTop: 10 }}>
              All sign-ins →
            </Link>
          </section>
          <section className="adm-card">
            <h2>Wishlist</h2>
            {!saved.length ? (
              <p className="adm-muted adm-small">Nothing saved with the heart.</p>
            ) : (
              <ul className="adm-small" style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 8 }}>
                {saved.map((s) => (
                  <li key={s.slug} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                    <span>
                      {s.href ? (
                        <a href={s.href} target="_blank" rel="noreferrer">
                          {s.name}
                        </a>
                      ) : (
                        s.name
                      )}
                      {s.price ? <span className="adm-muted"> · {money(s.price)}</span> : null}
                    </span>
                    <span className="adm-muted">{when(s.saved_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

// Tags as chips: type and press Enter or a comma to add, × to take one off.
function CustomerTags({ tags, onChange }: { tags: string[]; onChange: (tags: string[], undo?: { tag: string; before: string[] }) => void }) {
  const [list, setList] = useState(tags);
  const [draft, setDraft] = useState("");
  // Backspace in the empty box marks the last tag; a second Backspace removes it
  const [armed, setArmed] = useState(false);
  const commit = (next: string[]) => {
    setList(next);
    // one tag taken off: the notice offers Undo
    const gone = list.filter((x) => !next.includes(x));
    onChange(next, gone.length === 1 && next.length === list.length - 1 ? { tag: gone[0], before: list } : undefined);
  };
  function add(raw: string) {
    const fresh = raw
      .split(",")
      .map((t) => t.trim().replace(/\s+/g, " "))
      .filter((t, i, all) => t && !list.some((x) => x.toLowerCase() === t.toLowerCase()) && all.findIndex((y) => y.toLowerCase() === t.toLowerCase()) === i);
    setDraft("");
    if (fresh.length) commit([...list, ...fresh].slice(0, 20));
  }
  return (
    <div className="cus-tagbox">
      {list.map((t, i) => (
        <span key={t} className="cus-tag" style={armed && i === list.length - 1 ? { outline: "2px solid var(--adm-bad, #b42318)" } : undefined}>
          {t}
          <button type="button" aria-label={`Remove tag ${t}`} onClick={() => commit(list.filter((x) => x !== t))}>
            ×
          </button>
        </span>
      ))}
      <input
        aria-label="Add a tag"
        value={draft}
        placeholder={armed ? `Backspace again removes ${list[list.length - 1]}` : list.length ? "Add another" : "wholesale, regular…"}
        onChange={(e) => (setArmed(false), e.target.value.includes(",") ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(draft);
          } else if (e.key === "Backspace" && !draft && list.length) {
            if (armed) {
              setArmed(false);
              commit(list.slice(0, -1));
            } else setArmed(true);
          } else setArmed(false);
        }}
        onBlur={() => (setArmed(false), draft.trim() && add(draft))}
      />
    </div>
  );
}

// The customer's account (0066): names, gender, individual or business with
// its GSTIN, and status. Blocked: they can't order for themselves (the shop
// still can, from New order). Hidden until the database has these.
function AccountCard({ id, onSaved }: { id: string; onSaved: () => unknown }) {
  const [a, setA] = useState<CustomerAccount | null>(null);
  // what's saved, to tell unsaved changes apart
  const [was, setWas] = useState<CustomerAccount | null>(null);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    customerAccount(id).then(
      (x) => (setA(x), setWas(x)),
      () => setA(null),
    );
  }, [id]);
  const dirty = !!a && JSON.stringify(a) !== JSON.stringify(was);
  // leaving the page with the account changed but not saved asks first
  useLeaveGuard(dirty);
  if (!a) return null;
  // a GSTIN makes them a business customer (it goes on their orders' invoices)
  const set = (patch: Partial<CustomerAccount>) => (setA({ ...a, ...patch, ...(patch.gstin ? { customer_type: "business" as const } : {}) }), setSaved(false));
  const gstOk = a.gstin === "" || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(a.gstin);
  async function save() {
    setErr("");
    setSaved(false);
    setBusy(true);
    try {
      await updateCustomer(id, a!);
      setWas(a);
      setSaved(true);
      toast("Account saved");
      // the name at the top follows
      await onSaved();
    } catch (e) {
      setErr(errText(e));
    }
    setBusy(false);
  }
  return (
    <section className="adm-card">
      <h2>Account</h2>
      <div className="cv-acct">
        <label className="adm-label">
          First name
          <input className="adm-input" value={a.first_name} onChange={(e) => set({ first_name: e.target.value })} />
        </label>
        <label className="adm-label">
          Last name
          <input className="adm-input" value={a.last_name} onChange={(e) => set({ last_name: e.target.value })} />
        </label>
        <label className="adm-label">
          Gender
          <select className="adm-input" value={a.gender} onChange={(e) => set({ gender: e.target.value as CustomerAccount["gender"] })}>
            <option value="">Not said</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label className="adm-label">
          Buying as
          <select className="adm-input" value={a.customer_type} onChange={(e) => set({ customer_type: e.target.value as CustomerAccount["customer_type"] })}>
            <option value="individual">Individual</option>
            <option value="business">Business</option>
          </select>
        </label>
        <label className="adm-label">
          GSTIN (for a GST invoice)
          <input className="adm-input" value={a.gstin} maxLength={15} aria-invalid={!gstOk} placeholder="27ABCDE1234F1Z5" onChange={(e) => set({ gstin: e.target.value.toUpperCase().replace(/\s/g, "") })} />
        </label>
        {(a.customer_type === "business" || a.gstin) && (
          <label className="adm-label">
            Business name (optional)
            <input className="adm-input" value={a.business_name} onChange={(e) => set({ business_name: e.target.value })} />
          </label>
        )}
        <label className="adm-label">
          Status
          <select className="adm-input" value={a.status} onChange={(e) => set({ status: e.target.value as CustomerAccount["status"] })}>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="blocked">Blocked: can&apos;t order</option>
          </select>
        </label>
        {a.status !== "active" && (
          <label className="adm-label">
            Why (staff only)
            <input className="adm-input" value={a.status_note} maxLength={300} onChange={(e) => set({ status_note: e.target.value })} />
          </label>
        )}
      </div>
      {!gstOk && <p className="adm-err">A GSTIN is 15 characters, like 27ABCDE1234F1Z5.</p>}
      {err && <p className="adm-err">{err}</p>}
      <div className="adm-actions" style={{ marginTop: 10 }}>
        <button type="button" className="adm-btn pri" disabled={!gstOk || !dirty || busy} title={!gstOk ? "Fix the GSTIN first" : !dirty ? "Nothing changed yet" : undefined} onClick={save}>
          {busy ? "Saving" : "Save account"}
        </button>
        {saved && !dirty ? <span className="adm-muted adm-small">Saved</span> : dirty ? <span className="adm-small">Not saved yet</span> : null}
      </div>
    </section>
  );
}
