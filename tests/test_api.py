"""Integration, negative/security and end-to-end tests against the FastAPI app."""
import io

import pandas as pd
import pytest

from conftest import H

V = "/api/v1"


# ---------------------------------------------------------------- health & auth

def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["status"] == "ok" and r.json()["students"] > 1000
    assert r.headers["X-Request-ID"]


def test_missing_key_is_401_with_error_envelope(client):
    r = client.get(f"{V}/analytics/summary")
    assert r.status_code == 401
    err = r.json()["error"]
    assert err["code"] == "UNAUTHORIZED" and err["request_id"] == r.headers["X-Request-ID"]


def test_wrong_key_is_401(client):
    assert client.get(f"{V}/me", headers={"X-API-Key": "nope"}).status_code == 401


def test_request_id_is_echoed(client):
    r = client.get("/health", headers={"X-Request-ID": "abc-123"})
    assert r.headers["X-Request-ID"] == "abc-123"


def test_request_id_injection_is_replaced(client):
    r = client.get("/health", headers={"X-Request-ID": "<script>alert(1)</script>"})
    assert r.headers["X-Request-ID"] != "<script>alert(1)</script>"


@pytest.mark.parametrize("path,method", [
    (f"{V}/students", "get"), (f"{V}/analytics/at-risk", "get"), (f"{V}/insights/run", "post"),
    (f"{V}/audit", "get"), (f"{V}/config", "get"), (f"{V}/users", "get"), (f"{V}/uploads", "get"),
])
def test_viewer_cannot_access_restricted(client, path, method):
    r = getattr(client, method)(path, headers=H("viewer"))
    assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN"


@pytest.mark.parametrize("path", [f"{V}/audit", f"{V}/config", f"{V}/users", f"{V}/feedback"])
def test_analyst_cannot_access_admin(client, path):
    assert client.get(path, headers=H("analyst")).status_code == 403


def test_viewer_can_read_aggregates(client):
    for p in ["summary", "breakdown", "forecast", "stat-tests", "model", "recruiters"]:
        assert client.get(f"{V}/analytics/{p}", headers=H("viewer")).status_code == 200, p


def test_deactivated_user_loses_access(client):
    r = client.post(f"{V}/users", headers=H("admin"), json={"username": "temp_user", "role": "viewer"})
    key = r.json()["api_key"]
    assert client.get(f"{V}/me", headers={"X-API-Key": key}).status_code == 200
    client.patch(f"{V}/users/temp_user/deactivate", headers=H("admin"))
    assert client.get(f"{V}/me", headers={"X-API-Key": key}).status_code == 401


# ---------------------------------------------------------------- analytics

def test_summary_values(client):
    s = client.get(f"{V}/analytics/summary", headers=H("viewer")).json()
    assert 0 < s["placement_rate"] < 1
    lo, hi = s["placement_rate_ci95"]
    assert lo < s["placement_rate"] < hi
    assert s["current_batch"]["batch_year"] == 2027


def test_summary_filter_validation(client):
    r = client.get(f"{V}/analytics/summary?department=ARCH", headers=H("viewer"))
    assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_breakdown_dimensions(client):
    for by in ["department", "batch_year", "cgpa_band", "internship_group", "backlog_group"]:
        g = client.get(f"{V}/analytics/breakdown?by={by}", headers=H("viewer")).json()["groups"]
        assert len(g) >= 2
    assert client.get(f"{V}/analytics/breakdown?by=password", headers=H("viewer")).status_code == 422


def test_forecast_and_model(client):
    f = client.get(f"{V}/analytics/forecast", headers=H("viewer")).json()
    assert f["available"] and f["target_batch"] == 2027
    assert f["interval_approx_95"][0] <= f["forecast_rate"] <= f["interval_approx_95"][1]
    m = client.get(f"{V}/analytics/model", headers=H("viewer")).json()
    assert m["cv_auc"] > m["baseline_auc"]


def test_at_risk_is_audited_and_has_notice(client):
    r = client.get(f"{V}/analytics/at-risk?limit=5", headers=H("analyst")).json()
    assert r["available"] and len(r["items"]) <= 5 and "not for eligibility" in r["notice"]
    probs = [s["probability"] for s in r["items"]]
    assert probs == sorted(probs)
    a = client.get(f"{V}/audit?action=at_risk.viewed", headers=H("admin")).json()
    assert a["total"] == 1


def test_empty_database_states(empty_client):
    s = empty_client.get(f"{V}/analytics/summary", headers=H("viewer")).json()
    assert s["students"] == 0 and s["placement_rate"] is None
    assert empty_client.get(f"{V}/analytics/forecast", headers=H("viewer")).json()["available"] is False
    assert empty_client.get(f"{V}/analytics/stat-tests", headers=H("viewer")).status_code == 422
    r = empty_client.post(f"{V}/insights/run", headers=H("analyst")).json()
    assert r["insights"] == [] and "warning" in r


# ---------------------------------------------------------------- students & pagination

def test_pagination(client):
    a = client.get(f"{V}/students?limit=10&offset=0", headers=H("analyst")).json()
    b = client.get(f"{V}/students?limit=10&offset=10", headers=H("analyst")).json()
    assert len(a["items"]) == 10 and a["total"] > 1000
    assert {x["student_ref"] for x in a["items"]}.isdisjoint({x["student_ref"] for x in b["items"]})
    assert client.get(f"{V}/students?limit=1000", headers=H("analyst")).status_code == 422


def test_filters_and_sql_injection_attempt(client):
    r = client.get(f"{V}/students", params={"batch_year": "2025 OR 1=1"}, headers=H("analyst"))
    assert r.status_code == 422
    r = client.get(f"{V}/students/x' OR '1'='1", headers=H("analyst"))
    assert r.status_code == 404
    placed = client.get(f"{V}/students?placed=true&batch_year=2025&limit=200", headers=H("analyst")).json()
    assert all(s["n_offers"] > 0 and s["batch_year"] == 2025 for s in placed["items"])


def test_student_crud_and_offer(client):
    body = {"student_ref": "TEST001", "batch_year": 2026, "department": "IT", "cgpa": 7.9}
    assert client.post(f"{V}/students", json=body, headers=H("analyst")).status_code == 201
    r = client.post(f"{V}/students", json=body, headers=H("analyst"))
    assert r.status_code == 409 and r.json()["error"]["code"] == "DUPLICATE"
    r = client.patch(f"{V}/students/TEST001", json={"internships": 2}, headers=H("analyst"))
    assert r.json()["internships"] == 2
    offer = {"company": "Acme Ltd", "company_tier": "Dream", "package_lpa": 6.0, "offer_date": "2026-01-10"}
    r = client.post(f"{V}/students/TEST001/offers", json=offer, headers=H("analyst"))
    assert r.status_code == 201 and len(r.json()["offers"]) == 1
    assert client.post(f"{V}/students/TEST001/offers", json=offer, headers=H("analyst")).status_code == 409
    audit = client.get(f"{V}/audit?action=student.updated", headers=H("admin")).json()
    assert audit["total"] >= 1


def test_student_create_validation(client):
    r = client.post(f"{V}/students", json={"student_ref": "X1!", "batch_year": 2026, "department": "IT", "cgpa": 12},
                    headers=H("analyst"))
    assert r.status_code == 422
    locs = {d["loc"][-1] for d in r.json()["error"]["details"]}
    assert {"student_ref", "cgpa"} <= locs


# ---------------------------------------------------------------- uploads

def _csv(df):
    return {"file": ("u.csv", df.to_csv(index=False).encode(), "text/csv")}


def test_upload_duplicate_handling(client, sample_csv):
    r = client.post(f"{V}/uploads", files={"file": ("again.csv", sample_csv, "text/csv")}, headers=H("analyst"))
    j = r.json()
    assert r.status_code == 201
    assert j["students_new"] == 0 and j["offers_new"] == 0 and j["rows_duplicate"] == j["rows_received"]


def test_upload_messy_file(client):
    from scripts.generate_data import generate, make_messy
    messy = make_messy(generate(42))
    j = client.post(f"{V}/uploads", files=_csv(messy), headers=H("analyst")).json()
    assert j["rows_rejected"] == 6
    assert j["students_new"] == 5
    assert j["rows_duplicate"] >= 3
    d = client.get(f"{V}/uploads/{j['job_id']}", headers=H("analyst")).json()
    assert len(d["rejected_rows"]) == 6 and all(r["errors"] for r in d["rejected_rows"])


def test_upload_updates_changed_student(client):
    df = pd.DataFrame([{"student_ref": "RA2111003010001", "batch_year": 2025, "department": "CSE", "cgpa": 9.9,
                        "backlogs": 0, "internships": 3}])
    j = client.post(f"{V}/uploads", files=_csv(df), headers=H("analyst")).json()
    assert j["students_updated"] == 1
    assert client.get(f"{V}/students/RA2111003010001", headers=H("analyst")).json()["cgpa"] == 9.9


@pytest.mark.parametrize("content,name,status,code", [
    (b"a,b\n1,2\n", "x.csv", 400, "INVALID_CSV"),
    (b"student_ref,batch_year,department,cgpa\n", "x.txt", 415, "UNSUPPORTED_FILE"),
])
def test_upload_rejections(client, content, name, status, code):
    r = client.post(f"{V}/uploads", files={"file": (name, content, "text/csv")}, headers=H("analyst"))
    assert r.status_code == status and r.json()["error"]["code"] == code


def test_upload_too_large(client, monkeypatch):
    from app import config
    monkeypatch.setattr(config, "MAX_UPLOAD_BYTES", 100)
    r = client.post(f"{V}/uploads", files={"file": ("big.csv", b"x" * 500, "text/csv")}, headers=H("analyst"))
    assert r.status_code == 413


def test_formula_injection_kept_as_text(client):
    df = pd.DataFrame([{"student_ref": "S2026EVIL1", "batch_year": 2026, "department": "IT", "cgpa": 7,
                        "company": "=HYPERLINK(\"x\")", "company_tier": "Mass", "package_lpa": 3.5}])
    j = client.post(f"{V}/uploads", files=_csv(df), headers=H("analyst")).json()
    assert j["offers_new"] == 1  # stored as plain text, never evaluated


# ---------------------------------------------------------------- end-to-end journey

def test_end_to_end_officer_journey(client):
    """Officer uploads new data -> runs insights -> reviewer reads report -> feedback -> admin audits."""
    new = pd.DataFrame([{"student_ref": f"S2026E2E{i:02d}", "batch_year": 2026, "department": "MECH",
                         "cgpa": 6.0 + i * 0.1, "backlogs": 2, "internships": 0, "aptitude_score": 40}
                        for i in range(10)])
    up = client.post(f"{V}/uploads", files=_csv(new), headers=H("analyst")).json()
    assert up["students_new"] == 10
    run = client.post(f"{V}/insights/run", json={"note": "e2e"}, headers=H("analyst"))
    assert run.status_code == 201
    rid = run.json()["id"]
    cats = {i["category"] for i in run.json()["insights"]}
    assert {"backlogs_effect", "current_batch_risk"} <= cats
    rep = client.get(f"{V}/insights/{rid}", headers=H("viewer")).json()
    assert rep["params"]["note"] == "e2e" and rep["insights"]
    assert client.get(f"{V}/insights", headers=H("viewer")).json()["total"] == 1
    assert client.post(f"{V}/feedback", json={"page": "Insights", "rating": 4}, headers=H("viewer")).status_code == 201
    fb = client.get(f"{V}/feedback", headers=H("admin")).json()
    assert fb["total"] == 1 and fb["average_rating"] == 4
    actions = {a["action"] for a in client.get(f"{V}/audit?limit=200", headers=H("admin")).json()["items"]}
    assert {"upload.completed", "insights.run"} <= actions


def test_config_update_changes_behaviour(client):
    r = client.put(f"{V}/config", json={"min_cell_size": 100}, headers=H("admin"))
    assert r.json()["min_cell_size"] == "100"
    g = client.get(f"{V}/analytics/breakdown?by=cgpa_band&batch_year=2025&department=BIOTECH", headers=H("viewer")).json()["groups"]
    assert all(x["suppressed"] for x in g)
    assert client.put(f"{V}/config", json={"at_risk_threshold": 5}, headers=H("admin")).status_code == 422


def test_unknown_route_uses_error_envelope(client):
    r = client.get(f"{V}/nope", headers=H("admin"))
    assert r.status_code == 404 and r.json()["error"]["code"] == "NOT_FOUND"
