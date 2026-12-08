"""Generate the simulated placement dataset used for development and the demo.

The records are modelled on the B.Tech programmes at SRM Institute of Science and Technology,
Kattankulathur (KTR) campus: department mix, register-number format, the Career Development Centre's
offer categories (Super Dream / Dream / Mass) and the recruiters that usually visit. Every student,
mark and offer is simulated; nothing comes from real student records, and the figures are not SRM's
actual placement statistics.

Outcomes are drawn from a documented logistic model (docs/data_dictionary.md), so the analytics can be
checked against known effects.

Usage:  python scripts/generate_data.py [--seed 42] [--out data/]
"""
from __future__ import annotations

import argparse
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

# code -> (programme, intake per batch, logit offset, department code used in the register number)
DEPARTMENTS = {
    "CSE": ("Computer Science and Engineering", 280, 0.55, "003"),
    "AIML": ("CSE with specialisation in AI and ML", 140, 0.60, "026"),
    "DS": ("CSE with specialisation in Data Science", 110, 0.50, "027"),
    "IT": ("Information Technology", 120, 0.40, "008"),
    "ECE": ("Electronics and Communication Engineering", 150, 0.15, "004"),
    "EEE": ("Electrical and Electronics Engineering", 75, -0.25, "005"),
    "MECH": ("Mechanical Engineering", 85, -0.45, "002"),
    "CIVIL": ("Civil Engineering", 45, -0.75, "001"),
    "BIOTECH": ("Biotechnology", 40, -0.90, "011"),
}
# graduating batch -> hiring-market logit offset
# 2022-23 strong post-pandemic hiring, 2024-25 IT services slowdown; 2027 is the season in progress
COMPLETED_BATCHES = {2022: 0.35, 2023: 0.15, 2024: -0.35, 2025: -0.20, 2026: 0.0}
CURRENT_BATCH = 2027

COMPANIES = [  # name, CDC category, sector, typical CTC in LPA (simulated)
    ("Microsoft", "Super Dream", "Product", 44.0),
    ("Amazon", "Super Dream", "Product", 28.0),
    ("PayPal", "Super Dream", "Product", 22.0),
    ("Texas Instruments", "Super Dream", "Semiconductor", 19.0),
    ("Qualcomm", "Super Dream", "Semiconductor", 16.5),
    ("Zoho", "Dream", "Product", 8.4),
    ("Tiger Analytics", "Dream", "Analytics", 7.5),
    ("Caterpillar", "Dream", "Core", 7.2),
    ("Bosch Global Software", "Dream", "Core", 7.0),
    ("Schneider Electric", "Dream", "Core", 6.8),
    ("L&T Construction", "Dream", "Core", 6.2),
    ("Biocon Biologics", "Dream", "Life Sciences", 6.0),
    ("Accenture", "Mass", "IT Services", 4.5),
    ("Capgemini", "Mass", "IT Services", 4.25),
    ("Cognizant", "Mass", "IT Services", 4.0),
    ("TCS", "Mass", "IT Services", 3.6),
    ("Infosys", "Mass", "IT Services", 3.6),
    ("Wipro", "Mass", "IT Services", 3.5),
]
CORE_FOR = {"MECH": "Core", "CIVIL": "Core", "EEE": "Core", "ECE": "Semiconductor", "BIOTECH": "Life Sciences"}


def register_number(batch_year: int, dept: str, seq: int) -> str:
    """RA + admission year (2 digits) + 11 (B.Tech) + department code + 01 (KTR) + roll number."""
    return f"RA{(batch_year - 4) % 100:02d}11{DEPARTMENTS[dept][3]}01{seq:04d}"


def _clip(x, lo, hi):
    return np.clip(x, lo, hi)


def generate(seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    rows = []
    batches = {**COMPLETED_BATCHES, CURRENT_BATCH: 0.0}
    for year, market in batches.items():
        for dept, (_name, intake, dept_eff, _code) in DEPARTMENTS.items():
            n = int(intake * rng.uniform(0.93, 1.07))
            for i in range(n):
                cgpa = round(float(_clip(rng.normal(7.3, 0.9), 5.0, 9.9)), 2)
                tenth = round(float(_clip(rng.normal(80 + (cgpa - 7.3) * 4, 7), 50, 99)), 1)
                twelfth = round(float(_clip(rng.normal(76 + (cgpa - 7.3) * 4, 8), 45, 99)), 1)
                backlogs = int(rng.poisson(max(0.05, 1.6 - (cgpa - 5.0) * 0.45)))
                internships = int(rng.choice([0, 1, 2, 3], p=[0.42, 0.36, 0.17, 0.05]))
                certs = int(rng.poisson(1.4))
                projects = int(_clip(rng.poisson(2.2), 0, 8))
                aptitude = int(_clip(rng.normal(62 + (cgpa - 7.3) * 6, 12), 10, 100))
                comm = int(_clip(rng.normal(64, 13), 10, 100))
                rec = dict(
                    student_ref=register_number(year, dept, i + 1),
                    batch_year=year,
                    department=dept,
                    cgpa=cgpa,
                    tenth_pct=tenth,
                    twelfth_pct=twelfth,
                    backlogs=backlogs,
                    internships=internships,
                    certifications=certs,
                    projects=projects,
                    aptitude_score=aptitude,
                    communication_score=comm,
                    company=None,
                    company_tier=None,
                    package_lpa=None,
                    offer_date=None,
                )
                # Ground-truth logistic model (documented in docs/data_dictionary.md)
                logit = (
                    -9.1 + 0.85 * cgpa + 0.55 * internships + 0.035 * aptitude
                    + 0.022 * comm - 0.45 * backlogs + 0.12 * projects
                    + dept_eff + market
                )
                p = 1 / (1 + np.exp(-logit))
                if year == CURRENT_BATCH:
                    # season in progress: only ~35% of eventual offers made so far
                    placed = rng.random() < p * 0.35
                else:
                    placed = rng.random() < p
                if not placed:
                    rows.append(rec)
                    continue
                # category first (most offers in a season are Mass), then a recruiter within it
                score = cgpa / 10 * 0.5 + aptitude / 100 * 0.3 + internships * 0.08 + rng.normal(0, 0.05)
                z = (score - 0.62) / 0.08
                p_super = 1 / (1 + np.exp(-(1.4 * z - 2.6)))
                p_dream = (1 - p_super) / (1 + np.exp(-(1.1 * z - 0.4)))
                u = rng.random()
                tier = "Super Dream" if u < p_super else "Dream" if u < p_super + p_dream else "Mass"
                pool = [c for c in COMPANIES if c[1] == tier]
                if dept in CORE_FOR and tier != "Mass" and rng.random() < 0.55:
                    pool = [c for c in pool if c[2] == CORE_FOR[dept]] or pool
                weights = np.array([1 / c[3] ** 1.3 for c in pool])  # higher-paying recruiters take fewer
                name, tier, _sector, base = pool[int(rng.choice(len(pool), p=weights / weights.sum()))]
                pkg = round(float(base * rng.uniform(0.9, 1.15)), 2)
                start = date(year - 1, 7, 15)  # CDC season opens mid-July of the pre-final year's end
                span = 290 if year != CURRENT_BATCH else 130
                od = start + timedelta(days=int(rng.integers(0, span)))
                rec.update(company=name, company_tier=tier, package_lpa=pkg, offer_date=od.isoformat())
                rows.append(rec)
                # ~12% of placed students get a second offer from a different company
                if rng.random() < 0.12:
                    alt = [c for c in COMPANIES if c[0] != name and c[3] <= base * 1.6]
                    c2 = alt[int(rng.integers(0, len(alt)))]
                    rec2 = dict(rec)
                    rec2.update(
                        company=c2[0], company_tier=c2[1],
                        package_lpa=round(float(c2[3] * rng.uniform(0.9, 1.1)), 2),
                        offer_date=(od + timedelta(days=int(rng.integers(5, 60)))).isoformat(),
                    )
                    rows.append(rec2)
    return pd.DataFrame(rows)


def make_messy(df: pd.DataFrame, seed: int = 7) -> pd.DataFrame:
    """A small upload file with deliberate quality problems for validation demos."""
    rng = np.random.default_rng(seed)
    sample = df.sample(30, random_state=seed).copy()
    sample = sample.astype(object)
    sample.iloc[0, sample.columns.get_loc("cgpa")] = 11.4          # out of range
    sample.iloc[1, sample.columns.get_loc("department")] = "ARCH"  # programme not in the placement scope
    sample.iloc[2, sample.columns.get_loc("student_ref")] = ""     # missing id
    sample.iloc[3, sample.columns.get_loc("aptitude_score")] = "abc"  # non-numeric
    sample.iloc[4, sample.columns.get_loc("batch_year")] = 1999    # out of range
    # package without company
    sample.iloc[5, sample.columns.get_loc("company")] = None
    sample.iloc[5, sample.columns.get_loc("package_lpa")] = 7.5
    dupes = sample.iloc[6:9].copy()  # exact duplicate rows inside the file
    new_students = []
    for i in range(5):  # brand-new valid students
        r = sample.iloc[10].copy()
        r["student_ref"] = f"RA2311003019{i + 1:03d}"  # lateral entries, roll 9xxx
        r["batch_year"] = CURRENT_BATCH
        r["company"] = r["company_tier"] = r["package_lpa"] = r["offer_date"] = None
        r["cgpa"] = round(float(rng.uniform(6, 9)), 2)
        new_students.append(r)
    return pd.concat([sample, dupes, pd.DataFrame(new_students)], ignore_index=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", default=str(Path(__file__).resolve().parents[1] / "data"))
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    df = generate(a.seed)
    df.to_csv(out / "sample_placements.csv", index=False)
    make_messy(df).to_csv(out / "sample_upload_messy.csv", index=False)
    print(f"Wrote {len(df)} rows ({df.student_ref.nunique()} students) to {out / 'sample_placements.csv'}")


if __name__ == "__main__":
    main()
