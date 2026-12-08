"""Rate limiting, sign-in lockout and security headers."""
from app.api import app
from app.ratelimit import RateLimiter, SlidingWindow

from conftest import H


def test_sliding_window_expires():
    w = SlidingWindow(limit=2, window_s=60)
    w.hit("a", now=0)
    w.hit("a", now=10)
    assert w.retry_after("a", now=20) == 40  # oldest hit leaves the window at t=60
    assert w.retry_after("b", now=20) == 0   # other identities are independent
    assert w.retry_after("a", now=60) == 0


def test_zero_limit_disables():
    w = SlidingWindow(limit=0, window_s=60)
    for _ in range(100):
        w.hit("a")
    assert w.retry_after("a") == 0


def test_request_limit_returns_429_with_retry_after(client):
    app.state.limiter = RateLimiter(per_minute=5, auth_fail_limit=20)
    codes = [client.get("/api/v1/me", headers=H("viewer")).status_code for _ in range(6)]
    assert codes == [200] * 5 + [429]
    r = client.get("/api/v1/me", headers=H("viewer"))
    body = r.json()["error"]
    assert body["code"] == "RATE_LIMITED" and body["request_id"]
    assert 1 <= int(r.headers["Retry-After"]) <= 60
    # another key has its own budget; /health is never limited
    assert client.get("/api/v1/me", headers=H("admin")).status_code == 200
    assert client.get("/health").status_code == 200


def test_failed_sign_ins_lock_out_the_address(client):
    app.state.limiter = RateLimiter(per_minute=1000, auth_fail_limit=3)
    for i in range(3):
        assert client.get("/api/v1/me", headers={"X-API-Key": f"guess-{i}"}).status_code == 401
    r = client.get("/api/v1/me", headers={"X-API-Key": "guess-x"})
    assert r.status_code == 429 and "failed sign-ins" in r.json()["error"]["message"]
    # the lockout covers the address, so even a valid key from it waits
    assert client.get("/api/v1/me", headers=H("viewer")).status_code == 429


def test_security_headers_on_every_response(client):
    for r in (client.get("/health"), client.get("/api/v1/me"), client.get("/api/v1/nope", headers=H("viewer"))):
        assert r.headers["X-Content-Type-Options"] == "nosniff"
        assert r.headers["X-Frame-Options"] == "DENY"
        assert r.headers["Referrer-Policy"] == "no-referrer"
