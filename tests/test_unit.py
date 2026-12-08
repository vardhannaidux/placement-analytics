"""Unit tests: validation rules, statistics helpers, forecasting, data generation."""
import hashlib

import numpy as np
import pandas as pd
import pytest

from app import analytics as an
from app import ingest
from scripts.generate_data import generate

GOOD = {"student_ref": "S2025CS001", "batch_year": "2025", "department": "cse", "cgpa": "8.1",
        "tenth_pct": "88", "twelfth_pct": "85", "backlogs": "0", "internships": "1",
        "certifications": "2", "projects": "3", "aptitude_score": "70", "communication_score": "65",
        "company": "Acme", "company_tier": "Dream", "package_lpa": "8.5", "offer_date": "2024-11-02"}


def test_valid_row_is_normalised():
    row, errs = ingest.validate_row(GOOD)
    assert errs == []
    assert row["department"] == "CSE" and row["cgpa"] == 8.1 and row["backlogs"] == 0


@pytest.mark.parametrize("field,value,fragment", [
    ("cgpa", "11", "outside"), ("cgpa", "", "required"), ("department", "ARCH", "not in"),
    ("student_ref", "", "required"), ("student_ref", "bad ref!", "3-32"),
    ("aptitude_score", "abc", "not a valid"), ("backlogs", "1.5", "not a valid"),
    ("batch_year", "1999", "outside"), ("company_tier", "Gold", "company_tier"),
    ("offer_date", "31/31/2024", "offer_date"),
])
def test_invalid_values_are_rejected(field, value, fragment):
    row, errs = ingest.validate_row({**GOOD, field: value})
    assert row is None
    assert any(fragment in e for e in errs), errs


def test_package_without_company_rejected():
    _, errs = ingest.validate_row({**GOOD, "company": "", "company_tier": ""})
    assert any("company: required" in e for e in errs)


def test_missing_required_column_raises():
    with pytest.raises(ingest.SchemaError):
        ingest.read_csv(b"student_ref,cgpa\nS1,8\n")


def test_unparseable_csv_raises():
    with pytest.raises(ingest.SchemaError):
        ingest.read_csv(b"\x00\x01\x02")


def test_wilson_interval_known_value():
    lo, hi = an.wilson(81, 263)  # textbook example ~ (0.2553, 0.3662)
    assert lo == pytest.approx(0.2553, abs=1e-3) and hi == pytest.approx(0.3662, abs=1e-3)
    assert an.wilson(0, 10)[0] == 0.0 and an.wilson(10, 10)[1] == 1.0


def test_two_proportion_detects_difference():
    a = pd.DataFrame({"placed": [1] * 80 + [0] * 20})
    b = pd.DataFrame({"placed": [1] * 40 + [0] * 60})
    t = an.two_proportion(a, b)
    assert t["difference"] == pytest.approx(0.4) and t["p_value"] < 0.001


def test_forecast_backtest_math():
    df = pd.DataFrame({"batch_year": np.repeat([2020, 2021, 2022, 2023], 10),
                       "placed": [1] * 5 + [0] * 5 + [1] * 6 + [0] * 4 + [1] * 7 + [0] * 3 + [1] * 8 + [0] * 2})
    f = an.forecast(df)
    assert f["available"]
    assert f["selected_method"] == "linear_trend"  # perfectly linear series
    assert f["forecast_rate"] == pytest.approx(0.9, abs=1e-6)
    assert f["scores"]["naive_last_year"]["mae"] == pytest.approx(0.1)


def test_forecast_needs_history():
    df = pd.DataFrame({"batch_year": [2024, 2025], "placed": [1, 0]})
    assert an.forecast(df)["available"] is False


def test_breakdown_suppresses_small_groups():
    df = pd.DataFrame({"department": ["A"] * 10 + ["B"] * 3, "placed": [1] * 13, "best_package": [5.0] * 13,
                       "cgpa": [8.0] * 13})
    rows = {r["group"]: r for r in an.breakdown(df, "department", min_cell=5)}
    assert rows["B"]["suppressed"] and "placement_rate" not in rows["B"]
    assert not rows["A"]["suppressed"]


def test_generator_is_reproducible():
    a = generate(42).to_csv(index=False).encode()
    b = generate(42).to_csv(index=False).encode()
    c = generate(43).to_csv(index=False).encode()
    assert hashlib.sha256(a).hexdigest() == hashlib.sha256(b).hexdigest()
    assert a != c


def test_model_beats_baseline_on_synthetic_data():
    df = generate(42)
    s = df.groupby("student_ref").agg({**{c: "first" for c in an.NUMERIC_FEATURES + ["department", "batch_year"]},
                                        "company": lambda x: x.notna().any()}).reset_index()
    s["placed"] = s.pop("company").astype(int)
    fit = an.fit_model(s[s.batch_year < 2027].reset_index(drop=True))
    assert fit["available"] and fit["cv_auc"] > fit["baseline_auc"]
