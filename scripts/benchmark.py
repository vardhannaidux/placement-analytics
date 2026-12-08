"""Measure API latency (in-process, FastAPI TestClient) and ingestion throughput.

Usage: python scripts/benchmark.py [--runs 30]
Writes docs/results/benchmark.json. Uses a temporary DB so the demo DB is untouched.
"""
from __future__ import annotations

import argparse
import json
import platform
import statistics
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app import auth, db, ingest  # noqa: E402
from app.api import app  # noqa: E402
from app.ratelimit import RateLimiter  # noqa: E402
from scripts.generate_data import generate  # noqa: E402

ENDPOINTS = [
    ("GET", "/health"),
    ("GET", "/api/v1/analytics/summary"),
    ("GET", "/api/v1/analytics/breakdown?by=department"),
    ("GET", "/api/v1/analytics/stat-tests"),
    ("GET", "/api/v1/analytics/forecast"),
    ("GET", "/api/v1/analytics/model"),
    ("GET", "/api/v1/analytics/at-risk?limit=50"),
    ("GET", "/api/v1/students?limit=50"),
    ("POST", "/api/v1/insights/run"),
]


def pct(values, p):
    s = sorted(values)
    return s[min(len(s) - 1, int(round(p / 100 * (len(s) - 1))))]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=30)
    a = ap.parse_args()
    tmp = Path(tempfile.mkdtemp()) / "bench.db"
    conn = db.connect(str(tmp))
    db.migrate(conn)
    key = auth.create_user(conn, "bench", "admin")
    csv = generate(42).to_csv(index=False).encode()
    t0 = time.perf_counter()
    res = ingest.ingest(conn, csv, "sample.csv", 1)
    ingest_s = time.perf_counter() - t0
    conn.close()
    app.state.db_path = str(tmp)
    app.state.limiter = RateLimiter(0, 0)  # measure endpoints, not the limiter
    out = {"environment": {"python": platform.python_version(), "platform": platform.platform(),
                           "processor": platform.processor(), "students": res["students_new"],
                           "rows": res["rows_received"], "runs_per_endpoint": a.runs,
                           "mode": "in-process TestClient (excludes network)"},
           "ingest": {"rows": res["rows_received"], "seconds": round(ingest_s, 3),
                      "rows_per_second": round(res["rows_received"] / ingest_s)},
           "latency_ms": {}}
    with TestClient(app) as c:
        h = {"X-API-Key": key}
        for method, path in ENDPOINTS:
            c.request(method, path, headers=h)  # warm-up
            times = []
            for _ in range(a.runs):
                t = time.perf_counter()
                r = c.request(method, path, headers=h)
                times.append((time.perf_counter() - t) * 1000)
                assert r.status_code < 400, (path, r.status_code, r.text[:200])
            out["latency_ms"][f"{method} {path}"] = {
                "p50": round(statistics.median(times), 1), "p95": round(pct(times, 95), 1),
                "max": round(max(times), 1)}
    dest = ROOT / "docs" / "results"
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "benchmark.json").write_text(json.dumps(out, indent=2))
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
