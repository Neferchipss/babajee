"use client";

import { useEffect, useState } from "react";
import AddressMap from "@/components/admin/AddressMap";
import { toast } from "@/components/admin/Toaster";
import { useLeaveGuard } from "@/components/admin/kit";
import { askDiscard } from "@/components/admin/ui";
import { STATES } from "@/lib/addresses";
import { customerShopAdded, deleteCustomerAddress, errText, saveCustomerAddress, updateCustomerContact, type Customer, type CustomerAddress } from "@/lib/orders-db";

// A customer's phone, email and saved addresses, editable by the shop (0090),
// in both designs: the same fields and rules, only the look differs
// (aronium: Aronium's label-left rows and buttons; otherwise Legacy's).
// The street line is optional: an area, city or pin code alone is kept.

const btn = (aronium: boolean | undefined, pri = false) => (aronium ? `arc-btn${pri ? " is-pri" : ""}` : `adm-btn${pri ? " pri" : ""}`);

// onDirty and register let a page's own Save button (Aronium's toolbar) save
// a typed phone or email too.
export function ContactEditor({ c, aronium, onSaved, onDirty, register }: { c: Customer; aronium?: boolean; onSaved: () => unknown; onDirty?: (dirty: boolean) => void; register?: (save: (() => Promise<void>) | null) => void }) {
  const [phone, setPhone] = useState(c.phone);
  const [email, setEmail] = useState(c.email);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // someone who signs in changes their own email; locked only once the database says so (0100)
  const [shopAdded, setShopAdded] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    customerShopAdded(c.id).then((x) => {
      if (live) setShopAdded(x);
    });
    return () => {
      live = false;
    };
  }, [c.id]);
  const emailLocked = shopAdded === false;
  const dirty = phone.trim() !== c.phone || email.trim().toLowerCase() !== c.email.toLowerCase();
  // leaving the page with a changed phone or email asks first
  useLeaveGuard(dirty && !busy);
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  useEffect(() => {
    register?.(dirty && !busy ? save : null);
  });
  useEffect(
    () => () => {
      register?.(null);
    },
    [register],
  );
  async function save() {
    setBusy(true);
    setErr("");
    try {
      const patch: { phone?: string; email?: string } = {};
      if (phone.trim() !== c.phone) patch.phone = phone.trim();
      if (email.trim().toLowerCase() !== c.email.toLowerCase()) patch.email = email.trim();
      await updateCustomerContact(c.id, patch);
      toast("Contact saved");
      await onSaved();
    } catch (e) {
      setErr(errText(e));
    }
    setBusy(false);
  }
  const row = (label: string, input: React.ReactNode) =>
    aronium ? (
      <label>
        <span>{label}</span>
        {input}
      </label>
    ) : (
      <label className="adm-label">
        {label}
        {input}
      </label>
    );
  return (
    <div className={aronium ? "arc-form" : ""} style={aronium ? undefined : { display: "grid", gap: 8 }}>
      {row("Phone number", <input className="adm-input is-mid" type="tel" inputMode="tel" value={phone} placeholder="+91 98765 43210" onChange={(e) => setPhone(e.target.value)} />)}
      {row(
        "Email",
        <input
          className="adm-input is-mid"
          type="email"
          inputMode="email"
          value={email}
          readOnly={emailLocked}
          aria-readonly={emailLocked}
          title={emailLocked ? "They sign in with this email, so only they can change it, from their account" : undefined}
          placeholder="riya@example.com"
          onChange={(e) => setEmail(e.target.value)}
        />,
      )}
      {err && <p className="adm-err" style={{ margin: 0 }}>{err}</p>}
      <div className={aronium ? "arc-row" : "adm-actions"}>
        {aronium && <span />}
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button type="button" className={btn(aronium, true)} disabled={!dirty || busy} title={dirty ? undefined : "Change the phone or email first"} onClick={() => void save()}>
            {busy ? "Saving…" : "Save contact"}
          </button>
          {c.phone && (
            <a href={`tel:${c.phone.replace(/\s/g, "")}`} className={aronium ? "arc-note" : "adm-small"}>
              Call
            </a>
          )}
          {c.email && (
            <a href={`mailto:${c.email}`} className={aronium ? "arc-note" : "adm-small"}>
              Email
            </a>
          )}
        </span>
      </div>
      <p className={aronium ? "arc-note" : "adm-muted adm-small"} style={{ margin: 0 }}>
        {emailLocked
          ? "They sign in with this email, so only they can change it, from their account. The phone number can be changed here."
          : shopAdded
            ? "The shop added this customer, so their email can be changed here."
            : "An email can only be changed here for customers the shop added; someone who signs in changes theirs from their account."}
      </p>
    </div>
  );
}

type Draft = { id?: string; label: string; recipient_name: string; phone: string; line1: string; line2: string; city: string; state: string; pincode: string; is_default: boolean };
const blank = (c: Customer): Draft => ({ label: "Home", recipient_name: c.full_name, phone: c.phone, line1: "", line2: "", city: "", state: "", pincode: "", is_default: false });

export function AddressEditor({ c, addresses, aronium, onChanged }: { c: Customer; addresses: CustomerAddress[]; aronium?: boolean; onChanged: () => unknown }) {
  const [draft, setDraftState] = useState<Draft | null>(null);
  // the address as it was when opened, to tell typed changes apart
  const [opened, setOpened] = useState("");
  const setDraft = (d: Draft | null) => setDraftState(d);
  const open = (d: Draft) => (setDraftState(d), setOpened(JSON.stringify(d)));
  const typed = !!draft && JSON.stringify(draft) !== opened;
  const [dropping, setDropping] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useLeaveGuard(typed && !busy);
  const [err, setErr] = useState("");
  const pinBad = !!draft && draft.pincode !== "" && !/^[1-9][0-9]{5}$/.test(draft.pincode);
  const empty = !!draft && ![draft.line1, draft.line2, draft.city, draft.state, draft.pincode].some((x) => x.trim());
  const why = empty ? "Type at least a street, area, city or pin code" : pinBad ? "A pin code is 6 digits, like 411001" : "";
  // the default stays the default until another address is made default; a first address is always it
  const lockWhy = !draft ? "" : draft.id && addresses.find((x) => x.id === draft.id)?.is_default ? "to change it, press Make default on another address" : !draft.id && !addresses.length ? "their first address is the default" : "";

  async function save() {
    if (!draft || why) return;
    setBusy(true);
    setErr("");
    try {
      await saveCustomerAddress(c.id, draft);
      toast(draft.id ? "Address saved" : "Address added");
      setDraft(null);
      await onChanged();
    } catch (e) {
      setErr(errText(e));
    }
    setBusy(false);
  }
  async function makeDefault(a: CustomerAddress) {
    setBusy(true);
    setErr("");
    try {
      await saveCustomerAddress(c.id, { ...a, is_default: true });
      toast(`Default address changed to ${a.label}`);
      await onChanged();
    } catch (e) {
      setErr(errText(e));
    }
    setBusy(false);
  }
  async function drop(id: string) {
    setBusy(true);
    try {
      await deleteCustomerAddress(id);
      toast("Address removed");
      setDropping(null);
      await onChanged();
    } catch (e) {
      setErr(errText(e));
    }
    setBusy(false);
  }
  const set = (patch: Partial<Draft>) => draft && setDraft({ ...draft, ...patch });
  const field = (k: keyof Draft, label: string, extra: { placeholder?: string; numeric?: boolean; wide?: boolean } = {}) => {
    const input = (
      <input
        className="adm-input"
        inputMode={extra.numeric ? "numeric" : undefined}
        maxLength={extra.numeric ? 6 : undefined}
        aria-invalid={k === "pincode" && pinBad}
        value={String(draft?.[k] ?? "")}
        placeholder={extra.placeholder}
        onChange={(e) => set({ [k]: extra.numeric ? e.target.value.replace(/\D/g, "") : e.target.value } as Partial<Draft>)}
      />
    );
    return aronium ? (
      <label key={k}>
        <span>{label}</span>
        {input}
      </label>
    ) : (
      <label key={k} className={`adm-label ${extra.wide ? "cus-wide" : ""}`}>
        {label}
        {input}
      </label>
    );
  };
  const line = (a: CustomerAddress) => [a.line1, a.line2, a.city, [a.state, a.pincode].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  return (
    <div>
      {!addresses.length && !draft && <p className={aronium ? "arc-note" : "adm-muted adm-small"}>None saved.</p>}
      {addresses.map((a) => (
        <div key={a.id} className={aronium ? "arc-addr" : "adm-small"} style={aronium ? undefined : { margin: "0 0 16px" }}>
          <b>
            {a.label}
            {a.is_default && <span className={aronium ? "arc-grey" : "adm-muted"}> · default</span>}
          </b>
          {!aronium && <br />}
          <span className={aronium ? "arc-grey" : "adm-muted"}>
            {a.recipient_name ? `${a.recipient_name}, ` : ""}
            {line(a) || "(no address typed)"}
          </span>
          <span style={{ display: "flex", gap: 10, marginTop: 4 }}>
            <button type="button" className={aronium ? "arb-link" : "adm-link adm-small"} onClick={() => draft?.id !== a.id && askDiscard(typed) && open({ id: a.id, label: a.label, recipient_name: a.recipient_name, phone: a.phone, line1: a.line1, line2: a.line2, city: a.city, state: a.state, pincode: a.pincode, is_default: a.is_default })}>
              Edit
            </button>
            {!a.is_default && (
              <button type="button" className={aronium ? "arb-link" : "adm-link adm-small"} disabled={busy} title={busy ? "Saving" : undefined} onClick={() => void makeDefault(a)}>
                Make default
              </button>
            )}
            {dropping === a.id ? (
              <>
                <span>Remove this address?</span>
                <button type="button" className={aronium ? "arb-link" : "adm-link adm-small"} style={{ color: "var(--adm-bad, #c0392b)" }} disabled={busy} onClick={() => void drop(a.id)}>
                  Yes, remove
                </button>
                <button type="button" className={aronium ? "arb-link" : "adm-link adm-small"} onClick={() => setDropping(null)}>
                  Keep it
                </button>
              </>
            ) : (
              <button type="button" className={aronium ? "arb-link" : "adm-link adm-small"} onClick={() => setDropping(a.id)}>
                Remove
              </button>
            )}
          </span>
          <AddressMap lat={a.latitude} lng={a.longitude} label={`${a.label}, ${a.line1 || a.city}`} />
        </div>
      ))}
      {draft ? (
        <div className={aronium ? "arc-form" : "cus-form"} style={{ marginTop: 8 }}>
          {aronium ? (
            <label>
              <span>Label</span>
              <select className="adm-input is-mid" value={draft.label} onChange={(e) => set({ label: e.target.value })}>
                {["Home", "Work", "Other"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className="adm-label">
              Label
              <select className="adm-input" value={draft.label} onChange={(e) => set({ label: e.target.value })}>
                {["Home", "Work", "Other"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          )}
          {field("recipient_name", "Name on it")}
          {field("line1", "Street (optional)", { placeholder: "Flat, building, street", wide: true })}
          {field("line2", "Area", { placeholder: "Area or locality" })}
          {field("city", "City", { placeholder: "Pune" })}
          {aronium ? (
            <label>
              <span>State</span>
              <select className="adm-input is-mid" value={draft.state} onChange={(e) => set({ state: e.target.value })}>
                <option value="">—</option>
                {STATES.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ) : (
            <label className="adm-label">
              State
              <select className="adm-input" value={draft.state} onChange={(e) => set({ state: e.target.value })}>
                <option value="">Pick a state</option>
                {STATES.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          )}
          {field("pincode", "Pin code", { placeholder: "411001", numeric: true })}
          {field("phone", "Phone on it")}
          <label className={aronium ? "" : "adm-label"} style={{ display: "flex", gap: 6, alignItems: "center" }} title={lockWhy || undefined}>
            <input type="checkbox" checked={!!lockWhy || draft.is_default} disabled={!!lockWhy} title={lockWhy || undefined} onChange={(e) => set({ is_default: e.target.checked })} /> Default address
            {lockWhy && <small className={aronium ? "arc-grey" : "adm-muted"}> · {lockWhy}</small>}
          </label>
          {why && <p className={aronium ? "arc-note" : "adm-muted adm-small"} style={{ margin: 0 }}>{why}.</p>}
          {err && <p className="adm-err" style={{ margin: 0 }}>{err}</p>}
          <div className={aronium ? "arc-row" : "adm-actions cus-wide"}>
            {aronium && <span />}
            <span style={{ display: "flex", gap: 8 }}>
              <button type="button" className={btn(aronium, true)} disabled={busy || !!why} title={why || undefined} onClick={() => void save()}>
                {busy ? "Saving…" : draft.id ? "Save address" : "Add address"}
              </button>
              <button type="button" className={btn(aronium)} onClick={() => askDiscard(typed) && (setDraft(null), setErr(""))}>
                Cancel
              </button>
            </span>
          </div>
        </div>
      ) : (
        <>
          {err && <p className="adm-err">{err}</p>}
          <button type="button" className={btn(aronium)} style={{ marginTop: 8 }} onClick={() => open(blank(c))}>
            + Add address
          </button>
        </>
      )}
    </div>
  );
}
