"""New endpoints used by the web frontend, and serving the built app."""
import pytest

from conftest import H

V = "/api/v1"


def test_trend_by_department(client):
    r = client.get(f"{V}/analytics/trend-by?by=department", headers=H("viewer")).json()
    assert len(r["groups"]) == 9 and 0 < r["overall_rate"] < 1
    pts = r["groups"][0]["points"]
    assert [p["batch_year"] for p in pts] == sorted(p["batch_year"] for p in pts)
    assert all(p["ci95_low"] <= p["rate"] <= p["ci95_high"] for p in pts if not p["suppressed"])
    assert all(2027 not in [p["batch_year"] for p in g["points"]] for g in r["groups"])  # in-progress batch excluded


def test_trend_by_requires_auth_and_valid_dimension(client):
    assert client.get(f"{V}/analytics/trend-by").status_code == 401
    assert client.get(f"{V}/analytics/trend-by?by=api_key_hash", headers=H("viewer")).status_code == 422


def test_demo_accounts_disabled_by_default(client, monkeypatch):
    monkeypatch.delenv("PA_DEMO_LOGIN", raising=False)
    assert client.get(f"{V}/demo/accounts").status_code == 404


def test_demo_accounts_when_enabled(client, monkeypatch):
    monkeypatch.setenv("PA_DEMO_LOGIN", "1")
    monkeypatch.setenv("PA_VIEWER_KEY", "k-viewer")
    items = client.get(f"{V}/demo/accounts").json()["items"]
    assert {"role": "viewer", "label": "Department coordinator", "key": "k-viewer"} in items


def test_spa_served_without_shadowing_api(client):
    from app.api import FRONTEND_DIST
    if not FRONTEND_DIST.exists():
        pytest.skip("frontend not built")
    r = client.get("/cohorts")
    assert r.status_code == 200 and "<div id=\"root\">" in r.text
    assert client.get(f"{V}/does-not-exist").json()["error"]["code"] == "NOT_FOUND"
    assert client.get("/health").json()["status"] == "ok"
    assert client.get("/../app/config.py").status_code in (200, 404)
    assert "MAX_UPLOAD_BYTES" not in client.get("/..%2Fapp%2Fconfig.py").text


def test_public_demo_never_hands_out_the_admin_key(client, monkeypatch):
    monkeypatch.setenv("PA_DEMO_LOGIN", "public")
    for var in ("PA_ADMIN_KEY", "PA_ANALYST_KEY", "PA_VIEWER_KEY", "PA_STUDENT_KEY"):
        monkeypatch.setenv(var, f"k-{var}")
    roles = {i["role"] for i in client.get(f"{V}/demo/accounts").json()["items"]}
    assert roles == {"analyst", "viewer", "student"}


def test_behind_proxy_a_forged_local_address_is_ignored(client, monkeypatch):
    from app import config
    monkeypatch.setattr(config, "TRUST_PROXY", True)
    monkeypatch.setenv("PA_DEMO_LOGIN", "1")  # local-only mode
    # the visitor forges 127.0.0.1; the proxy appends the real address last
    r = client.get(f"{V}/demo/accounts", headers={"X-Forwarded-For": "127.0.0.1, 203.0.113.9"})
    assert r.status_code == 404


def test_behind_proxy_failed_sign_ins_are_counted_per_visitor(client, monkeypatch):
    from app import config
    from app.api import app
    from app.ratelimit import RateLimiter
    monkeypatch.setattr(config, "TRUST_PROXY", True)
    app.state.limiter = RateLimiter(600, 3)
    bad = {"X-API-Key": "wrong"}
    for _ in range(3):
        client.get(f"{V}/me", headers={**bad, "X-Forwarded-For": "198.51.100.1"})
    assert client.get(f"{V}/me", headers={**bad, "X-Forwarded-For": "198.51.100.1"}).status_code == 429
    # another visitor behind the same proxy is not locked out
    assert client.get(f"{V}/me", headers={**H("viewer"), "X-Forwarded-For": "198.51.100.2"}).status_code == 200


def test_start_refuses_without_keys(monkeypatch):
    import subprocess
    import sys
    from pathlib import Path
    env = {k: v for k, v in __import__("os").environ.items() if not k.startswith("PA_")}
    env["PA_DB_PATH"] = str(Path(__file__).resolve().parents[1] / ".pytest_tmp" / "nokeys.db")
    root = Path(__file__).resolve().parents[1]
    # run from a copy-free temp cwd so the project's .env (which has keys) is not picked up by config
    r = subprocess.run([sys.executable, "-c",
                        "import os,runpy,sys; os.environ.pop('PA_ADMIN_KEY',None); sys.argv=['start']; "
                        f"sys.path.insert(0,{str(root)!r}); import scripts.start as s; s.main()"],
                       env=env, capture_output=True, text=True, timeout=60)
    assert r.returncode != 0 and "PA_ADMIN_KEY" in r.stderr
