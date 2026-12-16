"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RangePicker, useRange } from "@/components/admin/RangePicker";
import { money } from "@/components/admin/ui";
import type { CreditNoteRow } from "@/lib/credit-note";
import "../finance.css";
import AroniumInvoices from "@/components/admin/shells/AroniumInvoices";
import { useAdminStyle } from "@/lib/admin-style";
import { toast, toastError } from "@/components/admin/Toaster";
import { creditNotesIn, errText, getOrders, invoicedOrders, issueInvoices, uninvoicedPaidIn, type Order } from "@/lib/orders-db";
import { invoiceMatch } from "@/lib/invoice";

// Finance › Invoices and credit notes: every tax document dated in the range,
// with its order, buyer and amount. Invoices are issued when an order is paid
// (0051); credit notes when an invoiced order is refunded.
type Data = { ask: string; invoices: Order[]; notes: CreditNoteRow[]; noteOrders: Map<string, Order>; missing: string[] };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export default function InvoicesPage() {
  return useAdminStyle() === "aronium" ? <AroniumInvoices /> : <InvoicesPageOriginal />;
}

function InvoicesPageOriginal() {
  const [range, setRange] = useRange("month");
  const [tab, setTab] = useState<"invoices" | "notes">("invoices");
  const [tick, setTick] = useState(0);
  const [q, setQ] = useState("");
  const [issuing, setIssuing] = useState(false);
  const ask = `${range.from}|${range.to}|${tick}`;
  const [res, setRes] = useState<Data | { ask: string; err: string } | null>(null);

  useEffect(() => {
    (async () => {
      const [invoices, notes, missing] = await Promise.all([invoicedOrders(range.from, range.to), creditNotesIn(range.from, range.to), uninvoicedPaidIn(range.from, range.to)]);
      const noteOrders = new Map((await getOrders([...new Set(notes.map((n) => n.order_id))])).map((o) => [o.id, o]));
      setRes({ ask, invoices: invoices.filter((o) => !o.is_test), notes, noteOrders, missing });
    })().catch((e) => setRes({ ask, err: errText(e) || "Couldn't load the invoices. Sign in again and retry." }));
  }, [ask, range.from, range.to]);

  const d = res?.ask === ask && "invoices" in res ? res : null;
  const err = res?.ask === ask && "err" in res ? res.err : "";
  const live = d ? d.invoices.filter((o) => o.status !== "cancelled") : [];
  const sum = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) * 100) / 100;
  // the search box: invoice or order number, buyer, GSTIN
  const invoices = d ? d.invoices.filter((o) => invoiceMatch(q, [o.invoice_number, o.order_number, o.contact_name, o.buyer_gstin])) : [];
  const notes = d ? d.notes.filter((n) => invoiceMatch(q, [n.number, d.noteOrders.get(n.order_id)?.invoice_number, d.noteOrders.get(n.order_id)?.order_number, d.noteOrders.get(n.order_id)?.contact_name])) : [];
  async function issueAll(ids: string[]) {
    setIssuing(true);
    try {
      const got = await issueInvoices(ids);
      const n = got.filter((g) => g.invoice_number).length;
      toast(`${n} invoice${n === 1 ? "" : "s"} issued, dated today`);
      setTick((t) => t + 1);
    } catch (e) {
      toastError(e);
    }
    setIssuing(false);
  }

  return (
    <div className="anx">
      <header className="adm-pagehead">
        <h1>Invoices and credit notes</h1>
        <p>Every invoice and credit note dated in the range. An invoice is issued when its order is paid; a credit note when an invoiced order is refunded. Neither can be changed once issued.</p>
      </header>
      <div className="anx-bar">
        <RangePicker value={range} onChange={setRange} />
      </div>
      <input className="adm-input" type="search" style={{ maxWidth: 420, margin: "8px 0" }} placeholder="Search invoice or order number, customer or GSTIN" aria-label="Search invoices" value={q} onChange={(e) => setQ(e.target.value)} />
      {err && <p className="adm-err">{err}</p>}
      {d && d.missing.length > 0 && (
        <p className="adm-balance owe">
          <span>
            <b>
              {d.missing.length} paid order{d.missing.length === 1 ? "" : "s"} placed in this range {d.missing.length === 1 ? "has" : "have"} no invoice yet
            </b>{" "}
            · paid before invoices were issued automatically. Issued now, {d.missing.length === 1 ? "it's" : "they're"} dated today.
          </span>
          <button type="button" className="adm-btn pri" disabled={issuing} onClick={() => void issueAll(d.missing)}>
            {issuing ? "Issuing…" : `Issue ${d.missing.length === 1 ? "it" : `all ${d.missing.length}`}`}
          </button>
        </p>
      )}
      {!d && !err ? (
        <p className="adm-muted">Loading.</p>
      ) : d ? (
        <>
          <div className="fin-kpis">
            <div className="adm-card">
              <span className="adm-muted adm-small">Invoices</span>
              <b>{live.length}</b>
              <small className="adm-muted">{money(sum(live.map((o) => o.total)))} with GST</small>
            </div>
            <div className="adm-card">
              <span className="adm-muted adm-small">GST on them</span>
              <b>{money(sum(live.map((o) => o.tax)))}</b>
              <small className="adm-muted">{live.filter((o) => o.buyer_gstin).length} to businesses (B2B)</small>
            </div>
            <div className="adm-card">
              <span className="adm-muted adm-small">Credit notes</span>
              <b>{d.notes.length}</b>
              <small className="adm-muted">{money(sum(d.notes.map((n) => n.amount)))} refunded</small>
            </div>
          </div>
          <div className="adm-chips" role="tablist" style={{ margin: "12px 0" }}>
            <button type="button" role="tab" aria-selected={tab === "invoices"} className={`adm-chip ${tab === "invoices" ? "is-on" : ""}`} onClick={() => setTab("invoices")}>
              Invoices <b>{invoices.length}</b>
            </button>
            <button type="button" role="tab" aria-selected={tab === "notes"} className={`adm-chip ${tab === "notes" ? "is-on" : ""}`} onClick={() => setTab("notes")}>
              Credit notes <b>{notes.length}</b>
            </button>
            <span className="ov-gap" />
            {tab === "invoices" && live.length > 0 && (
              <Link className="adm-btn" target="_blank" href={`/admin/orders/print?ids=${live.map((o) => o.id).join(",")}&doc=invoice`}>
                Print all {live.length}
              </Link>
            )}
          </div>
          <section className="adm-card fin-table">
            {tab === "invoices" ? (
              invoices.length ? (
                <table className="rpt-table">
                  <thead>
                    <tr>
                      <th>Invoice</th>
                      <th>Date</th>
                      <th>Order</th>
                      <th>Buyer</th>
                      <th className="r">GST</th>
                      <th className="r">Total</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((o) => (
                      <tr key={o.id} className={o.status === "cancelled" ? "adm-muted" : ""}>
                        <td>
                          <b>{o.invoice_number}</b>
                          {o.status === "cancelled" && <span className="adm-pill off"> Cancelled</span>}
                        </td>
                        <td>{day(o.invoice_date ?? o.created_at)}</td>
                        <td>
                          <Link href={`/admin/orders/view?id=${o.id}`}>{o.order_number}</Link>
                        </td>
                        <td>
                          {o.contact_name}
                          {o.buyer_gstin && <small className="adm-muted"> · GSTIN {o.buyer_gstin}</small>}
                        </td>
                        <td className="r">{money(o.tax)}</td>
                        <td className="r">{money(o.total)}</td>
                        <td className="r">
                          <Link href={`/admin/orders/print?ids=${o.id}&doc=invoice`} target="_blank">
                            Print
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="adm-muted">{q.trim() ? "No invoice matches the search." : "No invoices dated in this range."}</p>
              )
            ) : notes.length ? (
              <table className="rpt-table">
                <thead>
                  <tr>
                    <th>Credit note</th>
                    <th>Date</th>
                    <th>Against invoice</th>
                    <th>Buyer</th>
                    <th className="r">GST</th>
                    <th className="r">Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {notes.map((n) => {
                    const o = d.noteOrders.get(n.order_id);
                    return (
                      <tr key={n.id}>
                        <td>
                          <b>{n.number}</b>
                        </td>
                        <td>{day(n.issued_at)}</td>
                        <td>{o ? <Link href={`/admin/orders/view?id=${o.id}`}>{o.invoice_number}</Link> : "–"}</td>
                        <td>{o?.contact_name ?? ""}</td>
                        <td className="r">{money(n.tax)}</td>
                        <td className="r">{money(n.amount)}</td>
                        <td className="r">
                          <Link href={`/admin/orders/print?ids=${n.order_id}&doc=cn`} target="_blank">
                            Print
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="adm-muted">{q.trim() ? "No credit note matches the search." : "No credit notes dated in this range."}</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
