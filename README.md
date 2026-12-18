# Silent Voice

**Bidirectional Indian Sign Language ↔ English translator that runs in a browser.**

A deaf signer signs at a webcam and gets English captions. A hearing person
types or speaks English and watches it signed back. Both directions work today;
both have real limits, and this README states them plainly.

---

## Contents

1. [What actually works](#1-what-actually-works)
2. [The core idea: landmarks, not pixels](#2-the-core-idea-landmarks-not-pixels)
3. [Results](#3-results)
4. [How reverse translation works](#4-how-reverse-translation-works)
5. [Real-world limitations](#5-real-world-limitations)
6. [Setup and running](#6-setup-and-running)
7. [Training from scratch](#7-training-from-scratch)
8. [Repository layout](#8-repository-layout)
9. [API reference](#9-api-reference)
10. [Troubleshooting](#10-troubleshooting)
11. [Bugs found and fixed](#11-bugs-found-and-fixed)
12. [Tests](#12-tests)

---

## 1. What actually works

| Page | Status | What it does |
|---|---|---|
| `/` | **Real** | Sign in, create an account, or continue as a guest. A sign is written in light beside the form. |
| `/home` | **Real** | Signs drawn as light trails from the trained landmark data; measured metrics pulled from the backend, not hardcoded. |
| `/live` | **Real** | Webcam → MediaPipe → BiLSTM/CNN → predicted sign, streamed over a persistent WebSocket (`/ws/frame`). Model switchable per request. Pause signing and the recognized words are stitched into one fluent sentence (`/api/sentence`). |
| `/research` | **Real** | Measured BiLSTM vs CNN comparison, read live from `ml/logs/comparison.json`. |
| `/reverse` | **Real** | English → ISL gloss → replays actual recorded landmarks. Switch between the signer and the motion trail. |
| `/practice` | **Real** | Records your attempt, scores it against the reference recording — hand shape, placement and movement measured separately. |
| `/contribute` | **Real** | Records a webcam **video** of a sign, stores it in `ml/data/contributed_videos/<word>/`, extracts the skeleton with the same MediaPipe code as INCLUDE and adds the tensor to `ml/data/processed/custom/` (only if hands were visible). A **Retrain** button trains the CNN on INCLUDE + contributions and hot-swaps it into the server if INCLUDE test accuracy does not drop — see §7. |
| `/transcripts` | **Real** | Sessions from Live. Server-side when signed in; not stored at all as a guest. |
| `/rubric` | **Real** | The Review 2 rubric, scored against evidence the project can actually point at. |
| `/settings` | **Real** | Preferences persist in this browser, signed in or not. |
| `/about` | **Real** | How it works, and an honest threat model. |

Nothing is silently fake. Every limitation is stated on the screen it affects.

**Press `Ctrl+K` anywhere** for the command palette: jump between pages, or search
all 261 trained signs and watch one play.

### Why signs are drawn as light trails, not a skeleton

INCLUDE clips begin and end with the signer's arms at rest. Measured on the
bank: for `hello` the wrist sits at y=760 hanging, rises to y=325 in signing
space, and returns to y=762. **Roughly the first and last third of every clip is
the arm travelling to and from rest, not the sign.**

That one fact caused three separate visible problems: the player auto-fitted its
camera to the whole rest→sign→rest sweep, so hands rendered at about 8% of the
frame and the handshape was unreadable; most of the replayed "motion" was an arm
flapping; and any rendering was dominated by one huge vertical streak.

`ml/scripts/trim_sign_bank.py` fixes it at the source. It finds the window that
maximises **wrist-relative fingertip movement** — during the arm-raise the
handshape is frozen so this is near zero, during the sign it spikes — weighted by
wrist height. 5,220 frames became 2,349, and each word records which hands
actually carry it so viewers can crop to the working hand.

The renderer then draws only the **paths** the fingertips travel, like a
long-exposure photograph of someone signing with lights on their fingers. A
skeleton has joints and joints can look anatomically wrong; monocular landmarks
have no depth, so a reconstructed hand always reads as slightly broken. A
trajectory has no such failure mode — it is simply where the hand went, which is
exactly what the data measures. Copper marks the start of the movement, cyan the
end.

Doing this let **three.js be removed entirely** (~600 KB minified). The whole
effect is canvas 2-D.

### Which hands to show the camera

**Both, always.** Measured across all 261 signs: 150 are genuinely two-handed,
111 are effectively one-handed. But the model consumes a fixed 225-feature
vector that always contains both hand blocks, and a missing hand is fed as
zeros. In training the resting hand was usually still detected, so hiding it
gives the model a zero-block pattern it rarely saw.

### Accounts vs guest — the difference is real

| | Signed in | Guest |
|---|---|---|
| Transcripts | Rows in `backend/data/silentvoice.db`, owned by your user id | Held in the page; gone when the tab closes |
| Practice history | Stored, with best-per-word | Held in the page |
| Survives clearing the browser | Yes | N/A — nothing was stored |
| Written to localStorage | Only the session token | Only the "I chose guest" flag |

Passwords are hashed with **scrypt** (n=2^14, per-user 16-byte salt) and compared
with `hmac.compare_digest`. Session tokens are 32 random bytes, stored **hashed**,
so read access to the database does not let you impersonate a live session. Failed
logins are rate limited per username, and an unknown username takes the same time
to reject as a wrong password, so the endpoint cannot be used to enumerate users.

**The honest caveat:** the server speaks plain HTTP on localhost. There is no TLS,
so the password is visible in transit on a hostile network. This is an academic
demo to run on your own machine — do not expose it to the internet as-is, and do
not reuse a password you care about.

---

## 2. The core idea: landmarks, not pixels

The models never see video. Each clip becomes a small array of skeleton
coordinates:

```
one video clip  →  a (60, 225) array
                    │    └── 225 features per frame
                    │        21 left-hand points  × (x,y,z) = 63
                    │        21 right-hand points × (x,y,z) = 63
                    │        33 body pose points  × (x,y,z) = 99
                    └── 60 time steps
```

~54 KB per clip instead of ~12 MB of video. Skin tone, clothing, lighting and
background all vanish, so the model cannot cheat on backgrounds — and the same
property makes the data privacy-preserving: **raw video is never stored or
transmitted after preprocessing.**

MediaPipe runs **server-side in Python**, not in the browser. That is deliberate:
landmark extraction then uses byte-for-byte the same code as training
(`ml/scripts/preprocess.py`), eliminating train/serve skew. A JavaScript
reimplementation would be a second thing to keep in sync and a second thing to
get subtly wrong.

---

## 3. Results

Trained on the **full INCLUDE corpus**: 261 classes, 4,276 clips, stratified
70/15/15 split at seed 42, evaluated on 642 held-out clips.

| Metric | BiLSTM | **1D CNN** |
|---|---|---|
| Test accuracy | 91.74% | **94.55%** |
| Top-5 accuracy | 97.66% | **98.44%** |
| Macro F1 | 0.9140 | **0.9433** |
| Weighted F1 | 0.9126 | **0.9422** |
| Latency (mean / p95) | 4.12 / 6.90 ms | **0.74 / 1.05 ms** |
| Parameters | 2,665,477 | **736,773** |
| Training time (CPU) | 1,953 s | **287 s** |

> **Current numbers.** The table above is the original raw-pose research run. After the camera-position
> fix the CNN was retrained on canonical data and scores **95.95%** on the same 642 clips; the retrained
> BiLSTM scores 91.43% (see "BiLSTM, retrained" below). Both are on a split stratified by class, not by
> signer, so they overstate what a new signer would see.

**The CNN wins on every axis** — more accurate *and* 3.6× smaller *and* 5.6×
faster. There is no accuracy-for-speed trade-off to argue about.

The interpretation: isolated ISL signs are separable from short local motion
primitives, so explicit long-range temporal modelling does not pay for itself
here. That may change for continuous signing, where context spans many signs.

**Baseline check.** Logistic regression on time-pooled features of the same
tensors reaches 82% across all 261 classes. Both deep models clear it
comfortably, so they are earning their complexity rather than riding separable
features.

Regenerate everything with `cd ml && python scripts/evaluate.py`.

---

## 4. How reverse translation works

English → ISL is usually the hard half, and the usual answers are expensive:
a 3D avatar needs rigging and motion capture; a video clip library needs a
studio and a signer for every word.

**This project needed neither, because the training data already contains the
answer.** Every `(60, 225)` tensor is a recording of a real person performing
one sign. Put those coordinates back into image space and you can replay them.

### Reconstructing image-space coordinates

`preprocess.py` stores hands wrist-relative and shoulder-scaled, and pose in raw
normalised image coordinates. Inverting that (MediaPipe Pose indices):

```
shoulder_width = |pose[11].xy − pose[12].xy|
left_hand_abs  = pose[15].xy + left_hand_rel.xy  × shoulder_width
right_hand_abs = pose[16].xy + right_hand_rel.xy × shoulder_width
```

### The pipeline

```
English text
   ↓  backend/gloss.py     drop articles/copula, SOV reorder, time-first,
   ↓                       question-word-last, synonym + morphology mapping
ISL gloss  [TODAY, HELLO, HOW_ARE_YOU]
   ↓  backend/models/sign_bank.json     261 words × 20 frames of real skeleton
   ↓
frontend/src/components/SignPlayer.jsx  canvas playback at 12 fps
```

Example: `"Where is the doctor?"` → `DOCTOR WHERE` — copula and article dropped,
question word moved to the end, which is correct ISL ordering.

### Choosing what to play

For each word, `ml/scripts/build_sign_bank.py`:

1. **Gates on hand coverage** — prefers takes where MediaPipe actually saw the
   hands (all 261 chosen takes are ≥77%, mean 92%). A take that is typical of
   the class but has hands missing half the time makes a useless animation.
2. **Picks the medoid** of the qualifying takes — the recording closest to the
   class average. Unlike averaging several takes, this is a real performance
   rather than a blur of several.
3. **Detects the loop period.** Clips shorter than 60 sampled frames were
   *loop-padded* during preprocessing, so most tensors contain the sign
   performed roughly twice. Playing all 60 frames shows it twice with a dead
   stretch between.
4. **Trims to the active window** using wrist speed and elevation from the pose
   landmarks — cutting the rest periods at the start and end.

The result is one clean performance per word, and forward and reverse
translation share a single source of truth: what you see signed back is exactly
what the recogniser believes that sign to be.

### Why not a 3D avatar?

Considered and rejected. A rigged 3D hand model needs joint rotations, but
MediaPipe gives 3D *positions* — converting requires inverse kinematics per
finger, and errors there produce anatomically wrong hands, which for a sign
language is not a cosmetic problem but a mistranslation. Skeleton playback is
honest: it shows exactly the data that exists, with no interpolation inventing
detail the source never had.

---

## 5. Real-world limitations

Stated plainly, because a system that oversells itself is worse than one that
doesn't.

### Vocabulary

**261 isolated words, recognized one at a time.** INCLUDE is a word-level
corpus, so signs for `WATER`, `NEED`, `HELP` may simply not exist — the app
reports unknown words instead of guessing. Fingerspelling would require ISL
manual-alphabet recordings the dataset does not contain, and ISL uses a
**two-handed** alphabet, so ASL fingerspelling assets cannot be substituted.

Recognition itself is still isolated-word — there's no segmentation model, so
continuous signing isn't detected as such (`ml/ROADMAP.md` §3 Step 1 is the
honest path to that: a sliding window + CTC head). What *is* built now
(`backend/nlg.py`) is a layer on top: once a sequence of isolated words has
been recognized, `POST /api/sentence` turns that word list into one fluent
English sentence — a rule-based reordering pass by default, or Gemini if
`GEMINI_API_KEY` is set. That's real, but it's stitching together isolated
recognitions after the fact, not continuous ISL recognition.

### Grammar

`gloss.py` is a **rule engine, not a translation model**. It encodes documented
structural differences (no articles/copula, SOV, time-first, question-final) but
does not handle non-manual markers (facial expression, head tilt, mouthing),
classifiers, spatial agreement, or directional verbs — all of which carry real
grammatical meaning in ISL. Output is understandable but stilted, like a
phrasebook.

### Recognition

- **Isolated signs only.** The model classifies one sign per 60-frame window.
  Live mode cuts the camera stream into signs using hand visibility
  (`backend/segmenter.py`): a sign starts when hands appear and ends when they have been
  gone for ~0.5 s, so **you must lower your hands between words**. Fluent continuous
  signing (hands never leaving the frame) is not supported, and neither are
  non-manual signals such as facial expression.
- **Left-handed signers** are misread by default (19.6% on mirrored test clips with the deployed CNN). Turn on
  *I sign left-handed* in Settings; the input is mirrored before it is read, which restores
  the right-handed accuracy exactly (`test_live_conditions.py`).
- **94.55% on a curated test set is not 94.55% in a clinic.** INCLUDE was filmed
  with plain backgrounds, even lighting and cooperative signers. Real webcams
  bring motion blur, backlight, partial occlusion and clipped framing.
- **Signer variance is untested.** The split is stratified by *class*, not by
  *signer*, so the same person can appear in train and test. A signer-disjoint
  split would be a harder and more honest evaluation, and accuracy would drop.
- **Class imbalance:** 8 to 27 clips per class. Rare classes have ~1 test sample,
  so their individual F1 scores are very noisy — this is why macro F1 is
  reported alongside accuracy.

### Why live detection was poor, and what was measured

Three causes were found by measuring on the 642 held-out test clips (`backend/test_live_conditions.py`,
numbers in `ml/logs/tne/camera_position.json`). The simulations move/zoom the recorded pose and wrap
clips in a 5 s buffer; **they are simulations on INCLUDE clips, not tests on live webcam users.**

1. **Camera position (train/serve skew).** INCLUDE signers stand far away (shoulder width ≈ 14% of the
   frame). A webcam user sits 2–3x closer, and the pose block is in raw image coordinates, so the model
   saw positions it had never been trained on: 94.5% as recorded, 27.9% if the signer is 10% off-centre, 36.6% at 1.3x
   closer, 1.4% at 2.5x closer and lower. **Fix:** every window is moved and scaled to the INCLUDE signer position
   (`preprocess.canonicalize_pose`) before classification. With the original raw-pose model that gave
   87.4% in every simulated position. The CNN was then **retrained on canonical-position data**
   (`ml/scripts/retrain_canonical.py`, section 7): **95.95% on the same 642 test clips**, identical in every
   simulated camera position (`ml/logs/canonical_retrain_report.json`).
2. **Window mismatch.** Training clips are cropped to the sign; the old live loop classified a rolling
   5 s buffer every frame. A 2.5 s sign inside it scored 61.7%; cropped to the signing segment first, 86.3%
   (original model). With the retrained CNN: 79.3% whole buffer vs 95.0% cropped.
   **Fix:** the sign segmenter above.
3. **Handedness.** See above (flipped input: 96.0%, same as right-handed).

**BiLSTM, retrained on canonical data (2026-12-03).** The BiLSTM was retrained with
`ml/scripts/retrain_canonical.py --models bilstm` (60 epochs, no augmentation, about 31 minutes on CPU) and
reached **91.43%** on the same 642 held-out clips. The 91.74% BiLSTM that was already being served scored
91.74% on those clips too, so the new checkpoint was **not deployed**. The CNN stays the live model:
**95.95%** against the BiLSTM's 91.43% on the same canonical clips, with 3.6x fewer parameters and a lower
latency. The comparison in section 3 (94.55% vs 91.74%) is the original raw-pose research result; the
retrained numbers above are the current ones (`ml/logs/canonical_retrain_report.json`).

### Live use: "everyday words" mode and a framing guide (2026-12-03)

A new signer on a webcam looks different from the studio recordings the model learned from, and
picking among all 261 words lets similar signs get confused. Two changes make live use more
reliable:

- **Everyday words (default on the Live page).** The answer is limited to 20 words people
  actually need (hello, thank you, doctor, medicine, today...; `inference.FOCUSED_WORDS`, from
  `ml/scripts/classes_isl20.txt`). The page lists the 20 words, and *All 261 words* is one click
  away. Measure the effect on the held-out test clips with `cd backend && python eval_focused.py`
  (writes `ml/logs/focused_eval.json`).
- **Framing guide.** Recognition moves every sign to the INCLUDE signer position using the
  shoulders, so the Live page now says when to move back, come closer, or bring both shoulders
  into view (`backend/framing.py`).
- **Teach it your signing.** For your own hands and camera, record each word about five times on
  the Contribute page, then press Retrain. The new model is kept only if test accuracy does not drop.

Tests: `python test_focused.py` (17 checks, including the real model never answering outside the
list in everyday mode).

Still not solved, and not claimed: accuracy for real webcam users (lighting, blur, skin tone, clothing,
signer variance — the split is by class, not signer), signs longer than 3 s, and any word outside the
261-word vocabulary. A manual webcam test plan is in `docs/` and has not been run.

### Playback quality

Source clips were filmed wide: the signer occupies ~18% of frame width. The
player auto-fits and scales stroke weights to compensate, but hand detail is
limited by what MediaPipe recovered from a small figure — roughly 8% of frames
have no hand detected at all and are skipped rather than faked.

### Deployment

The **frontend** is live on GitHub Pages: https://radha-krishna-19.github.io/Silent-Voice/
(built and deployed automatically by `.github/workflows/pages.yml` on every
push to `main`).

The **backend** is intentionally not hosted anywhere public. It loads
MediaPipe Holistic + PyTorch + OpenCV + two model checkpoints in one process,
which sits at roughly 500–700 MB of RAM at idle — over the 512 MB ceiling of
the free hosting tier evaluated (Render), so it would get OOM-killed rather
than run reliably. Paid tiers would fit, but that's a recurring cost, not a
"free and reliable" option, so the honest choice for this project is: **run
the backend locally** with `run-windows.bat` / `run-mac.sh` (or
`python backend/server.py`). The live frontend's `/live`, `/practice`,
`/reverse` and `/contribute` pages detect a missing backend and report
"backend unreachable" rather than faking a result — that degrade-honestly
behaviour is tested (`frontend/scripts/routecheck.mjs`, §12).

Authentication (scrypt password hashing, hashed bearer tokens, per-username
rate limiting), persistence (SQLite — accounts, saved transcripts, practice
history), and connection-level rate limiting on `/ws/frame` are all real and
implemented (see `backend/auth.py`, `backend/server.py`) — `/practice` and
`/transcripts` are backed by real endpoints, not UI shells. What's genuinely
missing for a from-anywhere deployment is TLS plus a backend host with enough
RAM: see `DEPLOY.md` for a Docker + nginx setup that adds TLS via a reverse
proxy once a suitable host is picked. Either way, this remains a 261-word
isolated-sign prototype, not a continuous-ISL interpreter — see §3 above for
what that would actually take.

---

## 6. Setup and running

### Prerequisites

| Need | Version |
|---|---|
| Python | 3.10, 3.11 or 3.12 |
| Node.js | 18+ |
| Webcam | for `/live` only |

> **Python 3.13 does not work.** `mediapipe` ships compiled extensions and 0.10.14 —
> the last release containing the `Holistic` model — has no `cp313` wheel.

### One command

**Windows:**
```powershell
.\run-windows.ps1
```
Or double-click **`run-windows.bat`** if PowerShell's execution policy gets in the way.

**macOS / Linux:**
```bash
./run-mac.sh
```

Either one checks Python and Node, creates the `nndl` virtualenv and
installs packages if they are missing, rebuilds any derived artefact that is
absent (sign bank, practice references, UI vocabulary), starts both servers,
waits for the frontend to compile and opens the browser. Safe to run every
time — it skips whatever is already done.

```powershell
.\run-windows.ps1 -Check    # verify the environment, start nothing
.\run-windows.ps1 -Stop     # stop whatever is running on :3000 and :8000
```
```bash
./run-mac.sh --check    # verify the environment, start nothing
./run-mac.sh --stop     # stop whatever is running on :3000 and :8000
```

It invokes the venv's Python by full path (`nndl\Scripts\python.exe` on
Windows, `nndl/bin/python` on macOS/Linux), so **you never need to activate
the virtualenv**.

### Manually

The venv **must** be active — the prompt must show `(nndl)`. Without it you get
`ModuleNotFoundError: No module named 'cv2'`, which looks like a missing package
but is only the wrong Python.

```powershell
.\nndl\Scripts\Activate.ps1
cd backend; python server.py            # → http://localhost:8000
```
```bash
source nndl/bin/activate
cd backend && python server.py          # → http://localhost:8000
```

Moved the project folder? A virtualenv stores absolute paths, so activation
and `pip` silently break after a move. On Windows, `.\run-windows.ps1` repairs this
automatically; to do it by hand:

```powershell
.\nndl\Scripts\python.exe scripts\fix_moved_venv.py
```

(`scripts/fix_moved_venv.py` only patches Windows' `.exe` launchers — on
macOS/Linux, if you move the folder, it's simplest to just delete `nndl/`
and re-run `./run-mac.sh`, which recreates it in seconds.)

```powershell
cd frontend; npm start                  # → http://localhost:3000   (Node; no venv needed)
```
```bash
cd frontend && npm start                # → http://localhost:3000   (Node; no venv needed)
```

### In VS Code

`File → Open Folder` → this folder. `.vscode/settings.json` pins the interpreter
to `nndl`, so terminals activate automatically. **Ctrl+Shift+B** starts both servers.

### Confirming it works

Backend startup should print:

```
  models loaded : ['bilstm', 'cnn']
  classes       : 261
```

`MOCK MODE` instead means `backend/models/` has no checkpoints — the app still
runs, with placeholder predictions.

---

## 7. Training from scratch

The dataset (`archive (3)`, the full INCLUDE corpus, 54 GB) is **not** in this
repo. Get it from [Zenodo](https://zenodo.org/record/4010759) and place it
beside `ml/`.

```powershell
cd ml
python -u run_pipeline.py --videos "../archive (3)" --classes all --max-per-class 0 `
    --min-per-class 6 --sample-frames 32 --workers 4 --epochs 60 --batch 32 `
    --lr 3e-3 --no-augment
```

| Flag | Why it matters |
|---|---|
| `--min-per-class 6` | **Required.** Two classes have 4 clips; a stratified 70/15/15 split cannot give them a member in every fold and sklearn raises — *after* an hour of extraction. |
| `--no-augment` | **Required for these results.** See below. |
| `--lr 3e-3` | Default 1e-3 converges much more slowly here. |

Runtime on CPU: ~90 min extraction, ~33 min BiLSTM, ~5 min CNN.

> ### The augmentation finding
>
> With augmentation on (jitter + 10% frame drop + ±4 temporal shift + 50%
> mirror), the BiLSTM sat at **0.94% validation accuracy after 16 epochs** —
> chance is 0.38%. With `--no-augment` it reached **58.97% in 5 epochs**.
>
> With ~11 clips per class, augmentation destroyed more signal than it added.
> Regularisation tuned for large datasets can actively prevent learning on small
> ones. Both models use the identical setting, so the comparison stays fair.

Already have tensors? Skip extraction: `python run_pipeline.py --skip-preprocess ...`

After training, rebuild the reverse-translation bank:

```powershell
python scripts/build_sign_bank.py
```

### Adding your own recordings

`_train.py` reads from **both** `data/processed/include` and
`data/processed/custom` and merges them automatically. Organise clips one folder
per sign (folder name = label), then:

```powershell
python -u scripts/preprocess.py --videos data/custom_videos --out data/processed/custom --sample-frames 32 --workers 4
```

Aim for ≥6 clips per sign from more than one signer. Multi-sign phrases are the
biggest gap in INCLUDE, so recording those adds the most value.

#### Retraining on canonical-position data (recommended once)

The server now normalises where the signer stands (`canonicalize_pose`). To make the model train on
the same representation it will be served, run from `ml/` (CPU, about 5 minutes for the CNN):

```powershell
..\nndl\Scripts\python.exe scripts\retrain_canonical.py
```

It converts the stored tensors to `data/processed/include_canon/` (same file names, so the seed-42
split is identical), trains the CNN, scores it on the same 642 test clips and deploys it to
`backend/models/cnn.pt` only if it is at least as accurate as the model being served (old one backed
up). Result: `ml/logs/canonical_retrain_report.json`. Run on 15-Oct-2026: CNN 95.95% (best val 96.26% at
epoch 38, early stop at 53, 16 min on CPU) vs 87.38% for the raw-pose model served the same way; deployed.
The raw-pose model is in `backend/models/backup/`. For the BiLSTM add `--models bilstm`.

#### The in-app alternative: `/contribute`

1. **Record.** The page records a ~3 s webcam clip in the browser (MediaRecorder) and uploads the
   video itself (`POST /api/contribute/video?label=<word>`).
2. **Store.** The raw video is kept in `ml/data/contributed_videos/<word>/<timestamp>.webm`, with a
   `manifest.jsonl` line per clip (accepted or rejected, and why).
3. **Extract.** The same MediaPipe Holistic extraction used for INCLUDE turns it into a `(60, 225)`
   tensor in `ml/data/processed/custom/<word>__contrib_<timestamp>.npy` — but only if hands were
   seen in at least 25% of frames, so empty or off-camera clips never reach training. The page
   also shows what the current model thinks the clip is.
4. **Train.** "Retrain with contributions" (or `python scripts/retrain_with_contributions.py` from
   `ml/`) ingests any unprocessed videos, trains the CNN, evaluates it on the fixed INCLUDE test
   split and deploys it to `backend/models/cnn.pt` **only if accuracy did not drop by more than
   3 points** (the old model is backed up to `backend/models/backup/`). The server reloads the
   new weights without a restart. A new word becomes a new class.

Contributed clips are always **train-only** (`_train.make_splits`), so the 642-clip INCLUDE test
set and every reported number stay comparable. The BiLSTM-vs-CNN research checkpoints and
`logs/comparison.json` are never overwritten — retrained weights are `ml/models/<model>_contrib.pt`.
Training needs PyTorch; inference does not (see `backend/npmodels.py`).

## 8. Repository layout

```
silent_voice/
├── run-windows.ps1 / run-windows.bat  one-command setup + start (Windows)
├── run-mac.sh                 one-command setup + start (macOS/Linux)
├── frontend/                 React app (CRA + craco + Tailwind)
│   └── src/
│       ├── pages/            10 routes
│       ├── components/       SignPlayer (reverse playback), LandmarkOverlay, …
│       ├── hooks/            useLiveCapture (webcam), useComparison (metrics)
│       └── lib/api.js        every function maps to a real endpoint
├── backend/
│   ├── server.py             FastAPI: frame, status, comparison, text-to-sign
│   ├── inference.py          loads bilstm/cnn/transformer checkpoints
│   ├── gloss.py              English → ISL gloss rules
│   ├── models/               .pt checkpoints + sign_bank.json  (gitignored)
│   └── static/               plain-JS fallback UI, no build step
├── ml/
│   ├── run_pipeline.py       preprocess → train → evaluate → report
│   └── scripts/
│       ├── preprocess.py     video → (60,225) landmark tensors
│       ├── models.py         BiLSTM, 1D CNN, Transformer
│       ├── _train.py         shared training loop (identical for all archs)
│       ├── evaluate.py       test metrics + confusion matrices
│       └── build_sign_bank.py   tensors → playable animations
├── CLASSES.md                the 261 words, with clip counts
└── docs/                     literature survey worksheet
```

Derived artefacts (tensors, checkpoints, `sign_bank.json`, logs) are gitignored —
they are regenerable and would bloat the repo. **Back up `ml/data/processed/`
(~234 MB) separately**; it represents ~90 minutes of extraction and is the one
thing that cannot be trivially recreated without the 54 GB source.

---

## 9. API reference

Base URL `http://localhost:8000`.

| Method | Endpoint | Purpose |
|---|---|---|
| `WS` | `/ws/frame` | Persistent stream: send `{image, record, mode, model}` per frame, receive `{landmarks, prediction, ...}` back. Recognition state (rolling buffer, in-progress recording) is per-connection — opening a new connection is the reset, so there's no separate `/api/reset` call. |
| `GET` | `/api/status` | Loaded models, class count, vocabulary |
| `POST` | `/api/sentence` | Ordered recognized-word list → one fluent English sentence. Body: `{words}`. Gemini if `GEMINI_API_KEY` is set, else a deterministic rule-based fallback — see `backend/nlg.py`. |
| `GET` | `/api/comparison` | Measured metrics from `ml/logs/comparison.json` |
| `POST` | `/api/text-to-sign` | English → gloss **+ animation frames** |
| `POST` | `/api/text-to-gloss` | English → gloss only (no frames) |
| `GET` | `/api/vocabulary` | The 261 signable words |
| `POST` | `/api/practice/score` | Score a recorded attempt against the reference |
| `GET` | `/api/practice/words` | Words that have a reference recording |
| `GET` | `/api/contributions` | Per-word counts of stored videos and accepted training tensors |
| `POST` | `/api/contribute/video?label=` | Raw video body → stored, skeleton extracted, added to training |
| `POST` / `GET` | `/api/contribute/retrain` | Start / poll a retrain on INCLUDE + contributions |
| `GET` | `/api/practice/reference/{label}` | 3-D hand landmarks of a word's reference clip (Practice 3-D view) |
| `GET` | `/api/monitor` | Live-recognition health: frames processed, hand visibility, mean confidence, drift alarm (`backend/monitor.py`) |
| `POST` | `/api/auth/register` | Create an account. Body: `{username, password, displayName}` |
| `POST` | `/api/auth/login` | Exchange credentials for a bearer token |
| `POST` | `/api/auth/logout` | Revoke the current token |
| `GET` | `/api/auth/me` | Current user plus transcript/practice counts |
| `GET` `POST` | `/api/me/transcripts` | List or save your sessions (auth required) |
| `DELETE` | `/api/me/transcripts/{id}` | Delete one of your sessions |
| `GET` `POST` | `/api/me/practice` | Practice history and best-per-word (auth required) |

Everything under `/api/me/` and `/api/auth/me` requires `Authorization: Bearer <token>`
and is scoped to your user id — one account cannot read or delete another's rows,
which `backend/test_auth.py` asserts directly.

`/api/comparison` reads from disk on **every** request, so retraining updates the
website with no rebuild and no restart.

---

## 10. Troubleshooting

| Problem | Cause and fix |
|---|---|
| `ModuleNotFoundError: cv2` / `torch` / `fastapi` | Virtualenv not active. Check the prompt shows `(nndl)`, or use `.\start.ps1`. |
| `No module named 'mediapipe'` | Needs Python ≤ 3.12. Check `python --version`. |
| `Couldn't build proto file into descriptor pool` | Corrupt mediapipe install: `pip install --force-reinstall --no-deps mediapipe==0.10.14` |
| Backend says `MOCK MODE` | No checkpoints in `backend/models/`. Train, or copy from `ml/models/`. |
| `/research` says "Backend unreachable" | Backend isn't running. |
| `/reverse` shows nothing | `backend/models/sign_bank.json` missing → `cd ml && python scripts/build_sign_bank.py` |
| Frontend `ajv` / `formatMinimum` errors | Known CRA 5 hoisting issue. `rm -rf frontend/node_modules` and reinstall. |
| `yarn: not recognized` | Use `npm install --legacy-peer-deps` and `npm start`. |
| Training stuck at ~0.4% accuracy | Augmentation is on. Add `--no-augment`. |

---

## 11. Bugs found and fixed

Recorded because each one was invisible until the pipeline was run end to end,
and each would silently mislead.

1. **`preprocess.py` wrote zero usable tensors while reporting success.** It
   saved to `<name>.npy.tmp`, but `numpy.save()` appends `.npy` unless the name
   already ends in it — so the file landed as `<name>.npy.tmp.npy` and every
   atomic rename raised `FileNotFoundError`, caught per-clip and summarised as
   success.
2. **Training and evaluation could never run.** Both built
   `LandmarkDataset([])` with empty roots intending to inject paths afterwards,
   but the constructor raises on an empty glob first. `verify_setup.py` passed
   real directories, so the pre-flight check never exercised the broken path.
3. **`evaluate.py` crashed on 261 classes.** Figure size scaled linearly with
   class count, requesting a ~15000×14000 px canvas.
4. **Checkpoints were stranded on failure.** `run_pipeline.py` staged weights to
   `backend/models/` as its *last* step, so a crash in reporting discarded a
   successful 37-minute training run.
5. **The CNN was never served.** `inference.py` iterated a hardcoded
   `("bilstm", "transformer")`, so `cnn.pt` was ignored — the best model could
   not be loaded, and `predict()` defaulted to an architecture this project
   never trains.
6. **`/research` showed invented metrics.** "87% / 91%" was displayed as
   "current val-set results" before any training had run, comparing the wrong
   pair of models.
7. **The Research page then couldn't read the real ones.** The hook looked for
   `val_acc` and `latency_ms`; `evaluate.py` writes `test_acc` and
   `latency_ms_mean`.
8. **Six frontend API functions called endpoints that did not exist.** Removed.
9. **`npm run verify`'s own route and trail checks never actually ran.**
   `routecheck.mjs`/`trailcheck.mjs` looked for an unhashed `build/static/js/bundle.js`,
   but `craco build` only ever emits a content-hashed `main.<hash>.js` — every
   real run hit "No bundle found" and exited before checking anything. Worse,
   `trailcheck.mjs` also loaded the app at `/` (the Gate page, whose only canvas
   is the decorative `ConstellationField` starfield) rather than a page that
   actually mounts `SignTrail` (`/reverse`, `/practice`) — so even a fixed bundle
   path would have kept silently passing "does it draw" checks against the wrong
   component. Now `trailcheck.mjs` drives `signTrailDraw.js`'s exported functions
   directly with real bundled sample data, which is what its own header always
   said it was built for.
10. **The `/live` pipeline was HTTP long-polling, not the WebSocket it was
    documented as**, with the recognition buffer as a module-level global shared
    by every connected client — two people using the demo at once would corrupt
    each other's in-progress recording. Now `/ws/frame` is a real persistent
    WebSocket with per-connection state.

---

*Course: 23CSE461 — Neural Networks and Deep Learning · Dataset: INCLUDE (IIT Bombay, ACM MM 2020)*

---

## 12. Tests

**Full test and evaluation:** `docs/testing/TEST_EVALUATION_REPORT.md` covers
every area of the CDAO *Test and Evaluation of AI Models* framework (robustness,
explainability, calibration, adversarial, metamorphic, bias, drift, resilience,
cross-validation, qualitative error analysis), black-box and white-box model
tests, end-to-end browser tests and the manual test plan
(`docs/testing/MANUAL_TEST_PLAN.md`), with model and data cards alongside. Each
result is generated by a script in `ml/scripts/tne/` or `ml/tests/` and saved
under `ml/logs/tne/`.

All runnable without a GPU, a camera or the internet. Wired into
`.github/workflows/ci.yml` on every push/PR.

```powershell
# Accounts: hashing, tokens, per-user isolation, rate limiting, expiry
cd backend
..\nndl\Scripts\python.exe test_auth.py          # 38 assertions

# Gloss -> English sentence formation, rule-based path
..\nndl\Scripts\python.exe test_nlg.py           # 14 assertions

# English -> ISL gloss rules, and contribution storage
..\nndl\Scripts\python.exe test_gloss.py         # 17 assertions
..\nndl\Scripts\python.exe test_contrib.py       # 26 assertions: video storage, hand gate, train-only split
..\nndl\Scripts\python.exe test_monitor.py       # 10 assertions (production drift monitor)

# Torch-free inference reproduces the published numbers exactly (642 test clips)
..\nndl\Scripts\python.exe test_npmodels.py      # CNN 94.55%, BiLSTM 91.74%
..\nndl\Scripts\python.exe test_segmenter.py     # 10 assertions: live sign segmentation
..\nndl\Scripts\python.exe test_live_conditions.py  # 8 assertions: camera position, live window, left-handed

# Whole app end to end, in-process: every API the UI calls, the live
# WebSocket record -> classify -> practice-score loop, video contribution,
# accounts, results page. No browser or camera needed.
..\nndl\Scripts\python.exe smoke_test.py         # 28 checks

cd ..\frontend

# Static: every className string actually exists in the Tailwind build.
node scripts/classcheck.mjs

# Every route, in jsdom, with the backend deliberately DOWN.
# Fails on any console error or a page that renders nothing.
npm run build
node scripts/routecheck.mjs                       # 11 routes

# Practice 3-D hand view (hand3dDraw.js) on a real reference clip: stable size,
# fits the canvas, mirrored like the webcam, all 21 bones drawn.
node scripts/hand3dcheck.mjs

# The sign-trail renderer (signTrailDraw.js), driven directly with real
# bundled landmark data — geometry, glow, and the copper->cyan colour ramp.
node scripts/trailcheck.mjs                        # 19 assertions

# Or all of the frontend checks above in one go:
npm run verify
```

`routecheck.mjs` is the one worth understanding. A successful webpack build only
proves the code parses and resolves; it says nothing about a hook called
conditionally, a null dereference in an effect, or a route that renders an empty
shell. Running the real bundle in jsdom with `fetch` stubbed to fail catches all
three, and doubles as a check that every page degrades honestly when the server is
not running rather than white-screening. It also asserts the route guard works: a
deep link to `/transcripts` with no identity must land on the gate. A guard that
silently lets you through is worse than no guard.

`trailcheck.mjs` tests `signTrailDraw.js`'s exported functions directly, as its
own header says it was built for — a compiled-bundle version of this check used
to boot the whole app at `/` instead, which happened to draw *something* on
canvas (the Gate page's decorative starfield, not the sign-trail renderer) and
so passed the generic "did it draw" checks while silently never exercising
`SignTrail` at all — the one check specific to its actual behavior (the
copper->cyan colour ramp) was the only one that could catch that, and did.
