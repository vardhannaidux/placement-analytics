# Deployment, security & operations

## Run locally (demo)
```
pip install -r requirements.txt          # + requirements-dashboard.txt for the optional Streamlit view
npm --prefix frontend ci && npm --prefix frontend run build
python scripts/generate_data.py          # optional: data/ already contains the sample
python scripts/seed.py --reset           # creates DB, demo users, random keys in .env (+ PA_DEMO_LOGIN=1)
python -m uvicorn app.api:app --host 127.0.0.1 --port 8800
```
Open http://127.0.0.1:8800 (web app) and http://127.0.0.1:8800/docs (API).

## Run with Docker (staging / demo environment)
```
python scripts/seed.py          # once, to create .env with demo keys
docker compose up --build -d
docker compose ps               # api should be "healthy"
```
Ports are bound to `127.0.0.1` only. The DB lives in the `dbdata` named volume. The image builds the
frontend in a Node stage and copies only `dist/` into the Python image.

## Deploy on Railway (hosted)
Step-by-step in the README (*Deploy on Railway*). In short: Railway builds the `Dockerfile` (`railway.json`),
runs `scripts/start.py` (checks the four keys, migrates and seeds the database, serves on `$PORT`), checks
`/health`, and keeps the SQLite file on a volume at `/app/var`. Set `PA_TRUST_PROXY=1` there so rate limits
and sign-in lockouts count each visitor separately (the app reads only the last `X-Forwarded-For` entry,
the one Railway's proxy adds). One replica only. Backups: `railway ssh` into the service and run
`python scripts/backup.py backup`, or download the volume from the Railway dashboard.

## Secrets
- API keys are random (`secrets.token_urlsafe`), shown once, stored only as SHA-256 hashes.
- `.env` is git-ignored and excluded from the Docker image (`.dockerignore`); compose injects it at runtime.
- For any shared deployment set `PA_DEMO_LOGIN=0` (or remove it): the demo sign-in endpoint then returns 404.
  Even when enabled it answers only requests from the same machine.
- The web app keeps the key in `sessionStorage` (cleared when the tab closes), never in cookies or localStorage.
- Rotate a key: create a new user/key (`POST /api/v1/users`) and deactivate the old one.

## Security controls implemented
| Control | Where |
|---|---|
| Least privilege, role-based permissions | `app/auth.py::ROLE_PERMISSIONS`, `require()` dependency on every route |
| Input validation | Pydantic models (types, ranges, regex), CSV row rules, `Literal` enums for filters |
| SQL injection | parameterised queries only; dynamic column names come from fixed allow-lists |
| Upload limits | 5 MB cap, `.csv` only, parsed as text (`dtype=str`), never evaluated |
| Small-cell suppression | groups < `min_cell_size` hidden in aggregates |
| Audit trail | uploads, student/offer changes, insight runs, support-list views, config/user changes |
| Error hygiene | uniform error envelope, no stack traces to clients, request IDs for tracing |
| Rate limiting | `app/ratelimit.py`: per key (or IP) `PA_RATE_LIMIT_PER_MIN` requests/min (default 600); `PA_AUTH_FAIL_LIMIT` failed sign-ins per IP per 5 min (default 20) locks that address out; both return 429 `RATE_LIMITED` with `Retry-After` |
| Security headers | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` on every response |
| Dependency scanning | `pip-audit -r requirements-dashboard.txt` and `npm audit`: 0 known vulnerabilities on 2026-12-08 (`docs/results/pip_audit.json`, `npm_audit.json`); Pillow pinned to 13.0.0 to clear 42 advisories in 12.x |
| Container | non-root user, slim base image, no secrets baked in |

The rate limiter keeps its counters in process memory: with several workers or replicas each counts on its
own, so a shared store (e.g. Redis) or the reverse proxy's limiter is needed for a multi-instance deployment.

**Not implemented (required before real student data):** TLS termination (put Caddy/Nginx in front, or a
managed platform with HTTPS), SSO, encryption at rest, a Content-Security-Policy header, running the
dependency scans in CI on every change, DPDP Act 2023 / institutional consent process.

## Backups
```
python scripts/backup.py backup                 # consistent online snapshot + integrity check -> backups/
python scripts/backup.py restore backups/placement-YYYYmmdd-HHMMSS.db   # stop the API first
```
Backup → delete → restore round-trip is covered by `tests/test_ops.py::test_backup_and_restore_roundtrip`.
Suggested schedule: daily, keep 14 days, copy off-machine.

## Monitoring
- `GET /health` (used by the Docker healthcheck) reports DB status and schema version.
- Each request is logged with method, path, status, duration and request ID (`PA_LOG_LEVEL`).
- `X-Response-Time-ms` header on every response; `scripts/benchmark.py` for repeatable latency checks.

## Rollback
1. `git checkout <previous tag>` (releases are tagged, e.g. `v1.0.0`).
2. `python scripts/backup.py restore <backup taken before the upgrade>` if a migration ran.
3. `docker compose up --build -d` (or restart uvicorn/streamlit).
Migrations only add; the schema version is in `PRAGMA user_version`.

## Retention & deletion
- Audit events older than `audit_retention_days` are removed by `db.purge_old_audit` (schedule it daily).
- Delete a student: `DELETE FROM students WHERE student_ref=?` cascades to their offers.
- Full reset of the demo: `python scripts/seed.py --reset`.
