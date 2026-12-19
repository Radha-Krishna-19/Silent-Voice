import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import VocabularyWall from "../components/VocabularyWall";
import Hand3D from "../components/Hand3D";
import { Marquee } from "../components/motion/advanced";
import { ALL_WORDS } from "../lib/vocabulary";
import { fetchPracticeReference } from "../lib/api";
import { pretty } from "./Shell";

const STEPS = [
  ["Camera", "Your webcam, in the browser. Nothing is recorded or sent anywhere."],
  ["75 points", "MediaPipe finds 21 points on each hand and 33 on the body, 15 times a second."],
  ["One sign", "When your hands come down, the movement in between is cut out as one sign."],
  ["The word", "A trained network names the sign, with its two closest alternatives."],
];

export default function Home() {
  const [word, setWord] = useState("hello");
  const [ref, setRef] = useState(null);
  useEffect(() => {
    let live = true;
    fetchPracticeReference(word).then((r) => { if (live && r?.available) setRef(r); }).catch(() => {});
    return () => { live = false; };
  }, [word]);

  return (
    <>
      <section className="sv-h3">
        <div className="sv-h3-wall" aria-hidden="true"><VocabularyWall className="absolute inset-0" columns={2} onWord={(w) => w && setWord(w)} /></div>
        <div className="sv-h3-glow" aria-hidden="true" />
        <div className="sv-wrap sv-h3-in">
          <h1>Every gesture,<br /><em>heard.</em></h1>
          <p className="sv-lead">Sign in Indian Sign Language at your webcam and the words appear on screen. Type English and watch it signed back by a real recorded signer.</p>
          <div className="sv-cta">
            <Link to="/translate" className="sv-btn sv-btn-copper">Start translating <span aria-hidden="true">↗</span></Link>
            <Link to="/learn" className="sv-btn sv-btn-ghost">Learn a sign</Link>
          </div>
          <p className="sv-h3-note"><span className="sv-dot on" /> Runs in your browser · the camera feed never leaves your device</p>
        </div>
      </section>

      <div className="sv-ribbon" aria-hidden="true">
        <Marquee speed={60}>{ALL_WORDS.slice(0, 80).map((w) => <span key={w}>{pretty(w)}</span>)}</Marquee>
      </div>

      <section className="sv-section">
        <div className="sv-wrap sv-watch">
          <div>
            <h2>Watch it <em>signed.</em></h2>
            <p className="sv-muted sv-watch-p">Every word the model knows is replayed from the same landmark recording it learned from. This is <b>{pretty(word).toLowerCase()}</b>, the word on the wall right now. Drag to turn it.</p>
            <div className="sv-stats">
              <div><b>261</b><span>signs, where most published ISL work reports on twenty</span></div>
              <div><b>95.95%</b><span>correct on 642 clips the model never saw</span></div>
            </div>
          </div>
          <div className="sv-handcard">
            {ref && <Hand3D key={word} className="absolute inset-0" frames={ref.frames} aspect={ref.aspect} fps={ref.fps} />}
            <span className="sv-handcard-word">{pretty(word)}</span>
          </div>
        </div>
      </section>

      <section className="sv-section sv-howto">
        <div className="sv-wrap">
          <h2>How a sign becomes <em>a word.</em></h2>
          <ol className="sv-flow">
            {STEPS.map(([t, d], i) => <li key={t} style={{ "--i": i }}><i aria-hidden="true" /><b>{t}</b><p>{d}</p></li>)}
          </ol>
        </div>
      </section>
    </>
  );
}
