"use client";

import { useEffect, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { deleteRow, listRows, reorder, saveRow, type MenuLink } from "@/lib/content";
import { plainError } from "@/lib/plain-error";
import { ArEmpty, ArGrid, ArScreen, ArSection, ArSwitch, ArToolbar, stdMenu, Tick, useArKeys, type ArCol } from "./aronium-kit";
import { ArField, ArHelp, ArInfo, ArPanel } from "./aronium-help";
import { ArSubTabs } from "./aronium-d-kit";
import { Failed } from "../kit";
import { PagePicker, usePageLinks, type PageLink } from "../page-links";

// Storefront • Menus as an Aronium list: the extra links in the shop's
// header and footer (beside the shop's own: Shop, categories, account),
// Header and Footer as tabs, a row a link in order. New link / Edit /
// Delete / Move up / Move down / Show from the toolbar and right-click;
// Edit slides in the words and where it goes (picked from the shop's pages,
// or typed). New link opens the same panel empty: nothing is saved until
// Save, the link goes first in its menu and is shown unless Shown is
// switched off. Showing saves at once (with Undo); words and links wait for Save.
type Loc = MenuLink["location"];
const PLACES: [Loc, string, string][] = [
  ["header", "Header", "Along the top, after the shop's own links. Keep it to two or three."],
  ["footer", "Footer", "At the bottom of every page: policies, the blog, about us."],
];

export default function AroniumMenus() {
  const [list, setList] = useState<MenuLink[] | null>(null);
  const [err, setErr] = useState("");
  const [loc, setLoc] = useState<Loc>("header");
  const [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState<MenuLink | null>(null);
  const [help, setHelp] = useState(false);
  const links = usePageLinks();
  const load = () =>
    listRows("site_menus").then(
      (l) => {
        setList(l.slice().sort((a, b) => a.position - b.position));
        setErr("");
      },
      (e) => setErr(plainError(e, "Couldn't load the menus. Check the internet connection and try again.")),
    );
  useEffect(() => {
    void load();
  }, []);

  const mine = (list ?? []).filter((m) => m.location === loc);
  const i = mine.findIndex((m) => m.id === sel);
  const picked = i >= 0 ? mine[i] : null;

  // a new link: the panel opens empty and nothing is saved until Save
  function add() {
    setEdit({ id: "", location: loc, label: "", href: "", position: Math.min(0, ...mine.map((m) => m.position)) - 1, is_visible: true } as MenuLink);
  }
  async function move(k: number, d: number) {
    if (k + d < 0 || k + d >= mine.length) return;
    const was = list;
    const next = mine.slice();
    [next[k], next[k + d]] = [next[k + d], next[k]];
    setList([...(list ?? []).filter((m) => m.location !== loc), ...next]);
    // a failure puts the order on screen back as it's saved
    await reorder("site_menus", next.map((m) => m.id)).catch((e) => (setList(was), toastError(e)));
  }
  async function show(m: MenuLink, on: boolean) {
    setList((l) => (l ?? []).map((x) => (x.id === m.id ? { ...x, is_visible: on } : x)));
    try {
      await saveRow("site_menus", { id: m.id, is_visible: on });
      toast(on ? `${m.label} shown` : `${m.label} hidden`, { undo: () => void show({ ...m, is_visible: on }, !on) });
    } catch (e) {
      setList((l) => (l ?? []).map((x) => (x.id === m.id ? { ...x, is_visible: !on } : x)));
      toastError(e);
    }
  }
  // delete at once, with Undo in the notice
  async function remove(m: MenuLink) {
    try {
      await deleteRow("site_menus", m.id);
      setSel(null);
      await load();
      const { id: _id, ...back } = m;
      void _id;
      toast(`${m.label} deleted`, { undo: () => void saveRow("site_menus", back).then(load, toastError) });
    } catch (e) {
      toastError(e);
    }
  }
  useArKeys({ add: () => void add(), del: picked ? () => void remove(picked) : undefined, edit: picked ? () => setEdit(picked) : undefined, refresh: () => void load() });

  const cols: ArCol<MenuLink>[] = [
    { k: "pos", label: "#", right: true, render: (m) => mine.indexOf(m) + 1 },
    { k: "label", label: "Words", render: (m) => m.label },
    { k: "href", label: "Goes to", render: (m) => m.href },
    { k: "on", label: "Shown", center: true, render: (m) => <Tick on={m.is_visible} /> },
  ];
  const menu = (m: MenuLink | null) => {
    const k = m ? mine.indexOf(m) : -1;
    return stdMenu({
      add: () => void add(),
      addLabel: "New link",
      edit: () => m && setEdit(m),
      del: () => m && void remove(m),
      refresh: () => void load(),
      has: !!m,
      extra: [
        { label: m?.is_visible ? "Hide" : "Show", onClick: () => m && show(m, !m.is_visible), disabled: !m },
        { label: "Move up", onClick: () => move(k, -1), disabled: !m || k === 0 },
        { label: "Move down", onClick: () => move(k, 1), disabled: !m || k === mine.length - 1 },
      ],
    });
  };
  const place = PLACES.find((p) => p[0] === loc)!;

  return (
    <ArScreen className="ard4">
      <ArToolbar
        tools={[
          { icon: "refresh", label: "Refresh", onClick: () => void load() },
          { icon: "add", label: "New link", onClick: () => void add() },
          { icon: "edit", label: "Edit", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && setEdit(picked) },
          { icon: "del", label: "Delete", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && void remove(picked) },
          { icon: "export", label: "Move up", disabled: !picked || i === 0, reason: !picked ? "Pick a row in the list first" : "Already first", onClick: () => move(i, -1) },
          { icon: "import", label: "Move down", disabled: !picked || i === mine.length - 1, reason: !picked ? "Pick a row in the list first" : "Already last", onClick: () => move(i, 1) },
          { icon: "preview", label: picked?.is_visible ? "Hide" : "Show", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && show(picked, !picked.is_visible) },
          { icon: "help", label: "Help", onClick: () => setHelp(true) },
        ]}
      />
      <ArSubTabs label="Menus" on={loc} onPick={(l) => (setLoc(l), setSel(null))} tabs={PLACES.map(([id, name]) => [id, name, (list ?? []).filter((m) => m.location === id).length] as const)} />
      <ArSection title={`${place[1]} links`} n={mine.length} />
      <p className="ard4-note">{place[2]}</p>
      {err && list === null ? (
        <Failed error={err} onRetry={() => void load()} />
      ) : list === null ? (
        <p className="ard4-loading">Loading…</p>
      ) : !mine.length ? (
        <ArEmpty title="No links here yet" action="Add a link" onAction={() => void add()} />
      ) : (
        <ArGrid cols={cols} rows={mine} keyOf={(m) => m.id} sel={sel} onSel={setSel} onOpen={setEdit} menu={menu} className="ars-grid" />
      )}

      {edit && <LinkPanel key={edit.id || "new"} m={edit} shown={(list ?? []).find((x) => x.id === edit.id)?.is_visible ?? edit.is_visible} links={links} onClose={() => setEdit(null)} onShow={(on) => show(edit, on)} onSaved={load} />}

      <ArHelp open={help} onClose={() => setHelp(false)} title="Menus">
        <p>Links to your pages, blog posts, collections or anywhere else, in the shop&apos;s header and footer, after the shop&apos;s own links.</p>
        <p>New link: type the words, pick the page it goes to (or type an address starting with / or https://), then Save. It goes first in the menu and shows on the shop, unless you switch Shown off first. Show and Hide save at once, with Undo; changed words and addresses wait for Save.</p>
      </ArHelp>
    </ArScreen>
  );
}

// shown: on the shop now, as the list has it. The switch saves at once, so
// Save never writes it back from when the panel opened.
function LinkPanel({ m, shown, links, onClose, onShow, onSaved }: { m: MenuLink; shown: boolean; links: PageLink[]; onClose: () => void; onShow: (on: boolean) => Promise<void>; onSaved: () => Promise<void> | void }) {
  const fresh = !m.id;
  const [d, setD] = useState(m);
  const dirty = fresh ? !!(d.label.trim() || d.href.trim()) : d.label !== m.label || d.href !== m.href;
  const bad = !/^(https:\/\/|\/)/.test(d.href);
  async function save() {
    if (bad) {
      toastError("Pick a page, or type an address starting with / (a page on the shop) or https://");
      return;
    }
    try {
      if (fresh) {
        const { id: _id, ...row } = d;
        void _id;
        await saveRow("site_menus", { ...row, label: d.label.trim() });
        toast(d.is_visible ? `${d.label.trim()} added to the ${d.location}` : `${d.label.trim()} saved, hidden until you show it`);
      } else {
        const { is_visible: _on, ...row } = d;
        void _on;
        await saveRow("site_menus", row);
        toast("Saved");
      }
      await onSaved();
      onClose();
    } catch (e) {
      toastError(e);
    }
  }
  const why = !d.label.trim() ? "Type the link's words first" : !d.href.trim() ? "Pick the page it goes to first" : "Nothing changed yet";
  return (
    <ArPanel open title={fresh ? "New link" : m.label} width="narrow" canSave={dirty && !!d.label.trim() && !!d.href.trim()} saveReason={why} saveLabel={fresh ? (d.is_visible ? "Save and show" : "Save hidden") : "Save"} onSave={save} onClose={onClose} dirty={dirty}>
      <ArField label="Words" invalid={!fresh && !d.label.trim()}>
        <input className="adm-input" maxLength={40} autoFocus={fresh} value={d.label} placeholder="About us" onChange={(e) => setD({ ...d, label: e.target.value })} />
      </ArField>
      <ArField label="Page">
        <PagePicker links={links} value={d.href} onPick={(l) => setD({ ...d, href: l.href, label: d.label.trim() ? d.label : l.label })} />
      </ArField>
      <ArField label="Or an address" invalid={!!d.href && bad}>
        <input className="adm-input" maxLength={300} value={d.href} placeholder="/pages/view/?slug=about-us or https://…" onChange={(e) => setD({ ...d, href: e.target.value })} />
      </ArField>
      {!!d.href && bad && <ArInfo tone="warn">A link starts with / (a page on the shop) or https://</ArInfo>}
      <div className="ara-toggles">
        <ArSwitch
          on={fresh ? d.is_visible : shown}
          label={(fresh ? d.is_visible : shown) ? "Shown on the shop" : "Hidden from the shop"}
          onChange={(on) => {
            if (fresh) setD((x) => ({ ...x, is_visible: on }));
            else void onShow(on);
          }}
        />
      </div>
    </ArPanel>
  );
}
