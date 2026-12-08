"""Metrics, statistical tests, forecasting, risk scoring and insight generation.

All functions are pure over a pandas frame so they can be unit tested without a DB.
Everything reported is correlational; nothing here makes decisions about students.
"""
from __future__ import annotations

import math
import sqlite3
import time

import numpy as np
import pandas as pd
from scipy import stats
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, roc_auc_score
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

NUMERIC_FEATURES = ["cgpa", "backlogs", "internships", "certifications", "projects",
                    "aptitude_score", "communication_score"]
CGPA_BANDS = [0, 6, 7, 8, 9, 10.01]
CGPA_LABELS = ["<6", "6-7", "7-8", "8-9", "9+"]

# ----------------------------------------------------------------------------- loading


def load_frame(conn: sqlite3.Connection) -> pd.DataFrame:
    q = """
    SELECT s.*, COUNT(o.id) AS n_offers, MAX(o.package_lpa) AS best_package,
           MIN(o.offer_date) AS first_offer_date
    FROM students s LEFT JOIN offers o ON o.student_id = s.id
    GROUP BY s.id
    """
    df = pd.read_sql_query(q, conn)
    df["placed"] = (df["n_offers"] > 0).astype(int)
    df["cgpa_band"] = pd.cut(df["cgpa"], CGPA_BANDS, labels=CGPA_LABELS, right=False).astype(str)
    df["internship_group"] = np.where(df["internships"] > 0, ">=1 internship", "no internship")
    df["backlog_group"] = np.where(df["backlogs"] > 0, "has backlogs", "no backlogs")
    return df


def load_offers(conn: sqlite3.Connection) -> pd.DataFrame:
    return pd.read_sql_query(
        """SELECT o.*, c.name AS company, c.tier, s.batch_year, s.department
           FROM offers o JOIN companies c ON c.id = o.company_id
           JOIN students s ON s.id = o.student_id""", conn)


def apply_filters(df: pd.DataFrame, batch_year=None, department=None) -> pd.DataFrame:
    if batch_year is not None:
        df = df[df["batch_year"] == int(batch_year)]
    if department:
        df = df[df["department"] == department.upper()]
    return df


def completed(df: pd.DataFrame, current_batch: int) -> pd.DataFrame:
    """Only batches whose placement season has closed are used for rates and models."""
    return df[df["batch_year"] < current_batch]


# ----------------------------------------------------------------------------- statistics


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """Wilson score interval for a binomial proportion (Wilson, 1927)."""
    if n == 0:
        return (float("nan"), float("nan"))
    p = k / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return (max(0.0, centre - half), min(1.0, centre + half))


def fmt_p(p) -> str:
    return "p<0.001" if p is not None and p < 0.001 else f"p={p:.3f}"


def _r(x, nd=4):
    return None if x is None or (isinstance(x, float) and (math.isnan(x) or math.isinf(x))) else round(float(x), nd)


def summary(df: pd.DataFrame, offers: pd.DataFrame | None = None) -> dict:
    n = len(df)
    k = int(df["placed"].sum())
    lo, hi = wilson(k, n)
    placed = df[df["placed"] == 1]
    out = {
        "students": n,
        "placed": k,
        "placement_rate": _r(k / n) if n else None,
        "placement_rate_ci95": [_r(lo), _r(hi)] if n else None,
        "median_package_lpa": _r(placed["best_package"].median(), 2) if k else None,
        "mean_package_lpa": _r(placed["best_package"].mean(), 2) if k else None,
        "max_package_lpa": _r(placed["best_package"].max(), 2) if k else None,
        "total_offers": int(df["n_offers"].sum()),
        "multi_offer_students": int((df["n_offers"] > 1).sum()),
    }
    if offers is not None and len(offers):
        out["recruiters"] = int(offers["company"].nunique())
    return out


def breakdown(df: pd.DataFrame, by: str, min_cell: int = 5) -> list[dict]:
    rows = []
    for key, g in df.groupby(by, sort=True):
        n, k = len(g), int(g["placed"].sum())
        if n < min_cell:
            rows.append({"group": str(key), "students": n, "suppressed": True})
            continue
        lo, hi = wilson(k, n)
        pk = g.loc[g["placed"] == 1, "best_package"]
        rows.append({
            "group": str(key), "students": n, "placed": k, "suppressed": False,
            "placement_rate": _r(k / n), "ci95_low": _r(lo), "ci95_high": _r(hi),
            "median_package_lpa": _r(pk.median(), 2) if len(pk) else None,
            "avg_cgpa": _r(g["cgpa"].mean(), 2),
        })
    return rows


def two_proportion(g1: pd.DataFrame, g2: pd.DataFrame) -> dict:
    a, b = int(g1["placed"].sum()), int(g2["placed"].sum())
    n1, n2 = len(g1), len(g2)
    table = np.array([[a, n1 - a], [b, n2 - b]])
    if min(n1, n2) == 0 or table.sum(axis=0).min() == 0:
        return {"p_value": None}
    chi2, p, _, _ = stats.chi2_contingency(table, correction=False)
    p1, p2 = a / n1, b / n2
    se = math.sqrt(p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2)
    return {"rate_1": _r(p1), "rate_2": _r(p2), "n_1": n1, "n_2": n2,
            "difference": _r(p1 - p2), "diff_ci95": [_r(p1 - p2 - 1.96 * se), _r(p1 - p2 + 1.96 * se)],
            "chi2": _r(chi2), "p_value": _r(p, 6)}


def stat_tests(df: pd.DataFrame) -> dict:
    res = {}
    ct = pd.crosstab(df["department"], df["placed"])
    if ct.shape == (ct.shape[0], 2) and ct.shape[0] > 1:
        chi2, p, dof, _ = stats.chi2_contingency(ct)
        n = ct.values.sum()
        res["department_vs_placement"] = {
            "test": "Chi-square test of independence", "chi2": _r(chi2), "dof": int(dof),
            "p_value": _r(p, 6), "cramers_v": _r(math.sqrt(chi2 / (n * (min(ct.shape) - 1))))}
    placed, unplaced = df[df.placed == 1], df[df.placed == 0]
    for col in ["cgpa", "aptitude_score", "communication_score"]:
        x, y = placed[col].dropna(), unplaced[col].dropna()
        if len(x) > 1 and len(y) > 1:
            u, p = stats.mannwhitneyu(x, y, alternative="two-sided")
            res[f"{col}_placed_vs_unplaced"] = {
                "test": "Mann-Whitney U", "median_placed": _r(x.median(), 2),
                "median_unplaced": _r(y.median(), 2), "u": _r(u), "p_value": _r(p, 6),
                "rank_biserial": _r(2 * u / (len(x) * len(y)) - 1)}
    for name, mask in [("internship_effect", df["internships"] > 0), ("backlog_effect", df["backlogs"] > 0)]:
        res[name] = {"test": "Two-proportion chi-square", **two_proportion(df[mask], df[~mask])}
    pk = placed.dropna(subset=["best_package"])
    if len(pk) > 2:
        rho, p = stats.spearmanr(pk["cgpa"], pk["best_package"])
        res["cgpa_vs_package"] = {"test": "Spearman rank correlation (placed only)",
                                  "rho": _r(rho), "p_value": _r(p, 6), "n": len(pk)}
    return res


# ----------------------------------------------------------------------------- model


def _design(df: pd.DataFrame, columns: list[str] | None = None) -> pd.DataFrame:
    X = df[NUMERIC_FEATURES].astype(float).copy()
    X = X.fillna(X.median(numeric_only=True))
    dummies = pd.get_dummies(df["department"], prefix="dept", dtype=float)
    X = pd.concat([X, dummies], axis=1)
    if columns is not None:
        X = X.reindex(columns=columns, fill_value=0.0)
    return X


def fit_model(train: pd.DataFrame, seed: int = 0) -> dict:
    """Logistic regression with 5-fold CV evaluation against a department-rate baseline."""
    X, y = _design(train), train["placed"].values
    if len(np.unique(y)) < 2 or len(train) < 50:
        return {"available": False, "reason": "need >= 50 completed-batch students with both outcomes"}
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=seed)
    preds, base = np.zeros(len(y)), np.zeros(len(y))
    for tr, te in skf.split(X, y):
        m = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
        m.fit(X.iloc[tr], y[tr])
        preds[te] = m.predict_proba(X.iloc[te])[:, 1]
        dept_rate = train.iloc[tr].groupby("department")["placed"].mean()
        base[te] = train.iloc[te]["department"].map(dept_rate).fillna(y[tr].mean()).values
    model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000)).fit(X, y)
    coefs = model[-1].coef_[0]
    importance = sorted(
        [{"feature": f, "odds_ratio_per_sd": _r(math.exp(c), 3), "coef_std": _r(c, 3)}
         for f, c in zip(X.columns, coefs)], key=lambda d: -abs(d["coef_std"]))
    return {
        "available": True, "model": model, "columns": list(X.columns), "n_train": len(y),
        "cv_auc": _r(roc_auc_score(y, preds)), "cv_brier": _r(brier_score_loss(y, preds)),
        "baseline_auc": _r(roc_auc_score(y, base)), "baseline_brier": _r(brier_score_loss(y, base)),
        "baseline": "department historical placement rate",
        "importance": importance,
    }


def model_report(fit: dict) -> dict:
    return {k: v for k, v in fit.items() if k not in ("model", "columns")}


def at_risk(df_all: pd.DataFrame, current_batch: int, threshold: float, fit: dict | None = None) -> dict:
    """Score unplaced current-batch students. Output is decision SUPPORT for counsellors only."""
    train = completed(df_all, current_batch)
    fit = fit or fit_model(train)
    if not fit.get("available"):
        return {"available": False, "reason": fit.get("reason"), "students": []}
    cur = df_all[(df_all["batch_year"] == current_batch) & (df_all["placed"] == 0)].copy()
    if cur.empty:
        return {"available": True, "students": [], "flagged": 0, "scored": 0}
    X = _design(cur, fit["columns"])
    cur["probability"] = fit["model"].predict_proba(X)[:, 1]
    scaler, lr = fit["model"][0], fit["model"][-1]
    z = (X.values - scaler.mean_) / scaler.scale_
    contrib = z * lr.coef_[0]
    readable = [c for c in fit["columns"] if not c.startswith("dept_")]
    idx = [fit["columns"].index(c) for c in readable]
    out = []
    for i, (_, r) in enumerate(cur.iterrows()):
        neg = sorted(((contrib[i, j], readable[k]) for k, j in enumerate(idx)), key=lambda t: t[0])
        out.append({
            "student_ref": r["student_ref"], "department": r["department"],
            "probability": _r(r["probability"], 3),
            "flag": bool(r["probability"] < threshold),
            "weakest_factors": [f for c, f in neg[:3] if c < 0],
            "cgpa": r["cgpa"], "internships": int(r["internships"]), "backlogs": int(r["backlogs"]),
            "aptitude_score": None if pd.isna(r["aptitude_score"]) else int(r["aptitude_score"]),
        })
    out.sort(key=lambda d: d["probability"])
    return {
        "available": True, "scored": len(out), "flagged": sum(o["flag"] for o in out),
        "threshold": threshold, "model_cv_auc": fit["cv_auc"], "students": out,
        "notice": ("Estimated probability of eventual placement from historical patterns. "
                   "For counsellor review and support planning only - not for eligibility, "
                   "ranking or any automated decision. Staff may override any flag."),
    }


# ----------------------------------------------------------------------------- forecasting


def _fc_naive(hist):
    return hist[-1]


def _fc_mean(hist):
    return float(np.mean(hist))


def _fc_trend(hist):
    if len(hist) < 3:
        return hist[-1]
    x = np.arange(len(hist))
    slope, intercept = np.polyfit(x, hist, 1)
    return float(np.clip(intercept + slope * len(hist), 0, 1))


FORECASTERS = {"naive_last_year": _fc_naive, "historical_mean": _fc_mean, "linear_trend": _fc_trend}


def forecast(df_completed: pd.DataFrame, min_train: int = 2) -> dict:
    """Next-batch placement-rate forecast, methods compared by rolling-origin backtest."""
    yearly = df_completed.groupby("batch_year")["placed"].agg(["mean", "size"]).sort_index()
    years, rates = list(yearly.index.astype(int)), list(yearly["mean"].astype(float))
    if len(rates) < min_train + 1:
        return {"available": False, "reason": f"need at least {min_train + 1} completed batches",
                "history": [{"batch_year": y, "rate": _r(r)} for y, r in zip(years, rates)]}
    errors = {m: [] for m in FORECASTERS}
    backtest = []
    for t in range(min_train, len(rates)):
        row = {"batch_year": years[t], "actual": _r(rates[t])}
        for m, f in FORECASTERS.items():
            p = f(rates[:t])
            errors[m].append(p - rates[t])
            row[m] = _r(p)
        backtest.append(row)
    scores = {m: {"mae": _r(np.mean(np.abs(e))), "rmse": _r(math.sqrt(np.mean(np.square(e))))}
              for m, e in errors.items()}
    best = min(scores, key=lambda m: scores[m]["mae"])
    point = FORECASTERS[best](rates)
    rmse = scores[best]["rmse"]
    return {
        "available": True, "target_batch": years[-1] + 1,
        "history": [{"batch_year": y, "rate": _r(r), "students": int(n)}
                    for y, r, n in zip(years, rates, yearly["size"])],
        "backtest": backtest, "scores": scores, "selected_method": best,
        "forecast_rate": _r(point),
        "interval_approx_95": [_r(max(0, point - 1.96 * rmse)), _r(min(1, point + 1.96 * rmse))],
        "baseline_method": "naive_last_year",
        "note": f"Backtest uses only {len(backtest)} origins; treat the interval as indicative.",
    }


# ----------------------------------------------------------------------------- insights


def generate_insights(df_all: pd.DataFrame, offers: pd.DataFrame, cfg: dict) -> dict:
    t0 = time.perf_counter()
    current = int(cfg["current_batch_year"])
    alpha = float(cfg["significance_level"])
    min_cell = int(cfg["min_cell_size"])
    df = completed(df_all, current)
    insights: list[dict] = []
    if len(df) < 30:
        return {"insights": [], "warning": "Too little completed-batch data for insights (need >= 30 students)."}

    overall = summary(df)
    rate = overall["placement_rate"]

    # 1. Departments below/above overall
    for row in breakdown(df, "department", min_cell):
        if row.get("suppressed"):
            continue
        if row["ci95_high"] < rate:
            insights.append({
                "category": "department_gap", "severity": "high",
                "title": f"{row['group']} placement rate is below the institute average",
                "finding": (f"{row['placement_rate']:.1%} of {row['students']} {row['group']} students were placed "
                            f"(likely between {row['ci95_low']:.0%} and {row['ci95_high']:.0%}), "
                            f"compared with {rate:.1%} overall."),
                "recommendation": (f"Look at which companies visit {row['group']} and what training it gets; "
                                   "talk to the department to find the reasons before acting."),
                "evidence": row})
        elif row["ci95_low"] > rate:
            insights.append({
                "category": "department_strength", "severity": "info",
                "title": f"{row['group']} placement rate is above the institute average",
                "finding": (f"{row['placement_rate']:.1%} of {row['students']} {row['group']} students were placed, "
                            f"compared with {rate:.1%} overall."),
                "recommendation": "Note what works here (companies, training) and try it in other branches.",
                "evidence": row})

    # 2. Binary factors
    for col, label, rec in [
        ("internships", "at least one internship",
         "Help more students find internships, starting with those who have none by third year."),
        ("backlogs", "one or more backlogs",
         "Offer early study support; many companies do not accept students with backlogs."),
    ]:
        mask = df[col] > 0
        t = two_proportion(df[mask], df[~mask])
        if t.get("p_value") is not None and t["p_value"] < alpha:
            insights.append({
                "category": f"{col}_effect", "severity": "high" if abs(t["difference"]) >= 0.15 else "medium",
                "title": f"Students with {label} place at a different rate",
                "finding": (f"{t['rate_1']:.1%} of {t['n_1']} students with {label} were placed, against "
                            f"{t['rate_2']:.1%} of {t['n_2']} without. That gap ({t['difference']:+.1%}) is too "
                            f"large to be chance ({fmt_p(t['p_value'])})."),
                "recommendation": rec, "evidence": t})

    # 3. CGPA band where the rate jumps most
    bands = [b for b in breakdown(df, "cgpa_band", min_cell) if not b.get("suppressed")]
    order = {l: i for i, l in enumerate(CGPA_LABELS)}
    bands.sort(key=lambda b: order.get(b["group"], 99))
    if len(bands) >= 2:
        jumps = [(bands[i + 1]["placement_rate"] - bands[i]["placement_rate"], bands[i], bands[i + 1])
                 for i in range(len(bands) - 1)]
        jump, lo_b, hi_b = max(jumps, key=lambda t: t[0])
        if jump > 0.1:
            insights.append({
                "category": "cgpa_threshold", "severity": "medium",
                "title": f"Largest placement jump is between CGPA {lo_b['group']} and {hi_b['group']}",
                "finding": f"The placement rate goes up from {lo_b['placement_rate']:.1%} to {hi_b['placement_rate']:.1%} (+{jump:.1%}).",
                "recommendation": (f"Students with CGPA around {lo_b['group']} would gain most from "
                                   "study mentoring before the placement season."),
                "evidence": {"bands": bands}})

    # 4. Aptitude
    st = stat_tests(df)
    apt = st.get("aptitude_score_placed_vs_unplaced")
    if apt and apt["p_value"] < alpha:
        insights.append({
            "category": "aptitude", "severity": "medium",
            "title": "Placed students score higher on the aptitude test",
            "finding": (f"The middle aptitude score is {apt['median_placed']} for placed students and "
                        f"{apt['median_unplaced']} for the rest. The difference is too large to be chance "
                        f"({fmt_p(apt['p_value'])})."),
            "recommendation": "Start aptitude practice early and test again to see the improvement.",
            "evidence": apt})

    # 5. Year-on-year trend
    yearly = df.groupby("batch_year")
    years = sorted(yearly.groups)
    if len(years) >= 2:
        a, b = df[df.batch_year == years[-1]], df[df.batch_year == years[-2]]
        t = two_proportion(a, b)
        sig = t.get("p_value") is not None and t["p_value"] < alpha
        insights.append({
            "category": "trend", "severity": "medium" if sig and t["difference"] < 0 else "info",
            "title": f"Batch {years[-1]} vs {years[-2]}: " + ("a real change" if sig else "no real change"),
            "finding": (f"{t['rate_1']:.1%} placed this year against {t['rate_2']:.1%} the year before "
                        f"({t['difference']:+.1%}, {fmt_p(t['p_value'])})."),
            "recommendation": ("Find out what changed in the job market or in the companies visiting."
                               if sig else "Small ups and downs like this are normal; no action needed."),
            "evidence": t})

    # 6. Recruiter concentration
    off = offers[offers["batch_year"] < current]
    if len(off):
        share = off["company"].value_counts(normalize=True)
        top3 = float(share.head(3).sum())
        mass = float((off["tier"] == "Mass").mean())
        insights.append({
            "category": "recruiter_concentration", "severity": "medium" if top3 > 0.4 else "info",
            "title": f"The top 3 companies made {top3:.0%} of all offers",
            "finding": (f"Top companies: {', '.join(f'{c} ({s:.0%})' for c, s in share.head(3).items())}. "
                        f"Mass offers make up {mass:.0%} of all offers."),
            "recommendation": ("Invite more companies so placements do not depend on a few."
                               if top3 > 0.4 else "Offers come from a good spread of companies."),
            "evidence": {"top3_share": _r(top3), "mass_tier_share": _r(mass), "recruiters": int(share.size)}})

    # 7. Current batch risk
    fit = fit_model(df)
    risk = at_risk(df_all, current, float(cfg["at_risk_threshold"]), fit)
    if risk.get("available") and risk.get("scored"):
        insights.append({
            "category": "current_batch_risk", "severity": "high" if risk["flagged"] else "info",
            "title": f"{risk['flagged']} of {risk['scored']} unplaced {current} students may need extra help",
            "finding": (f"Their chance of an offer looks lower than {risk['threshold']:.0%}, based on how "
                        f"similar students did in past years."),
            "recommendation": "Mentors check the list, talk to each student and note any changes.",
            "evidence": {"flagged": risk["flagged"], "scored": risk["scored"]}})

    sev = {"high": 0, "medium": 1, "info": 2}
    insights.sort(key=lambda i: sev[i["severity"]])
    return {
        "generated_for": {"completed_batches": years, "current_batch": current, "students": len(df)},
        "overall": overall,
        "model": model_report(fit),
        "insights": insights,
        "caveat": ("These findings show links in the data, not proven causes. "
                   "Check with the departments before acting."),
        "duration_ms": round((time.perf_counter() - t0) * 1000, 1),
    }
