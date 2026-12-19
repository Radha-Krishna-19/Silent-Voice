/**
 * Silent Voice in the browser: the same recognition pipeline the FastAPI server
 * runs, ported line for line so the static site (GitHub Pages) needs no backend.
 *
 *   MediaPipe Holistic landmarks  ->  225 features per frame (left hand, right hand, pose)
 *   SignSegmenter                 ->  cut the stream into one sign (hand visibility)
 *   windowFromFrames              ->  resample to 60 frames, canonical pose, wrist-relative hands
 *   CNN                           ->  261 class probabilities
 *
 * Python sources this mirrors (keep them in step):
 *   ml/scripts/preprocess.py   canonicalize_pose, _normalize, mirror_sequence
 *   backend/server.py          _window
 *   backend/segmenter.py       SignSegmenter
 *   backend/npmodels.py        NumpyCNN (BatchNorm is folded into the conv weights at export)
 *   backend/framing.py         framing_hint
 * Parity is checked by scripts/parity-browser-model.mjs against outputs of the Python code.
 */

export const T = 60;
export const F = 225;
const CANON_SHOULDER_MID = [0.501, 0.382];
const CANON_SHOULDER_W = 0.137;
const POSE_SWAP = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16],
  [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];

// ---------------------------------------------------------------- features
/** One frame of MediaPipe Holistic output -> Float32Array(225). Missing parts stay zero. */
export function frameFeatures(left, right, pose) {
  const out = new Float32Array(F);
  const put = (lms, at, n) => {
    if (!lms || !lms.length) return;
    for (let i = 0; i < n; i++) {
      const p = lms[i];
      out[at + i * 3] = p.x; out[at + i * 3 + 1] = p.y; out[at + i * 3 + 2] = p.z;
    }
  };
  put(left, 0, 21);
  put(right, 63, 21);
  put(pose, 126, 33);
  return out;
}

// ---------------------------------------------------------------- preprocessing
function linspaceIdx(n, t) {
  // np.linspace(0, n - 1, t).astype(int)  (truncation toward zero)
  const idx = new Array(t);
  for (let i = 0; i < t; i++) idx[i] = t === 1 ? 0 : Math.trunc((i * (n - 1)) / (t - 1) + 1e-9);
  return idx;
}

export function canonicalizePose(seq) {
  const n = seq.length;
  const present = seq.map((f) => { let s = 0; for (let j = 126; j < 225; j++) s += Math.abs(f[j]); return s > 0; });
  if (!present.some(Boolean)) return seq;
  let mx = 0, my = 0, w = 0, c = 0;
  for (let t = 0; t < n; t++) {
    if (!present[t]) continue;
    const f = seq[t];
    const ax = f[126 + 33], ay = f[126 + 34], bx = f[126 + 36], by = f[126 + 37];   // pose 11 and 12
    mx += (ax + bx) / 2; my += (ay + by) / 2; w += Math.hypot(ax - bx, ay - by); c++;
  }
  mx /= c; my /= c; w /= c;
  if (w < 1e-3) return seq;
  const k = CANON_SHOULDER_W / w;
  return seq.map((f, t) => {
    if (!present[t]) return f;
    const g = Float32Array.from(f);
    for (let j = 0; j < 33; j++) {
      const o = 126 + j * 3;
      g[o] = (f[o] - mx) * k + CANON_SHOULDER_MID[0];
      g[o + 1] = (f[o + 1] - my) * k + CANON_SHOULDER_MID[1];
      g[o + 2] = f[o + 2] * k;
    }
    return g;
  });
}

function normalize(seq) {
  return canonicalizePose(seq).map((f) => {
    const g = Float32Array.from(f);
    const hand = (at) => {
      let any = false;
      for (let j = at; j < at + 63; j++) if (g[j] !== 0) { any = true; break; }
      if (!any) return;
      const x0 = g[at], y0 = g[at + 1], z0 = g[at + 2];
      for (let i = 0; i < 21; i++) { g[at + i * 3] -= x0; g[at + i * 3 + 1] -= y0; g[at + i * 3 + 2] -= z0; }
    };
    hand(0); hand(63);
    let poseAny = false;
    for (let j = 126; j < 225; j++) if (g[j] !== 0) { poseAny = true; break; }
    const sw = poseAny ? Math.hypot(g[126 + 33] - g[126 + 36], g[126 + 34] - g[126 + 37]) : 0;
    if (sw > 1e-3) for (let j = 0; j < 126; j++) g[j] /= sw;
    return g;
  });
}

function mirror(seq) {
  return seq.map((f) => {
    const g = new Float32Array(F);
    g.set(f.subarray(63, 126), 0);
    g.set(f.subarray(0, 63), 63);
    for (let j = 0; j < 126; j += 3) g[j] = -g[j];
    for (let j = 0; j < 33; j++) {
      const o = 126 + j * 3;
      g[o] = 1 - f[o]; g[o + 1] = f[o + 1]; g[o + 2] = f[o + 2];
    }
    for (const [a, b] of POSE_SWAP) {
      for (let d = 0; d < 3; d++) {
        const ia = 126 + a * 3 + d, ib = 126 + b * 3 + d;
        const t = g[ia]; g[ia] = g[ib]; g[ib] = t;
      }
    }
    return g;
  });
}

/** server.py _window: resample to 60 frames, normalise, optionally mirror for left-handed signers. */
export function windowFromFrames(frames, leftHanded = false) {
  const idx = linspaceIdx(frames.length, T);
  let win = normalize(idx.map((i) => frames[i]));
  if (leftHanded) win = mirror(win);
  return win;
}

// ---------------------------------------------------------------- segmenter (segmenter.py)
export class SignSegmenter {
  constructor({ startFrames = 3, gapFrames = 6, minFrames = 8, maxFrames = 90, preRoll = 2 } = {}) {
    Object.assign(this, { startFrames, gapFrames, minFrames, maxFrames, preRoll });
    this.reset();
  }

  reset() {
    this.recent = []; this.seg = []; this.hands = []; this.run = 0; this.gap = 0; this.active = false;
  }

  get length() { return this.seg.length; }

  /** Feed one frame; returns the frames of a finished sign, else null. */
  push(feats, handsVisible) {
    if (!this.active) {
      this.recent.push([feats, handsVisible]);
      if (this.recent.length > this.preRoll + this.startFrames) this.recent.shift();
      this.run = handsVisible ? this.run + 1 : 0;
      if (this.run >= this.startFrames) {
        this.active = true;
        this.seg = this.recent.map((r) => r[0]);
        this.hands = this.recent.map((r) => r[1]);
        this.gap = 0;
      }
      return null;
    }
    this.seg.push(feats);
    this.hands.push(handsVisible);
    this.gap = handsVisible ? 0 : this.gap + 1;
    if (this.gap >= this.gapFrames || this.seg.length >= this.maxFrames) return this.finish();
    return null;
  }

  finish() {
    const { seg, hands } = this;
    this.reset();
    const first = hands.indexOf(true), last = hands.lastIndexOf(true);
    if (first < 0) return null;
    const out = seg.slice(first, last + 1);
    return out.length >= this.minFrames ? out : null;
  }
}

// ---------------------------------------------------------------- framing (framing.py)
export function framingHint(pose) {
  if (!pose || !pose.length) return "Step into view so your head and shoulders show";
  const l = pose[11], r = pose[12];
  const vis = (p) => (p.visibility == null ? 1 : p.visibility);
  if (Math.min(vis(l), vis(r)) < 0.5 || Math.max(l.y, r.y) > 0.97) return "Move back a little so both shoulders are in the frame";
  const width = Math.abs(l.x - r.x);
  if (width > 0.5) return "You are too close: move back so your hands stay in the frame";
  if (width < 0.12) return "Come a little closer to the camera";
  return null;
}

// ---------------------------------------------------------------- binary files
/** Fetch a binary file. Hosts that cannot serve .bin get a base64 copy (REACT_APP_B64=1, *.bin.json). */
export async function fetchBinary(url) {
  if (process.env.REACT_APP_B64 === "1") {
    const s = await fetch(`${url}.json`).then((r) => { if (!r.ok) throw new Error(`${url} missing`); return r.json(); });
    const bin = atob(s), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} missing`);
  return r.arrayBuffer();
}

// ---------------------------------------------------------------- CNN (npmodels.NumpyCNN)
function erf(x) {
  const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return s * y;
}
const gelu = (x) => 0.5 * x * (1 + erf(x / Math.SQRT2));

function conv1d(x, cin, len, w, b, cout, k) {
  // x: [cin][len] flat, w: [cout][cin][k], same padding
  const pad = k >> 1, out = new Float32Array(cout * len);
  for (let o = 0; o < cout; o++) {
    const bo = b[o];
    for (let t = 0; t < len; t++) out[o * len + t] = bo;
    for (let c = 0; c < cin; c++) {
      const xr = c * len, wr = (o * cin + c) * k;
      for (let kk = 0; kk < k; kk++) {
        const wv = w[wr + kk];
        if (wv === 0) continue;
        const sh = kk - pad, t0 = Math.max(0, -sh), t1 = Math.min(len, len - sh);
        const orow = o * len;
        for (let t = t0; t < t1; t++) out[orow + t] += wv * x[xr + t + sh];
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = gelu(out[i]);
  return out;
}

function maxpool2(x, ch, len) {
  const l2 = len >> 1, out = new Float32Array(ch * l2);
  for (let c = 0; c < ch; c++) for (let t = 0; t < l2; t++) out[c * l2 + t] = Math.max(x[c * len + 2 * t], x[c * len + 2 * t + 1]);
  return out;
}

function linear(x, w, b, nout, nin) {
  const out = new Float32Array(nout);
  for (let o = 0; o < nout; o++) { let s = b[o]; const r = o * nin; for (let i = 0; i < nin; i++) s += w[r + i] * x[i]; out[o] = s; }
  return out;
}

export class BrowserCNN {
  static async load(base = `${process.env.PUBLIC_URL || ""}/model`) {
    const [man, buf] = await Promise.all([
      fetch(`${base}/cnn.json`).then((r) => { if (!r.ok) throw new Error("model manifest missing"); return r.json(); }),
      fetchBinary(`${base}/cnn.bin`),
    ]);
    return new BrowserCNN(man, new Float32Array(buf));
  }

  constructor(man, data) {
    this.labels = man.labels;
    this.mean = Float32Array.from(man.mean);
    this.std = Float32Array.from(man.std);
    this.testAcc = man.test_acc;
    this.t = {};
    for (const [k, v] of Object.entries(man.tensors)) {
      const n = v.shape.reduce((a, b) => a * b, 1);
      this.t[k] = { data: data.subarray(v.offset, v.offset + n), shape: v.shape };
    }
  }

  /** window: Array(60) of Float32Array(225), already normalised by windowFromFrames. Returns logits. */
  logits(window) {
    const x = new Float32Array(F * T);                 // channels-first after mean/std
    for (let t = 0; t < T; t++) for (let f = 0; f < F; f++) x[f * T + t] = (window[t][f] - this.mean[f]) / (this.std[f] + 1e-6);
    const c = (i) => this.t[`conv${i}.w`];
    let z = conv1d(x, F, T, c(0).data, this.t["conv0.b"].data, c(0).shape[0], c(0).shape[2]);
    let ch = c(0).shape[0], len = T;
    z = maxpool2(z, ch, len); len >>= 1;
    z = conv1d(z, ch, len, c(1).data, this.t["conv1.b"].data, c(1).shape[0], c(1).shape[2]); ch = c(1).shape[0];
    z = maxpool2(z, ch, len); len >>= 1;
    z = conv1d(z, ch, len, c(2).data, this.t["conv2.b"].data, c(2).shape[0], c(2).shape[2]); ch = c(2).shape[0];
    const h = new Float32Array(ch * 2);
    for (let i = 0; i < ch; i++) {
      let s = 0, m = -Infinity;
      for (let t = 0; t < len; t++) { const v = z[i * len + t]; s += v; if (v > m) m = v; }
      h[i] = s / len; h[ch + i] = m;
    }
    const fc0 = this.t["fc0.w"], fc1 = this.t["fc1.w"];
    const h1 = linear(h, fc0.data, this.t["fc0.b"].data, fc0.shape[0], fc0.shape[1]).map(gelu);
    return linear(h1, fc1.data, this.t["fc1.b"].data, fc1.shape[0], fc1.shape[1]);
  }

  /** inference.predict: top 3 with softmax confidence; `allowed` restricts the vocabulary. */
  predict(window, allowed = null) {
    const t0 = performance.now();
    const z = this.logits(window);
    let keep = null;
    if (allowed && allowed.length) { const set = new Set(allowed); keep = this.labels.map((l) => set.has(l)); if (!keep.some(Boolean)) keep = null; }
    let mx = -Infinity;
    for (let i = 0; i < z.length; i++) if ((!keep || keep[i]) && z[i] > mx) mx = z[i];
    const p = new Float32Array(z.length); let sum = 0;
    for (let i = 0; i < z.length; i++) { p[i] = !keep || keep[i] ? Math.exp(z[i] - mx) : 0; sum += p[i]; }
    const order = [...p.keys()].sort((a, b) => p[b] - p[a]).slice(0, 3);
    const alts = order.map((i) => ({ label: this.labels[i], confidence: p[i] / sum }));
    return {
      label: alts[0].label, confidence: alts[0].confidence, alternatives: alts.slice(1),
      model: "cnn", latency_ms: performance.now() - t0, mock: false, in_browser: true,
    };
  }
}
