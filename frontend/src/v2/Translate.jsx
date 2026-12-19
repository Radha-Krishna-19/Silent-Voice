import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import useLiveCapture from "../hooks/useLiveCapture";
import { formSentence, textToSign } from "../lib/api";
import Hand3D from "../components/Hand3D";
import { pretty } from "./Shell";

// The 20 everyday words the model was checked on separately (ml/logs/focused_eval.json: 100% top-1).
const EVERYDAY = ["hello", "good_morning", "thank_you", "i", "you", "family", "father", "mother", "friend", "student",
  "teacher", "doctor", "hospital", "medicine", "sick", "time", "today", "tomorrow", "yesterday", "book"];
const POSE = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16]];
const HAND = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];

const FCOL = ["#f08a4b", "#6cb4ff", "#5fd08f", "#b69cff", "#ff8fc0"];   // thumb..little, bright for video
const fingerOf = (b) => (b <= 4 ? 0 : b <= 8 ? 1 : b <= 12 ? 2 : b <= 16 ? 3 : 4);
const TRAIL = 14;   // frames of fingertip history (~1 s)

/**
 * Over the camera: the skeleton the model reads, each finger in its colour, and a
 * fading trail behind the index fingertips so you can see the movement it captures.
 */
function Overlay({ lm, video }) {
  const ref = useRef(null);
  const hist = useRef([]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const r = c.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    if (c.width !== Math.round(r.width * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
    const ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);
    if (!lm) return;
    const vw = video?.videoWidth || 4, vh = video?.videoHeight || 3;
    const s = Math.max(r.width / vw, r.height / vh), dx = (r.width - vw * s) / 2, dy = (r.height - vh * s) / 2;
    const P = (p) => [dx + p[0] * vw * s, dy + p[1] * vh * s];
    hist.current.push([lm.left?.[8] || null, lm.right?.[8] || null]);
    if (hist.current.length > TRAIL) hist.current.shift();
    // trails
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const k of [0, 1]) {
      const pts = hist.current.map((h) => h[k]);
      for (let i = 1; i < pts.length; i++) {
        if (!pts[i] || !pts[i - 1]) continue;
        const a = P(pts[i - 1]), b = P(pts[i]);
        ctx.strokeStyle = `rgba(108,180,255,${(i / pts.length) * 0.9})`;
        ctx.lineWidth = 1 + (i / pts.length) * 5;
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
    }
    // shoulders and arms
    if (lm.pose?.length) {
      ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 2;
      for (const [a, b] of POSE) {
        const A = lm.pose[a], B = lm.pose[b];
        if (!A || !B || A[2] < 0.5 || B[2] < 0.5) continue;
        const pa = P(A), pb = P(B);
        ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
      }
    }
    // hands, finger by finger
    for (const h of [lm.left, lm.right]) {
      if (!h?.length) continue;
      ctx.lineWidth = 2.6;
      for (const [a, b] of HAND) {
        const pa = P(h[a]), pb = P(h[b]);
        ctx.strokeStyle = (a === 0 && b !== 1) || (a % 4 === 1 && b % 4 === 1 && a > 4) ? "rgba(255,255,255,.8)" : FCOL[fingerOf(b)];
        ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
      }
      h.forEach((p, j) => { const [x, y] = P(p); ctx.fillStyle = j && j % 4 === 0 ? FCOL[fingerOf(j)] : "#fff"; ctx.beginPath(); ctx.arc(x, y, j && j % 4 === 0 ? 3.6 : 2.2, 0, 7); ctx.fill(); });
    }
  }, [lm, video]);
  return <canvas ref={ref} aria-hidden="true" />;
}

function SignToEnglish() {
  const [leftHanded, setLeftHanded] = useState(false);
  const [everyday, setEveryday] = useState(false);
  const cap = useLiveCapture({ mode: "continuous", leftHanded, vocab: everyday ? "focused" : "all", allowed: everyday ? EVERYDAY : null });
  const [words, setWords] = useState([]);
  const [sentence, setSentence] = useState("");
  const [copied, setCopied] = useState(false);
  const p = cap.prediction;

  useEffect(() => {
    if (!p || p.low_confidence) return;
    setWords((w) => (w[w.length - 1] === p.label ? w : [...w, p.label]));
  }, [p]);

  useEffect(() => {
    let live = true;
    if (!words.length) { setSentence(""); return undefined; }
    formSentence(words).then((r) => live && setSentence(r.sentence || "")).catch(() => {});
    return () => { live = false; };
  }, [words]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(sentence || words.map(pretty).join(" ")); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* blocked */ }
  };
  const live = cap.status === "streaming";

  return (
    <div className="sv-tr">
      <div>
        <div className="sv-cam">
          <video ref={cap.videoRef} playsInline muted aria-label="Your camera" />
          <canvas ref={cap.canvasRef} hidden />
          {live && <Overlay lm={cap.landmarks} video={cap.videoRef.current} />}
          {live && (
            <span className="sv-status" role="status">
              <span className={`sv-dot ${cap.handsVisible ? "on" : ""}`} />
              {cap.handsVisible ? "Reading your hands" : "Show your hands to start a sign"}
            </span>
          )}
          {live && cap.framing && <p className="sv-hint" role="status">{cap.framing}</p>}
          {live && (
            <div className="sv-capture" aria-hidden="true" data-on={cap.seg.active}>
              <span>{cap.seg.active ? "Capturing a sign" : "Waiting for a sign"}</span>
              <i><b style={{ width: `${Math.min(100, (cap.seg.frames / 45) * 100)}%` }} /></i>
            </div>
          )}
          {!live && (
            <div className="sv-cam-empty">
              <div>
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="2.5" y="6" width="14" height="12" rx="2.5" /><path d="M16.5 10.5l5-3v9l-5-3" /></svg>
                <p>{cap.loading ? `${cap.loading}…`
                  : cap.status === "requesting" ? "Waiting for camera permission…"
                  : cap.status === "denied" ? "Camera access was blocked. Allow it in your browser's address bar, then try again."
                  : cap.status === "error" ? (cap.error || "Something went wrong.")
                  : "Sit so your head, shoulders and hands are in view. Sign one word, lower your hands, then the next."}</p>
                <button type="button" className="sv-btn sv-btn-live" onClick={cap.start} disabled={cap.status === "requesting" || Boolean(cap.loading)}>
                  {cap.status === "denied" || cap.status === "error" ? "Try again" : "Turn on camera"}
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="sv-cam-bar">
          <div className="sv-toggles">
            <label className="sv-check"><input type="checkbox" checked={leftHanded} onChange={(e) => setLeftHanded(e.target.checked)} /> I sign left-handed</label>
            <label className="sv-check"><input type="checkbox" checked={everyday} onChange={(e) => setEveryday(e.target.checked)} /> Everyday words only (20)</label>
          </div>
          {live && <button type="button" className="sv-btn sv-btn-ghost" onClick={cap.stop}>Turn off camera</button>}
        </div>
      </div>

      <div>
        <section className="sv-panel" aria-live="polite" aria-label="Recognised sign">
          <p className="sv-label">Last sign</p>
          {p ? (
            <>
              <p key={p.receivedAt} className="sv-caption">{pretty(p.label)}</p>
              {p.low_confidence && <span className="sv-unsure">Not sure — please sign it again</span>}
              <ol className="sv-probs" aria-label="The model's three best guesses">
                {[{ label: p.label, confidence: p.confidence }, ...(p.alternatives || [])].map((a, i) => (
                  <li key={a.label} data-first={i === 0}>
                    <span>{pretty(a.label)}</span>
                    <i><b style={{ width: `${Math.max(1, Math.round(a.confidence * 100))}%` }} /></i>
                    <em>{Math.round(a.confidence * 100)}%</em>
                  </li>
                ))}
              </ol>
            </>
          ) : <p className="sv-caption placeholder">{live ? "Sign a word" : "—"}</p>}
        </section>

        <section className="sv-panel" aria-label="Sentence">
          <p className="sv-label">Sentence</p>
          <div className="sv-chips">
            {words.length ? words.map((w, i) => (
              <span className="sv-chip" key={`${w}-${i}`}>{pretty(w)}
                <button type="button" aria-label={`Remove ${pretty(w)}`} onClick={() => setWords((a) => a.filter((_, j) => j !== i))}>×</button>
              </span>
            )) : <span className="sv-small">Recognised words collect here.</span>}
          </div>
          <p className="sv-sentence">{sentence}</p>
          <div className="sv-row">
            <button type="button" className="sv-btn sv-btn-primary" onClick={copy} disabled={!words.length}>{copied ? "Copied" : "Copy sentence"}</button>
            <button type="button" className="sv-btn sv-btn-ghost" onClick={() => setWords([])} disabled={!words.length}>Clear</button>
          </div>
        </section>
      </div>
    </div>
  );
}

function EnglishToSign() {
  const [text, setText] = useState("Good morning, my friend. I am going to the hospital tomorrow.");
  const [seq, setSeq] = useState(null);
  const [cur, setCur] = useState(0);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (t) => {
    if (!t.trim()) return;
    setBusy(true);
    try { setSeq(await textToSign(t)); setCur(0); } finally { setBusy(false); }
  }, []);
  useEffect(() => { run(text); }, []);   // eslint-disable-line react-hooks/exhaustive-deps

  const playable = useMemo(() => (seq?.items || []).map((it, i) => ({ ...it, i })).filter((it) => it.available && it.hands3d?.length), [seq]);
  const now = playable[cur];
  const next = () => setCur((c) => (c + 1 < playable.length ? c + 1 : c));

  return (
    <div className="sv-e2s">
      <div>
        <form onSubmit={(e) => { e.preventDefault(); run(text); }}>
          <label className="sv-label" htmlFor="sv-text">Type in English</label>
          <textarea id="sv-text" className="sv-input" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="sv-row"><button className="sv-btn sv-btn-primary" type="submit" disabled={busy}>{busy ? "Working…" : "Sign it"}</button></div>
        </form>
        {seq && (
          <div className="sv-panel" style={{ marginTop: 20 }}>
            <p className="sv-label">In ISL word order</p>
            <div className="sv-gloss">
              {seq.items.map((it, idx) => {
                const k = playable.findIndex((p) => p.i === idx);
                return (
                  <button type="button" key={idx} className={k < 0 ? "missing" : ""} aria-current={k === cur && k >= 0}
                    onClick={() => k >= 0 && setCur(k)} disabled={k < 0} title={k < 0 ? "Not in the 261-sign vocabulary yet" : undefined}>{it.gloss.replace(/_/g, " ")}</button>
                );
              })}
            </div>
            <p className="sv-small" style={{ marginTop: 14 }}>
              ISL puts time first and questions last, and has no "is", "the" or "a".
              {seq.unmapped?.length > 0 && <> Not signable yet: {seq.unmapped.join(", ")}.</>}
            </p>
          </div>
        )}
      </div>
      <div>
        <div className="sv-stage">
          {now ? (
            <>
              <Hand3D className="absolute inset-0" key={`${now.i}`} frames={now.hands3d} aspect={seq.hands3d_aspect} fps={seq.hands3d_fps} loop={false} onEnd={next} />
              <p className="sv-stage-word">{pretty(now.label)}</p>

            </>
          ) : <p className="sv-small" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>{seq ? "None of these words are in the vocabulary yet." : "…"}</p>}
        </div>
        {now && <p className="sv-small" style={{ marginTop: 10 }}>Sign {cur + 1} of {playable.length} · mirrored, so copy it like a mirror · drag to turn it</p>}
        <div className="sv-row">
          <button type="button" className="sv-btn sv-btn-ghost" onClick={() => setCur((c) => Math.max(0, c - 1))} disabled={!playable.length || cur === 0}>Previous</button>
          <button type="button" className="sv-btn sv-btn-ghost" onClick={() => setCur(0)} disabled={!playable.length}>Play from start</button>
          <button type="button" className="sv-btn sv-btn-ghost" onClick={next} disabled={!playable.length || cur >= playable.length - 1}>Next</button>
        </div>
      </div>
    </div>
  );
}

export default function Translate() {
  const [params, setParams] = useSearchParams();
  const dir = params.get("to") === "sign" ? "sign" : "english";
  return (
    <div className="sv-wrap">
      <div className="sv-page-h" style={{ display: "flex", justifyContent: "space-between", alignItems: "end", gap: 20, flexWrap: "wrap" }}>
        <div>
          <h1>Translate</h1>
          <p>{dir === "english" ? "Sign at your camera. Each sign appears as a word, and the words become a sentence." : "Type English. See it in ISL word order, then watch each sign."}</p>
        </div>
        <div className="sv-seg" role="group" aria-label="Direction">
          <button type="button" aria-pressed={dir === "english"} onClick={() => setParams({})}>Sign → English</button>
          <button type="button" aria-pressed={dir === "sign"} onClick={() => setParams({ to: "sign" })}>English → Sign</button>
        </div>
      </div>
      {dir === "english" ? <SignToEnglish /> : <EnglishToSign />}
    </div>
  );
}
