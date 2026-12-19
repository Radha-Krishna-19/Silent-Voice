import { useCallback, useEffect, useRef, useState } from "react";
import { wsFrameUrl, fetchStatus, SERVER_HINT, serverAvailable } from "../lib/api";
import { loadEngines, BrowserSession } from "../lib/browserLive";

/**
 * Drives the real ISL→English loop on /live.
 *
 * Webcam frames are captured to an offscreen canvas, encoded as JPEG and sent
 * over a persistent WebSocket (/ws/frame) at a fixed rate. MediaPipe runs
 * server-side, so the browser never has to load a WASM bundle and — more
 * importantly — landmark extraction is byte-for-byte the same code path used
 * to build the training tensors.
 *
 * States:
 *   "idle"       nothing started yet
 *   "requesting" waiting on the camera permission prompt / WS handshake
 *   "streaming"  frames flowing, predictions coming back
 *   "denied"     user refused camera access
 *   "offline"    camera fine, but the backend is unreachable → caller falls back to demo
 *   "error"      anything else, message in `error`
 *
 * Deliberately never fabricates a prediction. If the backend is down the caller
 * is told so and must label the UI accordingly.
 */
const FPS = 12;
const JPEG_QUALITY = 0.7;
const CAPTURE_W = 640;

export default function useLiveCapture({
  model = null, mode = "continuous", contributeLabel = null, practiceLabel = null, mirror = false, leftHanded = false, vocab = "all",
  allowed = null,       // browser mode: restrict to these labels (the server uses `vocab`)
} = {}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const wsRef = useRef(null);
  const inFlight = useRef(false);
  const recordRef = useRef(false);
  const contributeLabelRef = useRef(contributeLabel);
  contributeLabelRef.current = contributeLabel;
  const practiceRef = useRef({ label: practiceLabel, mirror });
  practiceRef.current = { label: practiceLabel, mirror };
  const leftRef = useRef(leftHanded);
  leftRef.current = leftHanded;
  const vocabRef = useRef(vocab);
  vocabRef.current = vocab;

  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);
  const [landmarks, setLandmarks] = useState(null);
  const [prediction, setPrediction] = useState(null);
  const [contribution, setContribution] = useState(null);   // {saved, slug, file, frame_count} | {saved:false, error}
  const [practice, setPractice] = useState(null);           // score for the last capture, when practiceLabel is set
  const [handsVisible, setHandsVisible] = useState(false);
  const [framing, setFraming] = useState(null);      // one plain hint when the camera framing hurts recognition
  const [serverMs, setServerMs] = useState(null);
  const [backend, setBackend] = useState(null);   // /api/status payload
  const [elapsed, setElapsed] = useState(0);      // seconds since streaming began
  const [engine, setEngine] = useState(null);     // "server" | "browser"
  const [loading, setLoading] = useState(null);   // what is loading, in browser mode
  const sessionRef = useRef(null);
  const [seg, setSeg] = useState({ active: false, frames: 0 });   // sign currently being captured
  const allowedRef = useRef(allowed);
  allowedRef.current = allowed;

  // ---- single source of truth for the session clock -----------------------
  useEffect(() => {
    if (status !== "streaming") return undefined;
    const t0 = Date.now();
    setElapsed(0);
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [status]);

  const grabFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) return null;

    const scale = CAPTURE_W / video.videoWidth;
    canvas.width = CAPTURE_W;
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  }, []);

  const handle = useCallback((r) => {
    if (!r || r.error) return;
    setLandmarks(r.landmarks ?? null);
    setHandsVisible(Boolean(r.hands_visible));
    setFraming(r.framing ?? null);
    setServerMs(r.server_ms ?? null);
    setSeg({ active: Boolean(r.segmenting || r.recording), frames: r.recorded_frames || 0 });
    if (r.prediction) setPrediction({ ...r.prediction, receivedAt: Date.now() });
    if (r.contribution) setContribution(r.contribution);
    if (r.practice) setPractice({ ...r.practice, receivedAt: Date.now() });
  }, []);

  // browser mode: same messages, produced locally from the current video frame
  const browserTick = useCallback(async () => {
    if (inFlight.current || !sessionRef.current) return;
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;
    inFlight.current = true;
    try {
      handle(await sessionRef.current.step(video, {
        record: recordRef.current, mode,
        practice_label: practiceRef.current.label, mirror: Boolean(practiceRef.current.mirror),
        left_handed: Boolean(leftRef.current), allowed: allowedRef.current,
      }));
    } catch (e) {
      setError(String(e?.message || e));
    } finally {
      inFlight.current = false;
    }
  }, [handle, mode]);

  const tick = useCallback(() => {
    // Drop the frame rather than queue it — a backlog would make captions lag
    // behind the signer, which is worse than a lower effective frame rate.
    if (inFlight.current) return;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const image = grabFrame();
    if (!image) return;

    inFlight.current = true;
    ws.send(JSON.stringify({
      image, record: recordRef.current, mode, model,
      contribute_label: contributeLabelRef.current,
      practice_label: practiceRef.current.label,
      mirror: Boolean(practiceRef.current.mirror),
      left_handed: Boolean(leftRef.current),
      vocab: vocabRef.current,
    }));
  }, [grabFrame, mode, model]);

  const start = useCallback(async () => {
    setStatus("requesting");
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      setStatus(err?.name === "NotAllowedError" ? "denied" : "error");
      setError(err?.message ?? "camera unavailable");
      return;
    }

    if (!(await serverAvailable())) {
      // No server (the static site, or it is not running): recognise in the browser.
      try {
        const engines = await loadEngines(setLoading);
        sessionRef.current = new BrowserSession(engines);
        setBackend({ models: ["cnn"], backend: "browser", num_labels: engines.cnn.labels.length, vocabulary: engines.cnn.labels });
        setEngine("browser");
        setLoading(null);
        setStatus("streaming");
        timerRef.current = setInterval(browserTick, Math.round(1000 / 15));
      } catch (e) {
        setLoading(null);
        setStatus("error");
        setError(`could not load the recogniser in this browser: ${e?.message || e}`);
      }
      return;
    }
    setEngine("server");
    try {
      const st = await fetchStatus();
      setBackend(st);
    } catch {
      // Camera works; server does not. Report it rather than faking output.
      setStatus("offline");
      setError(`backend unreachable — ${SERVER_HINT}`);
      return;
    }

    await new Promise((resolve) => {
      const ws = new WebSocket(wsFrameUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        setStatus("streaming");
        timerRef.current = setInterval(tick, Math.round(1000 / FPS));
        resolve();
      };

      ws.onmessage = (evt) => {
        inFlight.current = false;
        let r;
        try {
          r = JSON.parse(evt.data);
        } catch {
          return;
        }
        if (r.error) return;
        handle(r);
        setStatus((s) => (s === "offline" ? "streaming" : s));
      };

      ws.onerror = () => {
        inFlight.current = false;
        setStatus("offline");
        setError(`backend unreachable — ${SERVER_HINT}`);
        resolve();
      };

      ws.onclose = () => {
        inFlight.current = false;
        if (timerRef.current) clearInterval(timerRef.current);
        timerRef.current = null;
      };
    });
  }, [tick, browserTick, handle]);

  const stop = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    wsRef.current?.close();
    wsRef.current = null;
    sessionRef.current = null;
    inFlight.current = false;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus("idle");
    setLandmarks(null);
    setPrediction(null);
    setContribution(null);
    setHandsVisible(false);
  }, []);

  const setRecording = useCallback((on) => {
    recordRef.current = on;
  }, []);

  useEffect(() => stop, [stop]);   // tear the camera down on unmount

  return {
    videoRef, canvasRef, streamRef,
    status, error, landmarks, prediction, contribution, practice, handsVisible, framing, serverMs, backend, elapsed, engine, loading, seg,
    start, stop, setRecording,
    isLive: status === "streaming",
  };
}
