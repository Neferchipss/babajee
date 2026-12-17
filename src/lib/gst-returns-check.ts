"use client";

import { useEffect, useState } from "react";
import type { ReturnData } from "./gst-returns-load";
import { errText } from "./orders-db";

// The GST returns screens (both designs): the month you file is last month,
// so that is where they start, and the "check before filing" list is worked
// out as soon as the period is picked, before anything is downloaded. The
// download then uses the same data.

// the first and last day of last month, as yyyy-mm-dd
export function lastMonth() {
  const d = new Date();
  const first = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const last = new Date(d.getFullYear(), d.getMonth(), 0);
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  return { from: iso(first), to: iso(last) };
}

export function useReturnData(from: string, to: string, tick = 0) {
  const ask = `${from}|${to}|${tick}`;
  const [got, setGot] = useState<{ ask: string; d?: ReturnData; err?: string } | null>(null);
  useEffect(() => {
    let live = true;
    import("./gst-returns-load")
      .then((m) => m.loadReturns(from, to))
      .then(
        (d) => live && setGot({ ask, d }),
        (e) => live && setGot({ ask, err: errText(e) }),
      );
    return () => {
      live = false;
    };
  }, [ask, from, to]);
  const now = got?.ask === ask ? got : null;
  // why the GST return can't be downloaded yet, or "": without the shop's GSTIN
  // and state every tax split in it is wrong, and the CA would file it. The
  // checks have to be in first; if they can't be read, so can't the return.
  const blocked = !now ? "Checking the period first" : now.err ? "The period couldn't be checked: press Check again" : now.d?.checks.some((c) => c.blocks) ? "Set the shop's GSTIN and state in Settings first: without them the CGST, SGST and IGST in this file are wrong" : "";
  return { data: now?.d ?? null, err: now?.err ?? "", checking: !now, blocked };
}
