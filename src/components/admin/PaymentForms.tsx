"use client";

import { useEffect, useState } from "react";
import { askDiscard, money } from "@/components/admin/ui";
import { isoDay } from "@/lib/dates";
import { addCustomerNote, addOrderComment, errText, markPaid, type Order, type SupportChannel } from "@/lib/orders-db";

// Manual payment (the client takes payment by hand, 0055/0056): the form that
// marks an unpaid order paid with how the money came in, and the one that logs
// a call or WhatsApp with the customer about paying. Both open in a Dialog,
// from the Payment pending tab and from the order itself.

export function MarkPaidForm({ order: o, methods, onDone, onCancel, onDirty }: { order: Order; methods: string[]; onDone: () => void; onCancel: () => void; onDirty?: (dirty: boolean) => void }) {
  // no way to pay is picked for you: each one is its own button, and saves
  const [method, setMethod] = useState("");
  const [doing, setDoing] = useState("");
  const [other, setOther] = useState("");
  const [ref, setRef] = useState("");
  const [day, setDay] = useState(isoDay(0));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const chosen = method === "__other" ? other.trim() : method;
  // cash has no transaction number; everything else usually does
  const wantsRef = !chosen || !/cash/i.test(chosen);
  const dirty = !!(ref.trim() || note.trim() || other.trim());
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);

  async function pay(how: string) {
    setErr("");
    if (!how) return setErr("Type how it was paid.");
    setDoing(how);
    setBusy(true);
    try {
      await markPaid(o.id, { method: how, reference: ref.trim(), received: day, note: note.trim() });
      onDone();
    } catch (x) {
      setErr(errText(x));
      setBusy(false);
    }
  }

  return (
    <form method="dialog" onSubmit={(e) => (e.preventDefault(), method === "__other" && void pay(other.trim()))} className="pay-form">
      <h2>Mark {o.order_number} paid</h2>
      <p className="adm-muted" style={{ margin: 0 }}>
        {money(o.total)} from {o.contact_name}. This issues the invoice and emails the customer that their order is confirmed. Fill in a reference if you have one, then press how it was paid.
      </p>
      <label className="adm-label">
        <span>
          {wantsRef ? "Transaction reference (UTR or UPI ref)" : "Reference"} <span className="adm-muted">· optional</span>
        </span>
        <input className="adm-input" inputMode={wantsRef ? "numeric" : "text"} maxLength={80} placeholder={wantsRef ? "e.g. 412345678901" : "Receipt number, if any"} value={ref} onChange={(e) => setRef(e.target.value)} />
        <span className="adm-muted adm-small">Lets the accountant match this payment to the bank statement.</span>
      </label>
      <div className="pay-row">
        <label className="adm-label">
          Received on
          <input className="adm-input" type="date" value={day} max={isoDay(0)} min={isoDay(-365)} onChange={(e) => setDay(e.target.value)} />
        </label>
        <label className="adm-label">
          <span>
            Note <span className="adm-muted">· optional</span>
          </span>
          <input className="adm-input" maxLength={500} placeholder="e.g. paid to the shop's UPI" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <fieldset className="adm-fieldset">
        <legend>How was it paid? (saves at once)</legend>
        <div className="adm-chips">
          {methods.map((m) => (
            <button key={m} type="button" className="adm-btn pri" disabled={busy} onClick={() => void pay(m)} title={`Marks it paid by ${m}, ${money(o.total)}`}>
              {busy && doing === m ? "Saving…" : `Paid by ${m}`}
            </button>
          ))}
          <button type="button" className={`adm-chip ${method === "__other" ? "is-on" : ""}`} aria-pressed={method === "__other"} disabled={busy} onClick={() => setMethod("__other")}>
            Other…
          </button>
        </div>
        {method === "__other" && (
          <div className="adm-actions">
            <input className="adm-input" placeholder="e.g. Cheque" maxLength={40} value={other} onChange={(e) => setOther(e.target.value)} aria-label="Other way it was paid" autoFocus />
            <button className="adm-btn pri" disabled={busy || !other.trim()} title={other.trim() ? undefined : "Type how it was paid first"}>
              {busy ? "Saving…" : `Mark paid · ${money(o.total)}`}
            </button>
          </div>
        )}
      </fieldset>
      {err && <p className="adm-err">{err}</p>}
      <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="adm-btn" onClick={() => askDiscard(dirty) && onCancel()}>
          Back
        </button>
      </div>
    </form>
  );
}

// quick outcomes for a payment call; "Call back" also opens a follow-up on Home
const OUTCOMES = ["No answer", "Will pay today", "Will pay later", "Call back", "Wrong number", "Wants to cancel"];
// after payment: delivery, a question, a complaint
const CH_NAME: Partial<Record<SupportChannel, string>> = { call: "Call", whatsapp: "WhatsApp", email: "Email" };
const AFTER = ["No answer", "Call back", "Asked about delivery", "Address changed", "Complaint", "Sorted"];

export function LogContactForm({ order: o, userId, onDone, onCancel, onDirty }: { order: Order; userId: string | undefined; onDone: () => void; onCancel: () => void; onDirty?: (dirty: boolean) => void }) {
  const [channel, setChannel] = useState<SupportChannel>("call");
  const [outcome, setOutcome] = useState("");
  const [note, setNote] = useState("");
  const [follow, setFollow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const body = [outcome, note.trim()].filter(Boolean).join(": ");
  const unpaid = o.status === "pending";
  const outcomes = unpaid ? OUTCOMES : AFTER;
  const dirty = !!(outcome || note.trim());
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  // a guest order has no account, so no follow-up can go on Home: the order's
  // activity carries it instead, marked plainly
  const wantsFollow = outcome === "Call back" || outcome === "Will pay later";

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (!userId) return setErr("Sign in again to log this.");
    if (!body) return setErr("Pick what happened, or write a note.");
    setBusy(true);
    try {
      // a phone or guest order has no account: it goes on the order's activity instead
      if (!o.profile_id) await addOrderComment(o.id, userId, `${CH_NAME[channel] ?? "Contact"}: ${unpaid ? "payment · " : ""}${body}${wantsFollow ? " · follow up (no reminder on Home: guest order)" : ""}`);
      else await addCustomerNote(o.profile_id, userId, `${unpaid ? "Payment for " : ""}${o.order_number}: ${body}`, { kind: "contact", channel, order_id: o.id, open: follow });
      onDone();
    } catch (x) {
      setErr(errText(x));
      setBusy(false);
    }
  }

  return (
    <form method="dialog" onSubmit={save} className="pay-form">
      <h2>Log a contact · {o.order_number}</h2>
      <p className="adm-muted" style={{ margin: 0 }}>
        {o.contact_name} · {o.contact_phone}.{" "}
        {o.profile_id ? "It goes on the order and in the customer's support history." : "No customer account on this order, so it goes on the order's activity."}
      </p>
      <fieldset className="adm-fieldset">
        <legend>How</legend>
        <div className="adm-chips">
          {(
            [
              ["call", "Call"],
              ["whatsapp", "WhatsApp"],
              ["email", "Email"],
            ] as [SupportChannel, string][]
          ).map(([c, l]) => (
            <button key={c} type="button" className={`adm-chip ${channel === c ? "is-on" : ""}`} aria-pressed={channel === c} onClick={() => setChannel(c)}>
              {l}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="adm-fieldset">
        <legend>What happened</legend>
        <div className="adm-chips">
          {outcomes.map((x) => (
            <button
              key={x}
              type="button"
              className={`adm-chip ${outcome === x ? "is-on" : ""}`}
              aria-pressed={outcome === x}
              onClick={() => {
                setOutcome(outcome === x ? "" : x);
                if (x === "Call back" || x === "Will pay later") setFollow(outcome !== x);
              }}
            >
              {x}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="adm-label">
        <span>
          Note <span className="adm-muted">· optional</span>
        </span>
        <input className="adm-input" maxLength={300} placeholder={outcome === "Call back" ? "e.g. after 5 pm" : "Anything to remember"} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {!o.profile_id && wantsFollow && (
        <p className="ofm-diff owe" role="status" style={{ margin: 0 }}>
          No reminder is set: this order has no customer account, so Home can&apos;t list a follow-up. The note goes on the order&apos;s activity marked &ldquo;follow up&rdquo;;{unpaid ? " the order stays in Payment pending." : " check the order again later."}
        </p>
      )}
      {o.profile_id && (
        <label className="adm-check">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
          Needs a follow-up (listed on Home until done)
        </label>
      )}
      {err && <p className="adm-err">{err}</p>}
      <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="adm-btn" onClick={() => askDiscard(dirty) && onCancel()}>
          Back
        </button>
        <button className="adm-btn pri" disabled={busy}>
          {busy ? "Saving" : "Log it"}
        </button>
      </div>
    </form>
  );
}

// How an order taken by the shop was paid, when "Payment already received"
// is ticked (New order, both designs): the shop's methods as chips.
export function MethodChips({ methods, value, onChange }: { methods: string[]; value: string; onChange: (m: string) => void }) {
  return (
    <div className="adm-chips" role="group" aria-label="How was it paid?">
      {methods.map((m) => (
        <button key={m} type="button" className={`adm-chip ${value === m ? "is-on" : ""}`} aria-pressed={value === m} onClick={() => onChange(m)}>
          {m}
        </button>
      ))}
    </div>
  );
}
