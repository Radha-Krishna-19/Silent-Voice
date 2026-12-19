import { useEffect, useMemo, useRef, useState } from "react";
import { prepHand, project, END_HOLD_S } from "../components/hand3dDraw";

/**
 * A sign drawn as a clean ink figure: both hands, 3-D, from the reference
 * landmarks (the same tensor Practice scores against). Mirrored like a webcam so
 * a learner can copy it. Colours come from the page theme.
 * Drag to turn it; Play / Pause and 0.5x are real buttons.
 */
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12],
  [13, 14], [14, 15], [15, 16], [0, 17], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17]];
const PALM = [0, 1, 5, 9, 13, 17];
const TIPS = new Set([4, 8, 12, 16, 20]);
// one colour per finger, so a learner can see which finger does what (thumb, index, middle, ring, little)
export const FINGERS = [["Thumb", "#c2410c"], ["Index", "#1f6fc5"], ["Middle", "#15803d"], ["Ring", "#7c3aed"], ["Little", "#be185d"]];
const fingerOf = (j) => (j === 0 ? -1 : j <= 4 ? 0 : j <= 8 ? 1 : j <= 12 ? 2 : j <= 16 ? 3 : 4);

function draw(ctx, pts, cx, cy, R, yaw, pitch, ink, accent) {
  const P = pts.map((p) => project(p, yaw, pitch));
  const X = (q) => cx + q[0] * R, Y = (q) => cy + q[1] * R;
  ctx.beginPath();
  PALM.forEach((j, i) => (i ? ctx.lineTo(X(P[j]), Y(P[j])) : ctx.moveTo(X(P[j]), Y(P[j]))));
  ctx.closePath();
  ctx.globalAlpha = 0.06; ctx.fillStyle = ink; ctx.fill(); ctx.globalAlpha = 1;
  const order = BONES.map(([a, b], i) => [i, (P[a][2] + P[b][2]) / 2]).sort((u, v) => v[1] - u[1]);
  ctx.lineCap = "round";
  for (const [i, depth] of order) {
    const [a, b] = BONES[i];
    const f = fingerOf(b);
    ctx.strokeStyle = a === 0 || (a % 4 === 1 && b % 4 === 1 && a > 4) ? ink : FINGERS[f][1];
    ctx.globalAlpha = Math.max(0.35, Math.min(1, 0.9 - depth * 0.4));
    ctx.lineWidth = Math.max(2, R * 0.05 * ((P[a][3] + P[b][3]) / 2));
    ctx.beginPath(); ctx.moveTo(X(P[a]), Y(P[a])); ctx.lineTo(X(P[b]), Y(P[b])); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  P.forEach((q, j) => {
    const r = Math.max(2.2, R * (TIPS.has(j) ? 0.04 : 0.028) * q[3]);
    ctx.fillStyle = j === 0 ? ink : FINGERS[fingerOf(j)][1];
    ctx.beginPath(); ctx.arc(X(q), Y(q), r, 0, Math.PI * 2); ctx.fill();
  });
}

export default function HandView({ frames, aspect = 16 / 9, fps = 24, loop = true, onEnd, playing: playingProp, controls = true, label }) {
  const wrap = useRef(null), canvas = useRef(null), bar = useRef(null);
  const [playing, setPlaying] = useState(true);
  const [slow, setSlow] = useState(false);
  const view = useRef({ yaw: 0, pitch: 0.12, drag: null });
  const clock = useRef({ t: 0, last: null });
  const ctl = useRef({});
  ctl.current = { playing: playingProp ?? playing, slow, loop, onEnd };
  const fired = useRef(false);

  const hands = useMemo(() => {
    if (!frames?.length) return [];
    return [prepHand(frames, 0, aspect), prepHand(frames, 63, aspect)].filter(Boolean);
  }, [frames, aspect]);

  useEffect(() => { clock.current = { t: 0, last: null }; fired.current = false; }, [frames]);

  useEffect(() => {
    const c = canvas.current, w0 = wrap.current;
    if (!c || !w0) return undefined;
    const ctx = c.getContext("2d");
    if (!ctx) return undefined;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, w = 0, h = 0, visible = true, last = 0;
    const size = () => {
      const r = w0.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
      w = Math.max(1, r.width); h = Math.max(1, r.height);
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    size();
    const ro = new ResizeObserver(size); ro.observe(w0);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(w0);
    const T = hands[0]?.frames.length ?? 0, loopS = T / fps + END_HOLD_S;
    const paint = (now) => {
      raf = requestAnimationFrame(paint);
      if (!visible || document.hidden || now - last < 33) return;
      const dt = clock.current.last == null ? 0 : (now - clock.current.last) / 1000;
      clock.current.last = now; last = now;
      const k = ctl.current;
      if (k.playing && T) {
        const next = clock.current.t + dt * (k.slow ? 0.5 : 1);
        if (k.loop) clock.current.t = next % loopS;
        else if (next >= loopS) {
          clock.current.t = loopS;
          if (!fired.current) { fired.current = true; setTimeout(() => k.onEnd?.(), 0); }
        } else clock.current.t = next;
      }
      const ti = Math.min(Math.max(T - 1, 0), Math.floor(clock.current.t * fps));
      const cs = getComputedStyle(w0);
      const ink = cs.getPropertyValue("--ink").trim() || "#111", accent = cs.getPropertyValue("--live").trim() || "#1f6fc5";
      ctx.clearRect(0, 0, w, h);
      const v = view.current, sway = reduce || v.drag ? 0 : Math.sin(now / 2600) * 0.3;
      const n = hands.length || 1;
      hands.forEach((hd, i) => {
        const pts = hd.frames[ti];
        if (pts) draw(ctx, pts, (w / n) * (i + 0.5), h * 0.47, Math.min((w / n) * 0.78, h * 0.55), v.yaw + sway, v.pitch, ink, accent);
      });
      if (bar.current && T) bar.current.style.width = `${Math.min(1, clock.current.t / (T / fps)) * 100}%`;
    };
    raf = requestAnimationFrame(paint);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); };
  }, [hands, fps]);

  const down = (e) => { view.current.drag = { x: e.clientX, y: e.clientY, yaw: view.current.yaw, pitch: view.current.pitch }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => {
    const d = view.current.drag; if (!d) return;
    view.current.yaw = d.yaw + (e.clientX - d.x) * 0.01;
    view.current.pitch = Math.max(-1.2, Math.min(1.2, d.pitch + (e.clientY - d.y) * 0.01));
  };
  const up = () => { view.current.drag = null; };

  return (
    <div ref={wrap} className="sv-hand" style={{ position: "absolute", inset: 0 }}>
      <canvas ref={canvas} role="img" aria-label={label ? `The sign for ${label}, drawn as two hands` : "Sign drawn as two hands"}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", cursor: "grab", touchAction: "none" }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onDoubleClick={() => { view.current.yaw = 0; view.current.pitch = 0.12; }} />
      {!hands.length && <p className="sv-small" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>No hand was tracked in this recording.</p>}
      <div style={{ position: "absolute", left: 20, right: 20, bottom: 40, height: 2, background: "var(--line)", borderRadius: 2, overflow: "hidden" }}>
        <div ref={bar} style={{ height: "100%", width: 0, background: "var(--ink)" }} />
      </div>
      <ul aria-label="Finger colours" style={{ position: "absolute", left: 20, bottom: 14, display: "flex", gap: 14, margin: 0, padding: 0, listStyle: "none", fontSize: 12, color: "var(--muted)" }}>
        {FINGERS.map(([n, c]) => <li key={n} style={{ display: "flex", alignItems: "center", gap: 6 }}><i style={{ width: 10, height: 3, borderRadius: 2, background: c, display: "inline-block" }} />{n}</li>)}
      </ul>
      {controls && (
        <div style={{ position: "absolute", right: 12, top: 12, display: "flex", gap: 6 }}>
          <button type="button" className="sv-icon-btn" onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause" : "Play"}>
            {playing ? <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" rx="1" fill="currentColor" /><rect x="9.5" y="2" width="3.5" height="12" rx="1" fill="currentColor" /></svg>
              : <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9.5-5.5z" fill="currentColor" /></svg>}
          </button>
          <button type="button" className="sv-icon-btn" onClick={() => setSlow((s) => !s)} aria-pressed={slow} aria-label="Half speed"
            style={{ fontSize: 13, fontWeight: 600, background: slow ? "var(--ink)" : undefined, color: slow ? "var(--paper)" : undefined }}>0.5×</button>
        </div>
      )}
    </div>
  );
}
