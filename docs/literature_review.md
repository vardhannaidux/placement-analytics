# Literature & existing products: research gap

> **Action for the team:** add 3–5 peer-reviewed placement-prediction studies you have actually read
> (search IEEE Xplore / Google Scholar for *"campus placement prediction machine learning"*,
> *"student employability prediction"*, *"learning analytics placement"*). Fill the table in §1 from the papers
> themselves. Do not cite papers you have not opened.

## 1. Academic work on placement prediction (to complete)
| Study | Data | Method | Reported metric | Shows uncertainty? | Baseline? | Decision use |
|---|---|---|---|---|---|---|
| *(add)* | | | | | | |
| *(add)* | | | | | | |
| *(add)* | | | | | | |

Typical pattern to check for in each paper: one institution's data, a classifier (decision tree, random
forest, logistic regression, SVM) reported by accuracy alone, often on imbalanced classes, without a
naive baseline, calibration or confidence intervals, and without a deployed workflow.

## 2. Existing product categories
| Category | Examples | Strengths | Gaps for a T&P cell |
|---|---|---|---|
| Spreadsheets | Excel, Google Sheets | Familiar, flexible | No validation/dedup, no audit, metric definitions drift, no uncertainty |
| General BI tools | Power BI, Metabase, Apache Superset | Strong charts, sharing | Need a clean model first; no domain validation rules, statistical tests or insight text out of the box |
| Campus placement / ERP portals | Various commercial campus-hiring and college ERP systems | Drive scheduling, student registration | Reporting usually descriptive counts; little statistical testing, forecasting or decision-support with safeguards |

## 3. Comparison criteria and where this project stands
| Criterion | Spreadsheet | BI tool | This MVP |
|---|:-:|:-:|:-:|
| Row-level validation with reasons | – | – | ✓ |
| Duplicate handling & change audit | – | partial | ✓ |
| Single metric definitions | – | ✓ (if modelled) | ✓ |
| Confidence intervals / significance tests | manual | – | ✓ |
| Model evaluated against a baseline (CV) | – | – | ✓ |
| Forecast with backtest vs naive | – | partial | ✓ |
| Role-based access, small-cell suppression | – | ✓ | ✓ |
| Generated, evidence-linked recommendations | – | – | ✓ |
| Human-in-the-loop safeguards for student-level scores | – | – | ✓ |

## 4. Research gap addressed
An open, reproducible pipeline that combines **data-quality controls**, **uncertainty-aware statistics**,
**baseline-checked prediction and forecasting** and **auditable, human-reviewed recommendations** for a
single T&P cell. What remains unproven is real-world benefit, which needs the study in `evaluation_plan.md`.

## 5. Methods references (verified standard sources)
- Wilson, E. B. (1927). Probable inference, the law of succession, and statistical inference. *Journal of the American Statistical Association*, 22(158), 209–212. — confidence intervals for rates.
- Mann, H. B., & Whitney, D. R. (1947). On a test of whether one of two random variables is stochastically larger than the other. *Annals of Mathematical Statistics*, 18(1), 50–60.
- Brier, G. W. (1950). Verification of forecasts expressed in terms of probability. *Monthly Weather Review*, 78(1), 1–3.
- Hyndman, R. J., & Koehler, A. B. (2006). Another look at measures of forecast accuracy. *International Journal of Forecasting*, 22(4), 679–688.
- Hyndman, R. J., & Athanasopoulos, G. (2021). *Forecasting: Principles and Practice* (3rd ed.). OTexts. — naive baselines, time-series cross-validation.
- Pedregosa, F. et al. (2011). Scikit-learn: Machine learning in Python. *Journal of Machine Learning Research*, 12, 2825–2830.
- Brooke, J. (1996). SUS: A "quick and dirty" usability scale. In *Usability Evaluation in Industry*. Taylor & Francis.
- Government of India (2023). *Digital Personal Data Protection Act, 2023*. — consent and purpose limitation for any real student data.
