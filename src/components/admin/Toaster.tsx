"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { plainError } from "@/lib/plain-error";

// Small notices confirming what an admin action did ("Product added",
// "BJ-1005 marked as shipped"). Call toast() from anywhere in the admin;
// the one <Toaster /> in the admin layout shows them, newest at the bottom,
// and lets each fade after a few seconds (errors stay a little longer).
// They live in the layout, so a notice survives moving to another page.
type Tone = "ok" | "bad" | "info";
// undo: a change that saved at once can be put back while the notice shows
type Note = { id: number; text: string; tone: Tone; link?: { label: string; href: string }; undo?: () => void };

const EVENT = "adm-toast";
let next = 1;

export function toast(text: string, opts: { tone?: Tone; link?: { label: string; href: string }; undo?: () => void } = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<Note>(EVENT, { detail: { id: next++, text, tone: opts.tone ?? "ok", link: opts.link, undo: opts.undo } }));
}

// a failure as a notice, in shop words: a message written for people stays as
// it is; the database's own wording becomes what happened and what to do next
export function toastError(e: unknown) {
  toast(plainError(e), { tone: "bad" });
}

export function Toaster() {
  const [notes, setNotes] = useState<Note[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const drop = (id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setNotes((ns) => ns.filter((n) => n.id !== id));
  };
  // a notice with something to do (a link or Undo) stays long enough to read and act on
  const arm = (n: Note) => timers.current.set(n.id, setTimeout(() => drop(n.id), n.link ? 12000 : n.undo ? 8000 : n.tone === "bad" ? 6000 : 3500));

  useEffect(() => {
    const t = timers.current;
    const on = (e: Event) => {
      const n = (e as CustomEvent<Note>).detail;
      // at most three: a plain notice gives way before one with a link or Undo
      setNotes((ns) => {
        if (ns.length < 3) return [...ns, n];
        const plain = ns.findIndex((x) => !x.link && !x.undo);
        const gone = ns[plain >= 0 ? plain : 0];
        clearTimeout(timers.current.get(gone.id));
        timers.current.delete(gone.id);
        return [...ns.filter((x) => x !== gone), n];
      });
      arm(n);
    };
    window.addEventListener(EVENT, on);
    return () => {
      window.removeEventListener(EVENT, on);
      t.forEach(clearTimeout);
    };
    // arm and drop only touch refs and state setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // an open dialog covers everything outside it and takes its clicks, so the
  // notices sit inside it while it's open: otherwise Undo can't be pressed
  const [host, setHost] = useState<Element | null>(null);
  const showing = notes.length > 0;
  useEffect(() => {
    if (!showing) return;
    const find = () => setHost([...document.querySelectorAll("dialog:modal")].pop() ?? null);
    find();
    const seen = new MutationObserver(find);
    seen.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
    return () => seen.disconnect();
  }, [showing]);

  const list = (
    <div className="adm-toasts" role="status" aria-live="polite">
      {notes.map((n) => (
        <div
          key={n.id}
          className={`adm-toast is-${n.tone}`}
          // hovering keeps it up; leaving starts its clock again
          onMouseEnter={() => clearTimeout(timers.current.get(n.id))}
          onMouseLeave={() => arm(n)}
        >
          <span className="adm-toast-icon" aria-hidden="true">
            {n.tone === "bad" ? "!" : n.tone === "info" ? "i" : "✓"}
          </span>
          <span className="adm-toast-text">{n.text}</span>
          {n.link && (
            <Link href={n.link.href} className="adm-toast-link" onClick={() => drop(n.id)}>
              {n.link.label}
            </Link>
          )}
          {n.undo && (
            <button
              type="button"
              className="adm-toast-link"
              onClick={() => {
                n.undo!();
                drop(n.id);
              }}
            >
              Undo
            </button>
          )}
          <button type="button" className="adm-toast-x" aria-label="Dismiss" onClick={() => drop(n.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
  return host ? createPortal(list, host) : list;
}
