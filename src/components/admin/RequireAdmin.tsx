"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isAdminDemo } from "@/lib/admin-api";
import { useAuth } from "@/lib/auth";
import { canOpen, roleLabel, useStaff } from "@/lib/staff";
import { useSyncExternalStore } from "react";

// The real gate is row-level security and each admin function's own check
// (0072: the staff role). This gives a customer, a signed-out visitor, or a
// role that doesn't include this page, a plain message instead of a
// confusing empty screen.
export default function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { status, profile, user } = useAuth();
  const { me, reload } = useStaff();
  // a developer trying the screens with sample data (?demo=1, never in production)
  const demo = useSyncExternalStore(() => () => {}, isAdminDemo, () => false);

  if (status === "off" && !demo) {
    return <p className="text-muted">Sign-in isn&apos;t switched on for this site yet, so the admin can&apos;t open. Ask whoever set up the website to connect it.</p>;
  }
  if (!demo && (status === "loading" || (status === "in" && (profile === null || me === null)))) {
    return <p className="text-muted">Loading.</p>;
  }
  if (!demo && status === "out") {
    // sign in, then come straight back to this admin page
    const here = typeof window === "undefined" ? "/admin" : `${window.location.pathname.replace(/^.*?(\/admin)/, "$1")}${window.location.search}`;
    return (
      <div>
        <h1 className="text-3xl">Admin</h1>
        <p className="mt-4 text-muted">Sign in with your staff account to open the admin.</p>
        <Link href={`/account/login?next=${encodeURIComponent(here)}`} className="btn btn-primary mt-6">
          Sign in
        </Link>
      </div>
    );
  }
  if (!demo && me?.failed) {
    return (
      <div>
        <h1 className="text-3xl">Admin</h1>
        <p className="mt-4 text-muted">Couldn&apos;t check your access just now. Check the internet connection, then retry.</p>
        <button type="button" className="btn btn-primary mt-6" onClick={reload}>
          Retry
        </button>
      </div>
    );
  }
  if (!demo && (profile?.role !== "admin" || !me?.role)) {
    return (
      <div>
        <h1 className="text-3xl">Admin</h1>
        <p className="mt-4 text-muted">
          You&apos;re signed in{user?.email ? ` as ${user.email}` : ""}, but this account isn&apos;t on the shop&apos;s team. Ask the owner to add you on the Team page, or sign in with your staff account.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/" className="btn btn-primary">
            Go to the shop
          </Link>
          <Link href="/account" className="btn">
            Your account
          </Link>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}

// inside the admin frame: a page the role doesn't include says so, with the
// menu still there
export function RoleGate({ children }: { children: React.ReactNode }) {
  const { me } = useStaff();
  const path = usePathname() ?? "/admin";
  if (me && !canOpen(me.role, path)) {
    return (
      <div className="adm-role-note">
        <h1 className="text-3xl">Not part of your role</h1>
        <p className="mt-4 text-muted">
          You&apos;re signed in as {roleLabel(me.role)}, which doesn&apos;t include this page. An owner or admin can change your role on the Team page.
        </p>
        <Link href="/admin" className="btn btn-primary mt-6">
          Back to the admin home
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}
