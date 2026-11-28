"use client";

import { useEffect, useRef } from "react";

// Smoke behind the mouse on the shopfront. Soft yellow puffs are laid all
// along the cursor's path (filled in between samples, so a fast flick leaves
// a cloud, not a line). Each takes a little of the hand's speed, slows, swells,
// curls upward and thins away, so it reads as smoke at any speed. Mouse only
// (not touch), and not for people who asked for less motion. It listens on its
// parent, so moving over the words and buttons still draws, while the canvas
// itself takes no clicks.

type Puff = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r0: number; // starting radius
  r1: number; // radius it swells to
  t: number; // born at
  life: number;
  s: number; // curl phase
  rot: number;
  spin: number;
  img: number; // which sprite
};

const GAP = 9; // px between puffs along the path
const MAX_PER_MOVE = 28; // a fast flick spaces them out rather than flooding
const MAX = 320;
const DRAG = 0.93; // per frame at 60fps
const LIFT = 0.045; // upward push per frame
const KEEP = 0.14; // how much of the hand's speed a puff takes
const RATE = 0.75; // the trail runs at the same slowed pace as the wall clips

// an irregular soft blob: a few offset radial glows, so overlapping puffs
// make a lumpy cloud rather than a string of discs
function sprite(seed: number) {
  const n = 96;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = c.getContext("2d")!;
  let r = seed * 9301 + 49297;
  const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 5; i++) {
    const x = n / 2 + (rnd() - 0.5) * n * 0.3;
    const y = n / 2 + (rnd() - 0.5) * n * 0.3;
    const rad = n * (0.22 + rnd() * 0.18);
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, "rgba(244, 202, 92, 0.55)");
    grd.addColorStop(0.5, "rgba(236, 186, 74, 0.22)");
    grd.addColorStop(1, "rgba(230, 176, 64, 0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, n, n);
  }
  return c;
}

export default function SmokeTrail({ on }: { on: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const onRef = useRef(on);
  const puffs = useRef<Puff[]>([]);

  useEffect(() => {
    onRef.current = on;
    if (!on) puffs.current = [];
  }, [on]);

  useEffect(() => {
    const cv = ref.current;
    const host = cv?.parentElement;
    if (!cv || !host) return;
    // desktop only: never on phones, nor the phone (tall) layout on any screen
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const tall = matchMedia("(max-aspect-ratio: 4/5)");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const sprites = [1, 2, 3, 4].map(sprite);

    let dpr = 1;
    const fit = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);
      cv.width = Math.round(cv.clientWidth * dpr);
      cv.height = Math.round(cv.clientHeight * dpr);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(cv);

    let raf = 0;
    let prevT = 0;
    let last: { x: number; y: number; t: number } | null = null;

    const draw = (now: number) => {
      // frame step in 60fps frames, so speed is the same on 120Hz screens
      const k = (prevT ? Math.min((now - prevT) / 16.67, 3) : 1) * RATE;
      prevT = now;
      const list = (puffs.current = puffs.current.filter((p) => now - p.t < p.life));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      const drag = Math.pow(DRAG, k);
      for (const p of list) {
        const a = Math.max(0, (now - p.t) / p.life);
        // curl: a slow sideways swirl as it rises
        p.vx = p.vx * drag + Math.sin(a * 6 + p.s) * 0.06 * k;
        p.vy = p.vy * drag - LIFT * k;
        p.x += p.vx * k;
        p.y += p.vy * k;
        p.rot += p.spin * k;
        const r = p.r0 + (p.r1 - p.r0) * (1 - Math.pow(1 - a, 2));
        // fades in fast, out slowly
        const alpha = Math.min(1, a * 8) * Math.pow(1 - a, 1.4) * 0.5;
        if (alpha <= 0.004) continue;
        ctx.globalAlpha = alpha;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.drawImage(sprites[p.img], -r, -r, r * 2, r * 2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      if (list.length) raf = requestAnimationFrame(draw);
      else {
        raf = 0;
        prevT = 0;
      }
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !onRef.current || tall.matches) return;
      const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const now = performance.now();
      if (!last) {
        last = { x, y, t: now };
        return;
      }
      const dx = x - last.x;
      const dy = y - last.y;
      const dist = Math.hypot(dx, dy);
      if (dist < GAP) return;
      // the hand's speed in px per 60fps frame
      const dt = Math.max(now - last.t, 4) / 16.67;
      const hvx = dx / dt;
      const hvy = dy / dt;
      const n = Math.min(Math.floor(dist / GAP), MAX_PER_MOVE);
      const fast = Math.min(dist / 120, 1);
      const span = Math.min(now - last.t, 60);
      for (let i = 1; i <= n; i++) {
        const f = i / n;
        puffs.current.push({
          x: last.x + dx * f + (Math.random() - 0.5) * 6,
          y: last.y + dy * f + (Math.random() - 0.5) * 6,
          vx: hvx * KEEP * (0.5 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.8,
          vy: hvy * KEEP * (0.5 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.8,
          r0: 7 + Math.random() * 6,
          // faster hands kick up bigger billows
          r1: 26 + Math.random() * 18 + fast * 18,
          // stagger births along the stretch so it reads as laid down over time
          t: now - (1 - f) * span,
          life: (1300 + Math.random() * 900) / RATE,
          s: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 0.02,
          img: (Math.random() * sprites.length) | 0,
        });
      }
      const over = puffs.current.length - MAX;
      if (over > 0) puffs.current.splice(0, over);
      last = { x, y, t: now };
      if (!raf) raf = requestAnimationFrame(draw);
    };
    const leave = () => {
      last = null;
    };

    host.addEventListener("pointermove", move, { passive: true });
    host.addEventListener("pointerleave", leave);
    return () => {
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  return <canvas ref={ref} className="pano-smoke-trail" aria-hidden="true" />;
}
