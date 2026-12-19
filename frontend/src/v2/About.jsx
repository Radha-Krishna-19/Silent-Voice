import { useEffect, useState } from "react";
import { fetchComparison } from "../lib/api";

const pct = (v) => `${(v * 100).toFixed(2)}%`;

export default function About() {
  const [c, setC] = useState(null);
  useEffect(() => { fetchComparison().then(setC).catch(() => setC(false)); }, []);
  const m = c && c.models;
  const rows = m ? [m.cnn, m.bilstm].filter(Boolean) : [];

  return (
    <div className="sv-wrap">
      <div className="sv-page-h">
        <h1>About Silent Voice</h1>
        <p>A two-way translator between Indian Sign Language and English, built as a final-year project at Amrita Vishwa Vidyapeetham, Coimbatore.</p>
      </div>

      <section className="sv-section" style={{ paddingTop: 16 }}>
        <h2>Why landmarks, not video</h2>
        <div className="sv-prose" style={{ marginTop: 20 }}>
          <p>The model never sees your face or your room. MediaPipe turns each camera frame into 75 points: 21 on each hand and 33 on the body. Hands are measured from their own wrist and scaled by shoulder width, so a sign looks the same whether you sit close to the camera or far from it.</p>
          <p>A sign is cut out of the stream when your hands come up and go down again, stretched to 60 frames, and read by a small 1-D convolutional network that looks at how the points move over time.</p>
        </div>
      </section>

      <section className="sv-section" style={{ paddingTop: 0 }}>
        <h2>Results</h2>
        <p className="sv-muted" style={{ marginTop: 12, maxWidth: "62ch" }}>
          Measured on {c ? c.n_test : 642} clips the models never saw during training, across {c ? c.n_classes : 261} signs from the INCLUDE dataset.
        </p>
        <div className="sv-bars" aria-label="Test accuracy">
          {rows.length ? rows.map((r, i) => (
            <div className={`sv-bar ${i ? "dim" : ""}`} key={r.name}>
              <span>{r.name}</span><i><b style={{ width: `${r.test_acc * 100}%` }} /></i><em>{pct(r.test_acc)}</em>
            </div>
          )) : <p className="sv-small">{c === false ? "Results could not be loaded." : "Loading…"}</p>}
        </div>
        {rows.length === 2 && (
          <ul className="sv-list">
            <li><b>Chosen model</b><span>The 1-D CNN: more accurate than the BiLSTM, with {(m.bilstm.params / m.cnn.params).toFixed(1)}× fewer parameters ({(m.cnn.params / 1e6).toFixed(2)} M) and {(m.bilstm.latency_ms_mean / m.cnn.latency_ms_mean).toFixed(1)}× faster.</span></li>
            <li><b>Top-5 accuracy</b><span>{pct(m.cnn.test_top5_acc)}: the right sign is almost always among the model's first guesses, which is why three are shown.</span></li>
            <li><b>Macro F1</b><span>{m.cnn.macro_f1.toFixed(3)} across all 261 signs, so rare signs are not hidden behind common ones.</span></li>
            <li><b>In your browser</b><span>The same network runs here in JavaScript. Its outputs match the Python version to six decimal places on every one of the 261 reference recordings.</span></li>
          </ul>
        )}
      </section>

      <section className="sv-section" style={{ paddingTop: 0 }}>
        <h2>What it cannot do yet</h2>
        <ul className="sv-list">
          <li><b>Isolated signs only</b><span>Lower your hands between words. Continuous signing without pauses is not segmented.</span></li>
          <li><b>261 words</b><span>Anything outside the INCLUDE vocabulary is shown as its closest match, or as "not sure".</span></li>
          <li><b>No facial grammar</b><span>Facial expression and head movement carry meaning in ISL; they are not captured.</span></li>
          <li><b>One reference per word</b><span>Practice scores you against a single recorded signer, so a valid regional variant can score low.</span></li>
          <li><b>Lab conditions</b><span>INCLUDE was filmed in good light against plain walls. Dim rooms and busy backgrounds lower accuracy.</span></li>
        </ul>
      </section>

      <section className="sv-section" style={{ paddingTop: 0 }}>
        <h2>Credits</h2>
        <ul className="sv-list">
          <li><b>P. M. Radha Krishna</b><span>Recognition models (1-D CNN and BiLSTM, comparison and ablations), the browser pipeline, and the application.</span></li>
          <li><b>Vasudev Kishor</b><span>Team member; Transformer model (in progress).</span></li>
          <li><b>T. Senthil Kumar</b><span>Course faculty, 23CSE461 Neural Networks and Deep Learning.</span></li>
          <li><b>INCLUDE dataset</b><span>Indian Sign Language recordings by AI4Bharat, used for training and the reference signs.</span></li>
        </ul>
      </section>
    </div>
  );
}
