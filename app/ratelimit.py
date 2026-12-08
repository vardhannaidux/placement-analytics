"""In-memory sliding-window rate limiting for a single API process.

Two independent limits:
* requests per identity (the API key's hash, or the client IP when no key is sent) per minute;
* failed sign-ins (401 responses) per client IP per window, which stops key guessing.

State lives in process memory, so with several workers each one counts separately. That is enough
for the single-process MVP; a shared store (e.g. Redis) is needed behind a load balancer.
"""
from __future__ import annotations

import hashlib
import threading
import time
from collections import defaultdict, deque


class SlidingWindow:
    def __init__(self, limit: int, window_s: float):
        self.limit, self.window_s = limit, window_s
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def _trim(self, q: deque[float], now: float) -> None:
        while q and q[0] <= now - self.window_s:
            q.popleft()

    def retry_after(self, key: str, now: float | None = None) -> int:
        """Seconds until `key` may act again; 0 when it is under the limit."""
        if self.limit <= 0:
            return 0
        now = time.monotonic() if now is None else now
        with self._lock:
            q = self._hits.get(key)
            if not q:
                return 0
            self._trim(q, now)
            if len(q) < self.limit:
                return 0
            return max(1, int(q[0] + self.window_s - now + 0.999))

    def hit(self, key: str, now: float | None = None) -> None:
        if self.limit <= 0:
            return
        now = time.monotonic() if now is None else now
        with self._lock:
            q = self._hits[key]
            self._trim(q, now)
            q.append(now)
            if len(self._hits) > 10_000:  # drop idle identities so memory stays bounded
                for k in [k for k, v in self._hits.items() if not v]:
                    del self._hits[k]


class RateLimiter:
    def __init__(self, per_minute: int, auth_fail_limit: int, auth_fail_window_s: float = 300):
        self.requests = SlidingWindow(per_minute, 60)
        self.auth_failures = SlidingWindow(auth_fail_limit, auth_fail_window_s)

    @staticmethod
    def identity(api_key: str | None, client_ip: str) -> str:
        if api_key:
            return "k:" + hashlib.sha256(api_key.encode()).hexdigest()[:16]
        return "ip:" + client_ip
