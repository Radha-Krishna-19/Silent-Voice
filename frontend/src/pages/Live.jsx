import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { Pause, Play, VolumeX, Volume2, Trash2, Circle, Video, VideoOff, AlertTriangle, Sparkles } from "lucide-react";
import Nav from "../components/Nav";
import LandmarkOverlay from "../components/LandmarkOverlay";
import AssemblingCaption from "../components/AssemblingCaption";
import ConfidenceChip from "../components/ConfidenceChip";
import PrivacyBadge from "../components/PrivacyBadge";
import useLiveCapture from "../hooks/useLiveCapture";
import { loadSettings } from "../lib/storage";
import { VOCAB_SIZE } from "../lib/vocabulary";
import { saveSession } from "../lib/sessions";
import { formSentence } from "../lib/api";
import { CountUp, Magnetic, useRipple, PageTransition } from "../components/motion";

const SENTENCE_PAUSE_MS = 1600;   // hands-not-visible pause before auto-forming a sentence

const mmss = (s) =>
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export default function Live() {
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [model, setModel] = useState(() => loadSettings().model ?? "cnn");
  // Everyday words (20) by default: a new signer's webcam differs from the studio
  // recordings, and picking among 20 words is far more reliable than among 261.
  const [vocab, setVocab] = useState(() => {
    try { return localStorage.getItem("sv-vocab") || "focused"; } catch { return "focused"; }
  });
  const chooseVocab = (v) => {
    setVocab(v);
    try { localStorage.setItem("sv-vocab", v); } catch { /* storage unavailable: keep it for this visit */ }
  };
  const [transcript, setTranscript] = useState([]);
  const [sentence, setSentence] = useState(null);       // { sentence, source }
  const [sentenceBusy, setSentenceBusy] = useState(false);
  const scrollRef = useRef(null);
  const lastGloss = useRef(null);
  const startedAt = useRef(null);
  const settings = useRef(loadSettings());
  const sentencedCount = useRef(0);   // how many transcript rows the last sentence covered
  const pauseTimer = useRef(null);

  const cap = useLiveCapture({ model, mode: "continuous", leftHanded: Boolean(settings.current.leftHanded), vocab });
  const live = cap.isLive;

  // Persist the session when the camera stops. Real entries only — an empty
  // session is not written, so Transcripts never fills with noise.
  const stopAndSave = () => {
    if (transcript.length && settings.current.saveSessions) {
      saveSession({
        entries: transcript,
        durationSec: cap.elapsed,
        model,
        startedAt: startedAt.current ?? new Date().toISOString(),
      });
    }
    cap.stop();
  };

  useEffect(() => {
    if (live && !startedAt.current) startedAt.current = new Date().toISOString();
    if (!live) startedAt.current = null;
  }, [live]);


  // ---- append real predictions to the transcript, de-duplicated -----------
  useEffect(() => {
    const p = cap.prediction;
    if (!p || paused) return;
    const gloss = p.gloss ?? p.label ?? null;
    if (!gloss || gloss === lastGloss.current) return;
    lastGloss.current = gloss;
    setTranscript((prev) => [
      ...prev,
      {
        id: `${Date.now()}`,
        ts: mmss(cap.elapsed),
        text: gloss,
        confidence: p.confidence ?? 0,
        lowConfidence: Boolean(p.low_confidence),
        corrections: (p.alternatives ?? p.topk ?? []).slice(0, 3).map((c) => c.label ?? c[0]).filter(Boolean),
      },
    ]);
  }, [cap.prediction, cap.elapsed, paused]);


  useEffect(() => {
    // Element.scrollTo is missing in some environments (jsdom, older WebViews);
    // fall back to assigning scrollTop so the panel still follows new entries.
    const el = scrollRef.current;
    if (!el) return;
    if (typeof el.scrollTo === "function") {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  }, [transcript.length]);

  // ---- sentence formation: recognized words -> one fluent sentence --------
  const runFormSentence = async () => {
    const words = transcript.slice(sentencedCount.current).map((e) => e.text);
    if (words.length === 0 || sentenceBusy) return;
    setSentenceBusy(true);
    try {
      const r = await formSentence(words);
      if (r?.sentence) {
        setSentence(r);
        sentencedCount.current = transcript.length;
      }
    } catch {
      // Backend hiccup — leave the previous sentence (if any) on screen
      // rather than clearing it; the raw transcript is still there either way.
    } finally {
      setSentenceBusy(false);
    }
  };

  // Auto-form a sentence after a pause in signing (hands drop out of frame
  // for SENTENCE_PAUSE_MS), so the user doesn't have to reach for a button
  // mid-sentence. Only fires when there's new material since the last one.
  useEffect(() => {
    if (!live || paused) return undefined;
    if (cap.handsVisible) {
      if (pauseTimer.current) clearTimeout(pauseTimer.current);
      return undefined;
    }
    if (transcript.length <= sentencedCount.current) return undefined;
    pauseTimer.current = setTimeout(runFormSentence, SENTENCE_PAUSE_MS);
    return () => clearTimeout(pauseTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cap.handsVisible, live, paused, transcript.length]);

  useEffect(() => {
    if (!live) {
      sentencedCount.current = 0;
      setSentence(null);
    }
  }, [live]);

  // No demo data: before the camera starts the transcript is simply empty.
  const rows = transcript;
  const currentEntry = rows[rows.length - 1];
  const caption = live
    ? (cap.prediction?.gloss ?? cap.prediction?.label ?? (cap.handsVisible ? "Watching… lower your hands to finish the word" : "Raise your hands to sign a word"))
    : "Start the camera to sign";

  // How many hands MediaPipe found in the last frame — shown on the video so a
  // signer can see, before signing a two-handed word, that both are in frame.
  const handCount = (cap.landmarks?.left?.length ? 1 : 0) + (cap.landmarks?.right?.length ? 1 : 0);

  const avgConf = rows.length
    ? Math.round((rows.reduce((s, e) => s + (e.confidence ?? 0), 0) / rows.length) * 100)
    : 0;

  return (
    <div className="min-h-screen bg-ink text-cream" data-testid="live-page">
      <Nav />
      <main className="pt-24 pb-8 px-6 md:px-8 lg:px-12 max-w-[1600px] mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <div className="micro-caps mb-1">Live translation</div>
            <h1 className="font-display text-3xl md:text-4xl tracking-tight">ISL → English</h1>
          </div>
          <div className="flex items-center gap-3">
            {live && (
              <div className="flex items-center gap-2 text-xs text-cream/60">
                <Circle className="w-2 h-2 fill-red-400 text-red-400 animate-landmark-pulse" strokeWidth={0} />
                Recording
              </div>
            )}
            <PrivacyBadge />
          </div>
        </div>

        {(cap.status === "offline" || cap.status === "denied" || cap.status === "error") && (
          <div className="mb-4 rounded-sm border border-copper/40 bg-copper/[0.06] p-4 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-copper mt-0.5 flex-shrink-0" strokeWidth={1.5} />
            <div>
              <div className="text-sm text-cream/90">
                {cap.status === "denied"
                  ? "Camera permission denied."
                  : cap.status === "offline"
                    ? "Backend unreachable — no predictions can be produced."
                    : "Could not start the camera."}
              </div>
              <div className="text-xs text-cream/50 mt-1">{cap.error}</div>
            </div>
          </div>
        )}

        <div data-testid="live-limits" className="mb-4 grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            ["Get in frame", "Sit back until your head, shoulders and both hands are visible. The badge on the video says how many hands it can see."],
            ["Sign one word", `Most of the ${VOCAB_SIZE} words use both hands, so keep both in view for the whole sign. One-handed words need only one.`],
            ["Lower your hands", "Dropping your hands ends the word and it's read. Unsure guesses still show, dimmed and marked."],
          ].map(([t, b], i) => (
            <div key={t} className="glass-card rounded-sm px-5 py-4">
              <div className="flex items-baseline gap-3 mb-1">
                <span className="font-display text-2xl text-copper">{`0${i + 1}`}</span>
                <span className="text-sm text-cream/90 font-medium">{t}</span>
              </div>
              <p className="text-xs text-cream/50 leading-relaxed">{b}</p>
            </div>
          ))}
        </div>
        <p className="mb-4 text-xs text-cream/50 leading-relaxed max-w-3xl">
          It reads hands and body, not facial expression, and was measured on studio recordings, so expect some
          mistakes on a webcam. Left-handed? Turn that on in <Link to="/settings" className="focus-ring rounded-sm underline underline-offset-4 hover:text-cream">Settings</Link>.
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* WEBCAM */}
          <div className="lg:col-span-8">
            <div className="relative rounded-sm overflow-hidden bg-black aspect-video border border-cream/10">
              <video
                ref={cap.videoRef}
                playsInline
                muted
                className={`absolute inset-0 w-full h-full object-cover -scale-x-100 ${live ? "opacity-100" : "opacity-0"}`}
              />
              <canvas ref={cap.canvasRef} className="hidden" />

              {!live && (
                <>
                  <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(201,123,74,0.09), transparent 55%), radial-gradient(ellipse at 50% 90%, rgba(110,231,242,0.05), transparent 60%), #050506" }} />
                  <div className="absolute inset-0 opacity-[0.04] pointer-events-none" style={{ backgroundImage: "repeating-linear-gradient(0deg, #F2ECE0 0px, #F2ECE0 1px, transparent 1px, transparent 3px)" }} />
                </>
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-ink/90" />
              {live && <LandmarkOverlay className="opacity-95" live={cap.landmarks} />}

              <div className="absolute top-4 left-4 flex items-center gap-2">
                <span className="micro-caps text-cyan">
                  {live ? `Live · ${cap.serverMs ?? "–"} ms` : "Cam 01 · preview"}
                </span>
              </div>
              {live && (
                <div
                  data-testid="hands-status"
                  className={`absolute top-4 right-4 px-2.5 py-1 rounded-sm text-[10px] uppercase tracking-widest bg-ink/80 border ${
                    handCount === 2 ? "text-cyan border-cyan/40" : handCount === 1 ? "text-copper border-copper/40" : "text-cream/60 border-cream/10"
                  }`}
                >
                  {handCount === 2 ? "Both hands in view" : handCount === 1 ? "One hand in view" : "No hands in view"}
                </div>
              )}

              {live && cap.framing && (
                <div
                  data-testid="framing-hint"
                  role="status"
                  className="absolute top-14 left-1/2 -translate-x-1/2 max-w-[90%] px-3 py-1.5 rounded-sm bg-ink/85 border border-copper/50 text-copper text-xs text-center"
                >
                  {cap.framing}
                </div>
              )}

              <div className="absolute bottom-0 left-0 right-0 px-4 pt-4 pb-20 md:px-8">
                {live && cap.prediction && (
                  <div className="flex items-center gap-3 mb-4">
                    <ConfidenceChip confidence={cap.prediction.confidence ?? 0} />
                  </div>
                )}
                <AssemblingCaption
                  text={caption}
                  placeholder={!live || !cap.prediction}
                  unsure={live && Boolean(cap.prediction?.low_confidence)}
                />
                {(currentEntry?.confidence ?? 1) < 0.7 && currentEntry?.corrections?.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-1.5" data-testid="correction-chips">
                    <span className="micro-caps text-cream/50 mr-1 self-center">Meant?</span>
                    {currentEntry.corrections.map((c) => (
                      <button
                        key={c}
                        data-testid={`correction-${c}`}
                        onClick={() =>
                          // Replace the last recognised word with the one the signer meant.
                          setTranscript((prev) => prev.map((e, i) =>
                            i === prev.length - 1
                              ? { ...e, text: c.replace(/_/g, " ").toUpperCase(), confidence: 1, lowConfidence: false, corrections: [], corrected: true }
                              : e))
                        }
                        className="focus-ring px-2.5 py-1 text-[11px] uppercase tracking-widest border border-cream/20 rounded-sm text-cream/70 hover:border-cyan hover:text-cyan transition-colors"
                      >
                        {c.replace(/_/g, " ")}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1 p-1.5 glass-panel rounded-full">
                <button
                  data-testid="live-camera-btn"
                  onClick={() => (live ? stopAndSave() : cap.start())}
                  className="focus-ring w-10 h-10 flex items-center justify-center rounded-full hover:bg-cream/10 transition-colors"
                  aria-label={live ? "Stop camera" : "Start camera"}
                  title={live ? "Stop camera" : "Start camera"}
                >
                  {live ? <VideoOff className="w-4 h-4" strokeWidth={1.5} /> : <Video className="w-4 h-4" strokeWidth={1.5} />}
                </button>
                <button
                  data-testid="live-pause-btn"
                  onClick={() => setPaused((p) => !p)}
                  className="focus-ring w-10 h-10 flex items-center justify-center rounded-full hover:bg-cream/10 transition-colors"
                  aria-label={paused ? "Resume" : "Pause"}
                >
                  {paused ? <Play className="w-4 h-4" strokeWidth={1.5} /> : <Pause className="w-4 h-4" strokeWidth={1.5} />}
                </button>
                <button
                  data-testid="live-mute-btn"
                  onClick={() => setMuted((m) => !m)}
                  className="focus-ring w-10 h-10 flex items-center justify-center rounded-full hover:bg-cream/10 transition-colors"
                  aria-label={muted ? "Unmute TTS" : "Mute TTS"}
                >
                  {muted ? <VolumeX className="w-4 h-4" strokeWidth={1.5} /> : <Volume2 className="w-4 h-4" strokeWidth={1.5} />}
                </button>
                <div className="w-px h-6 bg-cream/15 mx-1" />
                <button
                  data-testid="live-clear-btn"
                  onClick={() => setTranscript([])}
                  className="focus-ring w-10 h-10 flex items-center justify-center rounded-full hover:bg-cream/10 transition-colors"
                  aria-label="Clear transcript"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 glass-card rounded-sm" role="group" aria-label="Which words to recognise" data-testid="vocab-switcher">
                {[["focused", "Everyday words (20)"], ["all", "All 261 words"]].map(([v, label]) => (
                  <button
                    key={v}
                    onClick={() => chooseVocab(v)}
                    aria-pressed={vocab === v}
                    className={`focus-ring px-3 py-1.5 text-xs uppercase tracking-widest rounded-sm transition-colors ${
                      vocab === v ? "bg-cyan/20 text-cyan" : "text-cream/50 hover:text-cream"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {vocab === "focused" && cap.backend?.focused_words?.length > 0 && (
                <p className="basis-full order-last text-xs text-cream/50 leading-relaxed" data-testid="focused-words">
                  Understands: {cap.backend.focused_words.map((w) => w.replace(/_/g, " ")).join(", ")}.
                </p>
              )}
              <div className="flex items-center gap-4">
                {/* Only offer architectures the backend actually has loaded and trusts
                    (see backend/inference.py STALE_ARCHS) — offering a stale checkpoint
                    here just produces confident-looking garbage. */}
                {(cap.backend?.models?.length ? cap.backend.models : ["cnn"]).length > 1 && (
                  <div className="flex items-center gap-1 p-1 glass-card rounded-sm" data-testid="model-switcher">
                    {(cap.backend?.models?.length ? cap.backend.models : ["cnn"]).map((m) => (
                      <button
                        key={m}
                        onClick={() => setModel(m)}
                        className={`focus-ring px-3 py-1.5 text-xs uppercase tracking-widest rounded-sm transition-colors ${
                          model === m ? "bg-cyan/20 text-cyan" : "text-cream/50 hover:text-cream"
                        }`}
                      >
                        {m === "bilstm" ? "BiLSTM" : m === "cnn" ? "CNN" : m.charAt(0).toUpperCase() + m.slice(1)}
                      </button>
                    ))}
                  </div>
                )}
                <div className="text-xs text-cream/40">Session · {mmss(live ? cap.elapsed : 0)}</div>
              </div>
            </div>
          </div>

          {/* SIDEBAR */}
          <aside className="lg:col-span-4 glass-panel rounded-sm p-6 flex flex-col max-h-[calc(100vh-140px)]">
            {(sentence?.sentence || sentenceBusy || (live && transcript.length > 0)) && (
              <div className="mb-5 pb-5 border-b border-cream/10" data-testid="sentence-panel">
                <div className="flex items-center justify-between mb-2">
                  <span className="micro-caps flex items-center gap-1.5 text-copper">
                    <Sparkles className="w-3 h-3" strokeWidth={1.5} />
                    Sentence
                  </span>
                  {sentence?.source && (
                    <span className="text-[9px] uppercase tracking-widest text-cream/35">{sentence.source}</span>
                  )}
                </div>
                <p className="text-sm text-cream/90 leading-relaxed min-h-[1.5rem]" data-testid="sentence-text">
                  {sentenceBusy && !sentence?.sentence ? "Forming…" : sentence?.sentence || "Pause after signing to form a sentence."}
                </p>
                {live && (
                  <button
                    data-testid="form-sentence-btn"
                    onClick={runFormSentence}
                    disabled={sentenceBusy || transcript.length <= sentencedCount.current}
                    className="focus-ring mt-2 text-[10px] uppercase tracking-widest text-cyan hover:text-cyan/70 disabled:text-cream/25 disabled:cursor-not-allowed transition-colors"
                  >
                    {sentenceBusy ? "Forming…" : "Form sentence now"}
                  </button>
                )}
              </div>
            )}
            <div className="flex items-center justify-between mb-4">
              <span className="micro-caps">Session transcript</span>
              <span className="text-[10px] text-cream/40">{rows.length} entries</span>
            </div>
            <div ref={scrollRef} className="flex-1 overflow-y-auto no-scrollbar space-y-3 pr-1" data-testid="transcript-list">
              {rows.map((e) => (
                <motion.div
                  key={e.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25 }}
                  className="border-l-2 border-copper/60 pl-3 py-1"
                >
                  <div className="text-[10px] text-cream/40 uppercase tracking-widest mb-0.5">
                    {e.ts} · {Math.round((e.confidence ?? 0) * 100)}%{e.lowConfidence ? " · unsure" : ""}
                  </div>
                  <div className={`text-sm leading-snug ${e.lowConfidence ? "text-cream/55" : "text-cream/90"}`}>{e.text}</div>
                </motion.div>
              ))}
              {rows.length === 0 && (
                <div className="text-sm text-cream/40 italic">
                  {live ? "Listening — sign something." : "Start the camera to begin a session."}
                </div>
              )}
            </div>
            <div className="hair-divider my-4" />
            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <div className="font-display text-2xl text-copper">{rows.length}</div>
                <div className="text-[10px] uppercase tracking-widest text-cream/40 mt-1">Signs</div>
              </div>
              <div>
                <div className="font-display text-2xl text-cyan">{avgConf}%</div>
                <div className="text-[10px] uppercase tracking-widest text-cream/40 mt-1">Avg conf.</div>
              </div>
              <div>
                <div className="font-display text-2xl text-cream">{mmss(live ? cap.elapsed : 0)}</div>
                <div className="text-[10px] uppercase tracking-widest text-cream/40 mt-1">Elapsed</div>
              </div>
            </div>
            {cap.backend && (
              <div className="mt-3 text-[10px] text-cream/35 leading-relaxed">
                {cap.backend.num_labels > 0
                  ? `${cap.backend.num_labels} classes loaded · model: ${model}`
                  : "Backend in mock mode — no checkpoints in backend/models/."}
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
