/**
 * Live recognition entirely in the browser: MediaPipe Holistic (WASM) on each
 * webcam frame, then the same segmenter -> window -> CNN steps the server runs.
 * Produces the same message shape as the server's /ws/frame replies, so the
 * Live and Practice screens work unchanged against either.
 */
import { BrowserCNN, SignSegmenter, frameFeatures, windowFromFrames, framingHint } from "./browserModel";
import { scorePractice } from "./offline";

const WASM = `${process.env.PUBLIC_URL || ""}/mediapipe`;   // copied from node_modules by scripts/copy-mediapipe.mjs
const HOLISTIC_MODEL = "https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/latest/holistic_landmarker.task";
const LOW_CONFIDENCE = 0.5;     // server.CONTINUOUS_LOW_CONFIDENCE
const FLOOR = 0.01;             // server.CONTINUOUS_CONFIDENCE_FLOOR

let enginesP = null;
/** Loads MediaPipe and the CNN once; `onProgress(text)` reports what is loading. */
export function loadEngines(onProgress = () => {}) {
  if (!enginesP) {
    enginesP = (async () => {
      onProgress("Loading the hand tracker");
      const { FilesetResolver, HolisticLandmarker } = await import("@mediapipe/tasks-vision");
      const files = await FilesetResolver.forVisionTasks(WASM);
      const make = (delegate) => HolisticLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: HOLISTIC_MODEL, delegate }, runningMode: "VIDEO",
      });
      let holistic;
      try { holistic = await make("GPU"); } catch { holistic = await make("CPU"); }
      onProgress("Loading the sign model");
      const cnn = await BrowserCNN.load();
      return { holistic, cnn };
    })().catch((e) => { enginesP = null; throw e; });
  }
  return enginesP;
}

const pack = (lms, vis = false) => (lms || []).map((p) => (vis
  ? [Math.round(p.x * 1e4) / 1e4, Math.round(p.y * 1e4) / 1e4, Math.round((p.visibility ?? 1) * 100) / 100]
  : [Math.round(p.x * 1e4) / 1e4, Math.round(p.y * 1e4) / 1e4]));

/** One recognition session (the browser's equivalent of a /ws/frame connection). */
export class BrowserSession {
  constructor(engines) {
    this.e = engines;
    this.segmenter = new SignSegmenter();
    this.recording = []; this.isRecording = false; this.lastMode = null; this.lastTs = -1;
  }

  /** Process the current video frame. `opts` carries the same fields the client sends the server. */
  async step(video, opts) {
    const t0 = performance.now();
    let ts = Math.round(t0);
    if (ts <= this.lastTs) ts = this.lastTs + 1;
    this.lastTs = ts;
    const res = this.e.holistic.detectForVideo(video, ts);
    const left = res.leftHandLandmarks?.[0], right = res.rightHandLandmarks?.[0], pose = res.poseLandmarks?.[0];
    const feats = frameFeatures(left, right, pose);
    const hv = Boolean((left && left.length) || (right && right.length));

    if (opts.record && !this.isRecording) { this.isRecording = true; this.recording = []; }
    if (this.isRecording) this.recording.push(feats);

    let prediction = null, practice = null, finished = false, contribution = null;
    const allowed = opts.allowed || null;
    if (opts.mode === "capture") {
      if (this.isRecording && !opts.record) {
        this.isRecording = false;
        if (this.recording.length >= 4) {
          const win = windowFromFrames(this.recording, opts.left_handed);
          prediction = this.e.cnn.predict(win, allowed);
          if (opts.practice_label) practice = await scorePractice(opts.practice_label, win, { mirror: opts.mirror });
        } else if (opts.practice_label) {
          practice = { available: false, error: "too few frames captured — keep your hands in view and try again" };
        }
        finished = true; this.recording = [];
      }
    } else if (opts.mode === "contribute") {
      if (this.isRecording && !opts.record) {
        this.isRecording = false; this.recording = []; finished = true;
        contribution = { saved: false, error: "Contributing signs needs the local server — run the app on your computer." };
      }
    } else {
      if (this.lastMode !== "continuous") this.segmenter.reset();
      const seg = this.segmenter.push(feats, hv);
      if (seg) {
        prediction = this.e.cnn.predict(windowFromFrames(seg, opts.left_handed), allowed);
        if (prediction.confidence < FLOOR) prediction = null;
        else prediction.low_confidence = prediction.confidence < LOW_CONFIDENCE;
        finished = true;
      }
    }
    this.lastMode = opts.mode;
    return {
      landmarks: { left: pack(left), right: pack(right), pose: pack(pose, true) },
      prediction, contribution, practice, finished,
      recording: this.isRecording,
      recorded_frames: opts.mode !== "continuous" ? this.recording.length : this.segmenter.length,
      segmenting: opts.mode === "continuous" ? this.segmenter.active : false,
      hands_visible: hv,
      framing: framingHint(pose),
      server_ms: Math.round((performance.now() - t0) * 10) / 10,
    };
  }
}
