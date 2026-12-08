# User guide

## Signing in
Open the web app (http://127.0.0.1:8800 in the local setup). Paste your access key and press **Sign in**.
In a local demo, choose **Placement officer**, **Department coordinator**, **CDC administrator** or **Student** instead. The key is kept only
for the current browser tab. The menu shows only the pages your role can use.

Anywhere in the app, press **Ctrl K** (⌘K on a Mac) to jump to a page or open a student by typing their register number (e.g. RA2311003010001).
The **Theme** button in the sidebar cycles System → Dark → Light.

## Pages
| Page | Who | What to do there |
|---|---|---|
| **Overview** | all | The season in one screen: headline placement rate with its 95% interval, packages, recruiters, progress of the current batch, the batch trend, departments against the average, and the top findings from the latest report. |
| **Cohorts** | all | Compare groups by department, batch, CGPA band, internships or backlogs; filter by batch and department. Small multiples show each department batch by batch on one scale. Recruiters and offer categories (Super Dream / Dream / Mass) at the bottom. Groups under the minimum size are hidden. |
| **Evidence** | all | Seven questions, each with its test, p-value and a plain-language verdict; then the model's factor chart and how it compares with a simple baseline. |
| **Outlook** | all | Forecast for the next batch with its range, how each method would have done in past years, and the year-by-year backtest. Filter by department. |
| **Insight reports** | all (generate: officer/admin) | Press **Generate new report** (optionally add a note). Findings are numbered and tagged *Act on*, *Watch* or *Note*; open **Evidence** under any finding for the numbers behind it. Older reports stay in the archive; download any as JSON. |
| **Support list** | officer/admin | Unplaced current-batch students with the lowest estimated chance of an offer, with their weakest factors and the most common weak spots. Use it to plan counselling, never to decide eligibility. Each visit is logged. |
| **Students** | officer/admin | Filter and page through records; click a row (or a register number on the support list) to open the record and record a new offer. |
| **Upload results** | officer/admin | Drag a CSV onto the drop zone, then **Check and import**. The receipt shows rows read, new, updated, already on file and rejected, with the reason for each rejected row. History of all uploads below. |
| **Audit & settings** | admin | *Audit trail* (filter by action; click a row for details), *Settings* (current batch, smallest group shown, significance level, support-list threshold, audit retention), *People & keys* (issue keys, deactivate users). To give a student access, choose role **Student** and enter their register number; the key opens only that student's record. |
| **My status** | student | The student's own page: placed or not, their offers (company, type, salary), their record, how students in the same branch and CGPA range did, and up to three tips. Students cannot see anyone else or any staff page. |
| **About & terms** | all | How the dashboard works in three steps, which page answers which question, what the chart colours mean, who can see what, and a searchable list of 39 terms in plain words (placement rate, likely range, Super Dream, backlog, p-value and more), with examples. |
| **Feedback** | all | Rate a page 1–5 and leave a note. Admins see everyone's feedback. |

## Typical season workflow
1. After each drive, export your sheet as CSV with the columns in the data dictionary and upload it.
2. Fix any rejected rows in the sheet and upload again (already-loaded rows are skipped automatically).
3. Generate an insight report before the weekly CDC meeting and share the report number.
4. Review the support list with department coordinators; record outcomes as offers arrive.
5. At the end of the season, an admin moves **Current batch year** forward.

## Reading the numbers
The **About & terms** page explains every word in plain language; the short version:
- **95% interval** (shown as "likely range"): the range the true rate plausibly lies in. Overlapping intervals mean the difference may be noise.
- **p-value < 0.05**: the difference is unlikely to be chance alone. It does **not** mean one thing causes the other.
- **AUC**: 0.5 = guessing, 1.0 = perfect ranking. Compare with the baseline shown next to it.

## When something goes wrong
- *"Connection lost"* banner: the API server is not responding. Pages keep showing figures already loaded in this session; press **Retry now** once it is back.
- *FORBIDDEN*: your role cannot do this; ask an admin.
- *RATE_LIMITED*: too many requests in a minute, or too many wrong keys from your computer. Wait for the time
  shown and try again.
- *VALIDATION_ERROR / INVALID_CSV*: the message lists the field and the rule. Quote the **Request ID** when reporting a problem.
