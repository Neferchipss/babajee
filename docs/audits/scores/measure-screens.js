// Screen checks for the admin usability score. Paste into the browser console
// (or a javascript tool) on any page of the running admin, e.g.
// http://localhost:3000/admin?demo=1 . Returns one row per screen and design.
// Five checks per screen; each is pass/fail:
//   contrast  - under 2% of visible text runs below 4.5:1 (3:1 for 18.66px+)
//   targets   - at most 20% of visible controls under 32px tall (desktop)
//   disabled  - no visible disabled button without a title or aria-describedby
//   phoneFit  - at 390px nothing scrolls sideways (page or a table's box)
//   phoneText - every visible input/select/textarea at 390px is 16px or more
(async () => {
  const SCREENS = ["/admin", "/admin/inventory/stock", "/admin/products/new", "/admin/products", "/admin/orders", "/admin/customers"];
  const LOOKS = ["current", "aronium"];
  const lum = (c) => {
    const m = c.match(/[\d.]+/g);
    if (!m) return 1;
    const [r, g, b] = m.slice(0, 3).map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const alpha = (c) => {
    const m = c.match(/[\d.]+/g);
    return m && m.length > 3 ? Number(m[3]) : 1;
  };
  const bgOf = (w, el) => {
    while (el) {
      const b = w.getComputedStyle(el).backgroundColor;
      if (b && alpha(b) > 0.5) return b;
      el = el.parentElement;
    }
    return "rgb(255,255,255)";
  };
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const visible = (w, e) => {
    const r = e.getBoundingClientRect();
    const s = w.getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.1;
  };
  const frame = async (path, width) => {
    const f = document.createElement("iframe");
    f.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:900px;z-index:99999;background:#fff;border:0`;
    f.src = path;
    document.body.appendChild(f);
    await new Promise((r) => (f.onload = r));
    await new Promise((r) => setTimeout(r, 7000));
    return f;
  };
  const out = [];
  for (const look of LOOKS) {
    for (const s of SCREENS) {
      const path = `${s}?demo=1&look=${look}`;
      const f = await frame(path, 1280);
      const w = f.contentWindow, d = f.contentDocument;
      const texts = [...d.querySelectorAll("body *")].filter((e) => visible(w, e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      const bad = texts.filter((e) => {
        const st = w.getComputedStyle(e);
        if (alpha(st.color) < 0.5) return false;
        const big = parseFloat(st.fontSize) >= 18.66;
        const isDisabled = e.closest("button:disabled,[aria-disabled=true]");
        if (isDisabled) return false; // WCAG exempts disabled controls
        return ratio(st.color, bgOf(w, e)) < (big ? 3 : 4.5);
      });
      const ctrls = [...d.querySelectorAll("button,a[href],input,select,textarea,[role=button],[role=tab]")].filter((e) => visible(w, e));
      const small = ctrls.filter((e) => e.getBoundingClientRect().height < 32);
      const silent = [...d.querySelectorAll("button:disabled,[aria-disabled=true]")].filter((e) => visible(w, e) && !e.title && !e.getAttribute("aria-describedby"));
      f.remove();
      const p = await frame(path, 390);
      const pw = p.contentWindow, pd = p.contentDocument;
      const wide = pd.documentElement.scrollWidth > 392 || [...pd.querySelectorAll("table")].some((t) => visible(pw, t) && t.getBoundingClientRect().width > 392);
      const tiny = [...pd.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]),select,textarea")].filter((e) => visible(pw, e) && parseFloat(pw.getComputedStyle(e).fontSize) < 16);
      p.remove();
      const row = {
        look, screen: s,
        contrast: bad.length / Math.max(1, texts.length) < 0.02,
        targets: small.length / Math.max(1, ctrls.length) <= 0.2,
        disabled: silent.length === 0,
        phoneFit: !wide,
        phoneText: tiny.length === 0,
        detail: { lowContrast: `${bad.length}/${texts.length}`, smallTargets: `${small.length}/${ctrls.length}`, silentDisabled: silent.length, phoneWide: wide, smallInputs: tiny.length },
      };
      out.push(row);
    }
  }
  window.__screenScores = out;
  return out;
})();
