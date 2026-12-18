import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

import app as app_module
import auth
import sessions
from auth import User
from store import SESSION_PREFIX, Store

STATE = "ab" * 16


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "s.db")))
    monkeypatch.setenv("ALLOWED_EMAILS", "doug@example.com")
    monkeypatch.setenv("GOOGLE_CLIENT_IDS", "web-id.apps.googleusercontent.com,desktop-id")
    monkeypatch.setattr(auth, "verify_google_token", lambda tok: User("g-123", "doug@example.com"))
    yield TestClient(app_module.app)


def sign_in(client, state=STATE):
    return client.post("/v1/pair", json={"state": state, "credential": "x" * 20})


def test_pair_then_poll_hands_the_token_out_once(client):
    assert client.get(f"/v1/pair/poll?state={STATE}").json() == {"pending": True}
    assert sign_in(client).json() == {"ok": True, "email": "doug@example.com"}
    got = client.get(f"/v1/pair/poll?state={STATE}").json()
    assert got["token"].startswith(SESSION_PREFIX) and got["email"] == "doug@example.com"
    assert client.get(f"/v1/pair/poll?state={STATE}").json() == {"pending": True}


def test_the_session_token_works_like_a_sign_in(client):
    sign_in(client)
    token = client.get(f"/v1/pair/poll?state={STATE}").json()["token"]
    r = client.get("/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200 and r.json()["email"] == "doug@example.com"
    assert client.get("/v1/me", headers={"Authorization": f"Bearer {SESSION_PREFIX}nope"}).status_code == 401


def test_only_a_hash_of_the_token_is_stored(client, tmp_path):
    sign_in(client)
    token = client.get(f"/v1/pair/poll?state={STATE}").json()["token"]
    raw = open(tmp_path / "s.db", "rb").read() + (open(tmp_path / "s.db-wal", "rb").read() if (tmp_path / "s.db-wal").exists() else b"")
    assert token.encode() not in raw


def test_taking_someone_off_the_list_ends_their_session(client, monkeypatch):
    sign_in(client)
    token = client.get(f"/v1/pair/poll?state={STATE}").json()["token"]
    monkeypatch.setenv("ALLOWED_EMAILS", "someone-else@example.com")
    assert client.get("/v1/me", headers={"Authorization": f"Bearer {token}"}).status_code == 403


def test_logout_revokes_the_session(client):
    sign_in(client)
    token = client.get(f"/v1/pair/poll?state={STATE}").json()["token"]
    h = {"Authorization": f"Bearer {token}"}
    assert client.post("/v1/logout", headers=h).json() == {"ok": True}
    assert client.get("/v1/me", headers=h).status_code == 401


def test_a_bad_state_is_refused(client):
    assert client.get("/v1/pair/poll?state=short").status_code == 400
    assert client.post("/v1/pair", json={"state": "nothex!" * 6, "credential": "x" * 20}).status_code == 400
    assert client.get("/signin?state=../../x").status_code == 400


def test_an_unapproved_google_account_gets_no_session(client, monkeypatch):
    def refuse(tok):
        raise HTTPException(403, "this account is not approved")
    monkeypatch.setattr(auth, "verify_google_token", refuse)
    assert sign_in(client).status_code == 403
    assert client.get(f"/v1/pair/poll?state={STATE}").json() == {"pending": True}


def test_direct_session_for_the_web_chat(client):
    r = client.post("/v1/session", json={"credential": "x" * 20}).json()
    assert r["token"].startswith(SESSION_PREFIX)


def test_signin_page_has_no_code_to_compare_and_uses_the_web_client(client):
    html = client.get(f"/signin?state={STATE}").text
    assert sessions.pairing_code(STATE) not in html
    assert "web-id.apps.googleusercontent.com" in html
    assert "desktop-id" not in html


def test_session_tokens_are_not_mistaken_for_access_codes(client, monkeypatch):
    sign_in(client)
    token = client.get(f"/v1/pair/poll?state={STATE}").json()["token"]
    r = client.get("/v1/models", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code != 401 or "access code" not in r.text


def test_expired_pairing_is_gone(client):
    s = app_module.store()
    s.put_pairing(STATE, "g-123", "doug@example.com", now=1000, ttl=10)
    assert s.take_pairing(STATE, now=2000) is None


def test_signin_config_gives_the_public_client_id_and_nothing_secret(client):
    r = client.get("/v1/signin-config")
    assert r.status_code == 200
    assert r.json() == {"google_client_id": "web-id.apps.googleusercontent.com"}


def test_session_endpoint_signs_a_web_page_in_without_any_code(client):
    r = client.post("/v1/session", json={"credential": "x" * 20})
    assert r.status_code == 200 and r.json()["token"].startswith(SESSION_PREFIX)
