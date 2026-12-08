"""Runtime settings, read from environment variables (see .env.example)."""
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _load_dotenv() -> None:
    env = ROOT / ".env"
    if not env.exists():
        return
    for line in env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip())


_load_dotenv()

DB_PATH = os.environ.get("PA_DB_PATH", str(ROOT / "data" / "placement.db"))
MAX_UPLOAD_BYTES = int(os.environ.get("PA_MAX_UPLOAD_BYTES", str(5 * 1024 * 1024)))
LOG_LEVEL = os.environ.get("PA_LOG_LEVEL", "INFO")
API_URL = os.environ.get("PA_API_URL", "http://127.0.0.1:8800")
RATE_LIMIT_PER_MIN = int(os.environ.get("PA_RATE_LIMIT_PER_MIN", "600"))  # 0 disables
# Behind a hosting proxy (Railway, Render, Fly): read the visitor's address from X-Forwarded-For, otherwise
# every visitor looks like the proxy and shares one rate limit. Only set this when a proxy is always in front.
TRUST_PROXY = os.environ.get("PA_TRUST_PROXY", "0") == "1"
AUTH_FAIL_LIMIT = int(os.environ.get("PA_AUTH_FAIL_LIMIT", "20"))  # failed sign-ins per IP per 5 min; 0 disables
