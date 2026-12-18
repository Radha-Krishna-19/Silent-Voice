# Hugging Face Space (Docker SDK, free CPU: 2 vCPU / 16 GB RAM).
# Build context = the Space repo made by prepare_space.py (backend/, ml/, models).
FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 1000 user

WORKDIR /app
COPY --chown=user backend/requirements.txt backend/requirements.txt
# CPU-only torch keeps the image small; the rest comes from requirements.txt.
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r backend/requirements.txt

COPY --chown=user backend backend
COPY --chown=user ml ml

# Spaces expose port 7860. SQLite lives in /tmp: accounts reset when the Space restarts.
ENV PORT=7860 SV_DB_PATH=/tmp/silentvoice.db
USER user
WORKDIR /app/backend
EXPOSE 7860
CMD ["python", "server.py"]
