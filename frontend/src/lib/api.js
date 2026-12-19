import axios from "axios";
import * as offline from "./offline";

/**
 * Every function here maps to an endpoint that actually exists in
 * backend/server.py. Nothing is speculative.
 *
 * (An earlier version exported fetchDomainPacks / fetchSessions / fetchSignClips
 * / reverseTranslate / fetchPracticeLessons, none of which the backend
 * implemented and none of which any page imported. They were removed rather
 * than left as traps.)
 */

// REACT_APP_BACKEND_URL unset -> local dev default (localhost:8000).
// REACT_APP_BACKEND_URL="" (explicitly empty, set at Docker build time) ->
// same-origin: the production nginx config proxies /api and /ws through to
// the backend container, so the browser only ever talks to one origin.
const BASE = process.env.REACT_APP_BACKEND_URL !== undefined
  ? process.env.REACT_APP_BACKEND_URL
  : "http://localhost:8000";
export const API = `${BASE}/api`;

/** True when the app talks to a server on this machine (run-windows.ps1). */
export const IS_LOCAL_BACKEND = /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(BASE);

/**
 * What to tell the user when the server does not answer. Locally the fix is
 * to start it; the hosted server sleeps when idle and takes up to a minute
 * to wake, so the fix there is to wait.
 */
export const SERVER_HINT = IS_LOCAL_BACKEND
  ? "start it with: cd backend && python server.py"
  : "the online server is waking up — wait about a minute, then reload the page";

// 60 s rather than 15 s: the first request to a sleeping hosted server is
// what wakes it, and that request must not time out while it boots.
export const api = axios.create({ baseURL: API, timeout: 60000 });

/**
 * Where answers come from. The static build (GitHub Pages) sets REACT_APP_STATIC=1
 * and never asks a server: recognition, sentences, word order and practice scoring
 * all run in the browser (lib/browserModel.js, lib/offline.js). Otherwise the
 * server is asked once; if it does not answer within 2.5 s the browser takes over.
 */
export const STATIC_BUILD = process.env.REACT_APP_STATIC === "1";
let serverP = null;
export function serverAvailable() {
  if (STATIC_BUILD) return Promise.resolve(false);
  return (serverP ||= api.get("/status", { timeout: 2500 }).then(() => true, () => false));
}
const viaServer = async (serverCall, browserCall) => ((await serverAvailable()) ? serverCall() : browserCall());

/**
 * WebSocket URL for /ws/frame — derived from REACT_APP_BACKEND_URL so a
 * deployed build (https://) automatically gets wss:// rather than ws://.
 */
export function wsFrameUrl() {
  const origin = BASE || window.location.origin;
  const url = new URL(`${origin}/ws/frame`);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

// --------------------------------------------------------------------------- //
// Forward: ISL -> English
// --------------------------------------------------------------------------- //
// Per-frame recognition itself now streams over the WebSocket (see
// hooks/useLiveCapture.js) rather than a REST call — postFrame/resetSession
// used to live here but a persistent connection replaces both: there's no
// separate "reset" call because opening a new connection already starts
// from clean per-session state.

/** Which checkpoints are loaded, and the label vocabulary they were trained on. */
export async function fetchStatus() {
  return viaServer(async () => (await api.get("/status")).data, async () => {
    const { BrowserCNN } = await import("./browserModel");
    const m = await BrowserCNN.load();
    return { models: ["cnn"], backend: "browser", labels_loaded: true, num_labels: m.labels.length, vocabulary: m.labels, test_acc: m.testAcc };
  });
}

/** Ordered recognized-word stream -> one fluent English sentence. */
export async function formSentence(words) {
  return viaServer(async () => (await api.post("/sentence", { words })).data, async () => offline.sentence(words));
}

// --------------------------------------------------------------------------- //
// Reverse: English -> ISL
// --------------------------------------------------------------------------- //

/** English sentence -> ISL gloss + the skeleton frames needed to play it. */
export async function textToSign(text) {
  return viaServer(async () => (await api.post("/text-to-sign", { text })).data, () => offline.buildSequence(text));
}

/** Gloss ordering only, without animation frames. */
/** Sign one vocabulary word exactly (no English parsing). */
export async function signWord(label) {
  return viaServer(async () => (await api.post("/text-to-sign", { text: label, labels: [label] })).data,
    () => offline.buildSequence(label, [label]));
}

export async function textToGloss(text) {
  return viaServer(async () => (await api.post("/text-to-gloss", { text })).data, () => offline.textToGloss(text));
}

/** Every word the system can sign back. */
export async function fetchVocabulary() {
  return viaServer(async () => (await api.get("/vocabulary")).data, async () => {
    const words = await offline.vocabulary();
    return { count: words.length, words };
  });
}

// --------------------------------------------------------------------------- //
// Practice — real scoring against the reference recording for a word
// --------------------------------------------------------------------------- //

/** Score the last captured attempt (or an explicit window) against `label`. */
export async function scorePractice(label, { window: win = null, mirror = false } = {}) {
  return viaServer(async () => (await api.post("/practice/score", { label, window: win, mirror })).data,
    () => offline.scorePractice(label, win, { mirror }));
}

/** Words that have a reference recording and can therefore be practised. */
export async function fetchPracticeWords() {
  return viaServer(async () => (await api.get("/practice/words")).data, async () => {
    const R = await offline.loadRefs();
    return { available: true, count: R.labels.length, words: R.labels };
  });
}

// --------------------------------------------------------------------------- //
// Research
// --------------------------------------------------------------------------- //

/** Measured model comparison, read from ml/logs/comparison.json on each request. */
export async function fetchComparison() {
  return viaServer(async () => (await api.get("/comparison")).data, async () => {
    const d = await offline.loadComparison();
    return { ...d, available: Boolean(d.models), confusion: {} };
  });
}

// --------------------------------------------------------------------------- //
// Contribute — user-recorded clips saved to disk for later offline review and
// retraining. Nothing here retrains the model automatically (see Contribute.jsx).
// --------------------------------------------------------------------------- //

/** Per-word counts of clips contributed so far, awaiting offline review. */
export async function fetchContributions() {
  const { data } = await api.get("/contributions");
  return data;
}

/**
 * Upload one recorded clip (the Blob MediaRecorder produced). The server
 * stores the video, extracts the skeleton with the same MediaPipe code used
 * for INCLUDE, and adds it to the training set if hands were visible.
 */
export async function uploadContribution(label, blob) {
  const { data } = await api.post("/contribute/video", blob, {
    params: { label },
    headers: { "Content-Type": blob.type || "video/webm" },
    timeout: 120000,
    validateStatus: (s) => s < 500,
  });
  return data;
}

export async function fetchRetrainStatus() {
  const { data } = await api.get("/contribute/retrain");
  return data;
}

export async function startRetrain({ models = ["cnn"], epochs = 40 } = {}) {
  const { data } = await api.post("/contribute/retrain", { models, epochs }, { validateStatus: (s) => s < 500 });
  return data;
}

/** 3-D hand landmarks of a word's reference clip (Practice page). */
export async function fetchPracticeReference(label) {
  return viaServer(async () => (await api.get(`/practice/reference/${encodeURIComponent(label)}`, {
    validateStatus: (s) => s < 500,
  })).data, async () => {
    const ref = await offline.reference(label);
    if (!ref) return { available: false, error: `no reference for '${label}'` };
    return { available: true, label, frames: ref.map((f) => Array.from(f.subarray(0, 126), (v) => Math.round(v * 1e4) / 1e4)), aspect: 16 / 9, fps: 24 };
  });
}
