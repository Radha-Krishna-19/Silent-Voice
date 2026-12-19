// Copies MediaPipe's WASM runtime into public/ so the site never depends on a CDN version matching the npm one.
import fs from "node:fs";
const src = "node_modules/@mediapipe/tasks-vision/wasm", dst = "public/mediapipe";
fs.mkdirSync(dst, { recursive: true });
for (const f of fs.readdirSync(src)) if (f.startsWith("vision_wasm")) fs.copyFileSync(`${src}/${f}`, `${dst}/${f}`);
console.log("mediapipe wasm ->", dst);
