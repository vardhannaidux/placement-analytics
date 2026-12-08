"""Create/migrate the database, create demo users and load the synthetic sample.

Usage:  python scripts/seed.py [--reset]

Demo API keys are generated randomly on first run and written to .env
(git-ignored). Re-running reuses the keys already in .env.
"""
from __future__ import annotations

import argparse
import os
import secrets
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app import auth, config, db, ingest  # noqa: E402

USERS = [("admin", "admin", "PA_ADMIN_KEY"), ("officer", "analyst", "PA_ANALYST_KEY"),
         ("reviewer", "viewer", "PA_VIEWER_KEY"), ("student", "student", "PA_STUDENT_KEY")]


def ensure_env_keys() -> dict[str, str]:
    env = ROOT / ".env"
    lines = env.read_text(encoding="utf-8").splitlines() if env.exists() else []
    current = dict(l.split("=", 1) for l in lines if "=" in l and not l.startswith("#"))
    added = False
    for _, _, var in USERS:
        if os.environ.get(var):  # keys supplied by the environment (e.g. Docker env_file) win
            current[var] = os.environ[var]
            continue
        if not current.get(var):
            current[var] = "pa_" + secrets.token_urlsafe(24)
            lines.append(f"{var}={current[var]}")
            added = True
    if "PA_DEMO_LOGIN" not in current:  # local demo: allow one-click sign-in from this machine only
        current["PA_DEMO_LOGIN"] = "1"
        lines.append("PA_DEMO_LOGIN=1")
        added = True
    if added:
        env.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return current


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true", help="delete the existing database first")
    ap.add_argument("--csv", default=str(ROOT / "data" / "sample_placements.csv"))
    a = ap.parse_args()
    if a.reset:
        for suffix in ("", "-wal", "-shm"):
            p = Path(config.DB_PATH + suffix)
            if p.exists():
                p.unlink()
    keys = ensure_env_keys()
    Path(config.DB_PATH).parent.mkdir(parents=True, exist_ok=True)
    with db.session() as conn:
        db.migrate(conn)
        for username, role, var in USERS:
            if role != "student" and not conn.execute("SELECT 1 FROM users WHERE username=?", (username,)).fetchone():
                auth.create_user(conn, username, role, keys[var])
        admin_id = conn.execute("SELECT id FROM users WHERE username='admin'").fetchone()[0]
        if conn.execute("SELECT COUNT(*) FROM students").fetchone()[0] == 0:
            res = ingest.ingest(conn, Path(a.csv).read_bytes(), Path(a.csv).name, admin_id, "seed")
            print("Loaded sample:", res)
        else:
            print("Students already present; skipping sample load (use --reset to reload).")
        # demo student account, tied to one real record (needs the students loaded first)
        sid = auth.demo_student_id(conn)
        if sid and not conn.execute("SELECT 1 FROM users WHERE username='student'").fetchone():
            auth.create_user(conn, "student", "student", keys["PA_STUDENT_KEY"], student_id=sid)
        # keep the built-in accounts in step with the keys in the environment, so changing a key in the
        # hosting dashboard (or restoring a database) never locks everyone out
        for username, _, var in USERS:
            conn.execute("UPDATE users SET api_key_hash=? WHERE username=?", (auth.hash_key(keys[var]), username))
    print(f"Database ready at {config.DB_PATH}")
    print("Demo API keys are in .env (PA_ADMIN_KEY / PA_ANALYST_KEY / PA_VIEWER_KEY / PA_STUDENT_KEY).")


if __name__ == "__main__":
    main()
