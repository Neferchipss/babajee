"use client";

import { useEffect, useState } from "react";
import { Failed, useLeaveGuard } from "@/components/admin/kit";
import { askDiscard } from "@/components/admin/ui";
import { plainError } from "@/lib/plain-error";
import { toast, toastError } from "@/components/admin/Toaster";
import { deleteRow, listRows, reorder, saveRow, uploadBannerImage, type Banner, type Tone } from "@/lib/content";
import "@/components/admin/storefront.css";
import AroniumBanners from "@/components/admin/shells/AroniumBanners";
import { useAdminStyle } from "@/lib/admin-style";

// Storefront > Banners: the homepage's rotating banners (0073). Each has a
// picture (or a plain colour), a heading, a line, a button and where it goes,
// and can run between two dates (a sale, a festival).
const TONES: [Tone, string][] = [
  ["gold", "Gold"],
  ["green", "Green"],
  ["red", "Red"],
  ["ink", "Dark"],
  ["paper", "Paper"],
];
const local = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

export default function BannersPage() {
  return useAdminStyle() === "aronium" ? <AroniumBanners /> : <BannersPageOriginal />;
}

// the fields a person changes: "unsaved" compares only these, so a saved
// banner settles even when the database adds its own (updated_at, position)
const FIELDS = ["title", "subtitle", "image_url", "link_url", "button_label", "tone", "starts_at", "ends_at", "is_visible"] as const;
const same = (a: Banner, b: Banner) => FIELDS.every((k) => (a[k] ?? null) === (b[k] ?? null));
// a new banner starts empty and on the homepage (as in the Aronium design):
// "Save and show" puts it live; untick On the homepage to save it hidden
const NEW: Omit<Banner, "id" | "position"> = { title: "", subtitle: "", image_url: "", link_url: "/shop/", button_label: "Shop now", tone: "gold", starts_at: null, ends_at: null, is_visible: true };

function BannersPageOriginal() {
  const [list, setList] = useState<Banner[] | null>(null);
  const [err, setErr] = useState("");
  // a new banner being written, at the top; nothing is saved until Save
  const [draft, setDraft] = useState<Banner | null>(null);
  const load = () =>
    listRows("site_banners").then(
      (l) => (setErr(""), setList(l.slice().sort((a, b) => a.position - b.position))),
      (e) => setErr(plainError(e, "Couldn't load the banners. Check the internet connection and try again.")),
    );
  useEffect(() => {
    void load();
  }, []);

  function add() {
    // first in the list, where it's being worked on
    const top = Math.min(0, ...(list ?? []).map((b) => b.position)) - 1;
    setDraft({ ...NEW, id: "", position: top });
  }
  async function move(i: number, d: number) {
    if (!list) return;
    const was = list;
    const next = list.slice();
    [next[i], next[i + d]] = [next[i + d], next[i]];
    setList(next);
    try {
      await reorder("site_banners", next.map((b) => b.id));
    } catch (e) {
      // the order on screen goes back to what's saved
      setList(was);
      toastError(e);
    }
  }
  // delete at once, with Undo in the notice (it puts the banner back as it was)
  async function remove(b: Banner) {
    try {
      await deleteRow("site_banners", b.id);
      await load();
      const { id: _id, ...back } = b;
      void _id;
      toast(`Banner "${b.title || "untitled"}" deleted`, { undo: () => void saveRow("site_banners", back).then(load, toastError) });
    } catch (e) {
      toastError(e);
    }
  }

  return (
    <div className="sfm">
      <header className="adm-pagehead">
        <h1>Banners</h1>
        <p>The banners that turn on the homepage, in this order. A banner with dates only shows between them.</p>
      </header>
      {!draft && (
        <button type="button" className="adm-btn pri" style={{ justifySelf: "start", marginBottom: 10 }} onClick={add}>
          + Add a banner
        </button>
      )}
      {err ? (
        <Failed error={err} onRetry={() => void load()} />
      ) : list === null ? (
        <p className="adm-muted">Loading.</p>
      ) : (
        <div className="sfm-list">
          {draft && <BannerEditor key="new" b={draft} first last onMove={() => {}} onDelete={() => setDraft(null)} onChanged={() => (setDraft(null), void load())} />}
          {list.map((b, i) => (
            <BannerEditor key={b.id} b={b} first={i === 0} last={i === list.length - 1} onMove={(d) => move(i, d)} onDelete={() => remove(b)} onChanged={load} />
          ))}
          {!list.length && !draft && <p className="adm-muted">No banners yet.</p>}
        </div>
      )}
    </div>
  );
}

function BannerEditor({ b, first, last, onMove, onDelete, onChanged }: { b: Banner; first: boolean; last: boolean; onMove: (d: number) => void; onDelete: () => void; onChanged: () => void }) {
  const isNew = !b.id;
  const [d, setD] = useState(b);
  // what is saved now; after Save the editor settles until the next change
  const [saved, setSaved] = useState(b);
  const [busy, setBusy] = useState(false);
  const dirty = isNew ? !!d.title.trim() : !same(d, saved);
  useLeaveGuard(isNew ? !same(d, b) : dirty);
  const set = (p: Partial<Banner>) => setD({ ...d, ...p });

  // On the homepage: saves at once, with Undo. With unsaved edits, putting it
  // on saves them too, so the homepage never shows the old words.
  async function show(on: boolean) {
    // a new banner: the tick only says how Save puts it
    if (isNew) return setD((x) => ({ ...x, is_visible: on }));
    if (on && dirty) return save({ is_visible: on });
    setD((x) => ({ ...x, is_visible: on }));
    try {
      await saveRow("site_banners", { id: d.id, is_visible: on });
      setSaved((x) => ({ ...x, is_visible: on }));
      toast(on ? "Banner on the homepage" : "Banner off the homepage", { undo: () => void show(!on) });
      onChanged();
    } catch (e) {
      setD((x) => ({ ...x, is_visible: !on }));
      toastError(e);
    }
  }
  async function save(patch: Partial<Banner> = {}) {
    const next = { ...d, ...patch };
    for (const u of [next.link_url, next.image_url])
      if (u && !/^(https:\/\/|\/)/.test(u)) {
        toastError("Links and pictures start with / (on the shop) or https://");
        return;
      }
    if (next.starts_at && next.ends_at && next.ends_at <= next.starts_at) {
      toastError("The end comes after the start.");
      return;
    }
    setBusy(true);
    try {
      if (isNew) {
        const { id: _id, ...row } = next;
        void _id;
        await saveRow("site_banners", row);
      } else await saveRow("site_banners", next);
      setD(next);
      setSaved(next);
      toast(next.is_visible ? (isNew ? "Banner added and on the homepage" : "Banner saved and on the homepage") : isNew ? "Banner saved, off the homepage until you tick On the homepage" : "Banner saved");
      onChanged();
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
      if (isNew) {
        // a new banner keeps the picture with its other words until Save
        setD((x) => ({ ...x, image_url: url }));
      } else {
        // the upload is the change: it's saved at once (other edits still wait for Save)
        await saveRow("site_banners", { id: d.id, image_url: url });
        setD((x) => ({ ...x, image_url: url }));
        setSaved((x) => ({ ...x, image_url: url }));
        toast(saved.is_visible ? "Picture saved: it's on the homepage now" : "Picture saved");
        onChanged();
      }
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }

  return (
    <article className="adm-card sfm-item">
      <div className="sfm-item-head">
        <label className="adm-small sfm-show">
          <input type="checkbox" checked={d.is_visible} disabled={busy} onChange={(e) => show(e.target.checked)} /> On the homepage
        </label>
        {isNew ? (
          <b className="adm-small">New banner</b>
        ) : (
        <span className="col-move">
          <button type="button" aria-label="Move up" title={first ? "Already first" : "Move up"} disabled={first} onClick={() => onMove(-1)}>
            ↑
          </button>
          <button type="button" aria-label="Move down" title={last ? "Already last" : "Move down"} disabled={last} onClick={() => onMove(1)}>
            ↓
          </button>
        </span>
        )}
      </div>
      <div className="sfm-banner-preview" data-tone={d.tone} style={d.image_url ? { backgroundImage: `url("${d.image_url.replace(/"/g, "")}")` } : undefined}>
        <b>{d.title || "Heading"}</b>
        {d.subtitle && <span>{d.subtitle}</span>}
        {d.button_label && <span className="adm-small">→ {d.button_label}</span>}
      </div>
      <div className="sfm-grid">
        <label className="adm-label">
          Heading
          <input className="adm-input" maxLength={120} value={d.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="adm-label">
          Line under it
          <input className="adm-input" maxLength={240} value={d.subtitle} onChange={(e) => set({ subtitle: e.target.value })} />
        </label>
        <label className="adm-label">
          Button words
          <input className="adm-input" maxLength={40} value={d.button_label} onChange={(e) => set({ button_label: e.target.value })} />
        </label>
        <label className="adm-label">
          Goes to
          <input className="adm-input" maxLength={300} value={d.link_url} placeholder="/shop/bong/" onChange={(e) => set({ link_url: e.target.value })} />
        </label>
        <label className="adm-label">
          Colour
          <select className="adm-input" value={d.tone} onChange={(e) => set({ tone: e.target.value as Tone })}>
            {TONES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="adm-label">
          Picture
          <input className="adm-input" type="file" accept="image/*" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} />
        </label>
        <label className="adm-label">
          Starts (optional)
          <input className="adm-input" type="datetime-local" value={local(d.starts_at)} onChange={(e) => set({ starts_at: e.target.value ? new Date(e.target.value).toISOString() : null })} />
        </label>
        <label className="adm-label">
          Ends (optional)
          <input className="adm-input" type="datetime-local" value={local(d.ends_at)} onChange={(e) => set({ ends_at: e.target.value ? new Date(e.target.value).toISOString() : null })} />
        </label>
      </div>
      <div className="adm-actions">
        <button type="button" className="adm-btn pri" disabled={busy || !dirty} title={dirty ? undefined : isNew ? "Type a heading first" : "Nothing changed yet"} onClick={() => save()}>
          {isNew ? (d.is_visible ? "Save and show" : "Save hidden") : "Save"}
        </button>
        {d.image_url && (
          <button type="button" className="adm-btn" onClick={() => set({ image_url: "" })}>
            Remove picture
          </button>
        )}
        {isNew ? (
          <button type="button" className="adm-btn" disabled={busy} onClick={() => askDiscard(!same(d, b)) && onDelete()}>
            Cancel
          </button>
        ) : (
          <button type="button" className="adm-btn" disabled={busy} title="Delete (you can undo)" onClick={onDelete}>
            Delete
          </button>
        )}
      </div>
    </article>
  );
}
