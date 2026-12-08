"""SQLite persistence layer: schema, migrations, connection helpers.

SQLite keeps the MVP zero-setup. The schema uses standard SQL types,
primary/foreign keys, CHECK constraints and indexes so it ports to PostgreSQL.
"""
from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

from . import config

MIGRATIONS: list[str] = [
    # 001 - initial schema
    """
    CREATE TABLE users (
        id            INTEGER PRIMARY KEY,
        username      TEXT NOT NULL UNIQUE,
        role          TEXT NOT NULL CHECK (role IN ('admin','analyst','viewer')),
        api_key_hash  TEXT NOT NULL UNIQUE,
        active        INTEGER NOT NULL DEFAULT 1,
        created_at    TEXT NOT NULL
    );
    CREATE TABLE upload_jobs (
        id             INTEGER PRIMARY KEY,
        filename       TEXT NOT NULL,
        file_sha256    TEXT NOT NULL,
        uploaded_by    INTEGER REFERENCES users(id),
        status         TEXT NOT NULL CHECK (status IN ('completed','failed')),
        rows_received  INTEGER NOT NULL DEFAULT 0,
        students_new   INTEGER NOT NULL DEFAULT 0,
        students_updated INTEGER NOT NULL DEFAULT 0,
        offers_new     INTEGER NOT NULL DEFAULT 0,
        rows_duplicate INTEGER NOT NULL DEFAULT 0,
        rows_rejected  INTEGER NOT NULL DEFAULT 0,
        message        TEXT,
        created_at     TEXT NOT NULL
    );
    CREATE TABLE rejected_rows (
        id         INTEGER PRIMARY KEY,
        job_id     INTEGER NOT NULL REFERENCES upload_jobs(id) ON DELETE CASCADE,
        row_number INTEGER NOT NULL,
        errors     TEXT NOT NULL,
        raw        TEXT NOT NULL
    );
    CREATE TABLE students (
        id                  INTEGER PRIMARY KEY,
        student_ref         TEXT NOT NULL UNIQUE,
        batch_year          INTEGER NOT NULL CHECK (batch_year BETWEEN 2000 AND 2100),
        department          TEXT NOT NULL,
        cgpa                REAL NOT NULL CHECK (cgpa BETWEEN 0 AND 10),
        tenth_pct           REAL CHECK (tenth_pct BETWEEN 0 AND 100),
        twelfth_pct         REAL CHECK (twelfth_pct BETWEEN 0 AND 100),
        backlogs            INTEGER NOT NULL DEFAULT 0 CHECK (backlogs >= 0),
        internships         INTEGER NOT NULL DEFAULT 0 CHECK (internships >= 0),
        certifications      INTEGER NOT NULL DEFAULT 0 CHECK (certifications >= 0),
        projects            INTEGER NOT NULL DEFAULT 0 CHECK (projects >= 0),
        aptitude_score      INTEGER CHECK (aptitude_score BETWEEN 0 AND 100),
        communication_score INTEGER CHECK (communication_score BETWEEN 0 AND 100),
        source_job_id       INTEGER REFERENCES upload_jobs(id),
        created_at          TEXT NOT NULL,
        updated_at          TEXT NOT NULL
    );
    CREATE INDEX ix_students_batch_dept ON students(batch_year, department);
    CREATE TABLE companies (
        id     INTEGER PRIMARY KEY,
        name   TEXT NOT NULL UNIQUE,
        tier   TEXT NOT NULL CHECK (tier IN ('Dream','Tier-1','Tier-2','Mass'))
    );
    CREATE TABLE offers (
        id          INTEGER PRIMARY KEY,
        student_id  INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        company_id  INTEGER NOT NULL REFERENCES companies(id),
        package_lpa REAL NOT NULL CHECK (package_lpa > 0 AND package_lpa < 200),
        offer_date  TEXT,
        source_job_id INTEGER REFERENCES upload_jobs(id),
        created_at  TEXT NOT NULL,
        UNIQUE (student_id, company_id)
    );
    CREATE INDEX ix_offers_student ON offers(student_id);
    CREATE TABLE insight_reports (
        id          INTEGER PRIMARY KEY,
        params      TEXT NOT NULL,
        result      TEXT NOT NULL,
        created_by  INTEGER REFERENCES users(id),
        duration_ms REAL,
        created_at  TEXT NOT NULL
    );
    CREATE TABLE feedback (
        id         INTEGER PRIMARY KEY,
        user_id    INTEGER REFERENCES users(id),
        page       TEXT NOT NULL,
        rating     INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        comment    TEXT,
        created_at TEXT NOT NULL
    );
    CREATE TABLE audit_events (
        id         INTEGER PRIMARY KEY,
        request_id TEXT,
        user_id    INTEGER REFERENCES users(id),
        action     TEXT NOT NULL,
        entity     TEXT,
        entity_id  TEXT,
        detail     TEXT,
        created_at TEXT NOT NULL
    );
    CREATE INDEX ix_audit_created ON audit_events(created_at);
    CREATE TABLE app_config (
        key        TEXT PRIMARY KEY,
        value      TEXT NOT NULL,
        updated_by INTEGER REFERENCES users(id),
        updated_at TEXT NOT NULL
    );
    """,
    # 002 - offer tiers follow the CDC categories (Super Dream / Dream / Mass).
    # SQLite can't alter a CHECK, so the table is rebuilt (sqlite.org/lang_altertable.html, steps 1-12).
    """
    PRAGMA foreign_keys = OFF;
    BEGIN;
    CREATE TABLE companies_v2 (
        id     INTEGER PRIMARY KEY,
        name   TEXT NOT NULL UNIQUE,
        tier   TEXT NOT NULL CHECK (tier IN ('Super Dream','Dream','Mass'))
    );
    INSERT INTO companies_v2(id, name, tier)
        SELECT id, name, CASE tier WHEN 'Dream' THEN 'Super Dream'
                                   WHEN 'Mass' THEN 'Mass' ELSE 'Dream' END FROM companies;
    DROP TABLE companies;
    ALTER TABLE companies_v2 RENAME TO companies;
    COMMIT;
    PRAGMA foreign_keys = ON;
    """,
    # 003 - student accounts: a student key is tied to exactly one student record and sees only that.
    """
    PRAGMA foreign_keys = OFF;
    BEGIN;
    CREATE TABLE users_v2 (
        id            INTEGER PRIMARY KEY,
        username      TEXT NOT NULL UNIQUE,
        role          TEXT NOT NULL CHECK (role IN ('admin','analyst','viewer','student')),
        api_key_hash  TEXT NOT NULL UNIQUE,
        active        INTEGER NOT NULL DEFAULT 1,
        created_at    TEXT NOT NULL,
        student_id    INTEGER UNIQUE REFERENCES students(id) ON DELETE CASCADE,
        CHECK ((role = 'student') = (student_id IS NOT NULL))
    );
    INSERT INTO users_v2(id, username, role, api_key_hash, active, created_at)
        SELECT id, username, role, api_key_hash, active, created_at FROM users;
    DROP TABLE users;
    ALTER TABLE users_v2 RENAME TO users;
    COMMIT;
    PRAGMA foreign_keys = ON;
    """,
]

DEFAULT_CONFIG = {
    "current_batch_year": "2027",
    "min_cell_size": "5",          # aggregates for groups smaller than this are suppressed
    "significance_level": "0.05",
    "at_risk_threshold": "0.5",    # predicted probability below this => flagged for review
    "audit_retention_days": "365",
}


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def connect(path: str | None = None) -> sqlite3.Connection:
    conn = sqlite3.connect(path or config.DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


@contextmanager
def session(path: str | None = None):
    conn = connect(path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def migrate(conn: sqlite3.Connection) -> int:
    version = conn.execute("PRAGMA user_version").fetchone()[0]
    for i, sql in enumerate(MIGRATIONS[version:], start=version + 1):
        conn.executescript(sql)
        bad = conn.execute("PRAGMA foreign_key_check").fetchall()
        if bad:
            raise sqlite3.IntegrityError(f"migration {i:03d} left {len(bad)} broken foreign keys")
        conn.execute(f"PRAGMA user_version = {i}")
    for k, v in DEFAULT_CONFIG.items():
        conn.execute(
            "INSERT OR IGNORE INTO app_config(key, value, updated_at) VALUES (?,?,?)", (k, v, now())
        )
    conn.commit()
    return len(MIGRATIONS)


def get_config(conn: sqlite3.Connection) -> dict[str, str]:
    return {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM app_config")}


def audit(conn, action, user_id=None, entity=None, entity_id=None, detail=None, request_id=None):
    conn.execute(
        "INSERT INTO audit_events(request_id,user_id,action,entity,entity_id,detail,created_at)"
        " VALUES (?,?,?,?,?,?,?)",
        (request_id, user_id, action, entity, None if entity_id is None else str(entity_id),
         json.dumps(detail, default=str) if detail is not None else None, now()),
    )


def purge_old_audit(conn: sqlite3.Connection) -> int:
    days = int(get_config(conn).get("audit_retention_days", "365"))
    cur = conn.execute(
        "DELETE FROM audit_events WHERE datetime(created_at) < datetime('now', ?)", (f"-{days} days",)
    )
    return cur.rowcount
