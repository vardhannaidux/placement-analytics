"""Student accounts: a student sees only their own record, and nothing that belongs to anyone else."""
import sqlite3

import pytest

from conftest import H

from app import auth, db

V = "/api/v1"


def _demo_ref(client):
    return client.get(f"{V}/me/status", headers=H("student")).json()["student_ref"]


def test_student_me_has_only_self_permissions(client):
    r = client.get(f"{V}/me", headers=H("student"))
    assert r.status_code == 200
    assert r.json()["role"] == "student"
    assert r.json()["permissions"] == ["read:self", "write:feedback"]


def test_student_sees_own_status(client):
    r = client.get(f"{V}/me/status", headers=H("student"))
    assert r.status_code == 200
    d = r.json()
    # the demo student is an unplaced student in the batch still in progress
    assert d["season"] == "in_progress" and d["placed"] is False and d["offers"] == []
    assert d["student_ref"].startswith("RA") and d["batch_year"] == 2027
    assert set(d["profile"]) == {"cgpa", "backlogs", "internships", "certifications", "projects",
                                 "aptitude_score", "communication_score"}
    assert 0 < d["comparison"]["overall_rate"] < 1
    assert 0 < d["comparison"]["department_rate"] < 1
    assert 1 <= len(d["tips"]) <= 3 and all(t["text"] for t in d["tips"])
    # matches what staff see for the same register number
    staff = client.get(f"{V}/students/{d['student_ref']}", headers=H("analyst")).json()
    assert staff["cgpa"] == d["profile"]["cgpa"] and staff["department"] == d["department"]


@pytest.mark.parametrize("path", [
    "/analytics/summary", "/analytics/breakdown?by=department", "/analytics/at-risk", "/students",
    "/students/RA2211003010001", "/insights", "/uploads", "/audit", "/users", "/feedback", "/config",
])
def test_student_cannot_read_anything_else(client, path):
    assert client.get(f"{V}{path}", headers=H("student")).status_code == 403


def test_student_cannot_write_staff_data(client):
    ref = _demo_ref(client)
    assert client.patch(f"{V}/students/{ref}", json={"cgpa": 9.9}, headers=H("student")).status_code == 403
    assert client.post(f"{V}/students/{ref}/offers", headers=H("student"), json={
        "company": "Zoho", "company_tier": "Dream", "package_lpa": 8.4}).status_code == 403
    assert client.post(f"{V}/insights/run", json={}, headers=H("student")).status_code == 403


def test_student_status_ignores_any_ref_in_the_request(client):
    # there is no way to ask for someone else's record: the record comes from the key alone
    mine = _demo_ref(client)
    r = client.get(f"{V}/me/status?student_ref=RA0000000000000", headers=H("student"))
    assert r.json()["student_ref"] == mine


@pytest.mark.parametrize("role", ["viewer", "analyst", "admin"])
def test_staff_have_no_personal_status(client, role):
    assert client.get(f"{V}/me/status", headers=H(role)).status_code == 403


def test_student_can_send_feedback(client):
    r = client.post(f"{V}/feedback", json={"page": "My status", "rating": 5, "comment": "clear"}, headers=H("student"))
    assert r.status_code == 201


def test_admin_issues_student_key_for_placed_student(client):
    placed = client.get(f"{V}/students?placed=true&limit=1", headers=H("admin")).json()["items"][0]["student_ref"]
    r = client.post(f"{V}/users", json={"username": "s.placed", "role": "student", "student_ref": placed.lower()},
                    headers=H("admin"))
    assert r.status_code == 201
    key = r.json()["api_key"]
    d = client.get(f"{V}/me/status", headers={"X-API-Key": key}).json()
    assert d["student_ref"] == placed and d["placed"] is True and d["offers"] and d["tips"] == []
    assert d["best_package_lpa"] == max(o["package_lpa"] for o in d["offers"])
    users = client.get(f"{V}/users", headers=H("admin")).json()["items"]
    assert any(u["username"] == "s.placed" and u["student_ref"] == placed for u in users)
    # one account per student
    again = client.post(f"{V}/users", json={"username": "s.other", "role": "student", "student_ref": placed},
                        headers=H("admin"))
    assert again.status_code == 409
    # the student account can be switched off like any other
    assert client.patch(f"{V}/users/s.placed/deactivate", headers=H("admin")).status_code == 200
    assert client.get(f"{V}/me/status", headers={"X-API-Key": key}).status_code == 401


@pytest.mark.parametrize("body,code", [
    ({"username": "s.none", "role": "student"}, 400),
    ({"username": "s.ghost", "role": "student", "student_ref": "RA9999999999999"}, 404),
    ({"username": "v.linked", "role": "viewer", "student_ref": "RA2211003010001"}, 400),
])
def test_student_account_validation(client, body, code):
    assert client.post(f"{V}/users", json=body, headers=H("admin")).status_code == code


def test_only_admin_issues_student_keys(client):
    ref = _demo_ref(client)
    r = client.post(f"{V}/users", json={"username": "s.x", "role": "student", "student_ref": ref}, headers=H("analyst"))
    assert r.status_code == 403


def test_student_link_is_enforced_by_the_database(tmp_path):
    conn = db.connect(str(tmp_path / "x.db"))
    db.migrate(conn)
    with pytest.raises(ValueError):
        auth.create_user(conn, "bad", "student")  # no record
    with pytest.raises(sqlite3.IntegrityError):  # bypassing the helper still fails
        conn.execute("INSERT INTO users(username, role, api_key_hash, created_at) VALUES ('b','student','h','t')")
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(users)")}
    assert "student_id" in cols
    conn.close()
