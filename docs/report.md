# Final report: Placement Analytics Dashboard & Insights Engine

**Project 058 · D03 Data Science, Big Data & Analytics · Decision analytics / forecasting / BI**

## Abstract
Training & Placement cells usually report outcomes from spreadsheets, with no validation, no shared metric
definitions, no measure of uncertainty and no audit trail. We built a working MVP that takes placement data
from CSV upload to validated storage, uncertainty-aware analytics, a baseline-checked placement-likelihood
model, a backtested forecast and an insight engine that writes ranked, evidence-linked recommendations.
Access is role-based and every consequential action is audited. On a reproducible simulated dataset
modelled on the nine B.Tech programmes of SRM KTR (6,196 students, batches 2022–2027; not official SRM
figures) the pipeline caught all seeded data defects, the model reached a cross-validated AUC of 0.808
against a 0.583 baseline, the backtest chose the naive last-year forecast (MAE 4.5 points; historical mean
4.8, linear trend 8.2), and every API endpoint responded in under 0.31 s (p95). Benefits for staff (time
saved, usability) have **not** been measured yet; a study protocol is provided.

## 1. Problem & objective
See `PRD.md`. Objective: one complete journey (upload → analyse → generate insights → review support list →
feedback/audit) with auditable inputs and outputs, measured against documented baselines.

## 2. Literature & gap
See `literature_review.md`. Gap: combining data-quality controls, uncertainty, baseline-checked prediction and
human-reviewed recommendations in one open, reproducible tool for a T&P cell.

## 3. Data
Simulated only (`scripts/generate_data.py`, seed 42), modelled on SRM KTR: 9 B.Tech departments,
register-number format, CDC offer categories (Super Dream / Dream / Mass) and typical recruiters. No real
student records are used and the figures are not SRM statistics; provenance, schema, units, missing-value and duplicate
rules in `data_dictionary.md`. A known generating model lets us check that the analytics recover the true
effects.

## 4. Design
Architecture, ER diagram, sequence diagram, API contract and role matrix: `architecture.md`.
Main design decisions:
- **Completed batches only** for rates and model training; the in-progress batch is shown separately, so a
  half-finished season doesn't drag the rate down.
- **Wilson intervals** everywhere a rate is shown; groups under 5 students are suppressed.
- **Baselines everywhere**: the model is compared with department historical rates, the forecast with
  last-year-naive; the best forecast method is chosen by rolling-origin backtest.
- **Insights are rules over tested statistics**: a finding is only emitted when its test passes the configured
  significance level (or the CI excludes the average), and always carries its evidence and a causal caveat.
- **Support list, not a verdict**: student-level probabilities are limited to officers/admins, carry a notice,
  show the weakest factors so counsellors can act, and every view is audited.

## 5. Implementation
| Module (blueprint) | Implementation |
|---|---|
| User & role management | `app/auth.py`, `/api/v1/users`, hashed API keys, 4 roles (including a student role that sees only its own record) |
| Data capture, validation, duplicates | `app/ingest.py`, `/api/v1/uploads`, `/students` |
| Core processing / decision module | `app/analytics.py`, `/analytics/*`, `/insights/run` |
| Results, history, reporting dashboard | `frontend/` web app (landing page with sign-in, 11 pages including an About & terms page that explains every word in plain language, light/dark, keyboard palette, charcoal and marigold theme with its own logo, photo banners, GSAP scroll animations and Lenis smooth scrolling, all switched off for reduced-motion settings; plain-language text and insight wording; design in Figma), `/insights` history; optional Streamlit view in `dashboard/` |
| Administration, audit, configuration, feedback | `/audit`, `/config`, `/feedback`, `audit_events` |

## 6. Results (measured)
Full tables in `test_report.md`.
- 102 automated Python tests, 102 passed (unit 21, API/security/E2E 38, operations 4, web endpoints 9, rate
  limiting & headers 5, student login 25); 13 automated browser tests (Playwright, Microsoft Edge), 13 passed.
- Accessibility: automated axe scan against WCAG 2.1 AA on 13 screens in light and dark themes, 0 violations
  after fixing the 4 rule types it found across both UI versions (text contrast, a scrollable table without keyboard focus, two ARIA misuses).
- Dependencies: `pip-audit` and `npm audit` report 0 known vulnerabilities (after pinning Pillow 13.0.0).
- Messy upload: 6/6 defects rejected with reasons, 27 duplicates skipped, 5 new students added; re-uploading
  the full sample added 0 records.
- Model: CV AUC 0.808 (baseline 0.583), Brier 0.146 (baseline 0.191).
- Forecast: backtest MAE 0.045 (naive last year, selected) vs 0.048 (historical mean) and 0.082 (linear trend);
  forecast for batch 2027 is 72.4% (approx. 61.9–83.0%).
- Latency p95: 6 ms (health) to 299 ms (insight run). Ingestion ≈ 40,700 rows/s (in-process, 6,196 students).
- Docker deployment (before the web frontend was added) built and ran with a healthy API; the current
  multi-stage image has not been rebuilt yet.

Example insights produced (simulated data): Civil (53.9%, CI 47.3–60.4%), Biotechnology (58.0%), Mechanical
(61.9%) and EEE (64.4%) below the 73.2% average, CSE (AI & ML) above it (81.1%); students with backlogs placed
at 61.2% vs 81.2% (difference −20.0 points, p<0.001); at least one internship 77.8% vs 66.7%; largest CGPA
jump is between bands <6 and 6–7 (33.0% → 59.8%); 159 of 777 unplaced batch-2027 students flagged for
counsellor review.

## 7. Comparison to baseline
| Aspect | Spreadsheet baseline | This system | Evidence |
|---|---|---|---|
| Bad rows | silently included | rejected with reason | test report §3 |
| Re-entry of same data | double counted | 0 new records | test report §3 |
| Uncertainty | none | 95% CIs, p-values | API outputs |
| Prediction quality | department rate (AUC 0.583) | model AUC 0.808 | §6 |
| Forecast | last year's rate (MAE 0.045) | backtest kept the naive method (MAE 0.045); the system shows the comparison instead of assuming a fancier model wins | §6 |
| Time to produce report | — | — | **not yet measured** (`evaluation_plan.md`) |

## 8. Security, ethics & limitations
Controls: `operations.md`. Ethics: no real data; the campus photographs in the UI are AI-generated illustrations (Figma AI), not photos of
SRM, and no SRM logo is used; no automated decisions; human override; correlational
caveat on every report; minimal fields (no names, gender, caste or contact details).

**Limitations**
- *Data coverage:* results come from a simulator we designed; real data will be noisier, have more missing
  values and other departments, and effects may differ or be absent.
- *Model assumptions:* logistic regression assumes additive log-odds effects; association is not causation;
  the model can carry historical bias (e.g. department effects reflect recruiter mix, not student ability).
- *Forecast:* only 5 completed batches, so 3 backtest origins; the interval is indicative.
- *Integration:* CSV only; no connection to an ERP, LMS or drive-management system; fixed department list.
- *Scalability:* SQLite and in-memory pandas suit one institution (thousands of students); multi-campus use
  needs PostgreSQL and pre-aggregation. Concurrent load not tested.
- *Security:* rate limiting and security headers are in place, but there is no TLS, SSO or encryption at
  rest yet; these are required before real student data. The rate limiter is per process.
- *Regulatory:* real deployment in India needs a lawful basis and notice under the DPDP Act 2023 and
  institutional approval.
- *Not measured:* usability, time saved, and accessibility with real assistive-technology users (only the
  automated WCAG scan was run).

## 9. Future work
Run the user study; connect to the institution's ERP; add drive-level analytics (eligibility vs selection
funnels); calibration plots and fairness checks across departments; PostgreSQL + SSO for deployment.

## 10. Deliverables index
README · `PRD.md` · `literature_review.md` · `data_dictionary.md` · `architecture.md` · `openapi.json` ·
`test_report.md` + `results/` · `operations.md` · `user_guide.md` · `evaluation_plan.md` ·
`presentation_outline.md` · `contribution_log.md` · Figma UI design (link in README) · source in `app/`, `frontend/` (incl. `e2e/`), `dashboard/`,
`scripts/`, `tests/`.
