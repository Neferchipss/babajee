"use client";

import { useEffect, useState } from "react";
import { Failed, useLeaveGuard } from "@/components/admin/kit";
import { plainError } from "@/lib/plain-error";
import { askDiscard } from "@/components/admin/ui";
import { PagePicker, usePageLinks, type PageLink } from "@/components/admin/page-links";
import { toast, toastError } from "@/components/admin/Toaster";
import { deleteRow, listRows, reorder, saveRow, type MenuLink } from "@/lib/content";
import "@/components/admin/storefront.css";
import AroniumMenus from "@/components/admin/shells/AroniumMenus";
import { useAdminStyle } from "@/lib/admin-style";

// Storefront > Menus (0073): extra links in the shop's header and footer, in
// order, beside the shop's own (Shop, categories, account).
const PLACES: ["header" | "footer", string, string][] = [
  ["header", "Header", "Along the top, after the shop's own links. Keep it to two or three."],
  ["footer", "Footer", "At the bottom of every page: policies, the blog, about us."],
];

export default function MenusPage() {
  return useAdminStyle() === "aronium" ? <AroniumMenus /> : <MenusPageOriginal />;
}

function MenusPageOriginal() {
  const [list, setList] = useState<MenuLink[] | null>(null);
  const links = usePageLinks();
  // a new link being written, at the top of its menu; nothing is saved until Save
  const [draft, setDraft] = useState<{ location: "header" | "footer"; label: string; href: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = () =>
    listRows("site_menus").then(
      (l) => (setErr(""), setList(l.slice().sort((a, b) => a.position - b.position))),
      (e) => setErr(plainError(e, "Couldn't load the menus. Check the internet connection and try again.")),
    );
  useEffect(() => {
    void load();
  }, []);
  useLeaveGuard(!!draft && !!(draft.label.trim() || draft.href.trim()));

  async function add(show: boolean) {
    if (!draft) return;
    const href = draft.href.trim();
    if (!/^(https:\/\/|\/)/.test(href)) return toastError("Pick a page, or type an address starting with / (a page on the shop) or https://");
    setBusy(true);
    try {
      const top = Math.min(0, ...(list ?? []).filter((m) => m.location === draft.location).map((m) => m.position)) - 1;
      await saveRow("site_menus", { location: draft.location, label: draft.label.trim(), href, position: top, is_visible: show });
      toast(show ? `${draft.label.trim()} added to the ${draft.location}` : `${draft.label.trim()} saved, hidden until you tick Shown`);
      setDraft(null);
      await load();
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }
  async function move(location: string, i: number, d: number) {
    const was = list;
    const mine = (list ?? []).filter((m) => m.location === location);
    [mine[i], mine[i + d]] = [mine[i + d], mine[i]];
    setList([...(list ?? []).filter((m) => m.location !== location), ...mine]);
    // a failure puts the order on screen back as it's saved
    await reorder("site_menus", mine.map((m) => m.id)).catch((e) => (setList(was), toastError(e)));
  }
  // delete at once, with Undo in the notice
  async function remove(m: MenuLink) {
    try {
      await deleteRow("site_menus", m.id);
      await load();
      const { id: _id, ...back } = m;
      void _id;
      toast(`${m.label} deleted`, { undo: () => void saveRow("site_menus", back).then(load, toastError) });
    } catch (e) {
      toastError(e);
    }
  }

  return (
    <div className="sfm">
      <header className="adm-pagehead">
        <h1>Menus</h1>
        <p>Links to your pages, blog posts, collections or anywhere else, in the shop&apos;s header and footer.</p>
      </header>
      {err && <Failed error={err} onRetry={() => void load()} />}
      {!err && list === null && <p className="adm-muted">Loading.</p>}
      {list && PLACES.map(([loc, name, about]) => {
        const mine = (list ?? []).filter((m) => m.location === loc);
        const writing = draft?.location === loc ? draft : null;
        const ready = !!writing?.label.trim() && !!writing.href.trim();
        const why = !writing?.label.trim() ? "Type the link's words first" : "Pick the page it goes to first";
        return (
          <section key={loc} className="adm-card sfm-item">
            <h2>{name}</h2>
            <p className="adm-muted adm-small" style={{ margin: 0 }}>
              {about}
            </p>
            {writing ? (
              <div className="sfm-sec-fields sfm-new">
                <input className="adm-input" maxLength={40} autoFocus value={writing.label} aria-label="Words" placeholder="Words, like About us" onChange={(e) => setDraft({ ...writing, label: e.target.value })} />
                <PagePicker links={links} value={writing.href} onPick={(l: PageLink) => setDraft({ ...writing, href: l.href, label: writing.label.trim() ? writing.label : l.label })} />
                <input className="adm-input" maxLength={300} value={writing.href} aria-label="Goes to" placeholder="or type an address: /… or https://…" onChange={(e) => setDraft({ ...writing, href: e.target.value })} />
                <span className="adm-actions">
                  <button type="button" className="adm-btn pri" disabled={busy || !ready} title={ready ? undefined : why} onClick={() => add(true)}>
                    Save and show
                  </button>
                  <button type="button" className="adm-btn" disabled={busy || !ready} title={ready ? undefined : why} onClick={() => add(false)}>
                    Save hidden
                  </button>
                  <button type="button" className="adm-btn" onClick={() => askDiscard(!!(writing.label.trim() || writing.href.trim())) && setDraft(null)}>
                    Cancel
                  </button>
                </span>
              </div>
            ) : (
              <button type="button" className="adm-btn" style={{ justifySelf: "start" }} onClick={() => askDiscard(!!(draft && (draft.label.trim() || draft.href.trim()))) && setDraft({ location: loc, label: "", href: "" })}>
                + Add a link
              </button>
            )}
            {mine.map((m, i) => (
              <MenuRow key={m.id} m={m} links={links} first={i === 0} last={i === mine.length - 1} onMove={(d) => move(loc, i, d)} onDelete={() => remove(m)} onChanged={load} />
            ))}
          </section>
        );
      })}
    </div>
  );
}

function MenuRow({ m, links, first, last, onMove, onDelete, onChanged }: { m: MenuLink; links: PageLink[]; first: boolean; last: boolean; onMove: (d: number) => void; onDelete: () => void; onChanged: () => void }) {
  const [d, setD] = useState(m);
  // what is saved now; only the words and address count as a change
  const [saved, setSaved] = useState(m);
  const dirty = d.label !== saved.label || d.href !== saved.href;
  useLeaveGuard(dirty);
  // Shown: saves at once, on its own, with Undo
  async function show(on: boolean) {
    setD((x) => ({ ...x, is_visible: on }));
    try {
      await saveRow("site_menus", { id: d.id, is_visible: on });
      setSaved((x) => ({ ...x, is_visible: on }));
      toast(on ? `${d.label} shown` : `${d.label} hidden`, { undo: () => void show(!on) });
      onChanged();
    } catch (e) {
      setD((x) => ({ ...x, is_visible: !on }));
      toastError(e);
    }
  }
  async function save(x: Partial<MenuLink> = {}) {
    const next = { ...d, ...x };
    if (!/^(https:\/\/|\/)/.test(next.href)) {
      toastError("A link starts with / (a page on the shop) or https://");
      return;
    }
    try {
      await saveRow("site_menus", next);
      setD(next);
      setSaved(next);
      toast("Saved");
      onChanged();
    } catch (e) {
      toastError(e);
    }
  }
  return (
    <div className="sfm-sec-fields">
      <label className="adm-small sfm-show">
        <input type="checkbox" checked={d.is_visible} onChange={(e) => show(e.target.checked)} /> {d.is_visible ? "Shown" : "Hidden"}
      </label>
      <input className="adm-input" maxLength={40} value={d.label} aria-label="Words" onChange={(e) => setD({ ...d, label: e.target.value })} />
      <PagePicker links={links} value={d.href} onPick={(l) => setD({ ...d, href: l.href })} />
      <input className="adm-input" maxLength={300} value={d.href} aria-label="Goes to" placeholder="/pages/view/?slug=about-us" onChange={(e) => setD({ ...d, href: e.target.value })} />
      <button type="button" className="adm-btn pri" disabled={!dirty} title={dirty ? undefined : "Nothing changed yet"} onClick={() => save()}>
        Save
      </button>
      <span className="col-move">
        <button type="button" aria-label="Move up" title={first ? "Already first" : "Move up"} disabled={first} onClick={() => onMove(-1)}>
          ↑
        </button>
        <button type="button" aria-label="Move down" title={last ? "Already last" : "Move down"} disabled={last} onClick={() => onMove(1)}>
          ↓
        </button>
        <button type="button" aria-label={`Delete ${m.label}`} title="Delete (you can undo)" onClick={onDelete}>
          ×
        </button>
      </span>
    </div>
  );
}
