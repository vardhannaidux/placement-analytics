# --- stage 1: build the web frontend -------------------------------------------
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# --- stage 2: API + analytics, serving the built frontend -------------------------
FROM python:3.13-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app
COPY requirements.txt requirements-dashboard.txt ./
RUN pip install --no-cache-dir -r requirements-dashboard.txt
COPY app ./app
COPY dashboard ./dashboard
COPY scripts ./scripts
COPY data/sample_placements.csv data/sample_upload_messy.csv ./data/
COPY --from=web /web/dist ./frontend/dist
RUN useradd --create-home appuser && mkdir -p /app/var && chown -R appuser /app
USER appuser
# Database lives on a volume mounted at /app/var. Demo sign-in is off unless PA_DEMO_LOGIN says otherwise.
ENV PA_DB_PATH=/app/var/placement.db PA_DEMO_LOGIN=0
EXPOSE 8800
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3   CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/health' % os.environ.get('PORT', '8800'))"
# PORT is set by Railway (and most hosts); 8800 otherwise. start.py checks keys, migrates/seeds, then serves.
CMD ["python", "scripts/start.py"]
