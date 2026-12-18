"""Assemble the Hugging Face Space folder.

    python deploy/huggingface/prepare_space.py            # run from the repo root

Creates ../silent_voice_space/ with everything the backend needs (code, model
checkpoints, label map, result logs) plus the Dockerfile and Space README.
Then follow deploy/huggingface/DEPLOY_STEPS.md to push that folder to Hugging Face.
"""
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT.parent / "silent_voice_space"
HERE = Path(__file__).parent

SKIP = shutil.ignore_patterns("__pycache__", "*.pyc", "backup", "test_*.py", "smoke_test.py",
                              "requirements-test.txt", "*.pretrim", "*.db", "*.sqlite*")

need = [ROOT / "backend" / "models" / n for n in ("cnn.pt", "label_map.json", "preproc_stats.json")]
missing = [str(p) for p in need if not p.exists()]
if missing:
    sys.exit("missing model files (train or copy them first):\n  " + "\n  ".join(missing))

if OUT.exists():
    shutil.rmtree(OUT)
shutil.copytree(ROOT / "backend", OUT / "backend", ignore=SKIP)
(OUT / "ml").mkdir()
shutil.copytree(ROOT / "ml" / "scripts", OUT / "ml" / "scripts", ignore=SKIP)
shutil.copytree(ROOT / "ml" / "logs", OUT / "ml" / "logs", ignore=SKIP)
shutil.copy(HERE / "Dockerfile", OUT / "Dockerfile")
shutil.copy(HERE / "SPACE_README.md", OUT / "README.md")
(OUT / ".gitattributes").write_text("*.pt filter=lfs diff=lfs merge=lfs -text\n*.npz filter=lfs diff=lfs merge=lfs -text\n")

size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file()) / 1e6
print(f"Space folder ready: {OUT}  ({size:.1f} MB)")
print("models included:", sorted(p.name for p in (OUT / "backend" / "models").glob("*.pt")))
