"use client";

import { useEffect, useState } from "react";
import { askDiscard } from "@/components/admin/ui";
import { errText, setTracking, updateOrder, type Order } from "@/lib/orders-db";
import { CourierInput, lastCourier, rememberCourier, useShopCourier } from "./Steps";

// Shipping from the order list, without leaving it: one courier for the
// orders picked, a tracking number for each (optional). A blank tracking
// number is allowed, with a warning: it can be added later with "Edit
// tracking" on the order. Orders go one at a time; any that fail are named.
export type BulkResult = { done: Order[]; failed: { o: Order; why: string }[]; skipped: { o: Order; why: string }[] };

// one at a time, so a failure doesn't stop the rest; what happened to each
export async function runEach(orders: Order[], f: (o: Order) => Promise<void>, skip?: (o: Order) => string): Promise<BulkResult> {
  const r: BulkResult = { done: [], failed: [], skipped: [] };
  for (const o of orders) {
    const why = skip?.(o) ?? "";
    if (why) {
      r.skipped.push({ o, why });
      continue;
    }
    try {
      await f(o);
      r.done.push(o);
    } catch (e) {
      r.failed.push({ o, why: errText(e) });
    }
  }
  return r;
}
// "3 orders marked as packed." then what was skipped or failed, by number
export function bulkSummary(r: BulkResult, did: string): { text: string; bad: boolean } {
  const n = r.done.length;
  const parts = [n ? `${n} order${n === 1 ? "" : "s"} ${did}.` : `No order ${did}.`];
  if (r.skipped.length) parts.push(`Left alone: ${r.skipped.map((x) => `${x.o.order_number} (${x.why})`).join(", ")}.`);
  if (r.failed.length) parts.push(`Not done: ${r.failed.map((x) => `${x.o.order_number} (${x.why})`).join("; ")}. Try those again from the order.`);
  return { text: parts.join(" "), bad: r.failed.length > 0 || r.skipped.length > 0 };
}

export function ShipForm({ orders, onCancel, onDone, onDirty }: { orders: Order[]; onCancel: () => void; onDone: (r: BulkResult) => void; onDirty?: (dirty: boolean) => void }) {
  const [carrier, setCarrier] = useState(() => lastCourier());
  // nothing used on this device yet: the shop's own first courier
  useShopCourier(carrier, setCarrier);
  const [track, setTrack] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [warned, setWarned] = useState(false);
  const blank = orders.filter((o) => !(track[o.id] ?? "").trim());
  const one = orders.length === 1;
  const noCourier = !carrier.trim();
  const dirty = blank.length < orders.length;
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    // blank courier or tracking: say so once, then ship anyway
    if ((blank.length || noCourier) && !warned) return setWarned(true);
    setBusy(true);
    rememberCourier(carrier);
    const r = await runEach(orders, (o) => updateOrder(o.id, "shipped", { carrier: carrier.trim(), tracking: (track[o.id] ?? "").trim() }));
    setBusy(false);
    onDone(r);
  }

  return (
    <form method="dialog" onSubmit={save}>
      <h2>{one ? `Ship ${orders[0].order_number}` : `Ship ${orders.length} orders`}</h2>
      <label className="adm-label">
        Courier{one ? "" : " (for all of them)"}
        <CourierInput id="ship-couriers" value={carrier} onChange={(v) => (setCarrier(v), setWarned(false))} />
      </label>
      {orders.map((o) => (
        <label key={o.id} className="adm-label">
          {one ? "Tracking number" : `Tracking number · ${o.order_number}, ${o.contact_name}`}
          <input className="adm-input" value={track[o.id] ?? ""} maxLength={80} autoFocus={!!carrier && o === orders[0]} onChange={(e) => (setTrack({ ...track, [o.id]: e.target.value }), setWarned(false))} />
        </label>
      ))}
      {warned && (blank.length > 0 || noCourier) && (
        <p className="ofm-diff owe" role="status" style={{ margin: 0 }}>
          {[noCourier ? "No courier" : "", blank.length ? (one ? "no tracking number" : `${blank.length} without a tracking number`) : ""].filter(Boolean).join(" and ").replace(/^n/, "N")}: the customer&apos;s email won&apos;t say how it&apos;s coming. Add it later with Edit tracking on the order, or press {one ? "Mark as shipped" : "Ship"} again to go ahead.
        </p>
      )}
      <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="adm-btn" onClick={() => askDiscard(dirty) && onCancel()}>
          Back
        </button>
        <button className="adm-btn pri" disabled={busy}>
          {busy ? "Shipping" : one ? "Mark as shipped" : `Ship ${orders.length}`}
        </button>
      </div>
    </form>
  );
}

// Fix or add the courier and tracking number after shipping (0089): the
// order stays shipped and nobody is emailed.
export function TrackingForm({ order: o, onCancel, onDone, onDirty }: { order: Order; onCancel: () => void; onDone: () => void; onDirty?: (dirty: boolean) => void }) {
  const ship = o.shipments?.[0];
  const [carrier, setCarrier] = useState(ship?.carrier ?? "");
  const [tracking, setTrackingNo] = useState(ship?.tracking_number ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const dirty = carrier !== (ship?.carrier ?? "") || tracking !== (ship?.tracking_number ?? "");
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await setTracking(o.id, carrier.trim(), tracking.trim());
      rememberCourier(carrier);
      onDone();
    } catch (x) {
      const raw = x && typeof x === "object" && "message" in x ? String((x as { message: unknown }).message) : "";
      setErr(
        /admin_set_tracking|PGRST202|schema cache/i.test(raw)
          ? "The tracking number couldn't be changed here yet. Nothing was changed. Send the customer the right number by WhatsApp or email, and ask whoever looks after the website to switch on tracking edits."
          : errText(x),
      );
      setBusy(false);
    }
  }
  return (
    <form method="dialog" onSubmit={save}>
      <h2>Tracking · {o.order_number}</h2>
      <p className="adm-muted" style={{ margin: 0 }}>
        The order stays shipped and the customer isn&apos;t emailed. The activity keeps the old number.
      </p>
      <label className="adm-label">
        Courier
        <CourierInput id="trk-couriers" value={carrier} onChange={setCarrier} />
      </label>
      <label className="adm-label">
        Tracking number
        <input className="adm-input" value={tracking} maxLength={80} onChange={(e) => setTrackingNo(e.target.value)} />
      </label>
      {err && <p className="adm-err">{err}</p>}
      <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="adm-btn" onClick={() => askDiscard(dirty) && onCancel()}>
          Back
        </button>
        <button className="adm-btn pri" disabled={busy || (!carrier.trim() && !tracking.trim())} title={!carrier.trim() && !tracking.trim() ? "Type a courier or a tracking number first" : undefined}>
          {busy ? "Saving" : "Save tracking"}
        </button>
      </div>
    </form>
  );
}
