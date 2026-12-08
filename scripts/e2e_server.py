"""Start a throw-away API + web app for the browser tests (frontend/e2e).

Creates a fresh database under .cache/e2e/ with fixed test-only keys, loads the synthetic sample and
serves the built frontend on 127.0.0.1:8810. Never touches data/placement.db or .env keys.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / ".cache" / "e2e"
WORK.mkdir(parents=True, exist_ok=True)
DB = WORK / "e2e.db"
for suffix in ("", "-wal", "-shm"):
    p = Path(str(DB) + suffix)
    if p.exists():
        p.unlink()

KEYS = {"PA_ADMIN_KEY": "e2e-admin-key", "PA_ANALYST_KEY": "e2e-analyst-key", "PA_VIEWER_KEY": "e2e-viewer-key",
        "PA_STUDENT_KEY": "e2e-student-key"}
os.environ.update(KEYS)
os.environ["PA_DB_PATH"] = str(DB)
os.environ["PA_DEMO_LOGIN"] = "1"
sys.path.insert(0, str(ROOT))

import uvicorn  # noqa: E402

from app import auth, db, ingest  # noqa: E402

conn = db.connect(str(DB))
db.migrate(conn)
for user, role, var in [("admin", "admin", "PA_ADMIN_KEY"), ("officer", "analyst", "PA_ANALYST_KEY"),
                        ("reviewer", "viewer", "PA_VIEWER_KEY")]:
    auth.create_user(conn, user, role, KEYS[var])
ingest.ingest(conn, (ROOT / "data" / "sample_placements.csv").read_bytes(), "sample_placements.csv", 1, "seed")
auth.create_user(conn, "student", "student", KEYS["PA_STUDENT_KEY"], student_id=auth.demo_student_id(conn))
conn.commit()
conn.close()

if __name__ == "__main__":
    port = int(os.environ.get("PA_E2E_PORT", "8810"))
    uvicorn.run("app.api:app", host="127.0.0.1", port=port, log_level="warning")
