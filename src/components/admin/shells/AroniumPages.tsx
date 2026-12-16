"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { askDiscard, when } from "@/components/admin/ui";
import { deleteRow, listRows, reorder, saveRow, slugify, type Faq, type PageSeo, type SitePage } from "@/lib/content";
import { plainError } from "@/lib/plain-error";
import { ArEmpty, ArGrid, ArScreen, ArSection, ArSwitch, ArToolbar, stdMenu, Tick, useArKeys, type ArCol } from "./aronium-kit";
import { ArField, ArHelp, ArInfo, ArPanel } from "./aronium-help";
import { ArConfirm, ArSubTabs } from "./aronium-d-kit";
import { confirmLeave, Failed, useTabbedForms } from "../kit";

// Storefront • Pages, blog and FAQs, as Aronium lists: Pages | Blog | FAQs |
// Search listings as tabs under the toolbar, each its own grid. A page or a
// post opens in the slide-in panel (the words, then its search listing on
// a second tab); a question opens with its topic and answer; a built-in
// page's search listing opens with its title and description. Put on / take
// off the shop, move, delete (pages asked first; questions at once, with Undo) from the toolbar or right-click.
type Tab = "page" | "post" | "faqs" | "seo";
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const TABS: [Tab, string][] = [
  ["page", "Pages"],
  ["post", "Blog"],
  ["faqs", "FAQs"],
  ["seo", "Search listings"],
];

const tabOf = (t: string | null | undefined): Tab => (TABS.some(([id]) => id === t) ? (t as Tab) : "page");

export default function AroniumPages() {
  // the tab is in the address (?tab=faqs), so the menu and links can open it
  const asked = useSearchParams().get("tab");
  const [tab, setTabState] = useState<Tab>(() => tabOf(asked));
  useTabbedForms();
  const setTab = (t: Tab) => {
    // another tab drops an open, changed panel: ask first
    if (t !== tab && !confirmLeave()) return;
    setTabState(t);
    const u = new URLSearchParams(window.location.search);
    if (t === "page") u.delete("tab");
    else u.set("tab", t);
    window.history.replaceState(null, "", `${window.location.pathname}${u.size ? `?${u}` : ""}`);
  };
  useEffect(() => {
    const go = (e: Event) => setTabState(tabOf((e as CustomEvent<{ tab: string }>).detail.tab));
    window.addEventListener("adm-nav", go);
    return () => window.removeEventListener("adm-nav", go);
  }, []);
  const [help, setHelp] = useState(false);
  const sub = <ArSubTabs label="Pages, blog and FAQs" on={tab} onPick={setTab} tabs={TABS} />;
  return (
    <ArScreen className="ard4">
      {tab === "page" || tab === "post" ? <Writing key={tab} kind={tab} sub={sub} onHelp={() => setHelp(true)} /> : tab === "faqs" ? <Faqs sub={sub} onHelp={() => setHelp(true)} /> : <Seo sub={sub} onHelp={() => setHelp(true)} />}
      <ArHelp open={help} onClose={() => setHelp(false)} title="Pages, blog and FAQs">
        <p>Write the shop&apos;s own pages (About us, policies) and blog posts, answer common questions, and set how the shop&apos;s built-in pages show up in Google.</p>
        <p>New pages and posts start off the shop: put them on when they&apos;re ready. A new question opens empty; Save and show puts it on the FAQ page, first in the list. Click a question to change it. In the words, a blank line starts a new paragraph; ## at the start of a line makes a heading, - a list, **words** bold, and [words](/shop/) a link.</p>
        <p>FAQs show on {BASE}/faq, grouped by topic, in this order.</p>
      </ArHelp>
    </ArScreen>
  );
}

function Writing({ kind, sub, onHelp }: { kind: "page" | "post"; sub: React.ReactNode; onHelp: () => void }) {
  const [all, setAll] = useState<SitePage[] | null>(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState<SitePage | null>(null);
  const [del, setDel] = useState<SitePage | null>(null);
  const load = () =>
    listRows("site_pages").then(
      (l) => {
        setAll(l.filter((p) => p.kind === kind));
        setErr("");
        return l.filter((p) => p.kind === kind);
      },
      (e) => {
        setErr(plainError(e, "Couldn't load the pages. Check the internet connection and try again."));
        return [] as SitePage[];
      },
    );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  const list = all ?? [];
  const picked = list.find((p) => p.id === sel) ?? null;
  const urlOf = (p: SitePage) => `${BASE}/${p.kind === "post" ? "blog" : "pages"}/view/?slug=${p.slug}`;
  const word = kind === "post" ? "post" : "page";

  async function add() {
    const title = kind === "post" ? "New post" : "New page";
    try {
      let slug = slugify(title);
      for (let n = 2; list.some((p) => p.slug === slug); n++) slug = `${slugify(title)}-${n}`;
      const id = await saveRow("site_pages", { kind, slug, title, body: "", is_visible: false });
      const fresh = await load();
      setSel(id);
      setEdit(fresh.find((p) => p.id === id) ?? null);
    } catch (e) {
      toastError(e);
    }
  }
  async function live(p: SitePage, on: boolean) {
    try {
      const { updated_at: _u, published_at: _p, ...row } = p;
      void _u;
      void _p;
      await saveRow("site_pages", { ...row, is_visible: on });
      toast(on ? "Live on the shop" : "Taken off the shop");
      await load();
    } catch (e) {
      toastError(e);
    }
  }
  async function remove(p: SitePage) {
    try {
      await deleteRow("site_pages", p.id);
      setSel(null);
      await load();
    } catch (e) {
      toastError(e);
    }
  }
  useArKeys({ add: () => void add(), del: picked ? () => setDel(picked) : undefined, edit: picked ? () => setEdit(picked) : undefined, refresh: () => void load() });

  const cols: ArCol<SitePage>[] = [
    { k: "title", label: "Title", render: (p) => p.title, sort: (p) => p.title.toLowerCase() },
    { k: "slug", label: "Address", render: (p) => `/${kind === "post" ? "blog" : "pages"}/view/?slug=${p.slug}` },
    ...(kind === "post" ? [{ k: "excerpt", label: "Summary", render: (p: SitePage) => <span className="ard4-clip">{p.excerpt}</span> }] : []),
    { k: "pub", label: "Published", render: (p) => (p.published_at ? when(p.published_at) : ""), sort: (p) => p.published_at ?? "" },
    { k: "on", label: "On the shop", center: true, render: (p) => <Tick on={p.is_visible} /> },
  ];
  const menu = (p: SitePage | null) =>
    stdMenu({
      add: () => void add(),
      addLabel: kind === "post" ? "Write a post" : "New page",
      edit: () => p && setEdit(p),
      del: () => p && setDel(p),
      refresh: () => void load(),
      has: !!p,
      extra: [
        { label: p?.is_visible ? "Take off the shop" : "Put on the shop", onClick: () => p && live(p, !p.is_visible), disabled: !p },
        { label: "Open on the shop", onClick: () => p && window.open(urlOf(p), "_blank", "noreferrer"), disabled: !p?.is_visible },
      ],
    });

  return (
    <>
      <ArToolbar
        tools={[
          { icon: "refresh", label: "Refresh", onClick: () => void load() },
          { icon: "add", label: kind === "post" ? "Write a post" : "New page", onClick: () => void add() },
          { icon: "edit", label: "Edit", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && setEdit(picked) },
          { icon: "del", label: "Delete", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && setDel(picked) },
          { icon: "paid", label: picked?.is_visible ? "Take off" : "Put on shop", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && live(picked, !picked.is_visible) },
          { icon: "open", label: "Open", disabled: !picked?.is_visible, reason: picked ? "Not on the shop yet: put it on first" : "Pick a row in the list first", onClick: () => picked && window.open(urlOf(picked), "_blank", "noreferrer") },
          { icon: "help", label: "Help", onClick: onHelp },
        ]}
      />
      {sub}
      <ArSection title={kind === "post" ? "Blog posts" : "Pages"} n={list.length} />
      {err && all === null ? (
        <Failed error={err} onRetry={() => void load()} />
      ) : all === null ? (
        <p className="ard4-loading">Loading…</p>
      ) : !list.length ? (
        <ArEmpty title={kind === "post" ? "No posts yet" : "No pages yet"} action={kind === "post" ? "Write a post" : "Add a page: start with About us, or your delivery and returns policy"} onAction={() => void add()} />
      ) : (
        <ArGrid cols={cols} rows={list} keyOf={(p) => p.id} sel={sel} onSel={setSel} onOpen={setEdit} menu={menu} className="ars-grid" />
      )}
      {edit && <PagePanel key={edit.id} p={edit} taken={list.filter((x) => x.id !== edit.id).map((x) => x.slug)} url={urlOf(edit)} onClose={() => setEdit(null)} onSaved={load} />}
      <ArConfirm open={!!del} title={`Delete ${del?.title ?? `this ${word}`}?`} onYes={() => del && remove(del)} onClose={() => setDel(null)}>
        <p>It goes for good, and any link to it stops working.</p>
      </ArConfirm>
    </>
  );
}

const PAGE_FIELDS = ["title", "slug", "body", "excerpt", "cover_url", "seo_title", "seo_description"] as const;

function PagePanel({ p, taken, url, onClose, onSaved }: { p: SitePage; taken: string[]; url: string; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const [d, setD] = useState(p);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(p.kind === "post" ? "Post" : "Page");
  const set = (x: Partial<SitePage>) => setD({ ...d, ...x });
  const dirty = PAGE_FIELDS.some((k) => JSON.stringify(d[k]) !== JSON.stringify(p[k]));

  async function save(x: Partial<SitePage> = {}) {
    const next = { ...d, ...x, slug: slugify(d.slug || d.title) };
    if (taken.includes(next.slug)) {
      toastError("Another one already uses that address.");
      return;
    }
    if (next.cover_url && !/^(https:\/\/|\/)/.test(next.cover_url)) {
      toastError("A picture's address starts with / or https://");
      return;
    }
    setBusy(true);
    try {
      const { updated_at: _u, published_at: _p, ...row } = next;
      void _u;
      void _p;
      await saveRow("site_pages", row);
      toast(x.is_visible === true ? "Live on the shop" : x.is_visible === false ? "Taken off the shop" : "Saved");
      await onSaved();
      onClose();
    } catch (e) {
      toastError(e);
    }
    setBusy(false);
  }

  const first = p.kind === "post" ? "Post" : "Page";
  return (
    <ArPanel
      open
      title={p.title}
      width="wide"
      tabs={[first, "Search listing"]}
      tab={tab}
      onTab={setTab}
      canSave={dirty && !busy}
      saveReason={busy ? "Saving" : "Nothing changed yet"}
      onSave={() => save()}
      onClose={onClose}
      dirty={dirty}
      banner={
        <ArInfo>
          {p.is_visible ? (
            <>
              Live on the shop:{" "}
              <a href={url} target="_blank" rel="noreferrer">
                open it ↗
              </a>
            </>
          ) : (
            "Draft: not on the shop."
          )}
        </ArInfo>
      }
    >
      {tab === first ? (
        <>
          <div className="ara-toggles">
            <ArSwitch on={p.is_visible} label="On the shop" disabled={busy} onChange={(on) => save({ is_visible: on })} />
          </div>
          <ArField label="Title">
            <input className="adm-input" maxLength={160} value={d.title} onChange={(e) => set({ title: e.target.value })} />
          </ArField>
          <ArField label="Address" size="mid" hint={`/${p.kind === "post" ? "blog" : "pages"}/view/?slug=${d.slug}`}>
            <input className="adm-input" maxLength={80} value={d.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} />
          </ArField>
          {p.kind === "post" && (
            <>
              <ArField label="Short summary" hint="For the blog list.">
                <input className="adm-input" maxLength={400} value={d.excerpt} onChange={(e) => set({ excerpt: e.target.value })} />
              </ArField>
              <ArField label="Cover picture (optional)">
                <input className="adm-input" maxLength={500} value={d.cover_url} placeholder="https://…" onChange={(e) => set({ cover_url: e.target.value })} />
              </ArField>
            </>
          )}
          <ArField label="Words" hint="A blank line starts a new paragraph. ## at the start of a line makes a heading, - a list, **words** bold, and [words](/shop/) a link.">
            <textarea className="adm-input ard4-body" rows={14} maxLength={60000} value={d.body} onChange={(e) => set({ body: e.target.value })} />
          </ArField>
        </>
      ) : (
        <>
          <ArInfo>What Google shows for this {p.kind === "post" ? "post" : "page"}. Empty: its title and the start of its words.</ArInfo>
          <ArField label={`Title in Google (${d.seo_title.length}/70)`}>
            <input className="adm-input" maxLength={70} value={d.seo_title} placeholder={d.title} onChange={(e) => set({ seo_title: e.target.value })} />
          </ArField>
          <ArField label={`Description in Google (${d.seo_description.length}/170)`}>
            <textarea className="adm-input" rows={3} maxLength={170} value={d.seo_description} placeholder={d.excerpt || d.body.slice(0, 150)} onChange={(e) => set({ seo_description: e.target.value })} />
          </ArField>
        </>
      )}
    </ArPanel>
  );
}

function Faqs({ sub, onHelp }: { sub: React.ReactNode; onHelp: () => void }) {
  const [list, setList] = useState<Faq[] | null>(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState<Faq | null>(null);
  // the open question has unsaved typing (FaqPanel tells)
  const editDirty = useRef(false);
  const load = () =>
    listRows("faqs").then(
      (l) => {
        const sorted = l.slice().sort((a, b) => a.position - b.position);
        setList(sorted);
        setErr("");
        return sorted;
      },
      (e) => {
        setErr(plainError(e, "Couldn't load the questions. Check the internet connection and try again."));
        return [] as Faq[];
      },
    );
  useEffect(() => {
    void load();
  }, []);
  const rows = useMemo(() => list ?? [], [list]);
  const topics = useMemo(() => [...new Set(rows.map((f) => f.topic))], [rows]);
  const i = rows.findIndex((f) => f.id === sel);
  const picked = i >= 0 ? rows[i] : null;

  // a new question: the panel opens empty; nothing is saved until Save
  function add() {
    setEdit({ id: "", topic: topics[0] ?? "General", question: "", answer: "", position: Math.min(0, ...rows.map((f) => f.position)) - 1, is_visible: true } as Faq);
  }
  async function move(k: number, d: number) {
    if (k + d < 0 || k + d >= rows.length) return;
    const was = list;
    const next = rows.slice();
    [next[k], next[k + d]] = [next[k + d], next[k]];
    setList(next);
    // a failure puts the order on screen back as it's saved
    await reorder("faqs", next.map((f) => f.id)).catch((e) => (setList(was), toastError(e)));
  }
  async function show(f: Faq, on: boolean) {
    try {
      await saveRow("faqs", { id: f.id, is_visible: on });
      toast(on ? "Question shown" : "Question hidden", { undo: () => void show({ ...f, is_visible: on }, !on) });
      await load();
    } catch (e) {
      toastError(e);
    }
  }
  // delete at once, with Undo in the notice (it puts the question back as it was)
  async function remove(f: Faq) {
    try {
      await deleteRow("faqs", f.id);
      setSel(null);
      if (edit?.id === f.id) setEdit(null);
      await load();
      const { id: _id, ...back } = f;
      void _id;
      toast(`Deleted "${f.question}"`, { undo: () => void saveRow("faqs", back).then(load, toastError) });
    } catch (e) {
      toastError(e);
    }
  }
  useArKeys({ add: () => void add(), del: picked ? () => void remove(picked) : undefined, edit: picked ? () => setEdit(picked) : undefined, refresh: () => void load() });

  const cols: ArCol<Faq>[] = [
    { k: "pos", label: "#", right: true, render: (f) => rows.indexOf(f) + 1 },
    { k: "topic", label: "Topic", render: (f) => f.topic },
    { k: "q", label: "Question", render: (f) => f.question },
    { k: "a", label: "Answer", render: (f) => <span className="ard4-clip">{f.answer}</span> },
    { k: "on", label: "Shown", center: true, render: (f) => <Tick on={f.is_visible} /> },
  ];
  const menu = (f: Faq | null) => {
    const k = f ? rows.indexOf(f) : -1;
    return stdMenu({
      add: () => void add(),
      addLabel: "New question",
      edit: () => f && setEdit(f),
      del: () => f && void remove(f),
      refresh: () => void load(),
      has: !!f,
      extra: [
        { label: f?.is_visible ? "Hide" : "Show", onClick: () => f && show(f, !f.is_visible), disabled: !f || (!f.is_visible && !f.answer.trim()), reason: f ? "Type an answer first: open the question" : undefined },
        { label: "Move up", onClick: () => move(k, -1), disabled: !f || k === 0 },
        { label: "Move down", onClick: () => move(k, 1), disabled: !f || k === rows.length - 1 },
      ],
    });
  };

  return (
    <>
      <ArToolbar
        tools={[
          { icon: "refresh", label: "Refresh", onClick: () => void load() },
          { icon: "add", label: "New question", onClick: () => void add() },
          { icon: "edit", label: "Edit", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && setEdit(picked) },
          { icon: "del", label: "Delete", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && void remove(picked) },
          { icon: "export", label: "Move up", disabled: !picked || i === 0, reason: !picked ? "Pick a row in the list first" : "Already first", onClick: () => move(i, -1) },
          { icon: "import", label: "Move down", disabled: !picked || i === rows.length - 1, reason: !picked ? "Pick a row in the list first" : "Already last", onClick: () => move(i, 1) },
          { icon: "preview", label: picked?.is_visible ? "Hide" : "Show", disabled: !picked || (!picked.is_visible && !picked.answer.trim()), reason: !picked ? "Pick a row in the list first" : "Type an answer first: open the question", onClick: () => picked && show(picked, !picked.is_visible) },
          { icon: "help", label: "Help", onClick: onHelp },
        ]}
      />
      {sub}
      <ArSection title="Questions" n={rows.length} />
      <p className="ard4-note">Shown on the shop&apos;s FAQ page at {BASE}/faq, grouped by topic. Click a question to change it.</p>
      {err && list === null ? (
        <Failed error={err} onRetry={() => void load()} />
      ) : list === null ? (
        <p className="ard4-loading">Loading…</p>
      ) : !rows.length ? (
        <ArEmpty title="No questions yet" action="Add a question" onAction={() => void add()} />
      ) : (
        // one click opens a question to change it (no double-click needed)
        <ArGrid
          cols={cols}
          rows={rows}
          keyOf={(f) => f.id}
          sel={sel}
          onSel={(k) => {
            // another row while the open question has unsaved typing: ask first
            if (edit && k !== (edit.id || null) && !askDiscard(editDirty.current)) return;
            setSel(k);
            setEdit(rows.find((f) => f.id === k) ?? null);
          }}
          onOpen={setEdit}
          menu={menu}
          className="ars-grid"
        />
      )}
      {edit && <FaqPanel key={edit.id || "new"} f={edit} topics={topics} onDirty={(v) => (editDirty.current = v)} onShow={(on) => show(edit, on)} onClose={() => ((editDirty.current = false), setEdit(null))} onSaved={load} />}
    </>
  );
}

function FaqPanel({ f, topics, onDirty, onShow, onClose, onSaved }: { f: Faq; topics: string[]; onDirty: (dirty: boolean) => void; onShow: (on: boolean) => Promise<void>; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const fresh = !f.id;
  const [d, setD] = useState(f);
  // Shown saves at once on a saved question (with Undo), as on banners and menu links
  const dirty = fresh ? !!(d.question.trim() || d.answer.trim()) : d.topic !== f.topic || d.question !== f.question || d.answer !== f.answer;
  // a question on the FAQ page needs an answer
  const noAnswer = d.is_visible && !d.answer.trim();
  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);
  async function save() {
    try {
      if (fresh) {
        const { id: _id, ...row } = d;
        void _id;
        await saveRow("faqs", { ...row, question: d.question.trim() });
        toast(d.is_visible ? "Question added and shown on the FAQ page" : "Question saved, hidden until you show it");
      } else {
        await saveRow("faqs", { id: d.id, topic: d.topic, question: d.question, answer: d.answer });
        toast("Saved");
      }
      await onSaved();
      onClose();
    } catch (e) {
      toastError(e);
    }
  }
  return (
    <ArPanel
      open
      title={fresh ? "New question" : f.question}
      width="mid"
      canSave={dirty && !!d.question.trim() && !noAnswer}
      saveReason={!d.question.trim() ? "Type the question first" : noAnswer && dirty ? (fresh ? "Type the answer first, or switch Shown off to save it hidden" : "A shown question needs an answer") : "Nothing changed yet"}
      saveLabel={fresh ? (d.is_visible ? "Save and show" : "Save hidden") : "Save"}
      onSave={save}
      onClose={onClose}
      dirty={dirty}
    >
      <datalist id="ar-faq-topics">
        {topics.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <ArField label="Topic" size="mid">
        <input className="adm-input" list="ar-faq-topics" maxLength={60} value={d.topic} onChange={(e) => setD({ ...d, topic: e.target.value })} />
      </ArField>
      <ArField label="Question" invalid={!fresh && !d.question.trim()}>
        <input className="adm-input" maxLength={300} autoFocus={fresh} value={d.question} placeholder="Do you deliver across India?" onChange={(e) => setD({ ...d, question: e.target.value })} />
      </ArField>
      <ArField label="Answer" hint="Plain words; a blank line starts a new paragraph.">
        <textarea className="adm-input" rows={6} maxLength={4000} value={d.answer} onChange={(e) => setD({ ...d, answer: e.target.value })} />
      </ArField>
      <div className="ara-toggles">
        <ArSwitch
          on={d.is_visible}
          label={d.is_visible ? "Shown on the FAQ page" : "Hidden from the FAQ page"}
          disabled={!fresh && !d.is_visible && !f.answer.trim()}
          title={!fresh && !d.is_visible && !f.answer.trim() ? "Type and save an answer first" : undefined}
          onChange={(on) => {
            setD((x) => ({ ...x, is_visible: on }));
            if (!fresh) void onShow(on);
          }}
        />
      </div>
    </ArPanel>
  );
}

// the shop's own pages, by path
const BUILT_IN: [string, string][] = [
  ["/", "Homepage"],
  ["/shop/", "Shop (all products)"],
  ["/blog/", "Blog"],
  ["/faq/", "FAQs"],
  ["/contact/", "Contact"],
  ["/about/", "About"],
];
type SeoRow = PageSeo & { name: string };

function Seo({ sub, onHelp }: { sub: React.ReactNode; onHelp: () => void }) {
  const [rows, setRows] = useState<PageSeo[] | null>(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState<SeoRow | null>(null);
  const load = () =>
    listRows("page_seo").then(
      (r) => {
        setRows(r);
        setErr("");
      },
      (e) => setErr(plainError(e, "Couldn't load the search listings. Check the internet connection and try again.")),
    );
  useEffect(() => {
    void load();
  }, []);
  const list: SeoRow[] = BUILT_IN.map(([path, name]) => ({ ...(rows?.find((r) => r.path === path) ?? { path, title: "", description: "", image_url: "" }), name }));
  const picked = list.find((r) => r.path === sel) ?? null;
  useArKeys({ edit: picked ? () => setEdit(picked) : undefined, refresh: () => void load() });

  const cols: ArCol<SeoRow>[] = [
    { k: "name", label: "Page", render: (r) => r.name },
    { k: "path", label: "Address", render: (r) => r.path },
    { k: "title", label: "Title in Google", render: (r) => r.title || <span className="adm-muted">the shop&apos;s own</span> },
    { k: "desc", label: "Description in Google", render: (r) => <span className="ard4-clip">{r.description || <span className="adm-muted">the shop&apos;s own</span>}</span> },
  ];
  const menu = (r: SeoRow | null) => stdMenu({ edit: () => r && setEdit(r), refresh: () => void load(), has: !!r });

  return (
    <>
      <ArToolbar
        tools={[
          { icon: "refresh", label: "Refresh", onClick: () => void load() },
          { icon: "edit", label: "Edit", disabled: !picked, reason: "Pick a row in the list first", onClick: () => picked && setEdit(picked) },
          { icon: "help", label: "Help", onClick: onHelp },
        ]}
      />
      {sub}
      <ArSection title="Search listings" n={list.length} />
      <p className="ard4-note">What Google shows for the shop&apos;s own pages. Empty: the shop&apos;s own wording. Products, categories and sub-categories have theirs on their own pages.</p>
      {err && rows === null ? <Failed error={err} onRetry={() => void load()} /> : rows === null ? <p className="ard4-loading">Loading…</p> : <ArGrid cols={cols} rows={list} keyOf={(r) => r.path} sel={sel} onSel={setSel} onOpen={setEdit} menu={menu} className="ars-grid" />}
      {edit && <SeoPanel key={edit.path} r={edit} onClose={() => setEdit(null)} onSaved={load} />}
    </>
  );
}

function SeoPanel({ r, onClose, onSaved }: { r: SeoRow; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const { name, ...have } = r;
  const [d, setD] = useState<PageSeo>(have);
  const dirty = d.title !== have.title || d.description !== have.description;
  return (
    <ArPanel
      open
      title={`${name} · ${r.path}`}
      width="mid"
      canSave={dirty}
      saveReason="Nothing changed yet"
      dirty={dirty}
      onSave={() =>
        saveRow("page_seo", d).then(
          async () => {
            toast("Saved: it takes effect with the shop's next update");
            await onSaved();
            onClose();
          },
          (e) => toastError(e),
        )
      }
      onClose={onClose}
    >
      <ArField label={`Title (${d.title.length}/70)`}>
        <input className="adm-input" maxLength={70} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
      </ArField>
      <ArField label={`Description (${d.description.length}/170)`}>
        <textarea className="adm-input" rows={3} maxLength={170} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} />
      </ArField>
    </ArPanel>
  );
}
