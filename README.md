# Placement Analytics Dashboard & Insights Engine

An MVP for a university Career Development Centre (CDC), set up for the B.Tech programmes of SRM Institute of
Science and Technology, Kattankulathur (KTR) campus. It covers CSV upload with validation and duplicate handling,
analytics with confidence intervals and significance tests, a placement-likelihood model checked against a
baseline, a backtested forecast, and an insight engine that writes ranked recommendations with their evidence.
It has role-based access and a full audit trail. The web app (React + TypeScript, hand-built SVG charts,
photo banners and restrained motion, designed in Figma) sits on a versioned FastAPI API; a lighter Streamlit view is kept for analysts.

> The bundled data is **simulated** (`scripts/generate_data.py`), modelled on SRM KTR: 9 B.Tech departments,
> register-number format (`RA2111003010001`), CDC offer categories (Super Dream / Dream / Mass), batches
> 2022–2027 and recruiters that typically visit. No real student records are used, and the figures are **not**
> official SRM placement statistics. Campus photos in the UI are AI-generated illustrations, not SRM photographs.
>
> UI design (Figma): https://www.figma.com/design/liCw6QJ5MWfw1wEfnRhTFe

## Live Demo
- **Web app:** https://placement-analytics-production.up.railway.app/
- Sign in with any of the simulated demo roles below (admin access is intentionally omitted from public docs):

| Role | Access key |
|---|---|
| Placement officer (`analyst`) | `pa_1RNffJWAP1xhsuolcqBET7K3hNAQnhR5` |
| Department coordinator (`viewer`) | `pa_LQziqoXiZelXCftG08s4Q5DwDdyIVsDA` |
| Student (`student`) | `pa_3-3G2CUXvu_oxPuz1STSRYLNoe9fOX_a` |

## Quick start (Python 3.11+, Node 20+)
```
pip install -r requirements.txt
npm --prefix frontend ci
npm --prefix frontend run build
python scripts/seed.py --reset
python -m uvicorn app.api:app --host 127.0.0.1 --port 8800
```
- Web app: **http://127.0.0.1:8800**. Pick *Placement officer*, *Department coordinator* or *CDC administrator* on the sign-in
  page (one-click demo sign-in works only from this machine and only while `PA_DEMO_LOGIN=1` is in `.env`).
- API docs (Swagger): http://127.0.0.1:8800/docs. Demo keys are in `.env` (created by the seed script).
- Frontend development with hot reload: `npm --prefix frontend run dev` → http://localhost:5180 (proxies `/api` to port 8800).
- Optional Streamlit analyst view: `pip install -r requirements-dashboard.txt`, then
  `python -m streamlit run dashboard/streamlit_app.py --server.port 8510`.

Docker: `python scripts/seed.py` once (to create `.env`), then `docker compose up --build` → http://127.0.0.1:8800.

## Tests & measurements
```
python -m pytest -q                 # 102 tests
npm --prefix frontend run e2e       # 13 browser tests incl. WCAG 2.1 AA scan (uses installed Edge)
npm --prefix frontend run lint      # oxlint
npx --prefix frontend tsc -b        # type-check
python scripts/benchmark.py         # latency + ingestion -> docs/results/benchmark.json
python scripts/export_openapi.py    # API contract -> docs/openapi.json
python scripts/backup.py backup     # DB snapshot -> backups/
```

## Deploy on Railway
The repository is ready for [Railway](https://railway.com): `railway.json` tells it to build the `Dockerfile`
and check `/health`, and `scripts/start.py` reads Railway's `PORT`.

1. Push the code to GitHub (see *Push to GitHub* below).
2. On railway.com: **New Project → Deploy from GitHub repo** → choose this repository.
3. In the service, open **Variables** and add the variables in the table below.
4. Right-click the service (or **Settings → Volumes**) → **Attach volume**, mount path **`/app/var`**.
   This keeps the database between deploys.
5. **Settings → Networking → Generate Domain**. Open the address; the first start loads the sample data (about a minute).

| Variable | Value |
|---|---|
| `PA_ADMIN_KEY` | a long random secret (min 16 characters) |
| `PA_ANALYST_KEY` | another long random secret |
| `PA_VIEWER_KEY` | another long random secret |
| `PA_STUDENT_KEY` | another long random secret |
| `PA_TRUST_PROXY` | `1` (Railway's proxy is always in front) |
| `RAILWAY_RUN_UID` | `0` (Railway volumes are owned by root; without it the app cannot write the database) |
| `PA_DEMO_LOGIN` | optional: `public` shows one-click sign-in for officer, coordinator and student (never admin). Leave unset for a private deployment. |

Make secrets with: `python -c "import secrets; print('pa_' + secrets.token_urlsafe(24))"`.
The app refuses to start if a key is missing. Changing a key in Railway and redeploying replaces the old
one. Keep exactly **one replica**: the database is a single SQLite file on the volume.

## Push to GitHub
Create an empty repository on github.com first (no README, no .gitignore), then from the project folder:
```
git init
git add .
git status
git commit -m "Placement Analytics: initial version"
git branch -M main
git remote add origin https://github.com/<your-user>/<repo-name>.git
git push -u origin main
```
`git status` should **not** list `.env`, `data/placement.db`, `node_modules` or `.cache`: they are in
`.gitignore`. Later changes: `git add .`, `git commit -m "what changed"`, `git push` (Railway redeploys).

## Repository layout
```
app/            FastAPI service: api.py (routes), analytics.py (stats, model, forecast, insights),
                ingest.py (CSV validation/dedupe), auth.py (keys, roles), db.py (schema, migrations, audit)
frontend/       Web app (Vite + React + TypeScript): src/pages/*, src/components/charts.tsx (SVG charts),
                src/lib/api.ts (typed client), src/styles.css (design tokens, light/dark),
                src/components/fx.tsx (GSAP scroll/text/image effects), SmoothScroll.tsx (Lenis), Logo.tsx
dashboard/      Optional Streamlit analyst view
scripts/        generate_data.py, seed.py, benchmark.py, backup.py, export_openapi.py
data/           sample_placements.csv, sample_upload_messy.csv (simulated, SRM KTR-style)
tests/          unit, API/security/end-to-end, operations, rate limiting
frontend/e2e/   Playwright browser journeys + axe accessibility scan (scripts/e2e_server.py starts a throw-away server)
docs/           PRD, literature review, data dictionary, architecture (diagrams, ER, API), test report,
                operations (deploy/security/backup/rollback), user guide, evaluation plan, report,
                presentation outline, contribution log, results/
```

## Key results (measured on the simulated data, 6,196 students; see `docs/test_report.md`)
| Measure | Result |
|---|---|
| Automated tests | 102/102 Python + 13/13 browser passed |
| Accessibility (axe, WCAG 2.1 AA) | 0 violations on 13 screens, light and dark |
| Known dependency vulnerabilities | 0 (`pip-audit`, `npm audit`) |
| Seeded data defects caught | 6/6, each with a reason; re-upload adds 0 duplicates |
| Model CV AUC | 0.808 vs 0.583 baseline |
| Forecast backtest MAE | naive 0.045 (selected) vs mean 0.048, trend 0.082 |
| Batch 2027 forecast | 72.4% placed (approx. 61.9–83.0%) |
| API p95 latency | ≤ 299 ms (all endpoints) |

Not yet measured: time saved compared with spreadsheets, and usability (SUS). See `docs/evaluation_plan.md`.

## Roles
| Role | Access |
|---|---|
| viewer: *Department coordinator* (HOD, IQAC/NAAC reviewer) | aggregate analytics, forecasts, insight reports, feedback |
| analyst: *Placement officer* | + student records, uploads, run insights, student support list |
| admin: *CDC administrator* | + users/keys (including student keys), audit trail, configuration |
| student: *Student* | only their own record: offers, profile, how students like them did, tips; feedback. Never other students or staff pages |

## Responsible use
Outputs are correlational decision **support**. The student support list must never be used for
eligibility, ranking or any automated decision. Before using real data, add TLS, SSO, encryption at rest and consent
processes (see `docs/operations.md`).
