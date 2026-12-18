"""How much does "everyday words" mode help? Measured on the fixed INCLUDE test split.

    cd backend && python eval_focused.py

Takes the held-out test clips (seed 42, the same 642-clip split every other
number uses) whose word is one of the 20 everyday words, and classifies each one
twice with the deployed model: choosing among all 261 words, and choosing only
among the 20. Same clips, same model, so the difference is the mode alone.
Writes ml/logs/focused_eval.json.

Honest limit: these are studio clips of INCLUDE signers. Both numbers will be
lower for a new signer on a webcam; the point is the gap between them.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from sklearn.model_selection import train_test_split

ROOT = Path(__file__).parent
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT.parent / "ml" / "scripts"))
import inference  # noqa: E402
from preprocess import canonicalize_pose  # noqa: E402

paths = sorted((ROOT.parent / "ml" / "data" / "processed" / "include").glob("*.npy"))
if not paths:
    sys.exit("No processed tensors in ml/data/processed/include")
labels = sorted({p.stem.split("__")[0] for p in paths})
y = [labels.index(p.stem.split("__")[0]) for p in paths]
_, tmp, _, ty = train_test_split(paths, y, test_size=0.30, stratify=y, random_state=42)
_, test, _, _ = train_test_split(tmp, ty, test_size=0.50, stratify=ty, random_state=42)

inference.load_models()
if not inference.status().get("cnn_loaded"):
    sys.exit("backend/models/cnn.pt did not load")

words = set(inference.FOCUSED_WORDS)
clips = [p for p in test if p.stem.split("__")[0] in words]
res = {"all": [0, 0], "focused": [0, 0]}          # [top-1 correct, top-3 correct]
for p in clips:
    truth = p.stem.split("__")[0]
    win = canonicalize_pose(np.load(p)).tolist()
    for mode, allowed in (("all", None), ("focused", inference.FOCUSED_WORDS)):
        r = inference.predict(win, "cnn", allowed=allowed)
        top3 = [r["label"]] + [a["label"] for a in r["alternatives"]]
        res[mode][0] += r["label"] == truth
        res[mode][1] += truth in top3

n = len(clips)
out = {
    "test_clips_of_the_20_words": n,
    "all_261_words": {"top1": res["all"][0] / n, "top3": res["all"][1] / n},
    "everyday_20_words": {"top1": res["focused"][0] / n, "top3": res["focused"][1] / n},
    "words": sorted(words),
}
(ROOT.parent / "ml" / "logs" / "focused_eval.json").write_text(json.dumps(out, indent=2))
print(f"{n} held-out test clips of the 20 everyday words")
print(f"  choosing among all 261 words : {out['all_261_words']['top1']:.1%} right (top-3 {out['all_261_words']['top3']:.1%})")
print(f"  choosing among the 20 words  : {out['everyday_20_words']['top1']:.1%} right (top-3 {out['everyday_20_words']['top3']:.1%})")
print("Saved ml/logs/focused_eval.json")
