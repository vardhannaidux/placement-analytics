"""API-key authentication with role-based permissions (least privilege).

Keys are never stored: only their SHA-256 hash is kept in the users table.
"""
from __future__ import annotations

import hashlib
import secrets
import sqlite3

from . import db

ROLE_PERMISSIONS: dict[str, set[str]] = {
    # reviewer / supervisor / HOD: aggregate views only, no student-level data
    "viewer": {"read:aggregates", "read:insights", "write:feedback"},
    # placement officer / analyst
    "analyst": {"read:aggregates", "read:insights", "write:feedback", "read:students",
                "write:students", "upload", "run:insights", "read:at_risk", "read:uploads"},
    # a student: their own record, offers and tips only - never other students or the support list
    "student": {"read:self", "write:feedback"},
    "admin": {"read:aggregates", "read:insights", "write:feedback", "read:students",
              "write:students", "upload", "run:insights", "read:at_risk", "read:uploads",
              "admin:users", "admin:audit", "admin:config", "read:feedback"},
}


def hash_key(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


def new_key() -> str:
    return "pa_" + secrets.token_urlsafe(24)


def create_user(conn: sqlite3.Connection, username: str, role: str, key: str | None = None,
                student_id: int | None = None) -> str:
    if role not in ROLE_PERMISSIONS:
        raise ValueError(f"unknown role {role!r}")
    if (role == "student") != (student_id is not None):
        raise ValueError("a student account needs exactly one student record; other roles need none")
    key = key or new_key()
    conn.execute(
        "INSERT INTO users(username, role, api_key_hash, created_at, student_id) VALUES (?,?,?,?,?)",
        (username, role, hash_key(key), db.now(), student_id),
    )
    return key


def lookup(conn: sqlite3.Connection, key: str | None):
    if not key:
        return None
    return conn.execute(
        "SELECT id, username, role, student_id FROM users WHERE api_key_hash = ? AND active = 1",
        (hash_key(key),),
    ).fetchone()


def demo_student_id(conn: sqlite3.Connection) -> int | None:
    """The record the demo student account is tied to: the first current-batch student still looking for an offer."""
    cur = int(db.get_config(conn)["current_batch_year"])
    row = conn.execute(
        "SELECT s.id FROM students s WHERE s.batch_year=? AND NOT EXISTS "
        "(SELECT 1 FROM offers o WHERE o.student_id=s.id) ORDER BY s.student_ref LIMIT 1", (cur,)).fetchone()
    return row[0] if row else None


def has_perm(role: str, perm: str) -> bool:
    return perm in ROLE_PERMISSIONS.get(role, set())
