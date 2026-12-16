"use client";

import { useEffect, useState } from "react";
import { listRows } from "@/lib/content";

// The shop's pages a menu link can go to, for a picker instead of typing an
// address: its own pages, then the pages and blog posts written in Storefront.
export type PageLink = { label: string; href: string };

const BUILT_IN: PageLink[] = [
  { label: "Homepage", href: "/" },
  { label: "Shop (all products)", href: "/shop/" },
  { label: "Blog", href: "/blog/" },
  { label: "FAQs", href: "/faq/" },
  { label: "Contact", href: "/contact/" },
  { label: "About", href: "/about/" },
];

export function usePageLinks(): PageLink[] {
  const [mine, setMine] = useState<PageLink[]>([]);
  useEffect(() => {
    listRows("site_pages").then(
      (l) => setMine(l.map((p) => ({ label: `${p.kind === "post" ? "Blog: " : ""}${p.title}`, href: `/${p.kind === "post" ? "blog" : "pages"}/view/?slug=${p.slug}` }))),
      () => {},
    );
  }, []);
  return [...BUILT_IN, ...mine];
}

// a drop-down of those pages; picking one fills the address (and the words, when they're still empty)
export function PagePicker({ links, value, onPick, className = "adm-input" }: { links: PageLink[]; value: string; onPick: (l: PageLink) => void; className?: string }) {
  const known = links.find((l) => l.href === value);
  return (
    <select
      className={className}
      aria-label="Pick a page"
      value={known ? known.href : ""}
      onChange={(e) => {
        const l = links.find((x) => x.href === e.target.value);
        if (l) onPick(l);
      }}
    >
      <option value="">{known ? "" : value ? "Another address" : "Pick a page…"}</option>
      {links.map((l) => (
        <option key={l.href} value={l.href}>
          {l.label}
        </option>
      ))}
    </select>
  );
}
