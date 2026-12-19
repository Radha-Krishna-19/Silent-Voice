// Checks the in-browser pipeline (src/lib/browserModel.js) against the Python one.
// Inputs are produced by the Python code: node scripts/parity-browser-model.mjs <parity.json> <prep.json> <refs.json>
import fs from "node:fs";
import { BrowserCNN, windowFromFrames, canonicalizePose } from "../src/lib/browserModel.js";

const [parityF, prepF, refsF] = process.argv.slice(2);
const man = JSON.parse(fs.readFileSync("public/model/cnn.json"));
const buf = fs.readFileSync("public/model/cnn.bin");
const net = new BrowserCNN(man, new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4));
let fail = 0;

// 1. model: raw logits vs NumpyCNN (same input, mean/std removed so only the network is compared)
const par = JSON.parse(fs.readFileSync(parityF));
const x = Float32Array.from(par.x), ref = par.logits;
let maxErr = 0;
for (let b = 0; b < 3; b++) {
  const win = Array.from({ length: 60 }, (_, t) => x.subarray((b * 60 + t) * 225, (b * 60 + t + 1) * 225).map((v, f) => v * (net.std[f] + 1e-6) + net.mean[f]));
  const z = net.logits(win);
  for (let i = 0; i < z.length; i++) maxErr = Math.max(maxErr, Math.abs(z[i] - ref[b * z.length + i]));
}
console.log(`model logits   max |diff| = ${maxErr.toExponential(2)}`);
if (maxErr > 1e-3) fail++;

// 2. preprocessing: windowFromFrames vs server._window
let pErr = 0;
for (const c of JSON.parse(fs.readFileSync(prepF))) {
  const w = windowFromFrames(c.frames.map((f) => Float32Array.from(f)), c.lh);
  for (let t = 0; t < 60; t++) for (let f = 0; f < 225; f++) pErr = Math.max(pErr, Math.abs(w[t][f] - c.win[t][f]));
}
console.log(`preprocessing  max |diff| = ${pErr.toExponential(2)}`);
if (pErr > 1e-4) fail++;

// 3. end to end on the 261 reference recordings
const R = JSON.parse(fs.readFileSync(refsF));
let ok = 0, top3 = 0; const t0 = performance.now();
// practice_refs.npz is stored with raw pose (pre-canonical); serve it the way live windows are served
R.refs.forEach((win, i) => {
  const p = net.predict(canonicalizePose(win.map((f) => Float32Array.from(f))));
  if (p.label === R.labels[i]) ok++;
  if ([p.label, ...p.alternatives.map((a) => a.label)].includes(R.labels[i])) top3++;
});
const ms = (performance.now() - t0) / R.refs.length;
console.log(`reference signs: top-1 ${ok}/${R.refs.length}, top-3 ${top3}/${R.refs.length}, ${ms.toFixed(1)} ms per sign`);
if (ok < R.refs.length - 2) fail++;   // Python NumpyCNN gets 261/261 on these
process.exit(fail ? 1 : 0);
