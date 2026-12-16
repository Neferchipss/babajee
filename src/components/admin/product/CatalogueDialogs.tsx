"use client";

// The catalogue's two delete dialogs, shared by both admin designs (the
// Aronium one passes aronium for its square dialog style):
//   DeleteProductsDialog  checks first which products can't go (ordered, or on
//                         a stock bill) and offers "Archive instead" in one
//                         click; several go one by one, and any that can't be
//                         deleted are archived, never stopping the rest.
//   DeleteCategoryDialog  a category with products offers to move them all to
//                         another category and then delete it.
import { useEffect, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { Dialog } from "@/components/admin/ui";
import type { adminApi } from "@/lib/admin-api";
import { ProductOrdered, type AdminCategory, type AdminProduct, type ProductUse } from "@/lib/admin-data";
import { errText } from "@/lib/orders-db";

type Api = ReturnType<typeof adminApi>;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function DeleteProductsDialog({
  list,
  api,
  aronium = false,
  onClose,
  onDone,
}: {
  list: AdminProduct[] | null;
  api: Api;
  aronium?: boolean;
  onClose: () => void;
  // what happened: deleted ids, archived ids
  onDone: (r: { gone: string[]; archived: string[] }) => void;
}) {
  const [got, setGot] = useState<{ key: string; uses: Map<string, ProductUse> } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = list?.map((p) => p.id).join(",") ?? "";
  // null while the check for this list is out
  const uses = got?.key === key ? got.uses : null;
  useEffect(() => {
    if (!key) return;
    let live = true;
    api.productUses(key.split(",")).then(
      (m) => live && setGot({ key, uses: m }),
      () => live && setGot({ key, uses: new Map() }),
    );
    return () => {
      live = false;
    };
  }, [api, key]);

  const kept = (list ?? []).filter((p) => uses?.has(p.id));
  const free = (list ?? []).filter((p) => !uses?.has(p.id));
  const one = list?.length === 1 ? list[0] : null;
  const why = (p: AdminProduct) => (uses?.get(p.id) === "bills" ? "is on a stock bill" : "has been ordered");

  async function go(mode: "delete" | "archive") {
    if (!list) return;
    setBusy(true);
    const gone: string[] = [];
    const archived: string[] = [];
    const failed: string[] = [];
    for (const p of mode === "archive" ? [] : free) {
      try {
        await api.deleteProduct(p);
        gone.push(p.id);
      } catch (e) {
        // found to be in use after all: archive it rather than stop
        if (e instanceof ProductOrdered) kept.push(p);
        else failed.push(`${p.name}: ${errText(e)}`);
      }
    }
    for (const p of mode === "archive" ? list : kept) {
      try {
        if (p.status !== "archived") await api.setProductStatus(p, "archived");
        archived.push(p.id);
      } catch (e) {
        failed.push(`${p.name}: ${errText(e)}`);
      }
    }
    const nameOf = (id: string) => list.find((p) => p.id === id)?.name ?? "";
    const said = [
      gone.length && (gone.length === 1 ? `${nameOf(gone[0])} deleted` : `${gone.length} products deleted`),
      archived.length && (archived.length === 1 ? `${nameOf(archived[0])} archived${mode === "delete" ? " (it has orders or stock bills)" : ""}` : `${archived.length} archived${mode === "delete" ? " (they have orders or stock bills)" : ""}`),
    ].filter(Boolean);
    if (said.length) toast(`${said.join(", ")}.`);
    if (failed.length) toastError(`Not done: ${failed.join("; ")}`);
    setBusy(false);
    onDone({ gone, archived });
  }

  const btn = (label: string, cls: string, onClick: () => void) => (
    <button type="button" className={`adm-btn ${cls}`} disabled={busy || !uses} onClick={onClick}>
      {label}
    </button>
  );
  return (
    <Dialog open={list !== null} onClose={() => !busy && onClose()}>
      {list && (
        <div className={aronium ? "ara-dlg" : ""} style={aronium ? undefined : { display: "grid", gap: 12 }}>
          <h2>{one && uses && kept.length ? `Archive ${one.name} instead?` : one ? `Delete ${one.name}?` : `Delete ${list.length} products?`}</h2>
          {!uses ? (
            <p className="adm-muted">Checking for orders and stock bills…</p>
          ) : one && kept.length ? (
            <p className={aronium ? "ara-help" : "adm-muted"} style={{ margin: 0 }}>
              {one.name} {why(one)}, so it can&apos;t be deleted. Archive it instead: it leaves the shop and the everyday list, and stays with its orders and bills.
            </p>
          ) : (
            <>
              <p className={aronium ? "ara-help" : "adm-muted"} style={{ margin: 0 }}>
                {free.length > 0 && <>{free.length === list.length ? (one ? "It goes" : "They go") : `${plural(free.length, "product")} go`} for good, with options and photos. This can&apos;t be undone. </>}
                {kept.length > 0 && <>{plural(kept.length, "has", "have")} orders or stock bills ({kept.slice(0, 3).map((p) => p.name).join(", ")}{kept.length > 3 ? "…" : ""}), so {kept.length === 1 ? "it is" : "they are"} archived instead.</>}
              </p>
              <p className="adm-muted adm-small" style={{ margin: 0 }}>
                To take {one ? "it" : "them"} off the shop but keep {one ? "it" : "them"}, archive instead.
              </p>
            </>
          )}
          <div className={aronium ? "ara-btns" : "adm-actions"} style={aronium ? undefined : { justifyContent: "flex-end" }}>
            <button type="button" className="adm-btn" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            {btn(one && kept.length ? `Archive ${one.name}` : "Archive instead", one && kept.length ? "pri" : "", () => void go("archive"))}
            {free.length > 0 &&
              btn(busy ? "Working" : kept.length ? `Delete ${free.length}, archive ${kept.length}` : "Delete", "bad", () => void go("delete"))}
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function DeleteCategoryDialog({
  cat,
  categories,
  products,
  api,
  aronium = false,
  word = "category",
  onClose,
  onDone,
}: {
  cat: AdminCategory | null;
  categories: AdminCategory[];
  // its products, archived ones included
  products: AdminProduct[];
  api: Api;
  aronium?: boolean;
  word?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const others = categories.filter((c) => c.id !== cat?.id);
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const target = to || others[0]?.id || "";
  const n = products.length;
  const archived = products.filter((p) => p.status === "archived").length;

  async function go() {
    if (!cat) return;
    setBusy(true);
    try {
      // the move and the delete together: if it fails, nothing has moved
      if (n) await api.deleteCategoryMoving(cat.id, target, products.map((p) => p.id));
      else await api.deleteCategory(cat.id);
      toast(n ? `${plural(n, "product")} moved to ${others.find((c) => c.id === target)?.name}; ${cat.name} deleted` : `${cat.name} deleted`);
      onDone();
    } catch (e) {
      toastError(errText(e));
    }
    setBusy(false);
  }

  return (
    <Dialog open={cat !== null} onClose={() => !busy && onClose()}>
      {cat && (
        <div className={aronium ? "ara-dlg" : ""} style={aronium ? undefined : { display: "grid", gap: 12 }}>
          <h2>Delete {cat.name}?</h2>
          {n ? (
            <>
              <p className={aronium ? "ara-help" : "adm-muted"} style={{ margin: 0 }}>
                It has {plural(n, "product")}
                {archived ? ` (${archived} of them archived, so not in the everyday list)` : ""}. They move to another {word} first; their sub-categories of {cat.name} drop off. Its own sub-categories go with it.
              </p>
              {others.length ? (
                <label className="adm-label">
                  Move them to
                  <select className="adm-input" value={target} onChange={(e) => setTo(e.target.value)}>
                    {others.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                // the only one: say why it can't go, here, not only on the button
                <p className={aronium ? "ara-help" : "adm-err"} role="alert" style={{ margin: 0 }}>
                  It&apos;s the only {word}, so there&apos;s nowhere to move its products. Add another {word} first, then delete this one.
                </p>
              )}
            </>
          ) : (
            <p className={aronium ? "ara-help" : "adm-muted"} style={{ margin: 0 }}>
              It has no products. Its sub-categories go with it. This can&apos;t be undone.
            </p>
          )}
          <div className={aronium ? "ara-btns" : "adm-actions"} style={aronium ? undefined : { justifyContent: "flex-end" }}>
            <button type="button" className="adm-btn" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="adm-btn bad" disabled={busy || (n > 0 && !target)} title={n > 0 && !target ? `Add another ${word} first, to move the products to` : undefined} onClick={() => void go()}>
              {busy ? "Working" : n ? `Move ${plural(n, "product")} to ${others.find((c) => c.id === target)?.name ?? "…"} and delete` : "Delete"}
            </button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
