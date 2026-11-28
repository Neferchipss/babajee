// The walk in ends in golden smoke; this clears it. The film's last frame is
// held on a canvas over the shop and eaten away through a cloudy mask: soft
// holes open from the bottom up while what's left drifts up and swells, so the
// shop comes through the smoke rather than fading in behind it.
//
// The mask is a small field of value noise (a few octaves), thresholded a
// little more each frame and scaled up smooth, so its edges stay soft.

const MASK = 160; // mask cells across the screen's long side

function noiseField(w: number, h: number) {
  const out = new Float32Array(w * h);
  let amp = 1;
  let total = 0;
  for (let cell = 48; cell >= 6; cell /= 2) {
    const gw = Math.ceil(w / cell) + 2;
    const gh = Math.ceil(h / cell) + 2;
    const g = new Float32Array(gw * gh).map(() => Math.random());
    for (let y = 0; y < h; y++) {
      const fy = y / cell;
      const y0 = fy | 0;
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < w; x++) {
        const fx = x / cell;
        const x0 = fx | 0;
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const a = g[y0 * gw + x0] + (g[y0 * gw + x0 + 1] - g[y0 * gw + x0]) * sx;
        const b = g[(y0 + 1) * gw + x0] + (g[(y0 + 1) * gw + x0 + 1] - g[(y0 + 1) * gw + x0]) * sx;
        out[y * w + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  // stretched to the full 0..1: averaged octaves bunch up round the middle,
  // which would clear most of the smoke in one go
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < out.length; i++) {
    out[i] /= total;
    if (out[i] < lo) lo = out[i];
    if (out[i] > hi) hi = out[i];
  }
  for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo || 1);
  return out;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Hold the video's current frame over the screen and clear it away like smoke. */
export function clearSmoke(cv: HTMLCanvasElement, video: HTMLVideoElement, ms = 2000): Promise<void> {
  return new Promise((resolve) => {
    const ctx = cv.getContext("2d");
    // shown first: hidden, it has no size to measure
    cv.dataset.on = "";
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const W = cv.clientWidth;
    const H = cv.clientHeight;
    if (!ctx || !vw || !vh || !W || !H) {
      delete cv.dataset.on;
      return resolve();
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);

    // the frame, as object-fit: cover showed it
    const frame = document.createElement("canvas");
    frame.width = cv.width;
    frame.height = cv.height;
    const fc = frame.getContext("2d")!;
    const sc = Math.max(cv.width / vw, cv.height / vh);
    const dw = vw * sc;
    const dh = vh * sc;
    fc.drawImage(video, (cv.width - dw) / 2, (cv.height - dh) / 2, dw, dh);
    // and as pure haze: the same frame, blurred past its details
    const haze = document.createElement("canvas");
    haze.width = cv.width;
    haze.height = cv.height;
    const hc = haze.getContext("2d")!;
    hc.filter = `blur(${Math.round(Math.max(cv.width, cv.height) / 40)}px)`;
    hc.drawImage(frame, 0, 0);
    hc.filter = "none";

    // the mask, and a field twice its height for the smoke to drift through
    const long = Math.max(W, H);
    const mw = Math.max(16, Math.round((MASK * W) / long));
    const mh = Math.max(16, Math.round((MASK * H) / long));
    const field = noiseField(mw, mh * 2);
    const mask = document.createElement("canvas");
    mask.width = mw;
    mask.height = mh;
    const mc = mask.getContext("2d")!;
    const img = mc.createImageData(mw, mh);
    for (let i = 0; i < mw * mh; i++) {
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = 255;
    }

    const draw = (t: number) => {
      // the threshold sweeps past every value: all smoke at 0, none at 1
      const edge = -0.2 + t * 1.75;
      const rise = Math.round(t * mh * 0.6); // the field slides up as it clears
      for (let y = 0; y < mh; y++) {
        // the top holds longest: smoke clears from the bottom up
        const bias = (1 - y / mh) * 0.38;
        const row = (y + rise) * mw;
        for (let x = 0; x < mw; x++) {
          const v = field[row + x] + bias;
          img.data[(y * mw + x) * 4 + 3] = 255 * smooth(edge - 0.16, edge + 0.16, v);
        }
      }
      mc.putImageData(img, 0, 0);

      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, cv.width, cv.height);
      // the smoke billows: it swells and lifts as it thins
      const s = 1 + 0.1 * t;
      ctx.save();
      ctx.translate(cv.width / 2, cv.height / 2 - cv.height * 0.06 * t);
      ctx.scale(s, s);
      // the door and the signs melt into the haze first, then the haze clears
      ctx.drawImage(haze, -cv.width / 2, -cv.height / 2);
      ctx.globalAlpha = 1 - smooth(0, 0.3, t);
      ctx.drawImage(frame, -cv.width / 2, -cv.height / 2);
      ctx.globalAlpha = 1;
      ctx.restore();
      ctx.globalCompositeOperation = "destination-in";
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(mask, 0, 0, cv.width, cv.height);
      ctx.globalCompositeOperation = "source-over";
    };

    draw(0);
    const t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / ms);
      // eased in and out: it gathers itself, thins, and the last wisps linger
      draw(t * t * (3 - 2 * t));
      if (t < 1) requestAnimationFrame(step);
      else {
        delete cv.dataset.on;
        ctx.clearRect(0, 0, cv.width, cv.height);
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
}
