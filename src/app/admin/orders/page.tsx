"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { LogContactForm, MarkPaidForm } from "@/components/admin/PaymentForms";
import { toast, toastError } from "@/components/admin/Toaster";
import { Dialog, money, SortTh, StatusPill, useSort, when } from "@/components/admin/ui";
import { STATUSES } from "@/lib/order-status";
import { useAuth } from "@/lib/auth";
import { contactsFor, errText, getSettings, LIST_CAP, listOrders, updateOrder, withFound, type Order, type OrderContact } from "@/lib/orders-db";
import { askedFirst, BULK, ExportForm, openRequest, rememberList, searchHit, stepOf, tabOf, TABS, telOf, useServerSearch, waiting, waOf, type Step } from "@/components/admin/order/list";
import { RequestForm } from "@/components/admin/order/Request";
import { invoiceSrc, printFrame } from "@/components/admin/print/printing";
import { bulkSummary, runEach, ShipForm, type BulkResult } from "@/components/admin/order/Ship";
import AroniumOrders from "@/components/admin/shells/AroniumOrders";
import { adminHref, useAdminStyle } from "@/lib/admin-style";

// The order list: one tab per kind of work (unpaid, to pack, to ship, ...),
// a search box, bulk "mark as" for ticked orders, and export to a spreadsheet.
// The Aronium-style design shows it as Aronium's Documents screen instead.
export default function OrdersPage() {
  const style = useAdminStyle();
  return <Suspense>{style === "aronium" ? <AroniumOrders /> : <Orders />}</Suspense>;
}

function Orders() {
  const params = useSearchParams();
  const router = useRouter();
  const [rows, setRows] = useState<Order[] | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState(params.get("tab") ?? "all");
  // the sidebar's Orders › To pack while already here: switch in place
  useEffect(() => {
    const go = (e: Event) => {
      setTab((e as CustomEvent<{ tab: string }>).detail.tab || "all");
    };
    window.addEventListener("adm-nav", go);
    return () => window.removeEventListener("adm-nav", go);
  }, []);
  // ?q= from a link (a message's order number) starts the search
  const [q, setQ] = useState(() => params.get("q") ?? "");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { user } = useAuth();
  // manual payment: the hold time, the methods, and the contacts logged on unpaid orders
  const [hold, setHold] = useState(48);
  const [methods, setMethods] = useState<string[]>(["UPI", "Card", "Bank transfer", "Cash"]);
  const [contacts, setContacts] = useState<Map<string, OrderContact[]>>(new Map());
  const [paying, setPaying] = useState<Order | null>(null);
  const [logging, setLogging] = useState<Order | null>(null);
  // shipping from the list: one order's "Ship…", or the ticked ones
  const [shipping, setShipping] = useState<Order[] | null>(null);
  // a customer's request answered from the list
  const [answering, setAnswering] = useState<Order | null>(null);
  // whether the open dialog's form has anything typed
  const [formDirty, setFormDirty] = useState(false);

  const load = () =>
    listOrders()
      .then(async (list) => {
        setRows(list);
        const unpaid = list.filter((o) => o.status === "pending").map((o) => o.id);
        setContacts(await contactsFor(unpaid).catch(() => new Map()));
      })
      .catch((e) => setErr(errText(e)));
  useEffect(() => {
    void load();
    getSettings()
      .then((s) => {
        setHold(s.unpaid_hours);
        setMethods(s.payment_methods);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const u = new URLSearchParams(window.location.search);
    if (tab === "all") u.delete("tab");
    else u.set("tab", tab);
    window.history.replaceState(null, "", `${window.location.pathname}${u.size ? `?${u}` : ""}`);
    rememberList(tab);
  }, [tab]);

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.id, rows?.filter((o) => t.match(o)).length ?? 0])), [rows]);
  // a search also asks the database, so orders older than the newest 1000 are found
  const { found, looking } = useServerSearch(q);
  const all = useMemo(() => withFound(rows, found), [rows, found]);
  // a search looks through every order, whatever the tab; each match says where it sits
  const searching = !!q.trim();
  const shown = useMemo(() => {
    const t = TABS.find((x) => x.id === tab) ?? TABS[0];
    const list = t.id === "pending" && !searching ? [...(all ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at)) : (all ?? []);
    return list.filter((o) => (searching ? searchHit(o, q) : t.match(o)));
  }, [all, tab, q, searching]);

  const { sorted, sort, toggle: sortBy } = useSort(shown, {
    order: { get: (o) => Number(o.order_number.replace(/\D/g, "")) || o.order_number },
    date: { get: (o) => o.created_at },
    customer: { get: (o) => o.contact_name, text: true },
    status: { get: (o) => STATUSES.indexOf(o.status), text: true },
    items: { get: (o) => o.order_items?.reduce((n, i) => n + i.quantity, 0) ?? 0 },
    total: { get: (o) => o.total },
  });

  const bulkTo = BULK[tab];
  const here = TABS.find((t) => t.id === tab) ?? TABS[0];
  const [moving, setMoving] = useState("");
  // the row's own next step, without opening the order
  async function step(o: Order, s: Step) {
    if (s.to === "ship") return setShipping([o]);
    if (s.to === "open" && openRequest(o)) return setAnswering(o);
    if (s.to === "open") return router.push(adminHref(`/admin/orders/view?id=${o.id}`));
    if (s.to === "paid") return setPaying(o);
    setMoving(o.id);
    try {
      await updateOrder(o.id, s.to);
      await load();
      toast(`${o.order_number} ${s.done}`);
    } catch (e) {
      toastError(e);
    }
    setMoving("");
  }
  // one at a time; an order with an open customer request is left for its
  // review, and any that fail are named
  function report(r: BulkResult, did: string) {
    const { text, bad } = bulkSummary(r, did);
    if (bad) {
      setErr(text);
      toastError(new Error(text));
    } else {
      setErr("");
      toast(text);
    }
  }
  async function bulk() {
    if (!bulkTo) return;
    const list = (all ?? []).filter((o) => picked.has(o.id));
    if (bulkTo === "shipped") {
      const skip = list.filter((o) => askedFirst(o));
      if (skip.length) toast(`Left alone: ${skip.map((o) => o.order_number).join(", ")} (customer request open)`);
      const go = list.filter((o) => !askedFirst(o));
      return go.length ? setShipping(go) : undefined;
    }
    setBusy(true);
    setErr("");
    const r = await runEach(list, (o) => updateOrder(o.id, bulkTo), askedFirst);
    setPicked(new Set(r.failed.map((x) => x.o.id)));
    await load();
    report(r, `marked as ${bulkTo}`);
    setBusy(false);
  }

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div>
      <header className="adm-pagehead">
        <h1>
          {here.label}
          {rows && <span className="adm-pagehead-n">{counts[here.id]}</span>}
        </h1>
        <p>{here.note}</p>
      </header>
      {err && <p className="adm-err">{err}</p>}

      {/* the tabs: on a wide screen the sidebar has most of them, so only
          the ones it hasn't (Counter sales, Carts) show here */}
      <div className="adm-chips" role="tablist" style={{ marginBottom: 12 }}>
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`adm-chip ${tab === t.id ? "is-on" : ""} ${t.id === "counter" ? "" : "adm-only-narrow"}`} onClick={() => (setTab(t.id), setPicked(new Set()))}>
            {t.label}
            {t.id !== "all" && counts[t.id] > 0 && <b>{counts[t.id]}</b>}
          </button>
        ))}
        {/* carts customers have not checked out yet: a page of its own */}
        <Link href={adminHref("/admin/orders/carts")} className="adm-chip">
          Carts →
        </Link>
      </div>

      <div className="adm-toolbar">
        <input className="adm-input" type="search" placeholder="Search by order number, name, phone, email, city or invoice" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search orders" />
        {/* a tab with a bulk step: Tick all, then one button does them all */}
        {bulkTo && sorted.length > 1 && !sorted.every((o) => picked.has(o.id)) && (
          <button type="button" className="adm-btn" onClick={() => setPicked(new Set(sorted.map((o) => o.id)))} title={`Ticks every order here, then ${bulkTo === "shipped" ? "Ship" : `Mark as ${bulkTo}`} does them all`}>
            Tick all {sorted.length}
          </button>
        )}
        {bulkTo && picked.size > 0 && (
          <button type="button" className="adm-btn pri" disabled={busy} onClick={bulk}>
            {busy ? "Saving" : bulkTo === "shipped" ? `Ship ${picked.size}…` : `Mark ${picked.size} as ${bulkTo}`}
          </button>
        )}
        {picked.size > 0 && (
          <>
            <button type="button" className="adm-btn" onClick={() => printFrame(invoiceSrc([...picked], "invoice"), ".prt-page", (m) => toastError(new Error(m)))} title="Prints here, without opening a new tab">
              Invoices ({picked.size})
            </button>
            <button type="button" className="adm-btn" onClick={() => printFrame(invoiceSrc([...picked], "slip"), ".prt-page", (m) => toastError(new Error(m)))} title="Prints here, without opening a new tab">
              Packing slips ({picked.size})
            </button>
          </>
        )}
        <button type="button" className="adm-btn" disabled={!shown.length} onClick={() => setExporting(true)}>
          Export
        </button>
        <Link href={adminHref("/admin/orders/new")} className="adm-btn pri ord-new" aria-label="New order">
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 4v12M4 10h12" />
          </svg>
          <span>New order</span>
        </Link>
      </div>

      <Dialog open={exporting} onClose={() => setExporting(false)}>
        {exporting && (
          <ExportForm
            shown={shown}
            picked={shown.filter((o) => picked.has(o.id))}
            tab={TABS.find((t) => t.id === tab)?.label ?? "All"}
            searching={!!q.trim()}
            onClose={() => setExporting(false)}
          />
        )}
      </Dialog>

      <Dialog open={shipping !== null} onClose={() => (setShipping(null), setFormDirty(false))} dirty={shipping !== null && formDirty}>
        {shipping && (
          <ShipForm
            orders={shipping}
            onDirty={setFormDirty}
            onCancel={() => (setShipping(null), setFormDirty(false))}
            onDone={(r) => {
              setShipping(null);
              setFormDirty(false);
              setPicked(new Set(r.failed.map((x) => x.o.id)));
              report(r, "shipped");
              void load();
            }}
          />
        )}
      </Dialog>
      <Dialog open={answering !== null} onClose={() => (setAnswering(null), setFormDirty(false))} dirty={answering !== null && formDirty} wide>
        {answering && (
          <RequestForm
            order={answering}
            onDirty={setFormDirty}
            onCancel={() => (setAnswering(null), setFormDirty(false))}
            onDone={(said) => {
              setAnswering(null);
              setFormDirty(false);
              toast(said);
              void load();
            }}
          />
        )}
      </Dialog>
      <Dialog open={paying !== null} onClose={() => (setPaying(null), setFormDirty(false))} dirty={paying !== null && formDirty}>
        {paying && (
          <MarkPaidForm
            order={paying}
            methods={methods}
            onDirty={setFormDirty}
            onCancel={() => (setPaying(null), setFormDirty(false))}
            onDone={() => {
              setFormDirty(false);
              toast(`${paying.order_number} marked as paid`);
              setPaying(null);
              void load();
            }}
          />
        )}
      </Dialog>
      <Dialog open={logging !== null} onClose={() => (setLogging(null), setFormDirty(false))} dirty={logging !== null && formDirty}>
        {logging && (
          <LogContactForm
            order={logging}
            userId={user?.id}
            onDirty={setFormDirty}
            onCancel={() => (setLogging(null), setFormDirty(false))}
            onDone={() => {
              setFormDirty(false);
              toast(`Logged on ${logging.order_number}`);
              setLogging(null);
              void load();
            }}
          />
        )}
      </Dialog>

      <div className="adm-card adm-tablecard">
        {rows && shown.length === 0 ? (
          <p className="adm-empty">{rows.length === 0 ? "No orders yet. They appear here the moment a customer checks out." : looking ? "Searching all orders…" : searching ? "No order matches, in any tab." : "Nothing here right now."}</p>
        ) : (
          <table className="adm-table ord-table">
            <thead>
              <tr>
                <th aria-label="Select" data-hide-sm>
                  <input type="checkbox" aria-label="Tick all" checked={sorted.length > 0 && sorted.every((o) => picked.has(o.id))} onChange={() => setPicked(sorted.every((o) => picked.has(o.id)) ? new Set() : new Set(sorted.map((o) => o.id)))} />
                </th>
                <SortTh k="order" label="Order" sort={sort} onSort={sortBy} />
                <SortTh k="date" label="Date" sort={sort} onSort={sortBy} />
                <SortTh k="customer" label="Customer" sort={sort} onSort={sortBy} />
                <SortTh k="status" label="Status" sort={sort} onSort={sortBy} />
                <SortTh k="items" label="Items" sort={sort} onSort={sortBy} />
                <SortTh k="total" label="Total" sort={sort} onSort={sortBy} right />
                {(here.step || searching) && <th aria-label="Next step" />}
              </tr>
            </thead>
            <tbody>
              {sorted.map((o) => {
                const items = o.order_items?.reduce((n, i) => n + i.quantity, 0) ?? 0;
                const href = adminHref(`/admin/orders/view?id=${o.id}`);
                return (
                  <tr key={o.id} data-href onClick={(e) => !(e.target as HTMLElement).closest("input,a,button") && router.push(href)}>
                    <td data-hide-sm>
                      <input type="checkbox" aria-label={`Select ${o.order_number}`} checked={picked.has(o.id)} onChange={() => toggle(o.id)} />
                    </td>
                    <td className="c-num">
                      <Link href={href} className="row-link">
                        {o.order_number}
                      </Link>
                      {o.is_test && <span className="adm-muted adm-small"> · test</span>}
                      {o.channel === "counter" && <span className="adm-muted adm-small"> · counter</span>}
                    </td>
                    <td className="adm-muted c-date">
                      {when(o.created_at)}
                      {o.status === "pending" && !o.is_test && (
                        <div className={`adm-small pay-left ${waiting(o, hold).urgent ? "is-urgent" : ""}`}>{waiting(o, hold).text}</div>
                      )}
                    </td>
                    <td className="c-who">
                      {o.contact_name}
                      <div className="adm-muted adm-small">{o.address_city}</div>
                      {o.status === "pending" && (tab === "pending" || searching) && (
                        <>
                          <div className="pay-reach">
                            <a href={`tel:${telOf(o.contact_phone)}`}>Call</a>
                            <a
                              href={`https://wa.me/${waOf(o.contact_phone)}?text=${encodeURIComponent(`Hi ${o.contact_name.split(" ")[0]}, this is Babajee about your order ${o.order_number} for ${money(o.total)}.`)}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              WhatsApp
                            </a>
                            <button type="button" onClick={() => setLogging(o)}>
                              Log
                            </button>
                          </div>
                          {contacts.get(o.id)?.[0] && (
                            <div className="adm-small pay-last" title={contacts.get(o.id)![0].body}>
                              {when(contacts.get(o.id)![0].created_at)}: {contacts.get(o.id)![0].body.replace(`Payment for ${o.order_number}: `, "")}
                              {(contacts.get(o.id)?.length ?? 0) > 1 && <span className="adm-muted"> · {contacts.get(o.id)!.length} contacts</span>}
                            </div>
                          )}
                        </>
                      )}
                    </td>
                    <td className="c-status">
                      <StatusPill status={o.status} />
                      {o.status !== "refunded" && (o.order_refunds?.length ?? 0) > 0 && <div className="adm-small adm-refunded">Partly refunded</div>}
                      {openRequest(o) && (
                        <div className="adm-small adm-asked">
                          {openRequest(o)!.kind === "cancel" ? "Cancellation request" : "Return request"}
                          {tab === "requests" && openRequest(o)!.reason ? <span className="adm-muted adm-reason">: &ldquo;{openRequest(o)!.reason}&rdquo;</span> : null}
                        </div>
                      )}
                      {o.status === "shipped" && o.delivery_failed_at && <div className="adm-small adm-asked">Delivery failed</div>}
                      {searching && !here.match(o) && <div className="adm-small adm-muted">In {tabOf(o)}</div>}
                    </td>
                    <td className="adm-muted" data-hide-sm>
                      {items} item{items === 1 ? "" : "s"}
                    </td>
                    <td className="r c-total">
                      <strong>{money(o.total)}</strong>
                    </td>
                    {(here.step || searching) && (
                      <td className="r c-step">
                        {openRequest(o) && here.step?.to !== "open" ? (
                          // the customer asked to cancel or return: that comes first, answered right here
                          <button type="button" className="adm-btn adm-btn-sm is-warn" onClick={() => setAnswering(o)}>
                            Review request
                          </button>
                        ) : (
                          (() => {
                            const s = here.step && here.match(o) ? here.step : stepOf(o);
                            return s ? (
                              <button type="button" className="adm-btn adm-btn-sm" disabled={moving === o.id || busy} onClick={() => step(o, s)}>
                                {moving === o.id ? "Saving" : s.label}
                              </button>
                            ) : null;
                          })()
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {searching && rows && (
        <p className="adm-muted adm-small" style={{ marginTop: 8 }}>
          Searching every order, not only {here.label.toLowerCase()}. Clear the search to see the tab again.
        </p>
      )}
      {rows && rows.length >= LIST_CAP && !q.trim() && (
        <p className="adm-muted adm-small" style={{ marginTop: 8 }}>
          Showing the newest {LIST_CAP} orders. Search finds older ones by number, name, phone, email, city or invoice.
        </p>
      )}
    </div>
  );
}

