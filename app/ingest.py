"""CSV ingestion: schema validation, row-level rules, duplicate handling.

One CSV row = one student (+ optionally one offer). A student with several
offers appears on several rows with the same student_ref.

Duplicate policy
  * identical row repeated inside a file          -> counted as duplicate, skipped
  * student_ref already in DB, attributes equal   -> no-op
  * student_ref already in DB, attributes changed -> student updated (audited)
  * (student, company) offer already in DB        -> counted as duplicate, skipped
"""
from __future__ import annotations

import hashlib
import io
import json
import math
import re
import sqlite3

import pandas as pd

from . import db

VALID_DEPARTMENTS = {"CSE", "AIML", "DS", "IT", "ECE", "EEE", "MECH", "CIVIL", "BIOTECH"}
VALID_TIERS = {"Super Dream", "Dream", "Mass"}  # Career Development Centre offer categories
REF_RE = re.compile(r"^[A-Za-z0-9_-]{3,32}$")

STUDENT_FIELDS = ["batch_year", "department", "cgpa", "tenth_pct", "twelfth_pct", "backlogs",
                  "internships", "certifications", "projects", "aptitude_score",
                  "communication_score"]
REQUIRED_COLUMNS = ["student_ref", "batch_year", "department", "cgpa"]
OPTIONAL_COLUMNS = ["tenth_pct", "twelfth_pct", "backlogs", "internships", "certifications",
                    "projects", "aptitude_score", "communication_score",
                    "company", "company_tier", "package_lpa", "offer_date"]

# field -> (type, min, max, required)
RULES = {
    "batch_year": (int, 2000, 2100, True),
    "cgpa": (float, 0, 10, True),
    "tenth_pct": (float, 0, 100, False),
    "twelfth_pct": (float, 0, 100, False),
    "backlogs": (int, 0, 50, False),
    "internships": (int, 0, 20, False),
    "certifications": (int, 0, 50, False),
    "projects": (int, 0, 50, False),
    "aptitude_score": (int, 0, 100, False),
    "communication_score": (int, 0, 100, False),
    "package_lpa": (float, 0.5, 200, False),
}
COUNT_DEFAULTS = {"backlogs": 0, "internships": 0, "certifications": 0, "projects": 0}


class SchemaError(ValueError):
    pass


def _blank(v) -> bool:
    return v is None or (isinstance(v, float) and math.isnan(v)) or (isinstance(v, str) and not v.strip())


def validate_row(raw: dict) -> tuple[dict | None, list[str]]:
    """Return (clean_row, errors). clean_row is None when errors is non-empty."""
    errs: list[str] = []
    out: dict = {}
    ref = raw.get("student_ref")
    if _blank(ref):
        errs.append("student_ref: required")
    elif not REF_RE.match(str(ref).strip()):
        errs.append("student_ref: must be 3-32 chars of letters, digits, '_' or '-'")
    else:
        out["student_ref"] = str(ref).strip().upper()

    dept = raw.get("department")
    if _blank(dept):
        errs.append("department: required")
    elif str(dept).strip().upper() not in VALID_DEPARTMENTS:
        errs.append(f"department: '{dept}' not in {sorted(VALID_DEPARTMENTS)}")
    else:
        out["department"] = str(dept).strip().upper()

    for field, (typ, lo, hi, required) in RULES.items():
        v = raw.get(field)
        if _blank(v):
            if required:
                errs.append(f"{field}: required")
            else:
                out[field] = COUNT_DEFAULTS.get(field)
            continue
        try:
            num = float(v)
            if typ is int:
                if num != int(num):
                    raise ValueError
                num = int(num)
        except (TypeError, ValueError):
            errs.append(f"{field}: '{v}' is not a valid {typ.__name__}")
            continue
        if not (lo <= num <= hi):
            errs.append(f"{field}: {num} outside [{lo}, {hi}]")
            continue
        out[field] = num

    company = None if _blank(raw.get("company")) else str(raw["company"]).strip()
    tier = None if _blank(raw.get("company_tier")) else str(raw["company_tier"]).strip()
    od = None if _blank(raw.get("offer_date")) else str(raw["offer_date"]).strip()
    if company is None:
        if out.get("package_lpa") is not None or tier or od:
            errs.append("company: required when package/tier/offer_date given")
    else:
        if len(company) > 100:
            errs.append("company: longer than 100 chars")
        if tier not in VALID_TIERS:
            errs.append(f"company_tier: '{tier}' not in {sorted(VALID_TIERS)}")
        if out.get("package_lpa") is None:
            errs.append("package_lpa: required when company given")
        if od is not None:
            try:
                od = pd.Timestamp(od).date().isoformat()
            except (ValueError, TypeError):
                errs.append(f"offer_date: '{od}' is not a date (YYYY-MM-DD)")
    out.update(company=company, company_tier=tier, offer_date=od)
    return (None, errs) if errs else (out, [])


def read_csv(content: bytes) -> pd.DataFrame:
    try:
        df = pd.read_csv(io.BytesIO(content), dtype=str, keep_default_na=False)
    except Exception as e:  # pandas raises many parser error types
        raise SchemaError(f"could not parse CSV: {e}") from e
    df.columns = [c.strip().lower() for c in df.columns]
    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        raise SchemaError(f"missing required columns: {missing}")
    for c in OPTIONAL_COLUMNS:
        if c not in df.columns:
            df[c] = ""
    return df[REQUIRED_COLUMNS + OPTIONAL_COLUMNS]


def ingest(conn: sqlite3.Connection, content: bytes, filename: str, user_id: int | None,
           request_id: str | None = None) -> dict:
    sha = hashlib.sha256(content).hexdigest()
    ts = db.now()
    try:
        df = read_csv(content)
    except SchemaError as e:
        cur = conn.execute(
            "INSERT INTO upload_jobs(filename,file_sha256,uploaded_by,status,message,created_at)"
            " VALUES (?,?,?,?,?,?)", (filename, sha, user_id, "failed", str(e), ts))
        db.audit(conn, "upload.failed", user_id, "upload_job", cur.lastrowid, {"error": str(e)}, request_id)
        conn.commit()
        raise

    cur = conn.execute(
        "INSERT INTO upload_jobs(filename,file_sha256,uploaded_by,status,rows_received,created_at)"
        " VALUES (?,?,?,?,?,?)", (filename, sha, user_id, "completed", len(df), ts))
    job_id = cur.lastrowid
    stats = dict(students_new=0, students_updated=0, offers_new=0, rows_duplicate=0, rows_rejected=0)
    seen: set[tuple] = set()
    companies = {r["name"]: r["id"] for r in conn.execute("SELECT id, name FROM companies")}
    existing = {r["student_ref"]: dict(r) for r in conn.execute(
        f"SELECT id, student_ref, {', '.join(STUDENT_FIELDS)} FROM students")}

    for i, raw in enumerate(df.to_dict("records"), start=2):  # row 1 is the header
        key = tuple(raw.values())
        if key in seen:
            stats["rows_duplicate"] += 1
            continue
        seen.add(key)
        row, errs = validate_row(raw)
        if errs:
            stats["rows_rejected"] += 1
            conn.execute("INSERT INTO rejected_rows(job_id,row_number,errors,raw) VALUES (?,?,?,?)",
                         (job_id, i, json.dumps(errs), json.dumps(raw)))
            continue
        ref = row["student_ref"]
        attrs = {f: row[f] for f in STUDENT_FIELDS}
        row_changed_something = True
        if ref not in existing:
            c = conn.execute(
                f"INSERT INTO students(student_ref, {', '.join(STUDENT_FIELDS)}, source_job_id,"
                f" created_at, updated_at) VALUES (?{', ?' * len(STUDENT_FIELDS)}, ?, ?, ?)",
                (ref, *attrs.values(), job_id, ts, ts))
            existing[ref] = {"id": c.lastrowid, "student_ref": ref, **attrs}
            stats["students_new"] += 1
        else:
            prev = existing[ref]
            changed = {f: (prev[f], attrs[f]) for f in STUDENT_FIELDS if prev[f] != attrs[f]}
            if changed:
                conn.execute(
                    f"UPDATE students SET {', '.join(f + ' = ?' for f in STUDENT_FIELDS)},"
                    " updated_at = ?, source_job_id = ? WHERE id = ?",
                    (*attrs.values(), ts, job_id, prev["id"]))
                prev.update(attrs)
                stats["students_updated"] += 1
                db.audit(conn, "student.updated", user_id, "student", ref,
                         {"via_upload": job_id, "changes": changed}, request_id)
            else:
                row_changed_something = False
        offer_added = False
        if row["company"]:
            cid = companies.get(row["company"])
            if cid is None:
                cid = conn.execute("INSERT INTO companies(name, tier) VALUES (?,?)",
                                   (row["company"], row["company_tier"])).lastrowid
                companies[row["company"]] = cid
            c = conn.execute(
                "INSERT OR IGNORE INTO offers(student_id, company_id, package_lpa, offer_date,"
                " source_job_id, created_at) VALUES (?,?,?,?,?,?)",
                (existing[ref]["id"], cid, row["package_lpa"], row["offer_date"], job_id, ts))
            if c.rowcount:
                stats["offers_new"] += 1
                offer_added = True
        if not row_changed_something and not offer_added:
            stats["rows_duplicate"] += 1  # everything in this row is already stored
    conn.execute(
        "UPDATE upload_jobs SET students_new=?, students_updated=?, offers_new=?,"
        " rows_duplicate=?, rows_rejected=? WHERE id=?",
        (*stats.values(), job_id))
    db.audit(conn, "upload.completed", user_id, "upload_job", job_id,
             {"filename": filename, **stats}, request_id)
    conn.commit()
    return {"job_id": job_id, "filename": filename, "rows_received": len(df), **stats}

