"use client";

import { useState } from "react";
import { Confirm } from "@/components/admin/kit";
import { toast, toastError } from "@/components/admin/Toaster";
import { trackAllStock } from "@/lib/stock-in/db";

// On Stock, in both designs: when some options aren't counted, one button
// counts them all. It asks first, because they start at 0 and show as sold
// out until stock is added.
export default function CountAll({ n, onDone, className = "inv-countall", btnClass = "adm-btn" }: { n: number; onDone: () => void; className?: string; btnClass?: string }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (n <= 0) return null;
  async function go() {
    setBusy(true);
    try {
      const changed = await trackAllStock();
      toast(`Now counting ${changed} option${changed === 1 ? "" : "s"}. Add stock to the ones you have.`);
      setAsking(false);
      onDone();
    } catch (x) {
      toastError(x);
    }
    setBusy(false);
  }
  return (
    <>
      <p className={className}>
        <span>
          {n} option{n === 1 ? " isn't" : "s aren't"} counted yet, so {n === 1 ? "it never sells" : "they never sell"} out or {n === 1 ? "shows" : "show"} as low.
        </span>{" "}
        <button type="button" className={btnClass} onClick={() => setAsking(true)}>
          Count them all
        </button>
      </p>
      <Confirm
        open={asking}
        title={`Count all ${n} option${n === 1 ? "" : "s"}?`}
        body={`${n === 1 ? "It starts" : "They start"} at 0 and show as sold out until you add stock. Any number typed in for ${n === 1 ? "it" : "them"} before is cleared, and the history notes it.`}
        confirmLabel={busy ? "Starting" : "Yes, count them"}
        danger={false}
        busy={busy}
        onConfirm={() => void go()}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
