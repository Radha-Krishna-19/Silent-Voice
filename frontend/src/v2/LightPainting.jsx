import { useEffect, useMemo, useRef } from "react";

/**
 * A sign as a long-exposure photograph: the five fingertips of each signing hand
 * leave trails of light as the sign is performed. Built from the 60-frame
 * reference recording (the same data the model and Practice use): fingertip
 * position = wrist position on the body + the hand's own wrist-relative shape,
 * scaled by shoulder width. Mirrored, like a webcam.
 */
export const SPECTRUM = ["#ff9a5a", "#62b6ff", "#58e0a0", "#b99bff", "#ff7fb6"];   // thumb, index, middle, ring, little
const TIPS = [4, 8, 12, 16, 20];

export function tracksFromRef(ref) {
  if (!ref?.length) return [];
  const T = ref.length, out = [];
  for (const [off, wristJ] of [[0, 15], [63, 16]]) {
    const pts = TIPS.map(() => []);
    let travel = 0, seen = 0;
    for (let t = 0; t < T; t++) {
      const f = ref[t];
      const has = f[off] !== 0 || f[off + 1] !== 0 || f[off + 3] !== 0;
      const wx = f[126 + wristJ * 3], wy = f[126 + wristJ * 3 + 1];
      const sx = f[126 + 11 * 3] - f[126 + 12 * 3], sy = f[126 + 11 * 3 + 1] - f[126 + 12 * 3 + 1];
      const sw = Math.hypot(sx, sy) || 0.137;
      if (!has || (!wx && !wy)) { TIPS.forEach((_, k) => pts[k].push(null)); continue; }
      seen++;
      TIPS.forEach((j, k) => {
        // fingertip around the wrist (hand-relative, shoulder-scaled): how the hand's shape moves through the sign,
        // plus a little of the wrist's own travel so the stroke has direction
        const x = f[off + j * 3] + (wx - 0.5) * 2.2, y = f[off + j * 3 + 1] + (wy - 0.4) * 2.2;
        const prev = pts[k][pts[k].length - 1];
        if (prev) travel += Math.hypot(x - prev[0], y - prev[1]);
        pts[k].push([-x, y]);
      });
    }
    // keep the signing itself: drop the arm travelling up from rest and back down (first/last 10% of the tracked span)
    const idx = pts[0].map((p, t) => (p ? t : -1)).filter((t) => t >= 0);
    if (idx.length >= 6) {
      const a = idx[Math.floor(idx.length * 0.1)], b = idx[Math.ceil(idx.length * 0.9) - 1];
      pts.forEach((line) => line.forEach((_, t) => { if (t < a || t > b) line[t] = null; }));
    }
    if (seen >= 6) out.push({ pts, travel });
  }
  if (out.length === 2 && out[0].travel < out[1].travel * 0.25) out.shift();   // a resting hand adds nothing
  else if (out.length === 2 && out[1].travel < out[0].travel * 0.25) out.pop();
  return out;
}

export default function LightPainting({ refFrames, duration = 2.6, hold = 1.4, onDone, className = "", still = false }) {
  const canvas = useRef(null);
  const tracks = useMemo(() => tracksFromRef(refFrames), [refFrames]);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const c = canvas.current;
    if (!c || !tracks.length) return undefined;
    const ctx = c.getContext("2d");
    const reduce = still || matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, t0 = null, fired = false;
    // each hand gets its own half of the stage (same scale for both, so their sizes stay true)
    const q = (arr, f) => { const v = [...arr].sort((m, n) => m - n); return v[Math.min(v.length - 1, Math.max(0, Math.floor(f * (v.length - 1))))]; };
    const boxes = tracks.map((h) => {
      const pts = h.pts.flat().filter(Boolean), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      return { x0: q(xs, 0.03), x1: q(xs, 0.97), y0: q(ys, 0.03), y1: q(ys, 0.97) };
    });
    const order = tracks.map((h, i) => ({ h, box: boxes[i] })).sort((m, n) => m.box.x0 - n.box.x0);
    const T = tracks[0].pts[0].length;

    const frame = (now) => {
      const r = c.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
      if (c.width !== Math.round(r.width * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const W = r.width, H = r.height;
      const n = tracks.length, cellW = W / n;
      const s = Math.min(...order.map(({ box: bx }) => Math.min((cellW * 0.78) / Math.max(bx.x1 - bx.x0, 0.03), (H * 0.62) / Math.max(bx.y1 - bx.y0, 0.03))));
      if (t0 == null) t0 = now;
      const el = (now - t0) / 1000;
      const prog = reduce ? 1 : Math.min(1, el / duration);
      const upto = prog * (T - 1);
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const [hi, { h, box: bx }] of order.entries()) {
        const ox = cellW * (hi + 0.5) - ((bx.x0 + bx.x1) / 2) * s, oy = H * 0.4 - ((bx.y0 + bx.y1) / 2) * s;   // room under it for the word
        h.pts.forEach((line, k) => {
          const col = SPECTRUM[k];
          // glow pass, then a thin bright core
          for (const [wdt, alpha, blur] of [[10, 0.14, 24], [3, 0.95, 8]]) {
            ctx.strokeStyle = col; ctx.globalAlpha = alpha; ctx.lineWidth = wdt; ctx.shadowColor = col; ctx.shadowBlur = blur;
            ctx.beginPath();
            let pen = false;
            for (let t = 0; t <= Math.floor(upto); t++) {
              const p = line[t];
              if (!p) { pen = false; continue; }
              const X = p[0] * s + ox, Y = p[1] * s + oy;
              if (!pen) { ctx.moveTo(X, Y); pen = true; } else ctx.lineTo(X, Y);
            }
            ctx.stroke();
          }
          const head = line[Math.floor(upto)];
          if (head && prog < 1) {
            ctx.globalAlpha = 1; ctx.shadowBlur = 22; ctx.fillStyle = "#fff"; ctx.shadowColor = col;
            ctx.beginPath(); ctx.arc(head[0] * s + ox, head[1] * s + oy, 3.2, 0, 7); ctx.fill();
          }
        });
      }
      ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.globalCompositeOperation = "source-over";
      if (prog >= 1 && !fired && el >= duration + hold) { fired = true; done.current?.(); }
      if (!reduce || !fired) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [tracks, duration, hold, still]);

  return <canvas ref={canvas} className={className} aria-hidden="true" style={{ width: "100%", height: "100%", display: "block" }} />;
}
