# Evaluation plan for measures not yet collected

The automated measures (data quality, statistical validity, forecast error, latency, reproducibility) are
reported in `test_report.md`. The two human-centred measures below **have not been run yet**; this is the
protocol to run them. Record only what is actually measured.

## Baseline vs system: time to produce a report (criterion S4)
- **Participants:** 3–5 T&P staff or student volunteers familiar with spreadsheets.
- **Task:** "Using the season file, produce placement rate and median package per department for the
  2025 batch, and list the two departments furthest below average."
- **Baseline condition:** `data/sample_placements.csv` in Excel/Sheets, any method.
- **System condition:** the dashboard, after a 5-minute introduction.
- **Counterbalance:** half do baseline first.
- **Record:** time to completion (stopwatch), correctness against the reference answer below, errors.
- **Reference answer** (from `/api/v1/analytics/breakdown?by=department&batch_year=2025`): fill in from the API at test time.

| Participant | Order | Baseline time (min) | Baseline correct? | System time (min) | System correct? |
|---|---|---|---|---|---|
| P1 | | | | | |
| P2 | | | | | |
| P3 | | | | | |

## Usability (criterion S5)
After the task, each participant fills in the 10-item System Usability Scale (SUS). Report the mean and
range; ≥ 68 is the commonly used "above average" benchmark.

## Error analysis
For every incorrect answer or confusion, note the page, what the participant expected and what they saw.
Log fixes in the report's "refinements" section.

## Ethics
Volunteers use the simulated data only; no personal data is collected beyond role and timing; participation is
voluntary and anonymous.
