import { useMemo } from "react";

/**
 * A sign as a drawing: the path each hand's wrist and fingertips travel through
 * the real recording (sign_bank.json, image-space points). Thumb and index tips
 * use their finger colours, the wrist path is ink. Static SVG, no animation.
 */
const TIP = { 4: "#e0a070", 8: "#6ee7f2" };

function smooth(pts) {
  if (pts.length < 3) return pts.length ? `M${pts.map((p) => p.join(" ")).join(" L")}` : "";
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    d += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const z = pts[pts.length - 1];
  return `${d} L${z[0].toFixed(1)} ${z[1].toFixed(1)}`;
}

export default function SignGlyph({ entry, className = "g", title }) {
  const paths = useMemo(() => {
    if (!entry?.frames?.length) return [];
    const hands = entry.activeHands?.length ? entry.activeHands : ["l", "r"];
    const tracks = [];
    for (const h of hands) for (const j of [0, 4, 8]) {
      const pts = entry.frames.map((f) => (f[h] ? [f[h][j * 2], f[h][j * 2 + 1]] : null)).filter(Boolean);
      if (pts.length >= 2) tracks.push({ j, pts });
    }
    if (!tracks.length) return [];
    const all = tracks.flatMap((t) => t.pts);
    const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const s = 84 / Math.max(x1 - x0, y1 - y0, 40);
    const ox = 50 - ((x0 + x1) / 2) * s, oy = 50 - ((y0 + y1) / 2) * s;
    return tracks.map((t) => ({ j: t.j, d: smooth(t.pts.map(([x, y]) => [-(x * s + ox) + 100, y * s + oy])), end: t.pts[t.pts.length - 1].map((v, k) => (k ? v * s + oy : -(v * s + ox) + 100)) }));
  }, [entry]);

  return (
    <div className={className} aria-hidden={title ? undefined : true}>
      <svg className="sv-glyph" viewBox="0 0 100 100" role={title ? "img" : undefined} aria-label={title}>
        {paths.map((p, i) => (
          <g key={i}>
            <path d={p.d} className={p.j ? "tip" : ""} stroke={p.j ? TIP[p.j] : "var(--faint)"} strokeWidth={p.j ? 2.6 : 1.8} opacity={p.j ? 0.95 : 0.7} />
            {p.j === 8 && <circle cx={p.end[0]} cy={p.end[1]} r="2.6" fill={TIP[8]} />}
          </g>
        ))}
      </svg>
    </div>
  );
}
