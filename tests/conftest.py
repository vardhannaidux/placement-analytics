import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app import auth, db, ingest  # noqa: E402
from app.api import app  # noqa: E402
from app.ratelimit import RateLimiter  # noqa: E402
from scripts.generate_data import generate  # noqa: E402

TEST_KEYS = {"admin": "test-admin-key", "analyst": "test-analyst-key", "viewer": "test-viewer-key"}
STUDENT_KEY = "test-student-key"


@pytest.fixture(scope="session")
def sample_csv() -> bytes:
    return generate(42).to_csv(index=False).encode()


def _make_db(path, sample_csv, load=True):
    conn = db.connect(str(path))
    db.migrate(conn)
    for role, key in TEST_KEYS.items():
        auth.create_user(conn, f"t_{role}", role, key)
    if load:
        ingest.ingest(conn, sample_csv, "sample.csv", 1)
        auth.create_user(conn, "t_student", "student", STUDENT_KEY, student_id=auth.demo_student_id(conn))
    conn.commit()
    conn.close()


@pytest.fixture()
def client(tmp_path, sample_csv):
    path = tmp_path / "t.db"
    _make_db(path, sample_csv)
    app.state.db_path = str(path)
    app.state.limiter = RateLimiter(600, 20)
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def empty_client(tmp_path, sample_csv):
    path = tmp_path / "empty.db"
    _make_db(path, sample_csv, load=False)
    app.state.db_path = str(path)
    app.state.limiter = RateLimiter(600, 20)
    with TestClient(app) as c:
        yield c


def H(role):
    return {"X-API-Key": STUDENT_KEY if role == "student" else TEST_KEYS[role]}
