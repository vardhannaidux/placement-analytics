"""Backup/restore and migration tests."""
import sqlite3

from app import db
from scripts.backup import backup, restore


def test_backup_and_restore_roundtrip(client, tmp_path):
    from app.api import app
    src = app.state.db_path
    n_before = sqlite3.connect(src).execute("SELECT COUNT(*) FROM students").fetchone()[0]
    bk = backup(src, str(tmp_path / "bk"))
    con = sqlite3.connect(src)
    con.execute("PRAGMA foreign_keys=ON")
    con.execute("DELETE FROM students")  # simulate data loss
    con.commit()
    con.close()
    assert sqlite3.connect(src).execute("SELECT COUNT(*) FROM students").fetchone()[0] == 0
    restore(str(bk), src)
    assert sqlite3.connect(src).execute("SELECT COUNT(*) FROM students").fetchone()[0] == n_before


def test_migrations_are_idempotent(tmp_path):
    conn = db.connect(str(tmp_path / "m.db"))
    db.migrate(conn)
    db.migrate(conn)
    assert conn.execute("PRAGMA user_version").fetchone()[0] == len(db.MIGRATIONS)
    assert db.get_config(conn)["current_batch_year"] == "2027"


def test_db_constraints_block_bad_data(tmp_path):
    import pytest
    conn = db.connect(str(tmp_path / "c.db"))
    db.migrate(conn)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO students(student_ref,batch_year,department,cgpa,created_at,updated_at)"
                     " VALUES ('X1',2025,'CSE',15,'t','t')")
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO offers(student_id,company_id,package_lpa,created_at) VALUES (999,999,5,'t')")


def test_audit_retention_purge(tmp_path):
    conn = db.connect(str(tmp_path / "a.db"))
    db.migrate(conn)
    conn.execute("INSERT INTO audit_events(action, created_at) VALUES ('old', datetime('now','-400 days'))")
    conn.execute("INSERT INTO audit_events(action, created_at) VALUES ('new', datetime('now'))")
    assert db.purge_old_audit(conn) == 1
