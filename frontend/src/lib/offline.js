/**
 * The backend's REST endpoints, answered in the browser for the static site.
 * Each function mirrors one Python function; keep them in step:
 *   textToGloss / buildSequence   backend/gloss.py  text_to_gloss, build_sequence
 *   sentence                      backend/nlg.py    _rule_based (the LLM path needs a server)
 *   scorePractice                 backend/practice.py score
 *   reference                     backend/practice.py reference
 * Data comes from frontend/public/data, written by scripts/export_static_data.py.
 */

import { fetchBinary } from "./browserModel.js";

const BASE = `${process.env.PUBLIC_URL || ""}/data`;

// ------------------------------------------------------------------ data
let bankP = null, refsP = null, compP = null;
export const loadBank = () => (bankP ||= fetch(`${BASE}/sign_bank.json`).then((r) => r.json()));
export const loadComparison = () => (compP ||= fetch(`${BASE}/comparison.json`).then((r) => r.json()));
export function loadRefs() {
  return (refsP ||= Promise.all([
    fetch(`${BASE}/refs.json`).then((r) => r.json()),
    fetchBinary(`${BASE}/refs.bin`),
  ]).then(([meta, buf]) => ({ ...meta, data: new Int16Array(buf) })));
}

/** (60, 225) reference recording for a label as Array<Float32Array>, or null. */
export async function reference(label) {
  const R = await loadRefs();
  const i = R.labels.indexOf(label);
  if (i < 0) return null;
  const out = [];
  for (let t = 0; t < R.T; t++) {
    const f = new Float32Array(R.F), at = (i * R.T + t) * R.F;
    for (let j = 0; j < R.F; j++) f[j] = R.data[at + j] / R.scale;
    out.push(f);
  }
  return out;
}

// ------------------------------------------------------------------ gloss.py
export const STOPWORDS = new Set(["a", "an", "the", "is", "am", "are", "was", "were", "be", "been", "being",
  "do", "does", "did", "will", "would", "shall", "should", "may", "might", "must", "of", "to", "at", "in", "on", "for",
  "and", "or", "but", "so", "very", "just", "please"]);
export const TIME_WORDS = new Set(["today", "tomorrow", "yesterday", "now", "morning", "afternoon", "evening",
  "night", "week", "month", "year", "hour", "minute", "second", "time",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "summer", "winter", "spring", "monsoon", "season"]);
export const QUESTION_WORDS = new Set(["what", "who", "where", "when", "why", "how", "which", "whose"]);
export const SYNONYMS = {
  hi: "hello", hey: "hello", hellow: "hello",
  thanks: "thank_you", thankyou: "thank_you", thx: "thank_you",
  goodmorning: "good_morning", goodnight: "good_night", goodevening: "good_evening", goodafternoon: "good_afternoon",
  me: "i", my: "i", mine: "i", myself: "i", your: "you", yours: "you", u: "you",
  his: "he", him: "he", her: "she", hers: "she", our: "we", ours: "we", us: "we", their: "they", them: "they",
  mom: "mother", mum: "mother", mummy: "mother", ma: "mother", dad: "father", papa: "father", daddy: "father",
  kid: "child", kids: "child", children: "child", physician: "doctor", medic: "doctor",
  hospitals: "hospital", clinic: "hospital", medicines: "medicine", tablet: "medicine", pill: "medicine",
  ill: "sick", unwell: "sick", sickness: "sick", instructor: "teacher", professor: "teacher", sir: "teacher",
  students: "student", pupil: "student", books: "book", notebook: "book", friends: "friend", buddy: "friend",
  phone: "telephone", mobile: "cell_phone", cellphone: "cell_phone",
  auto: "car", vehicle: "car", bike: "bicycle", cycle: "bicycle", money: "money", cash: "money", rupees: "money",
  food: "restaurant", eat: "restaurant", school: "school", college: "university", univ: "university",
  shop: "store_or_shop", store: "store_or_shop", market: "market", road: "street_or_road", street: "street_or_road",
  home: "house", residence: "house", job: "job", work: "job", office: "office",
  big: "big_large", large: "big_large", huge: "big_large", small: "small_little", little: "small_little", tiny: "small_little",
  happy: "happy", glad: "pleased", sad: "sad", good: "good", nice: "good", bad: "bad", howareyou: "how_are_you",
};

function normaliseToken(token, vocab) {
  const w = token.toLowerCase().replace(/^'+|'+$/g, "");
  if (!w || STOPWORDS.has(w)) return null;
  if (vocab.has(w)) return w;
  if (SYNONYMS[w] && vocab.has(SYNONYMS[w])) return SYNONYMS[w];
  for (const suf of ["ing", "ed", "es", "s"]) {
    if (w.endsWith(suf) && w.length - suf.length >= 2) {
      const stem = w.slice(0, -suf.length);
      if (vocab.has(stem)) return stem;
      if (SYNONYMS[stem] && vocab.has(SYNONYMS[stem])) return SYNONYMS[stem];
    }
  }
  return null;
}

export async function vocabulary() {
  const bank = await loadBank();
  return Object.keys(bank.words || {}).sort();
}

export async function textToGloss(text) {
  const vocab = new Set(await vocabulary());
  const raw = (text || "").replace(/[^\w\s']+/g, " ").split(/\s+/).filter(Boolean);
  const tokens = [];
  for (let i = 0; i < raw.length;) {
    const j3 = raw.slice(i, i + 3).join("").toLowerCase(), j2 = raw.slice(i, i + 2).join("").toLowerCase();
    if (i + 2 < raw.length && (SYNONYMS[j3] || vocab.has(j3))) { tokens.push(SYNONYMS[j3] || j3); i += 3; }
    else if (i + 1 < raw.length && (SYNONYMS[j2] || vocab.has(j2))) { tokens.push(SYNONYMS[j2] || j2); i += 2; }
    else { tokens.push(raw[i]); i += 1; }
  }
  const timeP = [], qP = [], body = [], unmapped = [];
  for (const tok of tokens) {
    const label = normaliseToken(tok, vocab), low = tok.toLowerCase();
    if (label === null) {
      if (STOPWORDS.has(low)) continue;
      if (QUESTION_WORDS.has(low)) qP.push(low.toUpperCase());
      unmapped.push(tok);
      continue;
    }
    if (TIME_WORDS.has(label)) timeP.push(label);
    else if (QUESTION_WORDS.has(low)) qP.push(label);
    else body.push(label);
  }
  const order = [...timeP, ...body, ...qP];
  return {
    input: text, gloss: order.map((g) => g.toUpperCase()), labels: order, unmapped,
    dropped_function_words: raw.filter((t) => STOPWORDS.has(t.toLowerCase())),
  };
}

function hands3d(ref) {
  // server._hands3d: (T, 126) wrist-relative xyz, trimmed to frames where a hand is tracked
  const rows = ref.map((f) => Array.from(f.subarray(0, 126)));
  const seen = rows.map((r) => r.some((v) => Math.abs(v) > 0));
  const a = seen.indexOf(true), b = seen.lastIndexOf(true);
  return (a >= 0 ? rows.slice(a, b + 1) : rows).map((r) => r.map((v) => Math.round(v * 1000) / 1000));
}

export async function buildSequence(text, labels = null) {
  const bank = await loadBank();
  const words = bank.words || {};
  const g = labels && labels.length
    ? { gloss: labels.map((l) => l.toUpperCase()), labels: [...labels], unmapped: [], dropped_function_words: [] }
    : await textToGloss(text);
  const items = [];
  for (const label of g.labels) {
    const e = words[label];
    const it = { label, gloss: label.toUpperCase(), available: Boolean(e), hands: e ? e.hands : null, takes: e ? e.takes : 0, frames: e ? e.frames : null };
    if (e) { const ref = await reference(label); if (ref) it.hands3d = hands3d(ref); }
    items.push(it);
  }
  return {
    input: text, gloss: g.gloss, items, unmapped: g.unmapped, dropped: g.dropped_function_words,
    fps: bank.fps, quant: bank.quant, pose_indices: bank.pose_indices, hands3d_aspect: 16 / 9, hands3d_fps: 24,
  };
}

// ------------------------------------------------------------------ nlg.py (rule-based path)
const STATE_WORDS = new Set(["sick", "happy", "sad", "pleased", "good", "bad", "hungry", "tired", "fine", "well", "busy",
  "free", "ready", "late", "early", "afraid", "angry", "confused", "sure", "hot", "cold", "doctor", "teacher", "student", "friend"]);
const PLACE_WORDS = new Set(["hospital", "school", "university", "store_or_shop", "market", "house", "office", "restaurant", "street_or_road"]);
const PRONOUNS = new Set(["i", "you", "he", "she", "we", "they"]);
const COPULA = { i: "am", you: "are", he: "is", she: "is", we: "are", they: "are" };
const disp = (w) => w.replace(/_/g, " ");

export function sentence(glosses) {
  const gl = (glosses || []).filter((g) => typeof g === "string" && g.trim());
  if (!gl.length) return { sentence: "", source: "rule-based", glosses: [] };
  const words = gl.map((w) => w.trim().toLowerCase()).filter((w) => /^[a-z_]+$/.test(w)).map((w) => SYNONYMS[w] || w);
  if (!words.length) return { sentence: "", source: "rule-based", glosses: gl };
  const timeP = words.filter((w) => TIME_WORDS.has(w)), qP = words.filter((w) => QUESTION_WORDS.has(w));
  const body = words.filter((w) => !TIME_WORDS.has(w) && !QUESTION_WORDS.has(w));
  const tense = timeP.includes("yesterday") ? "past" : timeP.includes("tomorrow") ? "future" : "present";
  const pieces = [];
  if (body.length >= 2 && PRONOUNS.has(body[0]) && body.slice(1).includes("go")) {
    const p = body[0], rest = body.slice(1).filter((w) => w !== "go"), place = rest.find((w) => PLACE_WORDS.has(w));
    let verb = { past: "went", future: "am going", present: "am going" }[tense];
    if (p !== "i") verb = verb.replace("am going", `${COPULA[p]} going`);
    pieces.push(`${p} ${verb}${place ? ` to the ${disp(place)}` : ""}`);
  } else if (body.length >= 2 && PRONOUNS.has(body[0]) && STATE_WORDS.has(body[1])) {
    const [p, st] = body, art = ["doctor", "teacher", "student", "friend"].includes(st) ? "a " : "";
    pieces.push(`${p} ${COPULA[p]} ${art}${disp(st)}`, ...body.slice(2).map(disp));
  } else pieces.push(body.map(disp).join(" "));
  let s = pieces.filter(Boolean).join(" ").trim();
  if (timeP.length) { const t = disp(timeP[0]); const T = t[0].toUpperCase() + t.slice(1); s = s ? `${T}, ${s}` : T; }
  if (qP.length) {
    const q = disp(qP[0]); const rest = s ? s[0].toLowerCase() + s.slice(1) : "";
    s = `${q[0].toUpperCase() + q.slice(1)} ${rest}`.trim().replace(/\.+$/, "") + "?";
  } else if (s && !/[.?!]$/.test(s)) s += ".";
  if (!s) return { sentence: "", source: "rule-based", glosses: gl };
  s = (s[0].toUpperCase() + s.slice(1)).replace(/\bi\b/g, "I");
  return { sentence: s, source: "rule-based", glosses: gl };
}

// ------------------------------------------------------------------ practice.py
const L_SH = 11, R_SH = 12, L_WR = 15, R_WR = 16;
const POSE_SWAP = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16],
  [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]];

function mirrorWin(x) {
  return x.map((f) => {
    const g = new Float32Array(225);
    g.set(f.subarray(63, 126), 0); g.set(f.subarray(0, 63), 63);
    for (let j = 0; j < 126; j += 3) g[j] = -g[j];
    for (let j = 0; j < 33; j++) { const o = 126 + j * 3; g[o] = 1 - f[o]; g[o + 1] = f[o + 1]; g[o + 2] = f[o + 2]; }
    for (const [a, b] of POSE_SWAP) for (let d = 0; d < 3; d++) {
      const ia = 126 + a * 3 + d, ib = 126 + b * 3 + d, t = g[ia]; g[ia] = g[ib]; g[ib] = t;
    }
    return g;
  });
}

function cosine(a, b) {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  na = Math.sqrt(na); nb = Math.sqrt(nb);
  return na < 1e-8 || nb < 1e-8 ? 0 : d / (na * nb);
}

function handshape(u, r) {
  const sims = [];
  for (let t = 0; t < u.length; t++) {
    const a = u[t].subarray(0, 126), b = r[t].subarray(0, 126);
    let ma = 0, mb = 0;
    for (let i = 0; i < 126; i++) { ma = Math.max(ma, Math.abs(a[i])); mb = Math.max(mb, Math.abs(b[i])); }
    if (ma < 1e-9 && mb < 1e-9) continue;
    sims.push(cosine(a, b));
  }
  return sims.length ? sims.reduce((s, v) => s + v, 0) / sims.length : 0;
}

function location(u, r) {
  const wr = (f) => {
    const p = (j, d) => f[126 + j * 3 + d];
    let sw = Math.hypot(p(L_SH, 0) - p(R_SH, 0), p(L_SH, 1) - p(R_SH, 1)); if (!(sw > 1e-3)) sw = 1;
    const ox = (p(L_SH, 0) + p(R_SH, 0)) / 2, oy = (p(L_SH, 1) + p(R_SH, 1)) / 2;
    return [L_WR, R_WR].map((j) => [(p(j, 0) - ox) / sw, (p(j, 1) - oy) / sw]);
  };
  let s = 0, n = 0;
  for (let t = 0; t < u.length; t++) {
    const a = wr(u[t]), b = wr(r[t]);
    for (let k = 0; k < 2; k++) { s += Math.hypot(a[k][0] - b[k][0], a[k][1] - b[k][1]); n++; }
  }
  return Math.exp(-(s / n));
}

function movement(u, r) {
  const energy = (x) => x.map((f, t) => {
    if (!t) return 0;
    let s = 0; for (let i = 0; i < 126; i++) s += Math.abs(f[i] - x[t - 1][i]);
    return s / 126;
  });
  const a = energy(u), b = energy(r);
  const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = mean(a), mb = mean(b);
  let sa = 0, sb = 0, c = 0;
  for (let i = 0; i < a.length; i++) { sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; c += (a[i] - ma) * (b[i] - mb); }
  if (Math.sqrt(sa / a.length) < 1e-8 || Math.sqrt(sb / b.length) < 1e-8) return 0;
  return Math.max(0, c / Math.sqrt(sa * sb));
}

export async function scorePractice(label, win, { mirror = false } = {}) {
  const R = await loadRefs();
  if (!R.labels.includes(label)) return { available: false, error: `'${label}' is not in the vocabulary` };
  if (!win || !win.length) return { available: false, error: "no attempt recorded yet — hold the record button, then release" };
  let user = win.map((f) => (f instanceof Float32Array ? f : Float32Array.from(f)));
  if (mirror) user = mirrorWin(user);
  const ref = await reference(label);
  if (user.length !== ref.length) {
    const idx = Array.from({ length: ref.length }, (_, i) => Math.trunc((i * (user.length - 1)) / (ref.length - 1) + 1e-9));
    user = idx.map((i) => user[i]);
  }
  const hs = handshape(user, ref), loc = location(user, ref), mov = movement(user, ref);
  const overall = 0.45 * Math.max(hs, 0) + 0.40 * loc + 0.15 * mov;
  const notes = [];
  notes.push(hs < 0.55 ? "Hand shape differs from the reference — check finger positions."
    : hs < 0.75 ? "Hand shape is close. Tighten the finger configuration." : "Hand shape matches the reference well.");
  notes.push(loc < 0.55 ? "Hands are in the wrong place relative to your shoulders. Location carries meaning in ISL, so this changes the sign."
    : loc < 0.78 ? "Placement is roughly right but drifting — watch the reference height." : "Hand placement is accurate.");
  notes.push(mov < 0.35 ? "The movement pattern does not track the reference — check the direction and order of motion."
    : mov < 0.65 ? "Movement is recognisable but the timing differs." : "Movement and tempo track the reference closely.");
  const detected = user.filter((f) => f.subarray(0, 126).some((v) => Math.abs(v) > 1e-9)).length / user.length;
  if (detected < 0.6) notes.push(`Hands were only detected in ${Math.round(detected * 100)}% of frames — move closer to the camera or improve the lighting.`);
  const r4 = (v) => Math.round(v * 10000) / 10000, clip = (v) => Math.min(1, Math.max(0, v));
  return {
    available: true, label, score: r4(clip(overall)), handshape: r4(clip(hs)), location: r4(loc), movement: r4(mov),
    hand_detection: Math.round(detected * 1000) / 1000, mirrored: mirror, notes,
  };
}
