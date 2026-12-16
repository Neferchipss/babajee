"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { collect, creditLimitOf, customerBalance, getCounterSettings, setCreditLimit, tillMethods } from "@/lib/counter";
import { errText, getSettings } from "@/lib/orders-db";
import { can, useStaff } from "@/lib/staff";

// On the customer's page (both designs): what they owe on sales on account
// at the till, and their own credit limit. Shows nothing before 0086.
const money = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CustomerCredit({ id, aronium }: { id: string; aronium?: boolean }) {
  const role = useStaff().me?.role ?? null;
  const [got, setGot] = useState<{ id: string; owes: number; limit: string } | null>(null);
  const [limit, setLimit] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    Promise.all([customerBalance(id), creditLimitOf(id)]).then(([b, l]) => {
      if (!live || b == null || l === undefined) return;
      const s = l == null ? "" : String(l);
      setGot({ id, owes: b, limit: s });
      setLimit(s);
    });
    return () => {
      live = false;
    };
  }, [id]);
  if (!got || got.id !== id) return null;
  const mayEdit = can(role, "money");
  async function save() {
    setBusy(true);
    try {
      await setCreditLimit(id, limit.trim() === "" ? null : Math.max(0, Number(limit) || 0));
      setGot((g) => (g ? { ...g, limit } : g));
      toast("Credit limit saved");
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }
  const body = (
    <>
      <p className={aronium ? "arc-note" : "adm-small"} style={{ margin: 0 }}>
        Owes on account: <b style={{ color: got.owes > 0 ? "#f0a43a" : undefined }}>{money(got.owes)}</b>
      </p>
      {got.owes > 0 && can(role, "money") && <CollectHere id={id} owes={got.owes} aronium={aronium} onDone={(left) => setGot((g) => (g ? { ...g, owes: left } : g))} />}
      {got.owes > 0 && !can(role, "money") && (
        <p className={aronium ? "arc-note" : "adm-muted adm-small"} style={{ margin: "4px 0 0" }}>
          Only owners, admins and accounts staff collect money here. Ask one of them, or take it at the till.
        </p>
      )}
      <label className={aronium ? "" : "adm-label"} style={{ display: "grid", gap: 4, marginTop: 8 }}>
        <span>Credit limit (₹)</span>
        <input className="adm-input" inputMode="decimal" value={limit} disabled={!mayEdit} title={mayEdit ? undefined : "Only owners, admins and accounts staff change credit limits"} placeholder="The shop's default" onChange={(e) => setLimit(e.target.value.replace(/[^\d.]/g, ""))} />
      </label>
      {mayEdit && limit !== got.limit && (
        <button type="button" className={aronium ? "arc-btn is-pri" : "adm-btn"} style={{ marginTop: 8 }} disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : "Save limit"}
        </button>
      )}
    </>
  );
  return aronium ? (
    <div className="arc-credit" style={{ marginTop: 12 }}>
      {body}
    </div>
  ) : (
    <section className="adm-card">
      <h2>Credit at the counter</h2>
      {body}
    </section>
  );
}

// Collect what they owe right here (0086's counter_collect): the amount
// (all of it to start with), how they paid and a reference. Cash goes in the
// open cash drawer when the till keeps one; if it's closed, the message says
// so and links to the till.
function CollectHere({ id, owes, aronium, onDone }: { id: string; owes: number; aronium?: boolean; onDone: (left: number) => void }) {
  const [methods, setMethods] = useState<string[] | null>(null);
  const [amount, setAmount] = useState(String(owes));
  const [method, setMethod] = useState("");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    Promise.all([getCounterSettings(), getSettings()]).then(
      ([c, s]) => {
        if (!live) return;
        const list = c ? tillMethods(c, s.payment_methods) : s.payment_methods;
        setMethods(list);
        setMethod((m) => m || list[0] || "");
      },
      () => live && setMethods([]),
    );
    return () => {
      live = false;
    };
  }, []);
  const n = Math.round((Number(amount) || 0) * 100) / 100;
  const why = !methods?.length ? "Add a payment type first (Payment types)" : n <= 0 ? "Type the amount they're paying" : n > owes + 0.005 ? `They owe ${money(owes)} in all` : "";
  async function go() {
    setBusy(true);
    setErr("");
    try {
      await collect(id, n, method, ref.trim());
      const left = (await customerBalance(id)) ?? Math.max(0, owes - n);
      onDone(left);
      setAmount(String(left));
      setRef("");
      toast(`${money(n)} collected by ${method}`);
    } catch (e) {
      setErr(errText(e));
    }
    setBusy(false);
  }
  return (
    <div style={{ display: "grid", gap: 6, marginTop: 8 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <input className="adm-input" style={{ width: 110 }} inputMode="decimal" aria-label="Amount collected (₹)" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} />
        <select className="adm-input" style={{ width: "auto" }} aria-label="Paid by" value={method} onChange={(e) => setMethod(e.target.value)}>
          {(methods ?? []).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <input className="adm-input" style={{ width: 140 }} placeholder="Reference (optional)" aria-label="Reference" value={ref} onChange={(e) => setRef(e.target.value)} />
        <button type="button" className={aronium ? "arc-btn is-pri" : "adm-btn pri"} disabled={busy || !!why || !method} title={why || undefined} onClick={() => void go()}>
          {busy ? "Saving…" : "Collect payment"}
        </button>
      </div>
      {why && methods && <span className={aronium ? "arc-note" : "adm-small adm-muted"}>{why}</span>}
      {err && (
        <p className="adm-err" style={{ margin: 0 }}>
          {err}
          {/drawer/i.test(err) && (
            <>
              {" "}
              <Link href="/admin/counter">Open the till</Link>
            </>
          )}
        </p>
      )}
    </div>
  );
}
