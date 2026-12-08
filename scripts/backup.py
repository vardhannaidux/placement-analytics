"""Online backup / restore of the SQLite database.

  python scripts/backup.py backup  [--dest backups/]
  python scripts/backup.py restore backups/placement-YYYYmmdd-HHMMSS.db
"""
from __future__ import annotations

import argparse
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app import config  # noqa: E402


def backup(src: str, dest_dir: str) -> Path:
    Path(dest_dir).mkdir(parents=True, exist_ok=True)
    dest = Path(dest_dir) / f"placement-{datetime.now():%Y%m%d-%H%M%S}.db"
    with sqlite3.connect(src) as s, sqlite3.connect(dest) as d:
        s.backup(d)  # consistent snapshot even while the API is running
    with sqlite3.connect(dest) as d:
        if d.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise RuntimeError("backup failed integrity check")
    return dest


def restore(backup_file: str, target: str) -> None:
    with sqlite3.connect(backup_file) as b:
        if b.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise RuntimeError("backup file is corrupt; refusing to restore")
    with sqlite3.connect(backup_file) as b, sqlite3.connect(target) as t:
        b.backup(t)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("action", choices=["backup", "restore"])
    ap.add_argument("file", nargs="?")
    ap.add_argument("--dest", default=str(ROOT / "backups"))
    a = ap.parse_args()
    if a.action == "backup":
        print("Backup written to", backup(config.DB_PATH, a.dest))
    else:
        if not a.file:
            ap.error("restore needs the backup file path")
        restore(a.file, config.DB_PATH)
        print("Restored", a.file, "->", config.DB_PATH, "(restart the API)")


if __name__ == "__main__":
    main()
