"""Export everything the static (GitHub Pages) build needs into frontend/public/.

    python scripts/export_static_data.py

Writes:
  frontend/public/model/cnn.json + cnn.bin   CNN weights, BatchNorm folded into the convs
  frontend/public/data/refs.json + refs.bin  practice/reference recordings, canonical pose, int16 (x1000)
  frontend/public/data/sign_bank.json        copy of backend/models/sign_bank.json
  frontend/public/data/comparison.json       ml/logs/comparison.json + training histories
Run it again after retraining. Uses only NumPy (no PyTorch needed).
"""
import json, shutil, sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend")); sys.path.insert(0, str(ROOT / "ml" / "scripts"))
import npmodels  # noqa: E402
from preprocess import canonicalize_pose  # noqa: E402

PUB = ROOT / "frontend" / "public"
(PUB / "model").mkdir(parents=True, exist_ok=True); (PUB / "data").mkdir(parents=True, exist_ok=True)

# ---- model
ck = npmodels.load_checkpoint(ROOT / "backend" / "models" / "cnn.pt")
sd = {k: np.asarray(v, np.float32) for k, v in ck["model"].items()}
report = ROOT / "ml" / "logs" / "canonical_retrain_report.json"
test_acc = json.loads(report.read_text())["models"]["cnn"]["test_acc"] if report.exists() else None
man = {"arch": "cnn", "T": 60, "F": 225, "labels": list(ck["labels"]), "mean": [float(x) for x in ck["mean"]],
       "std": [float(x) for x in ck["std"]], "val_acc": float(ck.get("val_acc", 0)), "test_acc": test_acc, "tensors": {}}
parts, off = [], 0
def add(name, a):
    global off
    a = np.ascontiguousarray(a, np.float32); parts.append(a.tobytes())
    man["tensors"][name] = {"offset": off, "shape": list(a.shape)}; off += a.size
for i in range(3):
    w, b = sd[f"features.{i}.0.weight"], sd[f"features.{i}.0.bias"]
    g, be = sd[f"features.{i}.1.weight"], sd[f"features.{i}.1.bias"]
    m, v = sd[f"features.{i}.1.running_mean"], sd[f"features.{i}.1.running_var"]
    s = g / np.sqrt(v + 1e-5)
    add(f"conv{i}.w", w * s[:, None, None]); add(f"conv{i}.b", (b - m) * s + be)
add("fc0.w", sd["head.0.weight"]); add("fc0.b", sd["head.0.bias"])
add("fc1.w", sd["head.3.weight"]); add("fc1.b", sd["head.3.bias"])
(PUB / "model" / "cnn.bin").write_bytes(b"".join(parts))
(PUB / "model" / "cnn.json").write_text(json.dumps(man))

# ---- reference recordings (what Practice scores against and Reverse plays in 3-D)
d = np.load(ROOT / "backend" / "models" / "practice_refs.npz", allow_pickle=False)
refs = np.stack([canonicalize_pose(r.astype(np.float32)) for r in d["refs"]])
q = np.clip(np.round(refs * 1000), -32767, 32767).astype("<i2")
(PUB / "data" / "refs.bin").write_bytes(q.tobytes())
(PUB / "data" / "refs.json").write_text(json.dumps({"labels": [str(x) for x in d["labels"]], "T": 60, "F": 225, "scale": 1000}))

# ---- sign bank and research numbers
shutil.copy(ROOT / "backend" / "models" / "sign_bank.json", PUB / "data" / "sign_bank.json")
logs = ROOT / "ml" / "logs"
comp = json.loads((logs / "comparison.json").read_text())
comp["histories"] = {a: json.loads((logs / f"{a}_history.json").read_text())
                     for a in ("bilstm", "cnn") if (logs / f"{a}_history.json").exists()}
if report.exists():
    comp["canonical_retrain"] = json.loads(report.read_text())
(PUB / "data" / "comparison.json").write_text(json.dumps(comp))
print("model", off * 4 / 1e6, "MB; refs", q.nbytes / 1e6, "MB")
