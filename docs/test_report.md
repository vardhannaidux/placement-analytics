# Test report: actual results

**Date:** 2026-12-08 · **Build:** v1.0.0 (MVP) · **Machine:** Windows 11, Intel 64-bit, Python 3.14.0
**Data:** simulated sample modelled on SRM KTR B.Tech programmes, seed 42 (6,706 rows, 6,196 students, batches 2022–2027; not official SRM statistics). Raw evidence: `results/pytest_output.txt`,
`results/junit.xml`, `results/benchmark.json`, `results/e2e.json`, `results/a11y-light.json`, `results/a11y-dark.json`,
`results/pip_audit.json`, `results/npm_audit.json`.

## 1. Summary
| Suite | File | Tests | Passed | Failed |
|---|---|---:|---:|---:|
| Unit (validation, statistics, forecast, reproducibility, model) | `tests/test_unit.py` | 21 | 21 | 0 |
| API integration, negative/security, end-to-end | `tests/test_api.py` | 38 | 38 | 0 |
| Operations (backup/restore, migrations, constraints, retention) | `tests/test_ops.py` | 4 | 4 | 0 |
| Web endpoints & frontend serving (trend-by, demo sign-in guard, SPA routing, proxy address, public demo, start checks) | `tests/test_web.py` | 9 | 9 | 0 |
| Rate limiting, sign-in lockout, security headers | `tests/test_security.py` | 5 | 5 | 0 |
| Student login (own record only, 11 staff endpoints blocked, key issuing, database link) | `tests/test_student_login.py` | 25 | 25 | 0 |
| **Python total** | | **102** | **102** | **0** |
| Browser journeys (Playwright, Microsoft Edge 1440 px and 390 px) | `frontend/e2e/journeys.spec.ts` | 11 | 11 | 0 |
| Accessibility scan (axe-core, WCAG 2.1 A/AA, 13 screens × 2 themes) | `frontend/e2e/a11y.spec.ts` | 2 | 2 | 0 |
| **Browser total** | | **13** | **13** | **0** |

Commands: `python -m pytest -v` → `102 passed`; `npm --prefix frontend run e2e` → `13 passed` (runs against a
throw-away database started by `scripts/e2e_server.py`). The Python suite was also run in a clean virtual
environment installed from `requirements-dashboard.txt` (73 passed), and the Streamlit app was loaded with
Streamlit's `AppTest` (0 exceptions). Frontend: `tsc -b` 0 errors; `oxlint` 0 errors, 7 warnings
(React fast-refresh and effect-style hints, no functional impact); `vite build` succeeds (initial JS 99 KB gzip,
pages lazy-loaded).

## 2. Coverage by test type
| Type | What is checked (examples) |
|---|---|
| Unit | 10 invalid-value rules each produce the right error; Wilson interval matches a textbook value (81/263 → 0.2553–0.3662); forecast picks linear trend on a linear series and computes naive MAE exactly; small groups suppressed; generator byte-identical for the same seed |
| Integration | every analytics endpoint returns 200 for the viewer role; pagination pages are disjoint; filters return only matching rows; config change alters behaviour |
| End-to-end | officer uploads 10 new students → runs insights → reviewer reads report → feedback → admin sees `upload.completed` and `insights.run` in the audit trail |
| Negative | bad CSV header (400 `INVALID_CSV`), wrong extension (415), oversize (413), unknown department (422), out-of-range config (422), duplicate student/offer (409), unknown route (404 envelope), empty database (forecast unavailable, stat tests 422, insights warning) |
| Security | 401 without/with wrong key; viewer blocked from 7 restricted endpoints (403); analyst blocked from 4 admin endpoints; deactivated key stops working; SQL-injection strings in query/path rejected or not found; forged `X-Request-ID` replaced; spreadsheet-formula text stored as plain text |
| Operations | backup → delete all students → restore brings back the same count; migrations idempotent; DB CHECK/FK constraints reject bad inserts; audit retention purge deletes only old rows |
| UI (automated, browser) | Wrong key refused with a readable message; department-coordinator menu hides student pages and `/support` shows no rows; all 11 pages render with 0 console/page errors for admin; officer uploads `sample_upload_messy.csv` and sees all 6 reasons; report generated and added to the archive; Ctrl K palette navigation; deep link survives reload; audit trail shows `upload.completed` and `insights.run`; theme choice persists; no horizontal overflow at 390 px |
| Accessibility (automated) | axe-core WCAG 2.1 A/AA rules on the sign-in page and all 11 pages, light and dark: **0 violations** (after fixes D12–D14) |
| UI (manual, browser) | Web app (redesigned UI): sign-in, Overview and Cohorts checked in dark and light at 1440 px and at 390 px (no sideways overflow); earlier version: all 10 pages as placement officer and admin; 0 runtime errors. Upload flow exercised in the UI with a 5-row file (2 new, 1 offer, 1 duplicate, 2 rejected with reasons); student drawer, report archive, audit trail and settings checked. Streamlit view: all 11 pages opened; 2 `TypeError`s found and fixed |
| Dependencies | `pip-audit -r requirements-dashboard.txt`: 0 known vulnerabilities; `npm audit`: 0 |
| Deployment | (Before the web frontend was added) `docker compose build` succeeded; `docker compose up`: API healthcheck `healthy`, `/health` ok with the earlier 1,976-student sample, viewer summary identical to local run, dashboard HTTP 200 |

## 3. Data-quality results (measure: data completeness / validation)
| Upload | Rows | New students | Updated | New offers | Duplicates | Rejected |
|---|---:|---:|---:|---:|---:|---:|
| `sample_placements.csv` into empty DB | 6,706 | 6,196 | 0 | 4,546 | 0 | 0 |
| `sample_upload_messy.csv` (6 seeded defects, 3 in-file dupes, 5 new students) | 38 | 5 | 0 | 0 | 27 | 6 |
| Same sample uploaded again | 6,706 | 0 | 0 | 0 | 6,706 | 0 |

All 6 seeded defects were rejected, each with a specific reason:
`cgpa: 11.4 outside [0, 10]` · `department: 'ARCH' not in [...]` · `student_ref: required` ·
`aptitude_score: 'abc' is not a valid int` · `batch_year: 1999 outside [2000, 2100]` ·
`company: required when package/tier/offer_date given`.
(The 27 duplicates are the 24 valid rows already in the DB plus 3 repeated rows inside the file.)

## 4. Statistical validity & forecast error (simulated data)
| Measure | Result | Baseline |
|---|---|---|
| Placement model: 5-fold CV ROC AUC | **0.808** | 0.583 (department historical rate) |
| Placement model: CV Brier score (lower better) | **0.146** | 0.191 |
| Recovered effects vs simulator truth | CGPA, internships, aptitude, backlogs are the top 4 factors with correct signs; the four weakest departments (Civil, Mechanical, Biotechnology, EEE) get negative coefficients; certifications (no true effect) odds ratio 0.98 | — |
| Forecast backtest MAE (3 rolling origins, 2024–2026) | naive last year **0.045** · historical mean 0.048 · linear trend 0.082 | naive last year |
| Forecast for batch 2027 | 72.4% (approx. 95% interval 61.9%–83.0%) | — |
| Support list (batch 2027, threshold 0.5) | 777 unplaced students scored, 159 flagged for follow-up | — |

Caveat: AUC and effects are measured on simulated data whose generating model we chose, so they show the
pipeline works, not that it will reach these values on a real college's data. Only 3 backtest origins exist,
so forecast error estimates are rough.

## 5. Performance (measure: query latency)
`python scripts/benchmark.py --runs 30`, in-process (excludes network), 6,196 students.

| Endpoint | p50 ms | p95 ms | max ms |
|---|---:|---:|---:|
| GET /health | 3.7 | 5.8 | 6.4 |
| GET /analytics/summary | 89.2 | 118.3 | 164.7 |
| GET /analytics/breakdown?by=department | 87.7 | 114.9 | 129.8 |
| GET /analytics/stat-tests | 62.5 | 88.5 | 94.3 |
| GET /analytics/forecast | 44.8 | 60.5 | 79.6 |
| GET /analytics/model | 103.0 | 129.1 | 134.4 |
| GET /analytics/at-risk?limit=50 | 129.2 | 190.3 | 229.0 |
| GET /students?limit=50 | 9.3 | 12.8 | 13.0 |
| POST /insights/run | 207.2 | 298.6 | 303.0 |

Ingestion: 6,706 rows in 0.165 s (≈ 40,700 rows/s). All endpoints meet the < 1 s p95 target (S3); the
slowest is the insight run at 299 ms p95. Latency roughly doubled from the earlier 1,976-student sample, in
line with the 3× larger dataset. The rate limiter is switched off in the benchmark so it measures the
endpoints. Single-machine measurement. Not tested: concurrent load, datasets larger than ~6k students.

## 6. Reproducibility
Same seed ⇒ identical CSV hash (automated). `seed.py --reset` + same CSV ⇒ same KPIs (placement rate 0.732,
CI 0.720–0.744, completed batches 2022–2026) on every reload. (The Docker container check used the earlier sample.)

## 7. Defects found and fixed during testing
| # | Defect | Found by | Fix |
|---|---|---|---|
| D1 | Breakdowns and Students pages crashed (`TypeError`): selectbox `format_func` returned an int | Browser walkthrough | Labels converted to `str` |
| D2 | p-values below 0.001 printed as `p=0` in insight text | Manual review of insight output | `fmt_p` prints `p<0.001` |
| D3 | Rank-biserial effect size had inverted sign | Manual review | Formula corrected to `2U/(n1·n2) − 1` |
| D4 | Dashboard could not reach API on `localhost:8000`: another local service (Docker/WSL) holds that port on IPv6 | Browser walkthrough | API moved to `127.0.0.1:8800` |
| D5 | Audit-retention purge compared timestamps as strings in two formats | Code review | Compare via SQLite `datetime()` |
| D6 | Test run failed once with Windows "paging file too small" while Docker was building | Test run | Re-run after the build finished: 63/63 passed (environment issue, not a code defect) |
| D7 | Tests failed with "database or disk is full": the C: drive had 20 MB free, and pytest's temp dir lives there | Test run | `pytest.ini` puts temp files in `.pytest_tmp/` inside the project; 68/68 pass |
| D8 | Web app at 750 px stacked the whole sidebar above the content | Browser check | Sidebar becomes a compact header with a scrolling nav row under 820 px |
| D9 | Trend chart end label collided with the average label | Browser check | Average label moved to the left end of its rule |
| D10 | Support-list rows grew very tall on narrow screens | Browser check | Table keeps a minimum width and scrolls sideways |
| D11 | Ctrl K palette: typing a page name (e.g. "outlook") and pressing Enter opened "student OUTLOOK" instead of the page | Automated browser test | Student shortcut goes first only when the text contains a digit (register numbers look like RA2111003010001) |
| D12 | Small faint text (nav numbers, labels, captions) had contrast 3.3:1 (light) and 4.1:1 (dark), below 4.5:1 | axe scan | `--ink-3` darkened to #6b675e (light) / lightened to #948e82 (dark): ≥ 4.5:1 on every surface |
| D13 | Small vermilion text (kickers, active nav number) had contrast 3.8:1 | axe scan | New `--accent-ink` #b83f0c for text; the chart accent colour is unchanged |
| D14 | Scrollable tables could not be reached by keyboard; progress meter used `aria-label` without a role | axe scan | Table wrappers focusable (`tabIndex=0`); meter given `role="img"` |
| D15 | Cohorts page was 13 px wider than a 390 px phone screen (segmented control) | Automated browser test | Control wraps and tightens padding under 520 px |
| D16 | Pillow 12.3.0 (pulled in by Streamlit) had 42 published advisories; numpy 2.4.0 was yanked upstream | pip-audit / pip | Streamlit moved to `requirements-dashboard.txt` with Streamlit 1.68.0 + Pillow 13.0.0; numpy pinned to 2.4.6 |
| D17 | KPI values were announced with `aria-label` on a plain `<span>` (count-up animation) | axe scan | Final value in visually hidden text; the animated digits are `aria-hidden` |
| D18 | Overview KPI cards overlapped the last line of the banner text | Browser check | Banner gets extra bottom padding when KPI cards follow it |
| D19 | Migration 002 (new offer categories) failed its foreign-key check when rebuilding `companies` | pytest | Rebuild runs with `foreign_keys=OFF`; `migrate()` runs `PRAGMA foreign_key_check` afterwards |
| D20 | 9 browser tests timed out waiting for animations: the scroll-linked progress bar never "finishes" | Automated browser test | Test helper ignores animations tied to a scroll timeline; the axe scan runs with reduced motion |
| D21 | Company strip on Overview could scroll but not be reached by keyboard (reduced-motion mode) | axe scan | Strip is a focusable, labelled region |
| D22 | "Sign in" matched three buttons on the new landing page; "Cohorts" matched the nav link and a gallery card | Automated browser test | Buttons renamed "Get started" / "Open the dashboard"; test scoped to the main navigation |
| D23 | On phones the floating hero photo covered the headline | Browser check | Floating photos hidden under 640 px; on desktop they were moved clear of the text |
| D24 | Accessibility scan went over its 45 s limit once the About page was added (12 screens) | Automated browser test | Time limit for the scan raised to 150 s (180 s with the student page); 0 violations |
| D25 | The "record an offer" form on Students still offered the old tiers (Tier-1, Tier-2), which the API rejects | Code review while adding student login | Form now offers Super Dream / Dream / Mass |

## 8. Not yet tested / measured
- The landing page and redesigned UI were checked by eye at 1440 px and 375 px; the axe scan and browser
  journeys cover all pages automatically. Scroll animations themselves (GSAP, Lenis) are not tested
  automatically; the tests run with reduced motion where needed.
- Docker image **with the new multi-stage frontend build** has not been rebuilt (C: drive too full); the
  pre-frontend image was verified. The production start (`scripts/start.py`, as used on Railway) was run
  locally: fresh database seeded, `/health` ok, restart kept the data and picked up a changed key.
  The Railway deployment itself has not been done yet.
- Accessibility with real screen-reader users, and an audit of the optional Streamlit view (only the web app
  was scanned; automated scans catch roughly a third to a half of WCAG issues).
- Browser tests in Firefox/Safari (only Microsoft Edge/Chromium was used).
- Rate limiting under concurrent load or with several worker processes.
- Usability (SUS) and time-to-report vs spreadsheet baseline: protocol in `evaluation_plan.md`.
- TLS, and running the dependency scans automatically in CI.
- Behaviour on real institutional data.
