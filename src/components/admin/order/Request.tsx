"use client";

import { useEffect, useState } from "react";
import { RefundForm, type RefundInput } from "@/components/admin/OrderForms";
import { toastError } from "@/components/admin/Toaster";
import { askDiscard, money, when } from "@/components/admin/ui";
import { CLOSE_IT, refundedSince, refundThen } from "@/components/admin/order/answer";
import { errText, getOrder, refundsOf, resolveRequest, updateOrder, type Order } from "@/lib/orders-db";

// A customer's cancel or return request answered from the order list, without
// opening the order (both designs): what they asked, then Accept (an unpaid
// order is simply cancelled; a paid one goes to the refund form, filled in
// from the request) or Decline with a reply. Shown inside a Dialog.
export function RequestForm({ order: row, onCancel, onDone, onDirty }: { order: Order; onCancel: () => void; onDone: (said: string) => void; onDirty?: (dirty: boolean) => void }) {
  // the list carries only part of an order: the full one has the line ids the refund needs
  const [o, setO] = useState<Order | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"ask" | "refund" | "decline">("ask");
  const [reply, setReply] = useState("");
  useEffect(() => {
    getOrder(row.id).then(
      (r) => (r ? setO(r) : setErr("This order wasn't found. Reload the list.")),
      (e) => setErr(errText(e)),
    );
  }, [row.id]);
  useEffect(() => onDirty?.(mode === "decline" && !!reply.trim()), [mode, reply, onDirty]);

  const req = o ? (o.order_requests ?? []).find((r) => r.status === "open") : undefined;
  async function run(f: () => Promise<unknown>, said: string) {
    setBusy(true);
    setErr("");
    try {
      const ok = (await f()) !== false;
      onDone(ok ? said : `Refund saved on ${o!.order_number}. The request is still open`);
    } catch (e) {
      // stays open with what was typed
      setErr(errText(e));
      toastError(e);
      setBusy(false);
    }
  }

  if (!o)
    return (
      <div className="pay-form">
        <h2>Request · {row.order_number}</h2>
        <p className={err ? "adm-err" : "adm-muted"}>{err || "Loading the request…"}</p>
        <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="adm-btn" onClick={onCancel}>
            Back
          </button>
        </div>
      </div>
    );
  if (!req)
    return (
      <div className="pay-form">
        <h2>Request · {o.order_number}</h2>
        <p className="adm-muted">There&apos;s no open request on this order any more: it was answered or withdrawn.</p>
        <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="adm-btn" onClick={onCancel}>
            Back
          </button>
        </div>
      </div>
    );

  const items = o.order_items ?? [];
  const left = (o.paid_total ?? 0) - refundsOf(o).amount;
  const canRefund = ["paid", "packed", "shipped", "delivered"].includes(o.status) && left > 0;
  // refunded since they asked (the refund went in, closing didn't): close it, don't refund twice
  const already = refundedSince(o, req);
  const justCancel = o.status === "pending" && req.kind === "cancel";
  const what = req.kind === "cancel" ? "cancellation" : "return";

  if (mode === "refund")
    return (
      <RefundForm
        order={o}
        mode={req.kind === "cancel" ? "refund" : "return"}
        busy={busy}
        onCancel={() => setMode("ask")}
        onDirty={onDirty}
        preset={
          req.kind === "cancel"
            ? { everything: true, restock: true, note: `Cancelled at the customer's request${req.reason ? `: ${req.reason}` : ""}` }
            : { qty: Object.fromEntries(req.items.map((x) => [x.item, x.qty])), restock: true, note: req.reason }
        }
        onSubmit={(r: RefundInput) =>
          void run(() => refundThen(o.id, r, () => resolveRequest(req.id, true, ""), CLOSE_IT), `${req.kind === "cancel" ? "Cancellation" : "Return"} approved · ${money(r.amount)} refunded on ${o.order_number}`)
        }
      />
    );

  return (
    <form
      method="dialog"
      className="pay-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (mode === "decline" && reply.trim()) void run(() => resolveRequest(req.id, false, reply.trim()), `${req.kind === "cancel" ? "Cancellation" : "Return"} request on ${o.order_number} declined`);
      }}
    >
      <h2>
        {o.contact_name} asks to {req.kind === "cancel" ? "cancel" : "return items from"} {o.order_number}
      </h2>
      <p className="adm-muted" style={{ margin: 0 }}>
        {req.kind === "return" &&
          req.items
            .map((x) => {
              const it = items.find((i) => i.id === x.item);
              return `${it?.product_name ?? "An item"}${x.qty > 1 ? ` ×${x.qty}` : ""}`;
            })
            .join(", ") + " · "}
        {req.reason ? `“${req.reason}”` : "No reason given"} · {when(req.created_at)} · order {money(o.total)}, {o.paid_total == null ? "not paid" : "paid"}
      </p>
      {mode === "decline" ? (
        <label className="adm-label">
          Reply to the customer (they see it on their order page)
          <textarea
            className="adm-input"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder={req.kind === "cancel" ? "It's already with the courier. You can return it once it arrives." : "Returns need the item unopened. Get in touch and we'll sort it out."}
            autoFocus
          />
        </label>
      ) : (
        <p className="adm-small" style={{ margin: 0 }}>
          {already > 0 ? `${money(already)} was refunded after they asked. Close the request if that settles it; refunding again gives them more money.` : justCancel ? "Not paid yet: accepting cancels the order and puts the items back in stock." : canRefund ? `Accepting opens the refund, filled in from the request${req.kind === "cancel" ? " (everything, back in stock)" : ""}.` : "Nothing is left to refund on this order, so it can only be declined here. Open the order to sort it out."}
        </p>
      )}
      {err && <p className="adm-err">{err}</p>}
      <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="adm-btn" onClick={() => (mode === "decline" ? askDiscard(!!reply.trim()) && setMode("ask") : onCancel())}>
          Back
        </button>
        {mode === "decline" ? (
          <button className="adm-btn bad" disabled={busy || !reply.trim()} title={reply.trim() ? undefined : "Write a reply first"}>
            {busy ? "Saving" : `Decline the ${what}`}
          </button>
        ) : (
          <>
            <button type="button" className="adm-btn" disabled={busy} onClick={() => setMode("decline")}>
              Decline…
            </button>
            {already > 0 && (
              <button type="button" className="adm-btn pri" disabled={busy} onClick={() => void run(() => resolveRequest(req.id, true, ""), `Request on ${o.order_number} closed`)}>
                {busy ? "Saving" : "Close the request"}
              </button>
            )}
            <button
              type="button"
              className={already > 0 ? "adm-btn" : "adm-btn pri"}
              disabled={busy || (!justCancel && !canRefund)}
              title={!justCancel && !canRefund ? "Nothing left to refund on this order" : undefined}
              onClick={() =>
                justCancel
                  ? void run(async () => {
                      await updateOrder(o.id, "cancelled", { note: `Cancelled at the customer's request${req.reason ? `: ${req.reason}` : ""}`, restock: true });
                      await resolveRequest(req.id, true, "");
                    }, `${o.order_number} cancelled at the customer's request`)
                  : setMode("refund")
              }
            >
              {busy ? "Saving" : justCancel ? "Accept and cancel" : already > 0 ? "Refund more" : req.kind === "cancel" ? "Accept and refund everything" : "Accept and refund"}
            </button>
          </>
        )}
      </div>
    </form>
  );
}
