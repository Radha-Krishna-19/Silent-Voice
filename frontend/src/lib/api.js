import axios from "axios";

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
  const { data } = await api.get("/status");
  return data;
}

/** Ordered recognized-word stream -> one fluent English sentence. */
export async function formSentence(words) {
  const { data } = await api.post("/sentence", { words });
  return data;
}

// --------------------------------------------------------------------------- //
// Reverse: English -> ISL
// --------------------------------------------------------------------------- //

/** English sentence -> ISL gloss + the skeleton frames needed to play it. */
export async function textToSign(text) {
  const { data } = await api.post("/text-to-sign", { text });
  return data;
}

/** Gloss ordering only, without animation frames. */
/** Sign one vocabulary word exactly (no English parsing). */
export async function signWord(label) {
  const { data } = await api.post("/text-to-sign", { text: label, labels: [label] });
  return data;
}

export async function textToGloss(text) {
  const { data } = await api.post("/text-to-gloss", { text });
  return data;
}

/** Every word the system can sign back. */
export async function fetchVocabulary() {
  const { data } = await api.get("/vocabulary");
  return data;
}

// --------------------------------------------------------------------------- //
// Practice — real scoring against the reference recording for a word
// --------------------------------------------------------------------------- //

/** Score the last captured attempt (or an explicit window) against `label`. */
export async function scorePractice(label, { window: win = null, mirror = false } = {}) {
  const { data } = await api.post("/practice/score", { label, window: win, mirror });
  return data;
}

/** Words that have a reference recording and can therefore be practised. */
export async function fetchPracticeWords() {
  const { data } = await api.get("/practice/words");
  return data;
}

// --------------------------------------------------------------------------- //
// Research
// --------------------------------------------------------------------------- //

/** Measured model comparison, read from ml/logs/comparison.json on each request. */
export async function fetchComparison() {
  const { data } = await api.get("/comparison");
  return data;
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
  const { data } = await api.get(`/practice/reference/${encodeURIComponent(label)}`, {
    validateStatus: (s) => s < 500,
  });
  return data;
}
