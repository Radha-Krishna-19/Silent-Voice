"""Tests for "everyday words" mode (inference.restrict) and the camera framing hint
(framing.py). Neither needs a model, a camera or MediaPipe.

    cd backend && python test_focused.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from types import SimpleNamespace as NS

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import framing  # noqa: E402
import inference  # noqa: E402

P = F = 0


def check(name, cond, detail=""):
    global P, F
    if cond:
        P += 1
        print(f"  PASS  {name}")
    else:
        F += 1
        print(f"  FAIL  {name}  {detail}")


print("everyday-words mode")
labels = ["actor", "hello", "doctor", "water"]
probs = np.array([0.6, 0.1, 0.2, 0.1])
out = inference.restrict(probs, labels, ["hello", "doctor"])
check("words outside the list get zero", out[0] == 0 and out[3] == 0)
check("the rest still sum to 1", abs(out.sum() - 1) < 1e-9)
check("the best allowed word wins", labels[int(np.argmax(out))] == "doctor")
check("ratios between allowed words are kept", abs(out[2] / out[1] - 2) < 1e-9)
underflow = inference.restrict(np.array([1.0, 0.0, 0.0, 0.0]), labels, ["hello", "doctor"])
check("never answers outside the list, even if those words round to zero",
      underflow[0] == 0 and labels[int(np.argmax(underflow))] in ("hello", "doctor") and abs(underflow.sum() - 1) < 1e-9)
check("that case is an unsure guess (even split)", abs(underflow.max() - 0.5) < 1e-9)
check("no list means no change", np.allclose(inference.restrict(probs, labels, None), probs))
check("a list with no known word changes nothing", np.allclose(inference.restrict(probs, labels, ["zzz"]), probs))
lm = json.loads((Path(__file__).parent / "models" / "label_map.json").read_text())
missing = [w for w in inference.FOCUSED_WORDS if w not in lm]
check("every everyday word is one the model knows", not missing, missing)
check("the everyday list has 20 words", len(inference.FOCUSED_WORDS) == 20, len(inference.FOCUSED_WORDS))

inference.load_models()
if inference.status().get("cnn_loaded"):
    rng = np.random.default_rng(0)
    inside = 0
    for _ in range(30):
        r = inference.predict(rng.normal(0, 0.3, (60, 225)).astype("float32").tolist(), "cnn",
                              allowed=inference.FOCUSED_WORDS)
        inside += r is not None and r["label"] in inference.FOCUSED_WORDS
    check("real model in everyday mode answers only with the 20 words", inside == 30, f"{inside}/30")
else:
    print("  SKIP  real model check (backend/models/cnn.pt not loaded)")

print("framing hint")


def pose(lx, ly, rx, ry, vis=1.0):
    pts = [NS(x=0.5, y=0.5, visibility=1.0) for _ in range(33)]
    pts[11] = NS(x=lx, y=ly, visibility=vis)
    pts[12] = NS(x=rx, y=ry, visibility=vis)
    return NS(landmark=pts)


check("no body in view", "Step into view" in framing.framing_hint(None))
check("good framing gives no hint", framing.framing_hint(pose(0.62, 0.6, 0.38, 0.6)) is None)
check("too close", "too close" in framing.framing_hint(pose(0.85, 0.7, 0.2, 0.7)))
check("too far", "closer" in framing.framing_hint(pose(0.53, 0.5, 0.47, 0.5)))
check("shoulders cut off at the bottom", "shoulders" in framing.framing_hint(pose(0.62, 0.99, 0.38, 0.99)))
check("shoulders not detected", "shoulders" in framing.framing_hint(pose(0.62, 0.6, 0.38, 0.6, vis=0.2)))

print(f"\n{P} passed, {F} failed")
sys.exit(1 if F else 0)
