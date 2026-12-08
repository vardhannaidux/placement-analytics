# Presentation outline (10–12 slides) & demo video script (6–8 min)

## Slides
1. **Title**: Placement Analytics Dashboard & Insights Engine. Team, guide, date.
2. **Problem**: spreadsheet workflow, pain points (from PRD), who is affected.
3. **Objective & success criteria**: S1–S5 with the status column (met / not yet measured).
4. **Literature & gap**: comparison table from `literature_review.md`.
5. **Architecture**: pipeline diagram (`architecture.md`), why each component.
6. **Data**: simulated SRM KTR-style generator (9 B.Tech departments, register numbers, Super Dream / Dream / Mass), ground-truth model, provenance, privacy choices; clearly not official SRM figures.
7. **Data quality**: validation rules, duplicate policy, messy-upload result (6 rejected with reasons, 5 new, duplicates skipped).
8. **Analytics**: Wilson CIs, tests, logistic model vs baseline (AUC 0.808 vs 0.583), forecast backtest (naive kept, MAE 0.045; batch 2027 ≈ 72.4%).
9. **Insight engine**: example insight cards; safeguards (correlational caveat, human review, audit).
10. **Testing**: 73 Python + 11 browser tests, WCAG 2.1 AA scan (0 violations), dependency scan (0 known
    vulnerabilities), benchmark table (all p95 ≤ 0.30 s on 6,196 students).
    Show the Figma design file next to the running app.
11. **Security & ethics**: role matrix, small-cell suppression, support-list safeguards, what is not yet done.
12. **Limitations & future work**, then Q&A.

## Demo script
| Time | Action | Say |
|---|---|---|
| 0:00 | Show README and folder | "One repo; the API also serves the web app on one port." |
| 0:30 | `python scripts/seed.py --reset`, start uvicorn, open http://127.0.0.1:8800 | "Simulated SRM KTR-style data, random demo keys in .env." |
| 1:00 | Sign in as **Department coordinator** | Point out the restricted menu (no student data). |
| 1:20 | **Overview** | Read the headline sentence; hover the trend and department charts; explain the interval and the colours (above / below / not distinguishable). |
| 2:20 | **Cohorts** → CGPA band, then Internships; scroll to small multiples | "Same scale in every panel; the grey rule is the average." |
| 3:00 | **Evidence** → **Outlook** | "Each claim has its test; the model beats a baseline; the forecast method is chosen by backtest." |
| 3:45 | Sign out → **Placement officer** → **Upload results**, drop `data/sample_upload_messy.csv` | Show the receipt and the reasons for rejected rows. |
| 4:30 | **Insight reports** → Generate | Walk through 2–3 findings and open Evidence. |
| 5:20 | **Support list** → click a ref | Read the notice; open the student drawer; record an offer. |
| 6:00 | Ctrl K → type a register number | Keyboard navigation. Toggle the theme. |
| 6:20 | Sign in as **CDC administrator** → **Audit & settings** | Show the upload, report and support-list views in the audit trail; change the smallest group shown. |
| 7:00 | Swagger `/docs`, `pytest -q`, `npm --prefix frontend run e2e`, `benchmark.json` | Evidence of contract, tests and measured performance. |
| 7:30 | Close with limitations | Simulated data; user study pending. |
