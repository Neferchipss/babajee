"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast, toastError } from "@/components/admin/Toaster";
import { Dialog } from "@/components/admin/ui";
import { isAdminDemo } from "@/lib/admin-api";
import { plainError } from "@/lib/plain-error";
import { can, ROLES, roleLabel, setStaff, useStaff, type Area, type StaffMember, type StaffRole } from "@/lib/staff";
import { getSupabase } from "@/lib/supabase";
import { ArGrid, ArScreen, ArSwitch, ArToolbar, Tick, useArKeys, type ArCol, type ArMenuItem } from "./aronium-kit";
import { ArField, ArPanel } from "./aronium-help";
import { InfoBox } from "./aronium-b-kit";
import "./aronium-screens-b.css";

// Users & security in the Aronium-style design, as Aronium's two tabs.
// Users: the staff who can open the admin, each with a named role (as the
// Legacy Team page). Add user and Edit slide Aronium's user panel in; access
// is given to a shop account by email, and the panel says so first. Security (?tab=security): which
// access level each screen and operation needs, read from the staff roles
// (lib/staff) and shown in Aronium's blue sections, read only. Babajee's
// extra: "Keep out of visits and analytics" per member (0046/0079), a
// column and a switch in the panel.
export const LEVEL: Record<StaffRole, number> = { frontend: 1, storefront: 3, accounts: 5, admin: 8, owner: 9 };

export default function AroniumUsers() {
  const security = useSearchParams().get("tab") === "security";
  return security ? <Security /> : <Users />;
}

function Users() {
  const { me } = useStaff();
  const [team, setTeam] = useState<StaffMember[] | null>(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [panel, setPanel] = useState<{ m: StaffMember } | null>(null);
  // Add user: the email and role in a line above the list (as the Legacy Team page)
  const [newEmail, setNewEmail] = useState("");
  // a new person starts with the role that can't see money (orders, customers, takings)
  const [newRole, setNewRole] = useState<StaffRole>("storefront");
  const [adding, setAdding] = useState(false);
  const emailBox = useRef<HTMLInputElement>(null);
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  // accounts kept out of visits and analytics (0046), switched here (0079)
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const manage = can(me?.role ?? null, "team");
  const owner = me?.role === "owner";
  const mayGive = (r: StaffRole) => owner || !["owner", "admin"].includes(r);
  const mayChange = (m: StaffMember) => manage && !m.me && mayGive(m.role);

  const load = (): Promise<void> => {
    if (isAdminDemo())
      return Promise.resolve([
        { id: "1", name: "Shop owner", email: "owner@example.com", role: "owner", last_sign_in: new Date().toISOString(), joined: "", me: true },
        { id: "2", name: "Accounts", email: "accounts@example.com", role: "accounts", last_sign_in: null, joined: "", me: false },
      ] as StaffMember[]).then(setTeam);
    const sb = getSupabase();
    if (!sb) return Promise.resolve();
    return Promise.resolve(sb.rpc("admin_team")).then(async ({ data, error }) => {
      if (error) return setErr(plainError(error, "Couldn't load the team. Check the internet connection and try again."));
      const list = ((data ?? []) as StaffMember[]).map((m) => ({ ...m, role: m.role ?? "owner" }));
      setTeam(list);
      const h = await sb.from("profiles").select("id, hidden").in("id", list.map((m) => m.id));
      if (!h.error) setHidden(new Set(((h.data ?? []) as { id: string; hidden: boolean }[]).filter((x) => x.hidden).map((x) => x.id)));
    });
  };
  useEffect(() => {
    void load();
  }, []);
  async function keepOut(m: StaffMember, off: boolean) {
    try {
      const { error } = await getSupabase()!.rpc("admin_set_hidden", { p_profile: m.id, p_hidden: off });
      if (error) throw error;
      setHidden((h) => {
        const n = new Set(h);
        if (off) n.add(m.id);
        else n.delete(m.id);
        return n;
      });
      toast(off ? `${m.name || m.email}'s visits are no longer recorded` : `${m.name || m.email}'s visits are recorded again`);
    } catch (x) {
      toastError(x);
    }
  }

  const picked = team?.find((m) => m.id === sel) ?? null;
  const split = (m: StaffMember) => {
    const parts = (m.name || m.email.split("@")[0]).trim().split(/\s+/);
    return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
  };
  const cols: ArCol<StaffMember>[] = [
    { k: "first", label: "First name", render: (m) => split(m).first, sort: (m) => split(m).first },
    { k: "last", label: "Last name", render: (m) => split(m).last, sort: (m) => split(m).last },
    { k: "email", label: "Email", render: (m) => m.email, sort: (m) => m.email },
    { k: "role", label: "Role", render: (m) => roleLabel(m.role) + (m.me ? " (you)" : ""), sort: (m) => LEVEL[m.role] },
    { k: "active", label: "Active", center: true, render: () => <Tick on /> },
    { k: "hidden", label: "Kept out of analytics", center: true, render: (m) => <Tick on={hidden.has(m.id)} /> },
  ];

  const add = () => manage && emailBox.current?.focus();
  const edit = (m: StaffMember | null) => m && setPanel({ m });
  const del = (m: StaffMember | null) => m && mayChange(m) && setRemoving(m);
  useArKeys({ add, refresh: () => void load(), edit: () => edit(picked), del: () => del(picked) });
  const menu = (m: StaffMember | null): ArMenuItem[] => [
    { label: "Add user", key: "Ctrl+N", disabled: !manage, reason: "Only an owner or admin adds staff", onClick: add },
    "-",
    { label: "Edit", disabled: !m, reason: "Pick a person in the list first", onClick: () => edit(m) },
    "-",
    { label: "Delete", key: "Del", disabled: !m || !mayChange(m), onClick: () => del(m) },
    "-",
    { label: "Refresh", key: "F5", onClick: () => void load() },
  ];

  async function save(email: string, role: StaffRole | null, done: string) {
    try {
      await setStaff(email, role);
      toast(done);
      setPanel(null);
      setRemoving(null);
      await load();
      return true;
    } catch (x) {
      toastError(x);
      return false;
    }
  }

  return (
    <ArScreen>
      <ArToolbar
        tools={[
          { icon: "refresh", label: "Refresh", onClick: () => void load() },
          { icon: "add", label: "Add user", disabled: !manage, reason: "Only an owner or admin adds staff", onClick: add },
          { icon: "edit", label: "Edit", disabled: !picked, reason: "Pick a person in the list first", onClick: () => edit(picked) },
          { icon: "del", label: "Delete", disabled: !picked || !mayChange(picked), reason: !picked ? "Pick a person in the list first" : "You can't remove yourself, or someone with a role above yours", onClick: () => del(picked) },
        ]}
      />
      {err && <p className="adm-err">{err}</p>}
      {manage ? (
        <form
          className="team-add ars-pad aru-add"
          onSubmit={async (e) => {
            e.preventDefault();
            const to = newEmail.trim();
            if (!to || !mayGive(newRole)) return;
            setAdding(true);
            // a failure keeps the email typed, to correct it
            if (await save(to, newRole, `${to} is now ${roleLabel(newRole)}`)) setNewEmail("");
            setAdding(false);
          }}
        >
          <input ref={emailBox} className="adm-input" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="Their email, to add them" aria-label="Email of the person to add" />
          <select className="adm-input" value={newRole} onChange={(e) => setNewRole(e.target.value as StaffRole)} aria-label="Role">
            {ROLES.filter((r) => mayGive(r.id)).map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
          <button className="adm-btn pri" disabled={adding || !newEmail.trim()} title={!newEmail.trim() ? "Type their email first" : undefined}>
            {adding ? "Adding" : "Add user"}
          </button>
          <small className="arf-note">They sign up on the shop first, with that email; their name and password come from that account. {ROLES.find((r) => r.id === newRole)?.about}</small>
        </form>
      ) : (
        <p className="arf-note ars-pad">Your role can see the team but not change it.</p>
      )}
      <p className="arf-note ars-pad">Forgot a password? Staff reset their own from the sign-in page (Forgot password).</p>
      <ArGrid cols={cols} rows={team ?? []} keyOf={(m) => m.id} sel={sel} onSel={setSel} onOpen={edit} menu={menu} />

      {panel && (
        <UserPanel
          key={panel.m.id}
          m={panel.m}
          split={split}
          mayGive={mayGive}
          editable={mayChange(panel.m)}
          hidden={hidden.has(panel.m.id)}
          onHidden={manage ? (off) => void keepOut(panel.m, off) : undefined}
          onClose={() => setPanel(null)}
          onSave={save}
          onRemove={(m) => setRemoving(m)}
        />
      )}
      <Dialog open={removing !== null} onClose={() => setRemoving(null)}>
        {removing && (
          <form
            method="dialog"
            onSubmit={(e) => {
              e.preventDefault();
              void save(removing.email, null, `${removing.email} can no longer open the admin`);
            }}
          >
            <h2>Delete {removing.name || removing.email}?</h2>
            <p className="adm-muted" style={{ margin: 0 }}>
              They keep their shop account but can no longer open the admin.
            </p>
            <div className="adm-actions" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="adm-btn" onClick={() => setRemoving(null)}>
                Cancel
              </button>
              <button className="adm-btn bad">Delete</button>
            </div>
          </form>
        )}
      </Dialog>
    </ArScreen>
  );
}

function UserPanel({
  m,
  split,
  mayGive,
  editable,
  hidden,
  onHidden,
  onClose,
  onSave,
  onRemove,
}: {
  m: StaffMember;
  split: (m: StaffMember) => { first: string; last: string };
  mayGive: (r: StaffRole) => boolean;
  editable: boolean;
  hidden: boolean;
  // switched at once, like the team page's tick (not with Save)
  onHidden?: (off: boolean) => void;
  onClose: () => void;
  onSave: (email: string, role: StaffRole | null, done: string) => Promise<boolean>;
  // Active switched off: the same question as Delete, before anything changes
  onRemove: (m: StaffMember) => void;
}) {
  const email = m.email;
  const [role, setRole] = useState<StaffRole>(m.role);
  // Active off: the same question as Delete, before anything changes
  const [active, setActive] = useState(true);
  const ok = editable && mayGive(role) && (role !== m.role || !active);
  const names = split(m);
  return (
    <ArPanel
      open
      title={names.first || m.email}
      onClose={onClose}
      canSave={ok}
      saveReason={!editable ? "Your role can't change this user" : !mayGive(role) ? "Only an owner can give this role" : "Nothing changed yet"}
      saveLabel="Save"
      dirty={role !== m.role || !active}
      onSave={() => (active ? void onSave(email, role, `${email} is now ${roleLabel(role)}`) : onRemove(m))}
    >
      <div className="arb-fields">
        <ArField label="First name">
          <input className="adm-input" value={names.first} disabled />
        </ArField>
        <ArField label="Last name">
          <input className="adm-input" value={names.last} disabled />
        </ArField>
        <ArField label="Email">
          <input className="adm-input" type="email" readOnly value={email} />
        </ArField>
        <ArField label="Role">
          <select className="adm-input" value={role} disabled={!editable} onChange={(e) => setRole(e.target.value as StaffRole)}>
            {ROLES.map((r) => (
              <option key={r.id} value={r.id} disabled={!mayGive(r.id)}>
                {r.label}
                {mayGive(r.id) ? "" : " (owner only)"}
              </option>
            ))}
          </select>
          <small className="arb-notkept">{ROLES.find((r) => r.id === role)?.about}</small>
          {!mayGive(role) && <small className="arb-bad">Only an owner can give this role.</small>}
        </ArField>
        <div className="arb-toggles">
          <ArSwitch on={active} disabled={!editable} title={m.me ? "You can't switch yourself off" : "Your role can't change this user"} onChange={(v) => setActive(v)} label={active ? "Active" : "Active: off removes their admin access when you Save"} />
          <ArSwitch on={hidden} disabled={!onHidden} title="Only owners and admins can change this" onChange={(v) => onHidden?.(v)} label="Keep out of visits and analytics" />
        </div>
        <small className="arb-notkept">{onHidden ? "Their visits on this device and account aren't counted in Web analytics. Changes at once." : "Only owners and admins can change this."}</small>
        {!editable && <InfoBox>{m.me ? "You can't change your own access." : "Your role can't change this user."}</InfoBox>}
      </div>
    </ArPanel>
  );
}

// Aronium's Security tab, from Babajee's roles: each screen and operation
// with the lowest access level that can use it. Read only here; roles are
// given per user on the Users tab.
const SECTIONS: { name: string; rows: [string, Area, string?][] }[] = [
  {
    name: "General",
    rows: [
      ["Management", "staff", "Opening the admin at all"],
      ["Settings", "settings"],
      ["User profile", "staff"],
      ["Data downloads", "export"],
      ["Delete products", "delete"],
    ],
  },
  {
    name: "Sales",
    rows: [
      ["View all open orders", "money"],
      ["Mark paid / packed / shipped", "money"],
      ["Refund", "money", "Refunds and credit notes"],
      ["Change price", "catalog"],
      ["View sales history", "money"],
      ["Reprint invoice", "money"],
    ],
  },
  {
    name: "Management",
    rows: [
      ["Dashboard", "money"],
      ["Documents", "money"],
      ["Products", "catalog"],
      ["Stock", "catalog"],
      ["Reporting", "money"],
      ["Customers & suppliers", "money"],
      ["Promotions", "catalog"],
      ["Users & security", "team"],
      ["Payment types", "settings_view"],
      ["Countries", "settings_view"],
      ["Tax rates", "catalog"],
      ["Price lists", "catalog"],
      ["My company", "settings_view"],
    ],
  },
  {
    name: "Stock",
    rows: [
      ["Quick inventory", "catalog"],
      ["View cost prices", "catalog"],
    ],
  },
  {
    name: "Online shop",
    rows: [
      ["Storefront look", "look"],
      ["Pages, blog and FAQs", "content"],
      ["Web analytics", "money"],
    ],
  },
];
// the roles that can do it, by name
const whoCan = (a: Area) => ROLES.filter((r) => can(r.id, a)).map((r) => r.label).join(", ");

function Security() {
  const [tick, setTick] = useState(0);
  return (
    <ArScreen>
      <ArToolbar tools={[{ icon: "refresh", label: "Refresh", onClick: () => setTick(tick + 1) }]} />
      <div className="arb-sec ars-pad" key={tick}>
        <h2 className="arb-h">What each role can do</h2>
        <p className="arf-note">Who can do what. It follows each person&apos;s role: change what someone can do by giving them another role on the Users tab.</p>
        {SECTIONS.map((s) => (
          <section key={s.name} className="arb-secbox">
            <h3>{s.name}</h3>
            <div className="arb-secrows">
              {s.rows.map(([label, area, help]) => (
                <div key={label} className="arb-secrow">
                  <span>
                    {label}
                    {help && (
                      <i className="arb-q" title={help} aria-label={help}>
                        ?
                      </i>
                    )}
                  </span>
                  <span className="arb-who">{whoCan(area)}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </ArScreen>
  );
}
