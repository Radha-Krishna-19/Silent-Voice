import { useEffect, useRef, useState } from "react";
import { reference } from "../lib/offline";

// A figure that signs real INCLUDE recordings: the same 225 numbers per frame the
// model reads (left hand, right hand, body), drawn as a glowing skeleton.
const WORDS = ["hello", "good", "friend", "happy", "beautiful", "family", "teacher"];
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const TIPS = [4, 8, 12, 16, 20];
const ARMS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16]];
const COPPER = "#e0a070", CYAN = "#6ee7f2", CREAM = "#f2ece0";

function toFrame(f) {
  // body points in image space; hands are stored relative to their wrist, so pin them on
  const P = (i) => [f[126 + i * 3], f[126 + i * 3 + 1]];
  const hand = (at, wrist) => {
    let s = 0; for (let j = at; j < at + 63; j++) s += Math.abs(f[j]);
    if (!s) return null;
    const [wx, wy] = P(wrist);
    return Array.from({ length: 21 }, (_, i) => [wx + f[at + i * 3] * 0.22, wy + f[at + i * 3 + 1] * 0.22]);
  };
  return { p: P, body: [0, 11, 12, 13, 14, 15, 16].reduce((o, i) => ((o[i] = P(i)), o), {}), l: hand(0, 15), r: hand(63, 16) };
}

export default function Signer({ onWord, className = "" }) {
  const cv = useRef(null);
  const [word, setWord] = useState(WORDS[0]);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const canvas = cv.current, ctx = canvas.getContext("2d");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, alive = true, idx = 0, t = 0, last = performance.now(), frames = null, trail = [], visible = true;
    const cache = {};
    const fit = () => { const r = canvas.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); canvas.width = r.width * d; canvas.height = r.height * d; };
    fit(); addEventListener("resize", fit);
    const io = new IntersectionObserver((e) => { visible = e[0].isIntersecting; }, { threshold: 0.1 });
    io.observe(canvas);

    const load = async (i) => {
      const w = WORDS[i];
      cache[w] ||= (await reference(w))?.map(toFrame);
      if (!alive) return;
      frames = cache[w]; idx = i; t = 0; trail = [];
      setWord(w); onWord?.(w);
      if (reduce) draw(frames[30]);
    };

    function draw(fr) {
      const W = canvas.width, H = canvas.height;
      // view: x 0.22-0.78, y 0.05-1.0 of the canonical frame
      const s = Math.min(W / 0.56, H / 0.98), ox = (W - 0.56 * s) / 2 - 0.22 * s, oy = (H - 0.98 * s) / 2 - 0.05 * s;
      const X = (v) => ox + v * s, Y = (v) => oy + v * s;
      ctx.clearRect(0, 0, W, H); ctx.lineCap = "round"; ctx.lineJoin = "round";
      const b = fr.body;
      ctx.strokeStyle = CREAM; ctx.globalAlpha = 0.16; ctx.lineWidth = 0.012 * s;
      ctx.beginPath(); ctx.arc(X(b[0][0]), Y(b[0][1]), 0.055 * s, 0, Math.PI * 2); ctx.stroke();
      ARMS.forEach(([a, c]) => { ctx.beginPath(); ctx.moveTo(X(b[a][0]), Y(b[a][1])); ctx.lineTo(X(b[c][0]), Y(b[c][1])); ctx.stroke(); });
      ctx.globalAlpha = 1;
      trail.forEach((pts, n) => {
        const a = (n + 1) / trail.length;
        pts.forEach(([x, y, c]) => { ctx.fillStyle = c; ctx.globalAlpha = a * 0.4; ctx.beginPath(); ctx.arc(X(x), Y(y), (0.002 + a * 0.005) * s, 0, Math.PI * 2); ctx.fill(); });
      });
      ctx.globalAlpha = 1;
      [[fr.l, COPPER], [fr.r, CYAN]].forEach(([h, c]) => {
        if (!h) return;
        ctx.strokeStyle = c; ctx.lineWidth = 0.006 * s; ctx.shadowColor = c; ctx.shadowBlur = 0.03 * s;
        BONES.forEach(([a, d]) => { ctx.beginPath(); ctx.moveTo(X(h[a][0]), Y(h[a][1])); ctx.lineTo(X(h[d][0]), Y(h[d][1])); ctx.stroke(); });
        ctx.shadowBlur = 0;
        h.forEach(([x, y], i) => { ctx.fillStyle = TIPS.includes(i) ? c : CREAM; ctx.beginPath(); ctx.arc(X(x), Y(y), (TIPS.includes(i) ? 0.008 : 0.0045) * s, 0, Math.PI * 2); ctx.fill(); });
      });
    }

    const lerp = (a, b, k) => (a && b ? a.map((p, i) => [p[0] + (b[i][0] - p[0]) * k, p[1] + (b[i][1] - p[1]) * k]) : k < 0.5 ? a : b);
    function tick(now) {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(64, now - last); last = now;
      if (!frames || !visible) return;
      t += dt / 45;
      if (t >= frames.length - 1) { load((idx + 1) % WORDS.length); return; }
      const i = Math.floor(t), k = t - i, A = frames[i], B = frames[i + 1];
      const body = {}; for (const key of Object.keys(A.body)) body[key] = [A.body[key][0] + (B.body[key][0] - A.body[key][0]) * k, A.body[key][1] + (B.body[key][1] - A.body[key][1]) * k];
      const fr = { body, l: lerp(A.l, B.l, k), r: lerp(A.r, B.r, k) };
      const pts = [];
      if (fr.l) TIPS.forEach((j) => pts.push([...fr.l[j], COPPER]));
      if (fr.r) TIPS.forEach((j) => pts.push([...fr.r[j], CYAN]));
      trail.push(pts); if (trail.length > 18) trail.shift();
      setProgress(t / (frames.length - 1));
      draw(fr);
    }
    load(0);
    if (!reduce) raf = requestAnimationFrame(tick);
    return () => { alive = false; cancelAnimationFrame(raf); removeEventListener("resize", fit); io.disconnect(); };
  }, [onWord]);

  return (
    <figure className={`sv-signer ${className}`} aria-label={`A recorded signer signing "${word}"`}>
      <canvas ref={cv} aria-hidden="true" />
      <figcaption>
        <span className="sv-signer-tag">ISL → English</span>
        <span className="sv-signer-word" key={word}>{[...word].map((ch, i) => <span key={i} style={{ animationDelay: `${120 + i * 70}ms` }}>{ch}</span>)}</span>
        <span className="sv-signer-bar"><i style={{ transform: `scaleX(${progress})` }} /></span>
      </figcaption>
    </figure>
  );
}
