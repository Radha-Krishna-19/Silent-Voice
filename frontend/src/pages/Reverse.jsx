import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, Pause, Play, AlertTriangle, Box, User } from "lucide-react";
import Nav from "../components/Nav";
import SignPlayer from "../components/SignPlayer";
import Hand3D from "../components/Hand3D";
import { signWord, IS_LOCAL_BACKEND, SERVER_HINT } from "../lib/api";
import { ALL_WORDS, VOCAB_SIZE, pretty } from "../lib/vocabulary";
import { PageTransition } from "../components/motion";

/*
 * Learn a sign.
 *
 * This page used to take free English text, re-order it into ISL gloss and
 * play each word. But only the 261 words with real recordings can be signed,
 * so most sentences came back half-missing. It now lists exactly those words:
 * pick one and it is replayed from the recording the recogniser was trained on.
 */
export default function Reverse() {
  const [params] = useSearchParams();
  const initial = ALL_WORDS.includes(params.get("q")) ? params.get("q") : "hello";
  const [word, setWord] = useState(initial);
  const [query, setQuery] = useState("");
  const [seq, setSeq] = useState(null);
  const [status, setStatus] = useState("idle"); // idle | loading | ready | error
  const [error, setError] = useState(null);
  const [playing, setPlaying] = useState(true);
  const [current, setCurrent] = useState(0);
  const [view, setView] = useState("3d");            // 3d | signer
  const [cycle, setCycle] = useState(0);             // remounts the 3-D player for each replay

  // Landing page and command palette link here with ?q=<word>.
  useEffect(() => {
    const q = params.get("q");
    if (q && ALL_WORDS.includes(q)) setWord(q);
  }, [params]);

  useEffect(() => {
    let alive = true;
    setStatus("loading");
    setError(null);
    signWord(word)
      .then((data) => {
        if (!alive) return;
        setSeq(data); setCurrent(0); setCycle((c) => c + 1); setPlaying(true); setStatus("ready");
      })
      .catch((err) => {
        if (!alive) return;
        setStatus("error"); setError(err?.message ?? "backend unreachable");
      });
    return () => { alive = false; };
  }, [word]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, "_");
    return q ? ALL_WORDS.filter((w) => w.includes(q)) : ALL_WORDS;
  }, [query]);

  const playable = seq?.items?.filter((i) => i.available) ?? [];

  return (
    <div className="min-h-screen bg-ink text-cream" data-testid="reverse-page">
      <Nav />
      <PageTransition>
      <main className="pt-24 pb-12 px-6 md:px-12 lg:px-20 max-w-[1500px] mx-auto">
        <div className="micro-caps mb-2">Reverse mode</div>
        <h1 className="font-display text-3xl md:text-5xl tracking-tight leading-[1.08] mb-2">
          Pick a word. <span className="italic text-copper">Watch it signed.</span>
        </h1>
        <p className="text-cream/60 max-w-3xl mb-8 leading-relaxed">
          Every one of the {VOCAB_SIZE} words the recogniser knows, replayed from the{" "}
          <span className="text-cream">same landmark recordings the model was trained on</span> —
          a real signer's hands, not an animated avatar. Learn a word here, then try it on the Live or Practice page.
        </p>


        {status === "error" && (
          <div className="mb-6 rounded-sm border border-copper/40 bg-copper/[0.06] p-4 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-copper mt-0.5 flex-shrink-0" strokeWidth={1.5} />
            <div>
              <div className="text-sm text-cream/90">Backend unreachable — cannot load the sign.</div>
              <div className="text-xs text-cream/50 mt-1">
                {error} · {IS_LOCAL_BACKEND
                  ? <>start it with <code className="font-mono">cd backend &amp;&amp; python server.py</code></>
                  : SERVER_HINT}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* PLAYER */}
          <div className="lg:col-span-8">
            <div className="relative rounded-sm overflow-hidden bg-black aspect-[4/3] border border-cream/10">
              <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 40%, rgba(110,231,242,0.06), transparent 60%), #050506" }} />
              {playable.length > 0 ? (
                view === "3d" && playable[current]?.hands3d ? (
                  <Hand3D
                    key={`${cycle}-${current}`}
                    className="absolute inset-0"
                    frames={playable[current].hands3d}
                    aspect={seq.hands3d_aspect ?? 16 / 9}
                    fps={seq.hands3d_fps ?? 24}
                    loop={false}
                    playing={playing}
                    showControls={false}
                    onEnd={() => {
                      setCurrent((c) => (c + 1) % playable.length);
                      setCycle((c) => c + 1);
                    }}
                  />
                ) : (
                  // Positioned like Hand3D: an in-flow canvas sat underneath the
                  // absolute background layer above, so "Whole signer" was blank.
                  <div className="absolute inset-0">
                    <SignPlayer
                      items={seq.items}
                      fps={seq.fps}
                      quant={seq.quant}
                      playing={playing}
                      onWordChange={(_, idx) => setCurrent(idx)}
                    />
                  </div>
                )
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-cream/30 text-sm">
                  {status === "loading" ? "Loading sign…" : "Pick a word to see it signed."}
                </div>
              )}

              {/* view switch */}
              <div className="absolute top-4 left-4 flex items-center gap-1 p-1 glass-panel rounded-sm z-10">
                {[
                  ["3d", "3D hands", Box],
                  ["signer", "Whole signer", User],
                ].map(([v, label, Icon]) => (
                  <button
                    key={v}
                    onClick={() => { setView(v); setCurrent(0); setCycle((c) => c + 1); }}
                    data-testid={`reverse-view-${v}`}
                    className={`focus-ring px-2.5 py-1.5 rounded-sm text-[10px] uppercase tracking-widest flex items-center gap-1.5 ${
                      view === v ? "bg-copper text-ink" : "text-cream/55 hover:text-cream"
                    }`}
                  >
                    <Icon className="w-3 h-3" strokeWidth={1.5} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {playable[current] && (
                <div className="absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-ink to-transparent pointer-events-none">
                  <div className="micro-caps mb-1">Now signing</div>
                  <div className="font-display text-3xl">
                    {pretty(playable[current].label)}
                  </div>
                  <div className="text-[10px] text-cream/40 mt-1 uppercase tracking-widest">
                    real recording · {playable[current].takes} takes available · {playable[current].hands} hands
                  </div>
                </div>
              )}

              <button
                onClick={() => setPlaying((p) => !p)}
                className="absolute top-4 right-4 z-10 focus-ring w-10 h-10 flex items-center justify-center rounded-full glass-panel"
                aria-label={playing ? "Pause" : "Play"}
              >
                {playing ? <Pause className="w-4 h-4" strokeWidth={1.5} /> : <Play className="w-4 h-4" strokeWidth={1.5} />}
              </button>
            </div>

          </div>

          {/* SIDEBAR */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="glass-panel rounded-sm p-5" data-testid="word-picker">
              <div className="flex items-baseline justify-between mb-3">
                <div className="micro-caps">Words you can learn</div>
                <div className="text-[10px] text-cream/40 uppercase tracking-widest">{shown.length} / {VOCAB_SIZE}</div>
              </div>
              <label className="flex items-center gap-2 border border-cream/15 rounded-sm px-3 py-2 mb-3 focus-within:border-copper/60">
                <Search className="w-3.5 h-3.5 text-cream/40" strokeWidth={1.5} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search a word…"
                  data-testid="reverse-search"
                  className="flex-1 bg-transparent outline-none text-sm text-cream placeholder:text-cream/30"
                />
              </label>
              <div className="max-h-[420px] overflow-y-auto pr-1 grid grid-cols-2 gap-1.5">
                {shown.map((w) => (
                  <button
                    key={w}
                    onClick={() => setWord(w)}
                    data-testid={`reverse-word-${w}`}
                    className={`focus-ring text-left px-3 py-2 text-xs uppercase tracking-widest rounded-sm border transition-colors ${
                      w === word
                        ? "border-copper bg-copper text-ink"
                        : "border-cream/10 text-cream/60 hover:border-cream/35 hover:text-cream"
                    }`}
                  >
                    {pretty(w)}
                  </button>
                ))}
                {shown.length === 0 && (
                  <div className="col-span-2 text-xs text-cream/40 py-4">
                    Not in the {VOCAB_SIZE}-word vocabulary yet.
                  </div>
                )}
              </div>
            </div>

            <div className="glass-card rounded-sm p-5">
              <div className="micro-caps mb-2">How this works</div>
              <p className="text-xs text-cream/55 leading-relaxed">
                Each sign is the <span className="text-cream/80">medoid take</span> for that word —
                the recording closest to the class average, chosen from every take in the dataset.
                It is replayed from the identical tensors used to train the recogniser, so forward
                and reverse translation share one source of truth.
              </p>
            </div>
          </aside>
        </div>
      </main>
      </PageTransition>
    </div>
  );
}
