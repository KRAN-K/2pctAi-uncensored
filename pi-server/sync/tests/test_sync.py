import time

import pytest
from fastapi.testclient import TestClient

import app as app_module
import auth
from auth import User, verify_token
from store import Store


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "t.db")))
    app_module.app.dependency_overrides[verify_token] = lambda: User("u1", "doug@example.com")
    yield TestClient(app_module.app)
    app_module.app.dependency_overrides.clear()


def item(i, ts, data=None, kind="chat", deleted=False):
    return {"kind": kind, "id": i, "updated_at": ts, "deleted": deleted, "data": data if data is not None else {"title": i}}


def test_push_then_pull_round_trip(client):
    r = client.post("/v1/push", json={"items": [item("a", 10), item("p1", 5, {"name": "Shop"}, kind="project")]})
    assert r.status_code == 200
    assert len(r.json()["accepted"]) == 2
    pulled = client.get("/v1/pull?since=0").json()
    assert {i["id"] for i in pulled["items"]} == {"a", "p1"}
    assert pulled["more"] is False
    # nothing new after the cursor
    again = client.get(f"/v1/pull?since={pulled['cursor']}").json()
    assert again["items"] == []


def test_newest_edit_wins_and_older_is_a_conflict(client):
    client.post("/v1/push", json={"items": [item("a", 20, {"title": "new"})]})
    r = client.post("/v1/push", json={"items": [item("a", 10, {"title": "old"})]}).json()
    assert r["accepted"] == []
    assert r["conflicts"][0]["data"] == {"title": "new"}
    # equal timestamp: the server's version stays
    r2 = client.post("/v1/push", json={"items": [item("a", 20, {"title": "tie"})]}).json()
    assert r2["accepted"] == [] and len(r2["conflicts"]) == 1
    # a newer edit replaces it
    r3 = client.post("/v1/push", json={"items": [item("a", 30, {"title": "newer"})]}).json()
    assert len(r3["accepted"]) == 1
    assert client.get("/v1/pull").json()["items"][0]["data"] == {"title": "newer"}


def test_delete_leaves_a_tombstone_other_devices_can_pull(client):
    client.post("/v1/push", json={"items": [item("a", 10)]})
    cur = client.get("/v1/pull").json()["cursor"]
    client.post("/v1/push", json={"items": [item("a", 20, deleted=True)]})
    items = client.get(f"/v1/pull?since={cur}").json()["items"]
    assert items == [{"kind": "chat", "id": "a", "data": None, "updated_at": 20, "deleted": True}]


def test_users_cannot_see_each_others_data(client):
    client.post("/v1/push", json={"items": [item("mine", 10)]})
    app_module.app.dependency_overrides[verify_token] = lambda: User("u2", "wife@example.com")
    assert client.get("/v1/pull").json()["items"] == []
    client.post("/v1/push", json={"items": [item("hers", 10)]})
    assert [i["id"] for i in client.get("/v1/pull").json()["items"]] == ["hers"]


def test_paging(client):
    client.post("/v1/push", json={"items": [item(f"c{i}", i + 1) for i in range(5)]})
    first = client.get("/v1/pull?since=0&limit=2").json()
    assert len(first["items"]) == 2 and first["more"] is True
    second = client.get(f"/v1/pull?since={first['cursor']}&limit=10").json()
    assert len(second["items"]) == 3 and second["more"] is False


@pytest.mark.parametrize("key", ["apiKey", "github_token", "password", "client_secret", "Authorization", "privateKey"])
def test_secret_looking_key_names_are_refused(client, key):
    r = client.post("/v1/push", json={"items": [item("s", 1, {"model": "x", "nested": {key: "v"}}, kind="settings")]}).json()
    assert r["accepted"] == []
    assert r["rejected"][0]["reason"].startswith("secret_key_name")


@pytest.mark.parametrize("key", ["apiKey", "github_token", "password", "client_secret", "Authorization", "privateKey"])
def test_secret_looking_key_names_are_allowed_in_the_secrets_kind(client, key):
    r = client.post("/v1/push", json={"items": [item("s", 1, {"name": "xKiro", "nested": {key: "v"}}, kind="secrets")]}).json()
    assert r["accepted"] == [{"kind": "secrets", "id": "s"}]
    assert r["rejected"] == []
    pulled = client.get("/v1/pull?since=0").json()
    assert pulled["items"][0]["data"]["nested"][key] == "v"


def test_bad_kind_missing_data_and_too_many_items(client):
    r = client.post("/v1/push", json={"items": [item("a", 1, kind="photo"), {"kind": "chat", "id": "b", "updated_at": 1, "data": None}]}).json()
    assert {x["reason"] for x in r["rejected"]} == {"bad_kind", "no_data"}
    big = {"items": [item(f"c{i}", 1) for i in range(201)]}
    assert client.post("/v1/push", json=big).status_code == 413


def test_quota(client, monkeypatch):
    monkeypatch.setattr(app_module, "QUOTA_MB", 0)
    r = client.post("/v1/push", json={"items": [item("a", 1)]}).json()
    assert r["accepted"] == [] and r["rejected"][0]["reason"] == "quota"


def test_me_reports_usage(client):
    client.post("/v1/push", json={"items": [item("a", 1)]})
    me = client.get("/v1/me").json()
    assert me["email"] == "doug@example.com" and me["used_bytes"] > 0


# ---- sign-in checks, with Google's verifier replaced ----

@pytest.fixture()
def real_auth(monkeypatch, tmp_path):
    app_module.app.dependency_overrides.clear()
    monkeypatch.setenv("GOOGLE_CLIENT_IDS", "web-id,desktop-id")
    allow = tmp_path / "allowed.txt"
    allow.write_text("# family\nDOUG@example.com\n")
    monkeypatch.setenv("ALLOWED_EMAILS_FILE", str(allow))
    monkeypatch.setenv("ALLOWED_EMAILS", "")
    auth._allow_cache.update(mtime=None, emails=set())
    return allow


def claims(**kw):
    base = {"aud": "web-id", "iss": "https://accounts.google.com", "exp": time.time() + 600,
            "sub": "123", "email": "doug@example.com", "email_verified": True}
    base.update(kw)
    return base


def call(monkeypatch, tmp_path, token_claims, header="Bearer x"):
    monkeypatch.setattr(auth.id_token, "verify_oauth2_token", lambda *a, **k: token_claims)
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "a.db")))
    return TestClient(app_module.app).get("/v1/me", headers={"Authorization": header} if header else {})


def test_no_header_is_401(real_auth, monkeypatch, tmp_path):
    assert call(monkeypatch, tmp_path, claims(), header=None).status_code == 401


def test_approved_account_gets_in(real_auth, monkeypatch, tmp_path):
    r = call(monkeypatch, tmp_path, claims())
    assert r.status_code == 200 and r.json()["email"] == "doug@example.com"


def test_unlisted_account_is_403(real_auth, monkeypatch, tmp_path):
    assert call(monkeypatch, tmp_path, claims(email="stranger@example.com")).status_code == 403


def test_unverified_email_is_403(real_auth, monkeypatch, tmp_path):
    assert call(monkeypatch, tmp_path, claims(email_verified=False)).status_code == 403


def test_token_for_another_app_is_401(real_auth, monkeypatch, tmp_path):
    assert call(monkeypatch, tmp_path, claims(aud="someone-elses-id")).status_code == 401


def test_expired_and_wrong_issuer_are_401(real_auth, monkeypatch, tmp_path):
    assert call(monkeypatch, tmp_path, claims(exp=time.time() - 5)).status_code == 401
    assert call(monkeypatch, tmp_path, claims(iss="evil.example")).status_code == 401


def test_new_email_in_the_file_works_without_restart(real_auth, monkeypatch, tmp_path):
    assert call(monkeypatch, tmp_path, claims(email="wife@example.com")).status_code == 403
    time.sleep(0.01)
    real_auth.write_text("doug@example.com\nwife@example.com\n")
    import os
    os.utime(real_auth, (time.time() + 5, time.time() + 5))
    assert call(monkeypatch, tmp_path, claims(email="wife@example.com")).status_code == 200


def test_server_without_client_ids_says_503(monkeypatch, tmp_path):
    app_module.app.dependency_overrides.clear()
    monkeypatch.delenv("GOOGLE_CLIENT_IDS", raising=False)
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "n.db")))
    assert TestClient(app_module.app).get("/v1/me", headers={"Authorization": "Bearer x"}).status_code == 503


def test_max_tokens_setting_is_not_mistaken_for_a_secret(client):
    r = client.post("/v1/push", json={"items": [item("settings", 1, {"maxTokens": 2048, "temperature": 0.7}, kind="settings")]}).json()
    assert len(r["accepted"]) == 1
