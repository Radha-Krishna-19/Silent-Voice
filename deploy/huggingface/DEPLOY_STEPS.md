# Put the backend online for free (Hugging Face Space)

The website is already on GitHub Pages. Webcam recognition needs the Python backend, which
GitHub Pages cannot run. A free Hugging Face Space (Docker, 2 vCPU, 16 GB RAM) can.
It sleeps after ~48 h idle and wakes in about a minute; accounts reset when it restarts.

## 1. Build the Space folder  (PowerShell, from the repo root)

```powershell
cd C:\Dev\PLACEMENT\projects\silent_voice
.\nndl\Scripts\python.exe deploy\huggingface\prepare_space.py
```

This creates `C:\Dev\PLACEMENT\projects\silent_voice_space` (about 25 MB, includes the model files).

## 2. Create the Space  (you, in the browser)

1. Sign in at https://huggingface.co (free account).
2. New > Space > name `silent-voice` > SDK **Docker** (Blank) > CPU basic (free) > Public > Create.
3. Settings > Variables and secrets > New variable:
   `CORS_ORIGINS` = `https://radha-krishna-19.github.io`
   (optional secret `GEMINI_API_KEY` for the Gemini sentence path; not needed.)

## 3. Push the folder  (PowerShell)

`bilstm.pt` is over 10 MB, so Git LFS is needed (the folder already has a `.gitattributes` for it).
Use a Hugging Face access token with write permission as the password (Settings > Access Tokens).

```powershell
cd C:\Dev\PLACEMENT\projects\silent_voice_space
git init
git lfs install
git add .
git commit -m "Silent Voice backend"
git remote add origin https://huggingface.co/spaces/<YOUR_HF_USERNAME>/silent-voice
git push -u origin master:main --force
```

The Space builds for 5-10 minutes. When it says **Running**, open
`https://<YOUR_HF_USERNAME>-silent-voice.hf.space/api/status` to confirm.

## 4. Point the website at it

GitHub repo > Settings > Secrets and variables > Actions > **Variables** > New:
`BACKEND_URL` = `https://<YOUR_HF_USERNAME>-silent-voice.hf.space`   (no trailing slash)

Then Actions > "Deploy frontend to GitHub Pages" > Run workflow. After it finishes,
https://radha-krishna-19.github.io/Silent-Voice/ talks to the hosted backend over wss://.

Paste the Space URL into `Review3_Submission/CB.SC.U4CSE23134/README.txt`.
Open the site once before your viva so the Space is awake.
