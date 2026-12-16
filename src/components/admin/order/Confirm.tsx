"use client";

import { useEffect, useState } from "react";
import { askDiscard } from "@/components/admin/ui";
import { type OrderAction } from "@/lib/order-status";
import { updateOrder, type Order } from "@/lib/orders-db";
import { CourierInput, lastCourier, rememberCourier, useShopCourier } from "./Steps";

export function Confirm({
  action,
  order,
  busy,
  onCancel,
  onConfirm,
  onDirty,
}: {
  action: OrderAction;
  order: Order;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (opts: Parameters<typeof updateOrder>[2]) => void;
  onDirty?: (dirty: boolean) => void;
}) {
  const ships = action.to === "shipped";
  const [carrier, setCarrier] = useState(() => (ships ? lastCourier() : ""));
  useShopCourier(ships ? carrier : "x", setCarrier);
  const [tracking, setTracking] = useState("");
  const [note, setNote] = useState("");
  const [warned, setWarned] = useState(false);
  const dirty = !!(tracking.trim() || note.trim());
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  return (
    <form
      method="dialog"
      onSubmit={(e) => {
        e.preventDefault();
        // shipping without a courier or tracking number: say so once, then go ahead
        if (ships && (!carrier.trim() || !tracking.trim()) && !warned) return setWarned(true);
        if (ships) rememberCourier(carrier);
        onConfirm({ carrier, tracking, note });
      }}
    >
      {action.to === "shipped" && (
        <>
          <h2>Ship {order.order_number}</h2>
          <label className="adm-label">
            Courier
            <CourierInput id="ov-couriers" value={carrier} onChange={(v) => (setCarrier(v), setWarned(false))} />
          </label>
          <label className="adm-label">
            Tracking number
            <input className="adm-input" value={tracking} onChange={(e) => (setTracking(e.target.value), setWarned(false))} />
          </label>
          {warned && (
            <p className="ofm-diff owe" role="status" style={{ margin: 0 }}>
              {!carrier.trim() ? "No courier" : "No tracking number"}
              {!carrier.trim() && !tracking.trim() ? " and no tracking number" : ""}: the customer&apos;s email won&apos;t say how it&apos;s coming. Add it later with Edit tracking, or press {action.label} again to go ahead.
            </p>
          )}
        </>
      )}
      {action.to === "cancelled" && (
        <>
          <h2>Cancel {order.order_number}?</h2>
          <p className="adm-muted" style={{ margin: 0 }}>
            Tracked stock goes back on the shelf. This can&apos;t be undone.
          </p>
          <label className="adm-label">
            Reason (for the timeline)
            <input className="adm-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Customer asked, didn't pay…" />
          </label>
        </>
      )}
      <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="adm-btn" onClick={() => askDiscard(dirty) && onCancel()}>
          Back
        </button>
        <button className={`adm-btn ${action.danger ? "bad" : "pri"}`} disabled={busy}>
          {busy ? "Saving" : action.label}
        </button>
      </div>
    </form>
  );
}
