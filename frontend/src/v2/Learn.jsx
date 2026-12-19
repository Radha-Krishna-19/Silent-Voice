import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import useLiveCapture from "../hooks/useLiveCapture";
import { fetchPracticeReference, fetchPracticeWords } from "../lib/api";
import { loadBank } from "../lib/offline";
import { DOMAIN_PACKS } from "../lib/vocabulary";
import SignGlyph from "./SignGlyph";
import { reference } from "../lib/offline";
import Hand3D from "../components/Hand3D";
import { pretty } from "./Shell";

const ALPHA = "abcdefghijklmnopqrstuvwxyz".split("");

function Dictionary() {
  const [words, setWords] = useState([]);
  const [q, setQ] = useState("");
  const [letter, setLetter] = useState(null);
  const [pack, setPack] = useState(null);
  const [bank, setBank] = useState(null);
  useEffect(() => { fetchPracticeWords().then((r) => setWords(r.words || [])).catch(() => setWords([])); }, []);
  useEffect(() => { loadBank().then((b) => setBank(b.words || {})).catch(() => setBank({})); }, []);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/\s+/g, "_");
    const inPack = pack ? new Set(DOMAIN_PACKS.find((p) => p.id === pack)?.words || []) : null;
    return words.filter((w) => (!s || w.includes(s)) && (!letter || w.startsWith(letter)) && (!inPack || inPack.has(w)));
  }, [words, q, letter, pack]);
  const has = useMemo(() => new Set(words.map((w) => w[0])), [words]);

  return (
    <div className="sv-wrap">
      <div className="sv-page-h">
        <h1>Learn</h1>
        <p>All {words.length || 261} signs the model knows, each drawn as the path its hands travel. Open one to watch it in 3-D, then sign it yourself and get scored on hand shape, placement and movement.</p>
      </div>
      <div className="sv-search">
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLetter(null); }} placeholder="Search a word, e.g. doctor" aria-label="Search signs" />
        <span className="sv-small" aria-live="polite">{shown.length} signs</span>
      </div>
      <div className="sv-packs" role="group" aria-label="Topics">
        <button type="button" aria-pressed={!pack} onClick={() => setPack(null)}>All</button>
        {DOMAIN_PACKS.map((p) => <button type="button" key={p.id} aria-pressed={pack === p.id} onClick={() => { setPack(pack === p.id ? null : p.id); setLetter(null); }}>{p.name}<span>{p.count}</span></button>)}
      </div>
      <div className="sv-letters" role="group" aria-label="Filter by first letter">
        {ALPHA.map((l) => (
          <button type="button" key={l} aria-pressed={letter === l} disabled={!has.has(l)} style={{ opacity: has.has(l) ? 1 : 0.3 }}
            onClick={() => { setLetter(letter === l ? null : l); setQ(""); }}>{l.toUpperCase()}</button>
        ))}
      </div>
      <div className="sv-grid">
        {shown.map((w) => (
          <Link key={w} to={`/learn/${encodeURIComponent(w)}`}><SignGlyph entry={bank?.[w]} /><b>{pretty(w)}</b></Link>
        ))}
      </div>
    </div>
  );
}

function Meter({ name, v }) {
  const pct = Math.round(Math.max(0, Math.min(1, v)) * 100);
  return <div className="sv-meter"><span>{name}</span><i><b style={{ width: `${pct}%` }} /></i><span style={{ textAlign: "right", fontWeight: 600 }}>{pct}</span></div>;
}

function Word({ word }) {
  const nav = useNavigate();
  const [ref, setRef] = useState(null);
  const [full, setFull] = useState(null);
  const [replay, setReplay] = useState(0);
  const [mirror, setMirror] = useState(false);
  const [holding, setHolding] = useState(false);
  const cap = useLiveCapture({ mode: "capture", practiceLabel: word, mirror });
  const score = cap.practice;
  const live = cap.status === "streaming";
  const holdRef = useRef(false);

  useEffect(() => {
    setRef(null);
    fetchPracticeReference(word).then((r) => setRef(r?.available ? r : false)).catch(() => setRef(false));
    reference(word).then(setFull).catch(() => {});
  }, [word]);

  const press = (on) => {
    if (holdRef.current === on) return;
    holdRef.current = on; setHolding(on); cap.setRecording(on);
  };
  const verdict = score?.available ? (score.score >= 0.75 ? "Very close to the reference." : score.score >= 0.55 ? "Recognisable — a few details to fix." : "Keep practising this one.") : null;

  return (
    <div className="sv-wrap">
      <div className="sv-page-h">
        <p><Link to="/learn" className="sv-small">← All signs</Link></p>
        <h1 style={{ marginTop: 8 }}>{pretty(word)}</h1>
      </div>
      <div className="sv-word">
        <div>
          <div className="sv-stage">
            {ref ? <Hand3D className="absolute inset-0" frames={ref.frames} aspect={ref.aspect} fps={ref.fps} />
              : <p className="sv-small" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>{ref === false ? "No reference recording for this word." : "Loading…"}</p>}
            </div>
          <p className="sv-small" style={{ marginTop: 10 }}>Mirrored, so copy it like a mirror · drag to turn it · 0.5× slows it down</p>
        </div>
        <div>
          <div className="sv-cam" style={{ aspectRatio: "16 / 10" }}>
            <video ref={cap.videoRef} playsInline muted aria-label="Your camera" />
            <canvas ref={cap.canvasRef} hidden />
            {live && <span className="sv-status" role="status"><span className={`sv-dot ${cap.handsVisible ? "on" : ""}`} />{holding ? "Recording…" : cap.handsVisible ? "Hands in view" : "Show your hands"}</span>}
            {!live && (
              <div className="sv-cam-empty"><div>
                <p>{cap.loading ? `${cap.loading}…` : cap.status === "denied" ? "Camera access was blocked. Allow it in the address bar, then try again." : cap.status === "error" ? cap.error : "Turn on your camera, then hold the button while you sign."}</p>
                <button type="button" className="sv-btn sv-btn-live" onClick={cap.start} disabled={Boolean(cap.loading) || cap.status === "requesting"}>Turn on camera</button>
              </div></div>
            )}
          </div>
          <div className="sv-row" style={{ alignItems: "center" }}>
            <button type="button" className="sv-btn sv-btn-primary sv-hold" data-on={holding} disabled={!live}
              onPointerDown={() => press(true)} onPointerUp={() => press(false)} onPointerLeave={() => press(false)}
              onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); press(true); } }}
              onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") press(false); }}>
              {holding ? "Release when done" : "Hold to record"}
            </button>
            <label className="sv-check"><input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} /> I sign left-handed</label>
          </div>

          {score && (
            <section className="sv-panel" style={{ marginTop: 20 }} aria-live="polite">
              {score.available ? (
                <>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
                    <span className="sv-score-total">{Math.round(score.score * 100)}</span><span className="sv-muted">/ 100 · {verdict}</span>
                  </div>
                  {cap.prediction && <p className="sv-small" style={{ marginTop: 6 }}>The model read this as <b style={{ color: "var(--ink)" }}>{pretty(cap.prediction.label)}</b>{cap.prediction.label === word ? " — correct." : "."}</p>}
                  <div className="sv-score">
                    <Meter name="Hand shape" v={score.handshape} />
                    <Meter name="Placement" v={score.location} />
                    <Meter name="Movement" v={score.movement} />
                  </div>
                  <ul className="sv-notes">{score.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                </>
              ) : <p>{score.error}</p>}
            </section>
          )}
          <div className="sv-row"><button type="button" className="sv-btn sv-btn-ghost" onClick={() => nav("/learn")}>Pick another sign</button></div>
        </div>
      </div>
    </div>
  );
}

export default function Learn() {
  const { word } = useParams();
  return word ? <Word word={decodeURIComponent(word)} /> : <Dictionary />;
}
