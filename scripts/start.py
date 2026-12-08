"""Production start (Docker / Railway): check the settings, prepare the database, then serve.

Reads PORT (set by Railway), PA_DB_PATH (put it on a persistent volume) and the four PA_*_KEY variables.
Refuses to start without the keys: keys generated inside a container would change on every deploy and
nobody would know them.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

REQUIRED = ["PA_ADMIN_KEY", "PA_ANALYST_KEY", "PA_VIEWER_KEY", "PA_STUDENT_KEY"]


def main() -> None:
    missing = [k for k in REQUIRED if len(os.environ.get(k, "")) < 16]
    if missing:
        sys.exit("Missing or too short (min 16 characters): " + ", ".join(missing)
                 + ". Set them as service variables (see README, 'Deploy on Railway').")
    db_path = Path(os.environ.get("PA_DB_PATH", ROOT / "data" / "placement.db"))
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if not os.access(db_path.parent, os.W_OK):
        sys.exit(f"Cannot write to {db_path.parent}. On Railway, attach a volume at that path and set "
                 "RAILWAY_RUN_UID=0 (Railway volumes are owned by root).")

    from scripts import seed
    sys.argv = [sys.argv[0]]
    seed.main()

    import uvicorn
    port = int(os.environ.get("PORT", "8800"))
    # one worker: the rate limiter and SQLite writes are per-process
    uvicorn.run("app.api:app", host="0.0.0.0", port=port, workers=1,
                log_level=os.environ.get("PA_LOG_LEVEL", "info").lower())


if __name__ == "__main__":
    main()
