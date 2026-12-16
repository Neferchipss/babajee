"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { when } from "@/components/admin/ui";
import { errText } from "@/lib/orders-db";
import { getSupabase } from "@/lib/supabase";
import AroniumMessages from "@/components/admin/shells/AroniumMessages";
import { useAdminStyle } from "@/lib/admin-style";

// Customers > Messages (0074): what people send from the Contact page. The
// site sends nothing; reply by email or WhatsApp from here, then mark it.
type Msg = { id: string; name: string; email: string; phone: string; topic: string; order_number: string; message: string; status: "open" | "replied" | "closed"; note: string; created_at: string; profile_id: string | null };
const TOPIC: Record<string, string> = { order: "Order", product: "Product", delivery: "Delivery", return: "Return", wholesale: "Wholesale", other: "Other" };
type Tab = "open" | "replied" | "closed";

export default function SupportPage() {
  return useAdminStyle() === "aronium" ? <AroniumMessages /> : <SupportPageOriginal />;
}

function SupportPageOriginal() {
  const [rows, setRows] = useState<Msg[] | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("open");
  // staff notes as typed, so Mark replied / Close keep what was just typed
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const noteOf = (m: Msg) => (drafts[m.id] ?? m.note).trim();
  const load = async () => {
    const sb = getSupabase();
    if (!sb) return;
    const { data, error } = await sb.from("support_messages").select("*").order("created_at", { ascending: false }).limit(500);
    if (error) setErr(errText(error));
    else setRows((data ?? []) as Msg[]);
  };
  useEffect(() => {
    // the rows arrive after the read; nothing is set before it
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, []);

  async function mark(m: Msg, status: Msg["status"], note = noteOf(m), said?: string) {
    try {
      const { error } = await getSupabase()!.from("support_messages").update({ status, note }).eq("id", m.id);
      if (error) throw error;
      setRows((r) => (r ?? []).map((x) => (x.id === m.id ? { ...x, status, note } : x)));
      setDrafts((d) => {
        const next = { ...d };
        delete next[m.id];
        return next;
      });
      toast(said ?? (status === "open" ? "Back to open" : status === "replied" ? "Marked replied" : "Closed"));
    } catch (e) {
      toastError(errText(e));
    }
  }

  const shown = (rows ?? []).filter((m) => m.status === tab);
  const count = (t: Tab) => (rows ?? []).filter((m) => m.status === t).length;
  const wa = (m: Msg) => {
    let d = m.phone.replace(/\D/g, "");
    if (d.length === 10) d = `91${d}`;
    return d.length >= 11 ? `https://wa.me/${d}?text=${encodeURIComponent(`Hi ${m.name.split(" ")[0]}, this is Babajee about your message: `)}` : null;
  };

  return (
    <div>
      <header className="adm-pagehead">
        <h1>Messages</h1>
        <p>From the Contact page. Reply by email or WhatsApp: that marks it replied. Close it when it&apos;s done. The site never sends anything itself.</p>
      </header>
      {err && <p className="adm-err">{err}</p>}
      <div className="adm-chips" role="tablist" style={{ marginBottom: 12 }}>
        {(["open", "replied", "closed"] as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={`adm-chip ${tab === t ? "is-on" : ""}`} onClick={() => setTab(t)}>
            {t === "open" ? "Open" : t === "replied" ? "Replied" : "Closed"} {count(t) > 0 && <b>{count(t)}</b>}
          </button>
        ))}
      </div>
      {rows === null && !err ? (
        <p className="adm-muted">Loading.</p>
      ) : !shown.length ? (
        <p className="adm-empty adm-card">{tab === "open" ? "No open messages." : "None here."}</p>
      ) : (
        <div className="sup-list">
          {shown.map((m) => (
            <article key={m.id} className="adm-card sup-msg">
              <div className="sup-head">
                <span>
                  <b>{m.name}</b> <span className="adm-pill">{TOPIC[m.topic] ?? m.topic}</span>
                  {m.order_number && <span className="adm-muted adm-small"> · order <Link href={`/admin/orders?q=${encodeURIComponent(m.order_number)}`}>{m.order_number}</Link></span>}
                </span>
                <span className="adm-muted adm-small">{when(m.created_at)}</span>
              </div>
              <p className="sup-text">{m.message}</p>
              <div className="adm-small adm-muted">
                <a href={`mailto:${m.email}?subject=${encodeURIComponent("Your message to Babajee")}`}>{m.email}</a>
                {m.phone && ` · ${m.phone}`}
                {m.profile_id && (
                  <>
                    {" · "}
                    <Link href={`/admin/customers/view?id=${m.profile_id}`}>their account</Link>
                  </>
                )}
              </div>
              {/* staff only: what was said back, what's pending */}
              <input
                className="adm-input sup-note"
                value={drafts[m.id] ?? m.note}
                onChange={(e) => setDrafts((d) => ({ ...d, [m.id]: e.target.value }))}
                maxLength={500}
                placeholder="Staff note (only staff see it): what you replied, what's pending"
                aria-label="Staff note"
                onBlur={(e) => {
                  // a button press saves the note itself (with its status)
                  if ((e.relatedTarget as HTMLElement | null)?.closest?.(".sup-msg .adm-actions")) return;
                  const v = e.target.value.trim();
                  if (v !== m.note) void mark(m, m.status, v, "Note saved");
                }}
              />
              <div className="adm-actions">
                {/* replying marks it replied (Reopen if it wasn't sent) */}
                <a className="adm-btn pri" href={`mailto:${m.email}?subject=${encodeURIComponent("Your message to Babajee")}`} onClick={() => m.status === "open" && void mark(m, "replied", noteOf(m), "Marked replied. Reopen it if you didn't send the reply.")}>
                  Reply by email
                </a>
                {wa(m) && (
                  <a className="adm-btn" href={wa(m)!} target="_blank" rel="noreferrer" onClick={() => m.status === "open" && void mark(m, "replied", noteOf(m), "Marked replied. Reopen it if you didn't send the reply.")}>
                    WhatsApp
                  </a>
                )}
                {m.status !== "replied" && (
                  <button type="button" className="adm-btn" onClick={() => mark(m, "replied")}>
                    Mark replied
                  </button>
                )}
                {m.status !== "closed" && (
                  <button type="button" className="adm-btn" onClick={() => mark(m, "closed")}>
                    Close
                  </button>
                )}
                {m.status !== "open" && (
                  <button type="button" className="adm-btn" onClick={() => mark(m, "open")}>
                    Reopen
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
