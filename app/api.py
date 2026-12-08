"""FastAPI service: versioned REST API (/api/v1), health check, OpenAPI docs at /docs.

Run:  uvicorn app.api:app --reload
"""
from __future__ import annotations

import json
import logging
import os
import time
import uuid
from pathlib import Path
from typing import Literal

import pandas as pd
from fastapi import Depends, FastAPI, File, Query, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import analytics as an
from . import auth, config, db, ingest
from .ratelimit import RateLimiter

logging.basicConfig(level=config.LOG_LEVEL, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("placement_api")

app = FastAPI(
    title="Placement Analytics & Insights API",
    version="1.0.0",
    description="Versioned REST API for placement data capture, analytics, forecasting and insights. "
                "Authenticate with header `X-API-Key`.",
)
app.state.db_path = config.DB_PATH
app.state.limiter = RateLimiter(config.RATE_LIMIT_PER_MIN, config.AUTH_FAIL_LIMIT)


# ----------------------------------------------------------------------------- errors


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, details=None):
        self.status, self.code, self.message, self.details = status, code, message, details


def _err(request: Request, status: int, code: str, message: str, details=None):
    rid = getattr(request.state, "request_id", None)
    body = {"error": {"code": code, "message": message, "request_id": rid}}
    if details is not None:
        body["error"]["details"] = details
    return JSONResponse(status_code=status, content=body, headers={"X-Request-ID": rid or ""})


@app.exception_handler(ApiError)
async def _api_error(request: Request, e: ApiError):
    return _err(request, e.status, e.code, e.message, e.details)


@app.exception_handler(RequestValidationError)
async def _validation_error(request: Request, e: RequestValidationError):
    details = [{"loc": list(x["loc"]), "msg": x["msg"]} for x in e.errors()]
    return _err(request, 422, "VALIDATION_ERROR", "Request validation failed", details)


@app.exception_handler(StarletteHTTPException)
async def _http_error(request: Request, e: StarletteHTTPException):
    code = {404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED"}.get(e.status_code, "HTTP_ERROR")
    return _err(request, e.status_code, code, str(e.detail))


@app.exception_handler(Exception)
async def _unhandled(request: Request, e: Exception):
    log.exception("unhandled error request_id=%s", getattr(request.state, "request_id", None))
    return _err(request, 500, "INTERNAL_ERROR", "Unexpected server error")


SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}


def client_ip(request: Request) -> str:
    """The visitor's address. Behind a trusted proxy, the LAST X-Forwarded-For entry is the one the proxy
    itself added; earlier entries come from the visitor and could be forged, so they are ignored."""
    if config.TRUST_PROXY:
        xff = [p.strip() for p in request.headers.get("X-Forwarded-For", "").split(",") if p.strip()]
        if xff:
            return xff[-1]
    return request.client.host if request.client else "unknown"


@app.middleware("http")
async def request_context(request: Request, call_next):
    incoming = request.headers.get("X-Request-ID", "")
    rid = incoming if 0 < len(incoming) <= 64 and incoming.replace("-", "").isalnum() else uuid.uuid4().hex
    request.state.request_id = rid
    t0 = time.perf_counter()
    limiter: RateLimiter = app.state.limiter
    ip = client_ip(request)
    limited = request.url.path.startswith("/api/")
    if limited:
        wait = limiter.auth_failures.retry_after(ip)
        message = "Too many failed sign-ins from this address"
        if not wait:
            ident = limiter.identity(request.headers.get("X-API-Key"), ip)
            wait = limiter.requests.retry_after(ident)
            message = "Too many requests"
        if wait:
            response = _err(request, 429, "RATE_LIMITED", f"{message}; retry in {wait} s",
                            {"retry_after_s": wait})
            response.headers["Retry-After"] = str(wait)
        else:
            limiter.requests.hit(ident)
            response = await call_next(request)
            if response.status_code == 401:
                limiter.auth_failures.hit(ip)
    else:
        response = await call_next(request)
    ms = (time.perf_counter() - t0) * 1000
    for h, v in SECURITY_HEADERS.items():
        response.headers.setdefault(h, v)
    response.headers["X-Request-ID"] = rid
    response.headers["X-Response-Time-ms"] = f"{ms:.1f}"
    log.info("%s %s %s %.1fms rid=%s", request.method, request.url.path, response.status_code, ms, rid)
    return response


# ----------------------------------------------------------------------------- dependencies


def get_conn():
    conn = db.connect(app.state.db_path)
    try:
        yield conn
    finally:
        conn.close()


class Principal(BaseModel):
    id: int
    username: str
    role: str
    request_id: str
    student_id: int | None = None


def current_user(request: Request, conn=Depends(get_conn)) -> Principal:
    user = auth.lookup(conn, request.headers.get("X-API-Key"))
    if user is None:
        raise ApiError(401, "UNAUTHORIZED", "Missing or invalid X-API-Key header")
    return Principal(id=user["id"], username=user["username"], role=user["role"],
                     request_id=request.state.request_id, student_id=user["student_id"])


def require(perm: str):
    def dep(user: Principal = Depends(current_user)) -> Principal:
        if not auth.has_perm(user.role, perm):
            raise ApiError(403, "FORBIDDEN", f"Role '{user.role}' lacks permission '{perm}'")
        return user
    return dep


def page(limit: int = Query(50, ge=1, le=200), offset: int = Query(0, ge=0)):
    return {"limit": limit, "offset": offset}


Dept = Literal["CSE", "AIML", "DS", "IT", "ECE", "EEE", "MECH", "CIVIL", "BIOTECH"]


def _frames(conn, batch_year=None, department=None, completed_only=True):
    cfg = db.get_config(conn)
    df = an.load_frame(conn)
    if completed_only:
        df = an.completed(df, int(cfg["current_batch_year"]))
    df = an.apply_filters(df, batch_year, department)
    return df, cfg


# ----------------------------------------------------------------------------- health


@app.get("/health", tags=["system"])
def health(conn=Depends(get_conn)):
    try:
        n = conn.execute("SELECT COUNT(*) FROM students").fetchone()[0]
        ver = conn.execute("PRAGMA user_version").fetchone()[0]
        return {"status": "ok", "database": "ok", "schema_version": ver, "students": n,
                "api_version": app.version}
    except Exception as e:  # noqa: BLE001
        return JSONResponse(status_code=503, content={"status": "degraded", "database": str(e)})


v1 = "/api/v1"


@app.get(f"{v1}/me", tags=["auth"])
def me(user: Principal = Depends(current_user)):
    return {"username": user.username, "role": user.role,
            "permissions": sorted(auth.ROLE_PERMISSIONS[user.role])}


@app.get(f"{v1}/me/status", tags=["auth"])
def my_status(user: Principal = Depends(require("read:self")), conn=Depends(get_conn)):
    """A student's own placement status. The student id comes from the key, never from the request,
    so one student can never read another's record."""
    s = conn.execute("SELECT * FROM students WHERE id=?", (user.student_id,)).fetchone()
    if s is None:
        raise ApiError(404, "NOT_FOUND", "No student record is linked to this account")
    offers = [dict(o) for o in conn.execute(
        "SELECT c.name AS company, c.tier, o.package_lpa, o.offer_date FROM offers o "
        "JOIN companies c ON c.id=o.company_id WHERE o.student_id=? ORDER BY o.package_lpa DESC", (s["id"],))]
    df, cfg = _frames(conn)
    current = int(cfg["current_batch_year"])
    min_cell = int(cfg["min_cell_size"])
    dept = df[df.department == s["department"]]
    band = str(pd.cut([s["cgpa"]], an.CGPA_BANDS, labels=an.CGPA_LABELS, right=False)[0])
    band_df = df[df.cgpa_band == band]

    def rate(g):
        return round(float(g["placed"].mean()), 4) if len(g) >= min_cell else None

    placed = bool(offers)
    tips = []
    if s["backlogs"]:
        tips.append({"key": "backlogs", "text": f"Clear your {s['backlogs']} backlog{'s' if s['backlogs'] > 1 else ''}. "
                     "Many companies only accept students with none."})
    if not s["internships"]:
        tips.append({"key": "internships", "text": "Try to do at least one internship. Students with one get placed more often."})
    apt_med = df["aptitude_score"].median()
    if s["aptitude_score"] is not None and apt_med == apt_med and s["aptitude_score"] < apt_med:
        tips.append({"key": "aptitude", "text": f"Practise aptitude tests. Your score is {s['aptitude_score']}; "
                     f"the middle score is {int(apt_med)}."})
    if s["projects"] < 2:
        tips.append({"key": "projects", "text": "Build one or two projects you can show in interviews."})
    if not tips:
        tips.append({"key": "keep", "text": "Your profile is strong. Keep practising for interviews and apply widely."})
    return {
        "student_ref": s["student_ref"], "batch_year": s["batch_year"], "department": s["department"],
        "season": "in_progress" if s["batch_year"] >= current else "completed",
        "placed": placed, "offers": offers,
        "best_package_lpa": max((o["package_lpa"] for o in offers), default=None),
        "profile": {k: s[k] for k in ("cgpa", "backlogs", "internships", "certifications", "projects",
                                      "aptitude_score", "communication_score")},
        "cgpa_band": band,
        "comparison": {"overall_rate": rate(df), "department_rate": rate(dept), "cgpa_band_rate": rate(band_df),
                       "batches": sorted(int(b) for b in df["batch_year"].unique())},
        "tips": [] if placed else tips[:3],
    }


@app.get(f"{v1}/demo/accounts", tags=["auth"], include_in_schema=False)
def demo_accounts(request: Request):
    """One-click demo sign-in.
    PA_DEMO_LOGIN=1      -> all demo accounts, but only for a caller on this machine (local development).
    PA_DEMO_LOGIN=public -> anyone may use the officer, coordinator and student demo accounts (a hosted demo
                            with sample data). The administrator key is never handed out this way."""
    mode = os.environ.get("PA_DEMO_LOGIN", "0")
    local = client_ip(request) in ("127.0.0.1", "::1", "localhost", "testclient")
    if not (mode == "public" or (mode == "1" and local)):
        raise ApiError(404, "NOT_FOUND", "Demo sign-in is disabled")
    roles = [("Placement officer", "analyst", "PA_ANALYST_KEY"), ("Department coordinator", "viewer", "PA_VIEWER_KEY"),
             ("CDC administrator", "admin", "PA_ADMIN_KEY"), ("Student", "student", "PA_STUDENT_KEY")]
    if mode == "public":
        roles = [r for r in roles if r[1] != "admin"]
    return {"items": [{"label": l, "role": r, "key": os.environ[v]} for l, r, v in roles if os.environ.get(v)]}


# ----------------------------------------------------------------------------- uploads


@app.post(f"{v1}/uploads", tags=["data capture"], status_code=201)
async def upload(file: UploadFile = File(...), user: Principal = Depends(require("upload")),
                 conn=Depends(get_conn)):
    content = await file.read(config.MAX_UPLOAD_BYTES + 1)
    if len(content) > config.MAX_UPLOAD_BYTES:
        raise ApiError(413, "FILE_TOO_LARGE", f"File exceeds {config.MAX_UPLOAD_BYTES} bytes")
    if not (file.filename or "").lower().endswith(".csv"):
        raise ApiError(415, "UNSUPPORTED_FILE", "Only .csv files are accepted")
    try:
        return ingest.ingest(conn, content, file.filename, user.id, user.request_id)
    except ingest.SchemaError as e:
        raise ApiError(400, "INVALID_CSV", str(e))


@app.get(f"{v1}/uploads", tags=["data capture"])
def list_uploads(p=Depends(page), user=Depends(require("read:uploads")), conn=Depends(get_conn)):
    total = conn.execute("SELECT COUNT(*) FROM upload_jobs").fetchone()[0]
    rows = conn.execute("SELECT * FROM upload_jobs ORDER BY id DESC LIMIT ? OFFSET ?",
                        (p["limit"], p["offset"])).fetchall()
    return {"items": [dict(r) for r in rows], "total": total, **p}


@app.get(f"{v1}/uploads/{{job_id}}", tags=["data capture"])
def get_upload(job_id: int, user=Depends(require("read:uploads")), conn=Depends(get_conn)):
    job = conn.execute("SELECT * FROM upload_jobs WHERE id=?", (job_id,)).fetchone()
    if not job:
        raise ApiError(404, "NOT_FOUND", f"Upload job {job_id} not found")
    rej = conn.execute("SELECT row_number, errors, raw FROM rejected_rows WHERE job_id=? ORDER BY row_number",
                       (job_id,)).fetchall()
    return {**dict(job), "rejected_rows": [
        {"row_number": r["row_number"], "errors": json.loads(r["errors"]), "raw": json.loads(r["raw"])}
        for r in rej]}


# ----------------------------------------------------------------------------- students


class StudentIn(BaseModel):
    student_ref: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_-]+$")
    batch_year: int = Field(ge=2000, le=2100)
    department: Dept
    cgpa: float = Field(ge=0, le=10)
    tenth_pct: float | None = Field(None, ge=0, le=100)
    twelfth_pct: float | None = Field(None, ge=0, le=100)
    backlogs: int = Field(0, ge=0, le=50)
    internships: int = Field(0, ge=0, le=20)
    certifications: int = Field(0, ge=0, le=50)
    projects: int = Field(0, ge=0, le=50)
    aptitude_score: int | None = Field(None, ge=0, le=100)
    communication_score: int | None = Field(None, ge=0, le=100)


class StudentPatch(BaseModel):
    cgpa: float | None = Field(None, ge=0, le=10)
    backlogs: int | None = Field(None, ge=0, le=50)
    internships: int | None = Field(None, ge=0, le=20)
    certifications: int | None = Field(None, ge=0, le=50)
    projects: int | None = Field(None, ge=0, le=50)
    aptitude_score: int | None = Field(None, ge=0, le=100)
    communication_score: int | None = Field(None, ge=0, le=100)


class OfferIn(BaseModel):
    company: str = Field(min_length=1, max_length=100)
    company_tier: Literal["Super Dream", "Dream", "Mass"]
    package_lpa: float = Field(gt=0.5, lt=200)
    offer_date: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")


def _student(conn, ref: str):
    s = conn.execute("SELECT * FROM students WHERE student_ref=?", (ref.upper(),)).fetchone()
    if not s:
        raise ApiError(404, "NOT_FOUND", f"Student {ref} not found")
    return s


@app.get(f"{v1}/students", tags=["students"])
def list_students(p=Depends(page), batch_year: int | None = None, department: Dept | None = None,
                  placed: bool | None = None, user=Depends(require("read:students")),
                  conn=Depends(get_conn)):
    where, args = ["1=1"], []
    if batch_year is not None:
        where.append("s.batch_year = ?"); args.append(batch_year)
    if department:
        where.append("s.department = ?"); args.append(department)
    having = ""
    if placed is not None:
        having = "HAVING COUNT(o.id) > 0" if placed else "HAVING COUNT(o.id) = 0"
    base = (f"FROM students s LEFT JOIN offers o ON o.student_id = s.id WHERE {' AND '.join(where)} "
            f"GROUP BY s.id {having}")
    total = conn.execute(f"SELECT COUNT(*) FROM (SELECT s.id {base})", args).fetchone()[0]
    rows = conn.execute(
        f"SELECT s.*, COUNT(o.id) AS n_offers, MAX(o.package_lpa) AS best_package {base} "
        "ORDER BY s.student_ref LIMIT ? OFFSET ?", (*args, p["limit"], p["offset"])).fetchall()
    return {"items": [dict(r) for r in rows], "total": total, **p}


@app.get(f"{v1}/students/{{ref}}", tags=["students"])
def get_student(ref: str, user=Depends(require("read:students")), conn=Depends(get_conn)):
    s = _student(conn, ref)
    offers = conn.execute(
        "SELECT o.id, c.name AS company, c.tier, o.package_lpa, o.offer_date FROM offers o "
        "JOIN companies c ON c.id=o.company_id WHERE o.student_id=? ORDER BY o.offer_date", (s["id"],)).fetchall()
    return {**dict(s), "offers": [dict(o) for o in offers]}


@app.post(f"{v1}/students", tags=["students"], status_code=201)
def create_student(body: StudentIn, user: Principal = Depends(require("write:students")),
                   conn=Depends(get_conn)):
    ref = body.student_ref.upper()
    if conn.execute("SELECT 1 FROM students WHERE student_ref=?", (ref,)).fetchone():
        raise ApiError(409, "DUPLICATE", f"Student {ref} already exists")
    data = body.model_dump()
    data["student_ref"] = ref
    cols = list(data)
    ts = db.now()
    conn.execute(f"INSERT INTO students({', '.join(cols)}, created_at, updated_at) "
                 f"VALUES ({', '.join('?' * len(cols))}, ?, ?)", (*data.values(), ts, ts))
    db.audit(conn, "student.created", user.id, "student", ref, None, user.request_id)
    conn.commit()
    return get_student(ref, user, conn)


@app.patch(f"{v1}/students/{{ref}}", tags=["students"])
def update_student(ref: str, body: StudentPatch, user: Principal = Depends(require("write:students")),
                   conn=Depends(get_conn)):
    s = _student(conn, ref)
    changes = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    if not changes:
        raise ApiError(400, "NO_CHANGES", "No updatable fields supplied")
    conn.execute(f"UPDATE students SET {', '.join(k + ' = ?' for k in changes)}, updated_at=? WHERE id=?",
                 (*changes.values(), db.now(), s["id"]))
    db.audit(conn, "student.updated", user.id, "student", s["student_ref"],
             {k: [s[k], v] for k, v in changes.items()}, user.request_id)
    conn.commit()
    return get_student(ref, user, conn)


@app.post(f"{v1}/students/{{ref}}/offers", tags=["students"], status_code=201)
def add_offer(ref: str, body: OfferIn, user: Principal = Depends(require("write:students")),
              conn=Depends(get_conn)):
    s = _student(conn, ref)
    c = conn.execute("SELECT id FROM companies WHERE name=?", (body.company,)).fetchone()
    cid = c["id"] if c else conn.execute("INSERT INTO companies(name, tier) VALUES (?,?)",
                                         (body.company, body.company_tier)).lastrowid
    if conn.execute("SELECT 1 FROM offers WHERE student_id=? AND company_id=?", (s["id"], cid)).fetchone():
        raise ApiError(409, "DUPLICATE", "This student already has an offer from that company")
    conn.execute("INSERT INTO offers(student_id, company_id, package_lpa, offer_date, created_at) "
                 "VALUES (?,?,?,?,?)", (s["id"], cid, body.package_lpa, body.offer_date, db.now()))
    db.audit(conn, "offer.created", user.id, "student", s["student_ref"], body.model_dump(), user.request_id)
    conn.commit()
    return get_student(ref, user, conn)


# ----------------------------------------------------------------------------- analytics


@app.get(f"{v1}/analytics/summary", tags=["analytics"])
def analytics_summary(batch_year: int | None = None, department: Dept | None = None,
                      user=Depends(require("read:aggregates")), conn=Depends(get_conn)):
    df, cfg = _frames(conn, batch_year, department)
    offers = an.apply_filters(an.load_offers(conn), batch_year, department)
    offers = offers[offers["batch_year"] < int(cfg["current_batch_year"])]
    out = an.summary(df, offers)
    cur = an.apply_filters(an.load_frame(conn), None, department)
    cur = cur[cur.batch_year == int(cfg["current_batch_year"])]
    out["current_batch"] = {"batch_year": int(cfg["current_batch_year"]), "students": len(cur),
                            "placed_so_far": int(cur["placed"].sum())}
    return out


@app.get(f"{v1}/analytics/breakdown", tags=["analytics"])
def analytics_breakdown(by: Literal["department", "batch_year", "cgpa_band", "internship_group",
                                    "backlog_group"] = "department",
                        batch_year: int | None = None, department: Dept | None = None,
                        user=Depends(require("read:aggregates")), conn=Depends(get_conn)):
    df, cfg = _frames(conn, batch_year, department)
    return {"by": by, "min_cell_size": int(cfg["min_cell_size"]),
            "groups": an.breakdown(df, by, int(cfg["min_cell_size"]))}


@app.get(f"{v1}/analytics/trend-by", tags=["analytics"])
def analytics_trend_by(by: Literal["department", "internship_group", "backlog_group", "cgpa_band"] = "department",
                       user=Depends(require("read:aggregates")), conn=Depends(get_conn)):
    """Placement rate per batch for each group (small multiples)."""
    df, cfg = _frames(conn)
    min_cell = int(cfg["min_cell_size"])
    out = []
    for key, g in df.groupby(by, sort=True):
        pts = []
        for year, gy in g.groupby("batch_year", sort=True):
            n, k = len(gy), int(gy["placed"].sum())
            if n < min_cell:
                pts.append({"batch_year": int(year), "students": n, "suppressed": True})
                continue
            lo, hi = an.wilson(k, n)
            pts.append({"batch_year": int(year), "students": n, "suppressed": False,
                        "rate": round(k / n, 4), "ci95_low": round(lo, 4), "ci95_high": round(hi, 4)})
        out.append({"group": str(key), "students": len(g),
                    "rate": round(float(g["placed"].mean()), 4), "points": pts})
    return {"by": by, "overall_rate": round(float(df["placed"].mean()), 4) if len(df) else None, "groups": out}


@app.get(f"{v1}/analytics/recruiters", tags=["analytics"])
def analytics_recruiters(batch_year: int | None = None, department: Dept | None = None,
                         user=Depends(require("read:aggregates")), conn=Depends(get_conn)):
    off = an.apply_filters(an.load_offers(conn), batch_year, department)
    if off.empty:
        return {"companies": [], "tiers": []}
    comp = (off.groupby(["company", "tier"]).agg(offers=("id", "size"), median_package=("package_lpa", "median"))
            .reset_index().sort_values("offers", ascending=False))
    tiers = off.groupby("tier").agg(offers=("id", "size"), median_package=("package_lpa", "median")).reset_index()
    return {"companies": comp.round(2).to_dict("records"), "tiers": tiers.round(2).to_dict("records")}


@app.get(f"{v1}/analytics/stat-tests", tags=["analytics"])
def analytics_stats(batch_year: int | None = None, user=Depends(require("read:aggregates")),
                    conn=Depends(get_conn)):
    df, _ = _frames(conn, batch_year)
    if len(df) < 30:
        raise ApiError(422, "INSUFFICIENT_DATA", "At least 30 completed-batch students are required")
    return an.stat_tests(df)


@app.get(f"{v1}/analytics/model", tags=["analytics"])
def analytics_model(user=Depends(require("read:aggregates")), conn=Depends(get_conn)):
    df, _ = _frames(conn)
    return an.model_report(an.fit_model(df))


@app.get(f"{v1}/analytics/forecast", tags=["analytics"])
def analytics_forecast(department: Dept | None = None, user=Depends(require("read:aggregates")),
                       conn=Depends(get_conn)):
    df, _ = _frames(conn, None, department)
    return an.forecast(df)


@app.get(f"{v1}/analytics/at-risk", tags=["analytics"])
def analytics_at_risk(department: Dept | None = None, p=Depends(page),
                      user: Principal = Depends(require("read:at_risk")), conn=Depends(get_conn)):
    cfg = db.get_config(conn)
    df = an.load_frame(conn)
    res = an.at_risk(df, int(cfg["current_batch_year"]), float(cfg["at_risk_threshold"]))
    items = res.get("students", [])
    if department:
        items = [s for s in items if s["department"] == department]
    db.audit(conn, "at_risk.viewed", user.id, "report", None, {"department": department}, user.request_id)
    conn.commit()
    return {**{k: v for k, v in res.items() if k != "students"}, "total": len(items),
            "items": items[p["offset"]:p["offset"] + p["limit"]], **p}


# ----------------------------------------------------------------------------- insights (central action)


class InsightRunIn(BaseModel):
    note: str | None = Field(None, max_length=200)


@app.post(f"{v1}/insights/run", tags=["insights"], status_code=201)
def run_insights(body: InsightRunIn | None = None, user: Principal = Depends(require("run:insights")),
                 conn=Depends(get_conn)):
    cfg = db.get_config(conn)
    result = an.generate_insights(an.load_frame(conn), an.load_offers(conn), cfg)
    params = {"config": cfg, "note": body.note if body else None}
    rid = conn.execute(
        "INSERT INTO insight_reports(params, result, created_by, duration_ms, created_at) VALUES (?,?,?,?,?)",
        (json.dumps(params), json.dumps(result, default=str), user.id, result.get("duration_ms"), db.now())).lastrowid
    db.audit(conn, "insights.run", user.id, "insight_report", rid,
             {"n_insights": len(result["insights"])}, user.request_id)
    conn.commit()
    return {"id": rid, "created_by": user.username, **result}


@app.get(f"{v1}/insights", tags=["insights"])
def list_insights(p=Depends(page), user=Depends(require("read:insights")), conn=Depends(get_conn)):
    total = conn.execute("SELECT COUNT(*) FROM insight_reports").fetchone()[0]
    rows = conn.execute(
        "SELECT r.id, r.created_at, r.duration_ms, u.username AS created_by, r.result FROM insight_reports r "
        "LEFT JOIN users u ON u.id=r.created_by ORDER BY r.id DESC LIMIT ? OFFSET ?",
        (p["limit"], p["offset"])).fetchall()
    items = [{"id": r["id"], "created_at": r["created_at"], "created_by": r["created_by"],
              "duration_ms": r["duration_ms"], "n_insights": len(json.loads(r["result"])["insights"])}
             for r in rows]
    return {"items": items, "total": total, **p}


@app.get(f"{v1}/insights/{{report_id}}", tags=["insights"])
def get_insights(report_id: int, user=Depends(require("read:insights")), conn=Depends(get_conn)):
    r = conn.execute("SELECT * FROM insight_reports WHERE id=?", (report_id,)).fetchone()
    if not r:
        raise ApiError(404, "NOT_FOUND", f"Insight report {report_id} not found")
    return {"id": r["id"], "created_at": r["created_at"], "params": json.loads(r["params"]),
            **json.loads(r["result"])}


# ----------------------------------------------------------------------------- feedback / admin


class FeedbackIn(BaseModel):
    page: str = Field(min_length=1, max_length=50)
    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(None, max_length=1000)


@app.post(f"{v1}/feedback", tags=["feedback"], status_code=201)
def post_feedback(body: FeedbackIn, user: Principal = Depends(require("write:feedback")),
                  conn=Depends(get_conn)):
    fid = conn.execute("INSERT INTO feedback(user_id, page, rating, comment, created_at) VALUES (?,?,?,?,?)",
                       (user.id, body.page, body.rating, body.comment, db.now())).lastrowid
    conn.commit()
    return {"id": fid, **body.model_dump()}


@app.get(f"{v1}/feedback", tags=["feedback"])
def list_feedback(p=Depends(page), user=Depends(require("read:feedback")), conn=Depends(get_conn)):
    total = conn.execute("SELECT COUNT(*) FROM feedback").fetchone()[0]
    avg = conn.execute("SELECT AVG(rating) FROM feedback").fetchone()[0]
    rows = conn.execute("SELECT f.*, u.username FROM feedback f LEFT JOIN users u ON u.id=f.user_id "
                        "ORDER BY f.id DESC LIMIT ? OFFSET ?", (p["limit"], p["offset"])).fetchall()
    return {"items": [dict(r) for r in rows], "total": total, "average_rating": avg, **p}


@app.get(f"{v1}/audit", tags=["admin"])
def list_audit(p=Depends(page), action: str | None = Query(None, max_length=50),
               user=Depends(require("admin:audit")), conn=Depends(get_conn)):
    where, args = ("WHERE a.action = ?", [action]) if action else ("", [])
    total = conn.execute(f"SELECT COUNT(*) FROM audit_events a {where}", args).fetchone()[0]
    rows = conn.execute(f"SELECT a.*, u.username FROM audit_events a LEFT JOIN users u ON u.id=a.user_id "
                        f"{where} ORDER BY a.id DESC LIMIT ? OFFSET ?", (*args, p["limit"], p["offset"])).fetchall()
    return {"items": [dict(r) for r in rows], "total": total, **p}


@app.get(f"{v1}/config", tags=["admin"])
def read_config(user=Depends(require("admin:config")), conn=Depends(get_conn)):
    return db.get_config(conn)


class ConfigIn(BaseModel):
    current_batch_year: int | None = Field(None, ge=2000, le=2100)
    min_cell_size: int | None = Field(None, ge=1, le=100)
    significance_level: float | None = Field(None, gt=0, lt=0.5)
    at_risk_threshold: float | None = Field(None, gt=0, lt=1)
    audit_retention_days: int | None = Field(None, ge=30, le=3650)


@app.put(f"{v1}/config", tags=["admin"])
def update_config(body: ConfigIn, user: Principal = Depends(require("admin:config")), conn=Depends(get_conn)):
    changes = {k: str(v) for k, v in body.model_dump(exclude_none=True).items()}
    if not changes:
        raise ApiError(400, "NO_CHANGES", "No config values supplied")
    old = db.get_config(conn)
    for k, v in changes.items():
        conn.execute("UPDATE app_config SET value=?, updated_by=?, updated_at=? WHERE key=?",
                     (v, user.id, db.now(), k))
    db.audit(conn, "config.updated", user.id, "config", None,
             {k: [old.get(k), v] for k, v in changes.items()}, user.request_id)
    conn.commit()
    return db.get_config(conn)


class UserIn(BaseModel):
    username: str = Field(min_length=3, max_length=40, pattern=r"^[a-z0-9_.-]+$")
    role: Literal["admin", "analyst", "viewer", "student"]
    student_ref: str | None = Field(None, max_length=32, description="Required for role 'student'")


@app.get(f"{v1}/users", tags=["admin"])
def list_users(user=Depends(require("admin:users")), conn=Depends(get_conn)):
    return {"items": [dict(r) for r in conn.execute(
        "SELECT u.id, u.username, u.role, u.active, u.created_at, s.student_ref FROM users u "
        "LEFT JOIN students s ON s.id=u.student_id ORDER BY u.id")]}


@app.post(f"{v1}/users", tags=["admin"], status_code=201)
def create_user(body: UserIn, user: Principal = Depends(require("admin:users")), conn=Depends(get_conn)):
    if conn.execute("SELECT 1 FROM users WHERE username=?", (body.username,)).fetchone():
        raise ApiError(409, "DUPLICATE", "Username already exists")
    sid = None
    if body.role == "student":
        if not body.student_ref:
            raise ApiError(400, "STUDENT_REF_REQUIRED", "A student account must name the student's register number")
        sid = _student(conn, body.student_ref.upper())["id"]
        if conn.execute("SELECT 1 FROM users WHERE student_id=?", (sid,)).fetchone():
            raise ApiError(409, "DUPLICATE", "This student already has an account")
    elif body.student_ref:
        raise ApiError(400, "STUDENT_REF_NOT_ALLOWED", "Only student accounts are linked to a register number")
    key = auth.create_user(conn, body.username, body.role, student_id=sid)
    db.audit(conn, "user.created", user.id, "user", body.username,
             {"role": body.role, "student_ref": body.student_ref.upper() if body.student_ref else None}, user.request_id)
    conn.commit()
    return {"username": body.username, "role": body.role, "api_key": key,
            "notice": "Store this key now; it is not retrievable later."}


@app.patch(f"{v1}/users/{{username}}/deactivate", tags=["admin"])
def deactivate_user(username: str, user: Principal = Depends(require("admin:users")), conn=Depends(get_conn)):
    if username == user.username:
        raise ApiError(400, "SELF_DEACTIVATION", "Admins cannot deactivate themselves")
    cur = conn.execute("UPDATE users SET active=0 WHERE username=?", (username,))
    if not cur.rowcount:
        raise ApiError(404, "NOT_FOUND", "User not found")
    db.audit(conn, "user.deactivated", user.id, "user", username, None, user.request_id)
    conn.commit()
    return {"username": username, "active": False}


# ----------------------------------------------------------------------------- web frontend (built SPA)

FRONTEND_DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith(("api/", "docs", "redoc", "openapi.json", "health")):
            raise ApiError(404, "NOT_FOUND", "Not Found")
        f = FRONTEND_DIST / path
        if path and f.is_file() and FRONTEND_DIST in f.resolve().parents:
            return FileResponse(f)
        return FileResponse(FRONTEND_DIST / "index.html")
