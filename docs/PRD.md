# One-page PRD — Placement Analytics Dashboard & Insights Engine

**Project 058 · Domain D03 Data Science / Decision analytics · Version 1.0 (MVP) · 2026-12-08**

## Problem
Training & Placement (T&P) cells typically track students, drives and offers in spreadsheets. Producing a
department-wise or batch-wise report means manual copy-paste, formulas and cross-checking. Common pain
points (to be confirmed in stakeholder interviews; **not yet measured**):

- Reports take hours to assemble and differ depending on who built them (no single metric definition).
- Duplicate or inconsistent rows (same student entered twice, typos in departments, CGPA > 10).
- No uncertainty shown: a department with 12 students and one with 300 are compared as equals.
- Students who need support are identified late, after most recruiters have visited.
- No record of who changed what.

## Users and roles
| Role | Who | Needs |
|---|---|---|
| Placement officer (`analyst`) | CDC placement officer | Upload data, check quality, see breakdowns, run insight reports, find students needing support |
| Department coordinator (`viewer`) | Department placement coordinator, HOD, IQAC/NAAC reviewer | Read-only aggregate dashboards, trends, forecasts, insight reports |
| CDC administrator (`admin`) | CDC head / IT | Users and keys, configuration, audit trail |
| Student (`student`) | Final-year and pre-final-year students | See their own placement status, offers and record, and simple tips; nothing about other students |
| Downstream | Recruiters | Benefit indirectly; **no automated decisions about students** |

## End-to-end journey (MVP scope)
1. Officer uploads a season CSV → system validates each row, rejects bad rows with reasons, skips duplicates, updates changed records, logs the job.
2. Officer and reviewers view KPIs, breakdowns with 95% CIs, statistical tests, the model and the forecast.
3. Officer runs the **insight engine** → ranked findings with evidence and recommendations, stored as an auditable report.
4. Officer reviews the **student support list** (current batch, unplaced, low estimated probability) for counselling, with the right to override.
5. Users leave feedback; admin reviews audit trail and configuration.

## Success criteria (measurable)
| # | Criterion | Target | How measured | Status |
|---|---|---|---|---|
| S1 | Data quality: invalid rows are caught and explained, duplicates not double-counted | 100% of seeded defects in `sample_upload_messy.csv` rejected with a reason; re-upload of same file adds 0 records | Automated tests `test_upload_messy_file`, `test_upload_duplicate_handling` | **Met** (see test report) |
| S2 | Analytical validity: model beats a simple baseline; forecast compared against naive baseline | CV AUC > department-rate baseline AUC; forecast method selected by backtest MAE | `/analytics/model`, `/analytics/forecast` | **Met on simulated data**: AUC 0.808 vs 0.583; backtest compared 3 methods and kept naive (MAE 0.045 vs 0.048 mean, 0.082 trend) |
| S3 | Responsiveness | p95 API latency < 1 s for every endpoint on a laptop with ~6k students | `scripts/benchmark.py` | **Met**: max p95 299 ms (insight run) |
| S4 | Time to produce a department-wise report vs spreadsheet baseline | ≥ 50% reduction | Timed task with 3–5 T&P staff (protocol in `evaluation_plan.md`) | **Not yet measured** |
| S5 | Usability | SUS ≥ 68 | SUS questionnaire after the timed task | **Not yet measured** |

## Out of scope (MVP)
Student-facing portal, recruiter portal, drive scheduling, email notifications, SSO, multi-institution tenancy,
real student data.

## Constraints
- Only simulated or explicitly consented, de-identified data. The demo data is modelled on SRM KTR but is not SRM data.
- Runs on a single laptop / small VM; no paid services.
- Outputs are decision **support**; humans make all decisions about students.
