// Checks src/lib/offline.js against the Python backend: node scripts/parity-offline.mjs <off.json>
import fs from "node:fs";
globalThis.fetch = async (u) => {
  const p = "public" + String(u).replace(/^.*?\/data\//, "/data/");
  const b = fs.readFileSync(p);
  return { ok: true, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) };
};
const off = await import("../src/lib/offline.js");
const C = JSON.parse(fs.readFileSync(process.argv[2]));
let fail = 0;
for (const [s, py] of C.gloss) {
  const js = await off.textToGloss(s);
  const same = JSON.stringify(js.labels) === JSON.stringify(py.labels) && JSON.stringify(js.unmapped) === JSON.stringify(py.unmapped);
  if (!same) { fail++; console.log("GLOSS", s, js.labels, py.labels, js.unmapped, py.unmapped); }
}
for (const [g, py] of C.nlg) { const js = off.sentence(g).sentence; if (js !== py) { fail++; console.log("NLG", g, js, "|", py); } }
for (const c of C.practice) {
  const js = await off.scorePractice(c.label, c.win, { mirror: c.mirror });
  for (const k of ["score", "handshape", "location", "movement"]) if (Math.abs(js[k] - c.py[k]) > 0.005) { fail++; console.log("PRACTICE", c.label, k, js[k], c.py[k]); }
}
console.log(fail ? `${fail} mismatches` : `gloss ${C.gloss.length}, sentences ${C.nlg.length}, practice ${C.practice.length}: all match Python`);
process.exit(fail ? 1 : 0);
