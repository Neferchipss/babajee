"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Delta, money, StatusPill, when } from "@/components/admin/ui";
import { analytics, homeCounts, listOrders, openFollowUps, type Analytics, type FollowUp, type HomeCounts, type Order } from "@/lib/orders-db";
import { isoDay } from "@/lib/dates";
import { can, roleLabel, useStaff, type StaffRole } from "@/lib/staff";
import { adminHref, useAdminStyle } from "@/lib/admin-style";
import AroniumDashboard from "@/components/admin/shells/AroniumDashboard";
import { catalogueNote, hello, homeTasks, needsLine } from "@/components/admin/home-tasks";
import { plainError } from "@/lib/plain-error";

// Admin home: today's numbers against yesterday, the work waiting on the
// shop, and the latest orders.
// the home for roles without orders and money (0072): where their work is
export default function AdminHomeByRole() {
  const { me } = useStaff();
  const style = useAdminStyle();
  if (me && !can(me.role, "money")) return <StaffHome role={me.role} />;
  // the Aronium-style design opens on Aronium's own dashboard
  if (style === "aronium") return <AroniumDashboard />;
  return <AdminHome />;
}

function StaffHome({ role }: { role: StaffRole | null }) {
  const links: [string, string, string][] = [
    ...(can(role, "catalog") ? ([["/admin/products", "Products", "Names, photos, descriptions, options, tags"], ["/admin/products/collections", "Collections", "Hand-picked or automatic shelves"], ["/admin/products/reviews", "Reviews", "Approve or hide"], ["/admin/inventory/stock", "Stock", "Counts, low stock, buying prices, purchase bills and suppliers"]] as [string, string, string][]) : []),
    ...(can(role, "look") ? ([["/admin/storefront", "Storefront", "Banners, homepage, menus and the shop's design"]] as [string, string, string][]) : []),
    ...(can(role, "content") ? ([["/admin/storefront/pages", "Pages and blog", "About, policies, posts, FAQs and search listings"]] as [string, string, string][]) : []),
  ];
  return (
    <div>
      <header className="adm-pagehead">
        <h1>Welcome</h1>
        <p>You&apos;re signed in as {roleLabel(role)}. These are the parts of the shop your role looks after.</p>
      </header>
      <div className="staff-home">
        {links.map(([href, label, about]) => (
          <Link key={href} href={adminHref(href)} className="adm-card">
            <b>{label}</b>
            <span className="adm-muted adm-small">{about}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function AdminHome() {
  const [counts, setCounts] = useState<HomeCounts | null>(null);
  const [today, setToday] = useState<Analytics | null>(null);
  const [yday, setYday] = useState<Analytics | null>(null);
  const [recent, setRecent] = useState<Order[]>([]);
  const [err, setErr] = useState("");
  // customers waiting on a follow-up from the shop (0044)
  const [follow, setFollow] = useState<FollowUp[]>([]);
  useEffect(() => {
    openFollowUps().then(setFollow, () => {});
  }, []);

  useEffect(() => {
    const t = isoDay(0);
    const y = isoDay(-1);
    Promise.all([homeCounts(), analytics(t, t), analytics(y, y), listOrders()])
      .then(([c, a, b, o]) => {
        setCounts(c);
        setToday(a);
        setYday(b);
        setRecent(o.slice(0, 6));
      })
      .catch((e) => setErr(plainError(e, "Couldn't load today's figures. Check the internet connection and try again.")));
  }, []);

  const tasks = homeTasks(counts);
  const note = catalogueNote(counts);
  return (
    <div className="adm-home">
      <header className="adm-pagehead">
        <h1>{hello()}</h1>
        <p>{needsLine(counts)}</p>
      </header>
      {err && <p className="adm-err">{err}</p>}

      <div className="adm-metrics five" style={{ marginBottom: 16 }}>
        <Metric label="Sales" now={today?.gross} before={yday?.gross} fmt={money} />
        <Metric label="Orders" now={today?.orders} before={yday?.orders} />
        <Metric label="Visitors" now={today?.sessions} before={yday?.sessions} />
        <Metric
          label="Conversion"
          now={today && today.sessions ? (today.orders / today.sessions) * 100 : undefined}
          before={yday && yday.sessions ? (yday.orders / yday.sessions) * 100 : undefined}
          fmt={(n) => `${n.toFixed(1)}%`}
        />
        <Link href={adminHref("/admin/analytics")} className="adm-metric adm-metric-link">
          <span className="lab">Today vs yesterday</span>
          <span className="go">Full analytics →</span>
        </Link>
      </div>

      <div className="adm-two">
        <section className="adm-card">
          <h2>Pending actions</h2>
          {!counts ? (
            <p className="adm-muted">Loading.</p>
          ) : (
            <div className="adm-tasks">
              {!tasks.some((t) => t.n) && <p className="adm-muted adm-small">All clear.</p>}
              {tasks.filter((t) => t.n).map(({ n, text, href }) => (
                <Link key={href + text} href={adminHref(href)} className="adm-task">
                  <b>{n}</b>
                  <span>{text}</span>
                </Link>
              ))}
              {note && (
                <Link href={adminHref(note.href)} className="adm-muted adm-small adm-task-note">
                  Catalogue: {note.text}. Add prices →
                </Link>
              )}
            </div>
          )}
          {follow.length > 0 && (
            <>
              <h2 style={{ marginTop: 18 }}>Follow-ups</h2>
              <div className="adm-tasks">
                {follow.map((f) => (
                  <Link key={f.id} href={adminHref(`/admin/customers/view?id=${f.profile_id}`)} className="adm-task">
                    <span>
                      <strong>{f.name}</strong>
                      <br />
                      <small className="adm-muted">
                        {f.body.length > 70 ? `${f.body.slice(0, 70)}…` : f.body} · {when(f.created_at).toLowerCase()}
                      </small>
                    </span>
                  </Link>
                ))}
              </div>
            </>
          )}
        </section>

        <section className="adm-card">
          <header>
            <h2>Latest orders</h2>
            <Link href={adminHref("/admin/orders")}>All orders</Link>
          </header>
          {recent.length === 0 ? (
            <p className="adm-muted adm-small">No orders yet. They appear here the moment a customer checks out.</p>
          ) : (
            <div className="adm-tasks">
              {recent.map((o) => (
                <Link key={o.id} href={adminHref(`/admin/orders/view?id=${o.id}`)} className="adm-task">
                  <span>
                    <strong>{o.order_number}</strong> · {o.contact_name}
                    <br />
                    <small className="adm-muted">
                      {when(o.created_at)} · {money(o.total)}
                    </small>
                  </span>
                  <StatusPill status={o.status} />
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function Metric({ label, now, before, fmt = (n: number) => n.toLocaleString("en-IN") }: { label: string; now?: number; before?: number; fmt?: (n: number) => string }) {
  return (
    <div className="adm-metric">
      <div className="lab">{label}</div>
      <div className="val">
        {now === undefined ? "–" : fmt(now)}
        {now !== undefined && before !== undefined && <Delta now={now} before={before} />}
      </div>
    </div>
  );
}
