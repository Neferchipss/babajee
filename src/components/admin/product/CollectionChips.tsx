"use client";

// A product's collections, as chips on its page (both admin designs): tap a
// hand-picked collection to put the product in it (at the end) or take it
// out, at once. Collections that fill themselves from rules show greyed, with
// why. A collection that is off the shop says so.
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { isAdminDemo } from "@/lib/admin-api";
import { listCollectionRules, listCollections, setCollectionProducts, type Collection, type CollectionRules } from "@/lib/collections";
import { errText } from "@/lib/orders-db";

export default function CollectionChips({ productId }: { productId: string }) {
  const [list, setList] = useState<Collection[] | null>(null);
  const [rules, setRules] = useState<Map<string, CollectionRules>>(new Map());
  const [busy, setBusy] = useState("");
  useEffect(() => {
    let live = true;
    Promise.all([listCollections(), listCollectionRules()]).then(
      ([l, r]) => {
        if (!live) return;
        setList(l);
        setRules(r);
      },
      () => live && setList([]),
    );
    return () => {
      live = false;
    };
  }, []);

  async function flip(c: Collection) {
    const inIt = c.product_ids.includes(productId);
    const ids = inIt ? c.product_ids.filter((x) => x !== productId) : [...c.product_ids, productId];
    setBusy(c.id);
    try {
      await setCollectionProducts(c.id, ids);
      setList((l) => (l ?? []).map((x) => (x.id === c.id ? { ...x, product_ids: ids } : x)));
      toast(inIt ? `Taken out of ${c.name}` : `Added to ${c.name}${c.is_visible ? "" : " (that collection is off the shop)"}`);
    } catch (e) {
      toastError(errText(e));
    }
    setBusy("");
  }

  const href = `/admin/products/collections${isAdminDemo() ? "?demo=1" : ""}`;
  // the demo's products are in memory only: the shop's real collections can't hold them
  if (isAdminDemo()) return <small className="adm-muted">Collections are tried on the real shop, not in the demo.</small>;
  if (!list) return <small className="adm-muted">Loading collections…</small>;
  if (!list.length)
    return (
      <small className="adm-muted">
        No collections yet. <Link href={href}>Make one in Collections</Link>.
      </small>
    );
  return (
    <div className="adm-chips" role="group" aria-label="Collections" style={{ flexWrap: "wrap" }}>
      {list.map((c) => {
        const auto = rules.get(c.id)?.mode === "auto";
        const on = c.product_ids.includes(productId);
        return (
          <button
            key={c.id}
            type="button"
            className={`adm-chip ${on ? "is-on" : ""}`}
            aria-pressed={on}
            disabled={auto || busy === c.id}
            title={auto ? "Filled automatically from its rules: change the rules in Collections" : on ? `In ${c.name}: tap to take it out` : `Tap to add it to ${c.name}`}
            onClick={() => void flip(c)}
          >
            {on ? "✓ " : "+ "}
            {c.name}
            {!c.is_visible && <small> (off the shop)</small>}
          </button>
        );
      })}
    </div>
  );
}
