"use client";

import { useEffect, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { deleteRow, listRows, reorder, saveRow, uploadBannerImage, type Banner, type Tone } from "@/lib/content";
import "@/components/admin/storefront.css";
import { ArEmpty, ArGrid, ArScreen, ArSection, ArSwitch, ArToolbar, stdMenu, Tick, useArKeys, type ArCol } from "./aronium-kit";
import { ArField, ArHelp, ArInfo, ArPanel } from "./aronium-help";
import { Failed } from "../kit";
import { plainError } from "@/lib/plain-error";

// Storefront • Banners as an Aronium list: the homepage's rotating banners
// in the order they turn, a row each. New banner / Edit / Delete (at once, with Undo) / Move up /
// Move down / Show on the homepage from the toolbar and the right-click
// menu; Edit opens Aronium's slide-in panel with a preview, the words, where
// it goes, the colour or picture and the dates it runs between. Showing or
// hiding saves at once (with Undo); the rest waits for Save. New banner
// opens the panel empty: nothing is saved until "Save and show" (or "Save
// hidden" with the switch off), and it goes first in the list. A picture is
// saved the moment it uploads.
const TONES: [Tone, string][] = [
  ["gold", "Gold"],
  ["green", "Green"],
  ["red", "Red"],
  ["ink", "Dark"],
  ["paper", "Paper"],
];
const local = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
const shortDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");

export default function AroniumBanners() {
  const [list, setList] = useState<Banner[] | null>(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState<Banner | null>(null);
  const [help, setHelp] = useState(false);
  const load = () =>
    listRows("site_banners").then(
      (l) => {
        setList(l.slice().sort((a, b) => a.position - b.position));
        setErr("");
      },
      (e) => setErr(plainError(e, "Couldn't load the banners. Check the internet connection and try again.")),
    );
  useEffect(() => {
    void load();
  }, []);

  const rows = list ?? [];
  const i = rows.findIndex((b) => b.id === sel);
  const picked = i >= 0 ? rows[i] : null;

  // a new banner: the panel opens with a draft; nothing is saved until Save
  function add() {
    setEdit({ id: "", title: "", subtitle: "", image_url: "", link_url: "/shop/", button_label: "Shop now", tone: "gold", position: Math.min(0, ...rows.map((b) => b.position)) - 1, is_visible: true, starts_at: null, ends_at: null } as Banner);
  }
  async function move(k: number, d: number) {
    if (k + d < 0 || k + d >= rows.length) return;
    const was = list;
    const next = rows.slice();
    [next[k], next[k + d]] = [next[k + d], next[k]];
    setList(next);
    try {
      await reorder("site_banners", next.map((b) => b.id));
    } catch (e) {
      // the order on screen goes back to what's saved
      setList(was);
      toastError(e);
    }
  }
  async function show(b: Banner, on: boolean) {
    setList((l) => (l ?? []).map((x) => (x.id === b.id ? { ...x, is_visible: on } : x)));
    try {
      await saveRow("site_banners", { id: b.id, is_visible: on });
      toast(on ? "Banner on the homepage" : "Banner off the homepage", { undo: () => void show({ ...b, is_visible: on }, !on) });
    } catch (e) {
      setList((l) => (l ?? []).map((x) => (x.id === b.id ? { ...x, is_visible: !on } : x)));
      toastError(e);
    }
  }
  // delete at once, with Undo in the notice (it puts the banner back as it was)
  async function remove(b: Banner) {
    try {
      await deleteRow("site_banners", b.id);
      setSel(null);
      await load();
      const { id: _id, ...back } = b;
      void _id;
      toast(`Banner "${b.title || "untitled"}" deleted`, { undo: () => void saveRow("site_banners", back).then(load, toastError) });
    } catch (e) {
      toastError(e);
    }
  }
  useArKeys({ add: () => void add(), del: picked ? () => void remove(picked) : undefined, edit: picked ? () => setEdit(picked) : undefined, refresh: () => void load() });

  const cols: ArCol<Banner>[] = [
    { k: "pos", label: "#", right: true, render: (b) => rows.indexOf(b) + 1 },
    { k: "title", label: "Heading", render: (b) => b.title },
    { k: "sub", label: "Line under it", render: (b) => <span className="ard4-clip">{b.subtitle}</span> },
    { k: "btn", label: "Button", render: (b) => b.button_label },
    { k: "link", label: "Goes to", render: (b) => b.link_url },
    { k: "tone", label: "Colour", render: (b) => (b.image_url ? "Picture" : (TONES.find((t) => t[0] === b.tone)?.[1] ?? b.tone)) },
    { k: "start", label: "Starts", render: (b) => shortDate(b.starts_at) },
    { k: "end", label: "Ends", render: (b) => shortDate(b.ends_at) },
    { k: "on", label: "On the homepage", center: true, render: (b) => <Tick on={b.is_visible} /> },
  ];
  const menu = (b: Banner | null) => {
    const k = b ? rows.indexOf(b) : -1;
    return stdMenu({
      add: () => void add(),
      addLabel: "New banner",
      edit: () => b && setEdit(b),
      del: () => b && void remove(b),
      refresh: () => void load(),
      has: !!b,
      extra: [
        { label: b?.is_visible ? "Take off the homepage" : "Show on the homepage", onClick: () => b && show(b, !b.is_visible), disabled: !b },
        { label: "Move up", onClick: () => move(k, -1), disabled: !b || k === 0 },
        { label: "Move down", onClick: () => move(k, 1), disabled: !b || k === rows.length - 1 },
      ],
    });
  };

  return (
    <ArScreen className="ard4">
      <ArToolbar
        tools={[
          { icon: "refresh", label: "Refresh", onClick: () => void load() },
          { icon: "add", label: "New banner", onClick: () => void add() },
          { icon: "edit", label: "Edit", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && setEdit(picked) },
          { icon: "del", label: "Delete", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && void remove(picked) },
          { icon: "export", label: "Move up", disabled: !picked || i === 0, reason: !picked ? "Pick a row in the list first" : "Already first", onClick: () => move(i, -1) },
          { icon: "import", label: "Move down", disabled: !picked || i === rows.length - 1, reason: !picked ? "Pick a row in the list first" : "Already last", onClick: () => move(i, 1) },
          { icon: "preview", label: picked?.is_visible ? "Hide" : "Show", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && show(picked, !picked.is_visible) },
          { icon: "help", label: "Help", onClick: () => setHelp(true) },
        ]}
      />
      <ArSection title="Banners" n={rows.length} />
      {err && list === null ? (
        <Failed error={err} onRetry={() => void load()} />
      ) : list === null ? (
        <p className="ard4-loading">Loading…</p>
      ) : !rows.length ? (
        <ArEmpty title="No banners yet" action="Add a banner" onAction={() => void add()} />
      ) : (
        <ArGrid cols={cols} rows={rows} keyOf={(b) => b.id} sel={sel} onSel={setSel} onOpen={setEdit} menu={menu} className="ars-grid" />
      )}

      {edit && <BannerPanel key={edit.id || "new"} b={edit} shown={(list ?? []).find((x) => x.id === edit.id)?.is_visible ?? edit.is_visible} onClose={() => setEdit(null)} onShow={(on) => show(edit, on)} onSaved={load} />}

      <ArHelp open={help} onClose={() => setHelp(false)} title="Banners">
        <p>The banners that turn on the homepage, in this order: use Move up and Move down to change it. A banner with dates only shows between them.</p>
        <p>Show and Hide save at once, with Undo; switching a banner on with unsaved changes saves them too. A picture is saved as soon as it uploads. Everything else in the editor waits for Save. New banner: fill it in, then Save and show (or switch On the homepage off first to save it hidden). It goes first in the list.</p>
      </ArHelp>
    </ArScreen>
  );
}

// shown: on the homepage now, as the list has it. The switch saves at once, so
// Save never writes it back from when the panel opened.
function BannerPanel({ b, shown, onClose, onShow, onSaved }: { b: Banner; shown: boolean; onClose: () => void; onShow: (on: boolean) => Promise<void>; onSaved: () => Promise<void> | void }) {
  const fresh = !b.id;
  const [d, setD] = useState(b);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Banner>) => setD({ ...d, ...p });
  // what's saved: the banner as it came, with a picture uploaded since
  const [base, setBase] = useState(b);
  const dirty = fresh ? !!d.title.trim() : JSON.stringify({ ...d, is_visible: base.is_visible }) !== JSON.stringify(base);
  // anything typed: closing (and leaving the page) asks first
  const typed = JSON.stringify({ ...d, is_visible: b.is_visible }) !== JSON.stringify({ ...base, is_visible: b.is_visible });

  async function save(turnOn = false) {
    for (const u of [d.link_url, d.image_url])
      if (u && !/^(https:\/\/|\/)/.test(u)) {
        toastError("Links and pictures start with / (on the shop) or https://");
        return;
      }
    if (d.starts_at && d.ends_at && d.ends_at <= d.starts_at) {
      toastError("The end comes after the start.");
      return;
    }
    setBusy(true);
    try {
      if (fresh) {
        const { id: _id, ...row } = d;
        void _id;
        await saveRow("site_banners", row);
        toast(d.is_visible ? "Banner added and on the homepage" : "Banner saved, off the homepage until you switch it on");
      } else {
        const { is_visible: _on, ...row } = d;
        void _on;
        await saveRow("site_banners", turnOn ? { ...row, is_visible: true } : row);
        toast(turnOn ? "Banner saved and on the homepage" : "Banner saved");
      }
      await onSaved();
      onClose();
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }
  async function upload(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    try {
      const url = await uploadBannerImage(f);
      setD((x) => ({ ...x, image_url: url }));
      // the upload is the change: on a saved banner it's kept at once
      if (!fresh) {
        await saveRow("site_banners", { id: b.id, image_url: url });
        setBase((x) => ({ ...x, image_url: url }));
        toast(base.is_visible ? "Picture saved: it's on the homepage now" : "Picture saved");
        void onSaved();
      }
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }

  return (
    <ArPanel
      open
      title={fresh ? "New banner" : b.title || "Banner"}
      width="wide"
      canSave={dirty && !busy}
      saveReason={fresh ? "Type a heading first" : busy ? "Saving" : "Nothing changed yet"}
      saveLabel={fresh ? (d.is_visible ? "Save and show" : "Save hidden") : "Save"}
      onSave={() => void save()}
      onClose={onClose}
      dirty={typed}
    >
      <div className="sfm-banner-preview ard4-preview" data-tone={d.tone} style={d.image_url ? { backgroundImage: `url("${d.image_url.replace(/"/g, "")}")` } : undefined}>
        <b>{d.title || "Heading"}</b>
        {d.subtitle && <span>{d.subtitle}</span>}
        {d.button_label && <span className="adm-small">→ {d.button_label}</span>}
      </div>
      <div className="ara-toggles">
        <ArSwitch
          on={fresh ? d.is_visible : shown}
          label={(fresh ? d.is_visible : shown) ? "On the homepage" : "Off the homepage"}
          disabled={busy}
          onChange={(on) => {
            if (fresh) return setD((x) => ({ ...x, is_visible: on }));
            // switching on with unsaved changes saves them too, so the homepage never shows the old words
            if (on && dirty) void save(true);
            else void onShow(on);
          }}
        />
      </div>
      <ArField label="Heading">
        <input className="adm-input" maxLength={120} value={d.title} onChange={(e) => set({ title: e.target.value })} />
      </ArField>
      <ArField label="Line under it">
        <input className="adm-input" maxLength={240} value={d.subtitle} onChange={(e) => set({ subtitle: e.target.value })} />
      </ArField>
      <ArField label="Button words" size="mid">
        <input className="adm-input" maxLength={40} value={d.button_label} onChange={(e) => set({ button_label: e.target.value })} />
      </ArField>
      <ArField label="Goes to" hint="A page on the shop (/shop/bong/) or https://…">
        <input className="adm-input" maxLength={300} value={d.link_url} placeholder="/shop/bong/" onChange={(e) => set({ link_url: e.target.value })} />
      </ArField>
      <ArField label="Colour" size="mid">
        <select className="adm-input" value={d.tone} onChange={(e) => set({ tone: e.target.value as Tone })}>
          {TONES.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      </ArField>
      <ArField label="Picture" hint={d.image_url ? "A picture is set: it shows instead of the colour." : "None: the colour shows."}>
        <span className="ard4-btnrow">
          <input className="adm-input" type="file" accept="image/*" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
          {d.image_url && (
            <button type="button" className="adm-btn" onClick={() => set({ image_url: "" })}>
              Remove picture
            </button>
          )}
        </span>
      </ArField>
      <ArField label="Starts (optional)" size="mid">
        <input className="adm-input" type="datetime-local" value={local(d.starts_at)} onChange={(e) => set({ starts_at: e.target.value ? new Date(e.target.value).toISOString() : null })} />
      </ArField>
      <ArField label="Ends (optional)" size="mid">
        <input className="adm-input" type="datetime-local" value={local(d.ends_at)} onChange={(e) => set({ ends_at: e.target.value ? new Date(e.target.value).toISOString() : null })} />
      </ArField>
      {d.starts_at && d.ends_at && d.ends_at <= d.starts_at && <ArInfo tone="warn">The end comes after the start.</ArInfo>}
    </ArPanel>
  );
}
