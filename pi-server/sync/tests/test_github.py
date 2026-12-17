import base64
import json

import httpx
import pytest
from fastapi.testclient import TestClient

import app as app_module
import github
from auth import User, verify_token
from store import Store


def make(handler):
    return lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "g.db")))
    tf = tmp_path / "tok.txt"
    tf.write_text("ghp_SECRETSECRETSECRET\n")
    monkeypatch.setattr(github, "TOKEN_FILE", str(tf))
    app_module.app.dependency_overrides[verify_token] = lambda: User("u1", "doug@example.com")
    yield TestClient(app_module.app)
    app_module.app.dependency_overrides.clear()


def test_not_configured_without_token(client, monkeypatch):
    monkeypatch.setattr(github, "TOKEN_FILE", "/nonexistent")
    assert client.get("/v1/github/status").json()["configured"] is False
    assert client.post("/v1/github/run", json={"action": "list_repos"}).status_code == 503


def test_only_own_repos(client):
    r = client.post("/v1/github/run", json={"action": "read_file", "repo": "someone/else", "path": "a"})
    assert r.status_code == 403


def test_read_file_and_token_never_returned(client, monkeypatch):
    seen = {}

    def h(req):
        seen["auth"] = req.headers["authorization"]
        return httpx.Response(200, json={"type": "file", "path": "a.txt", "sha": "s1", "content": base64.b64encode(b"hello").decode()})

    monkeypatch.setattr(github, "_client_factory", make(h))
    r = client.post("/v1/github/run", json={"action": "read_file", "repo": "KRAN-K/x", "path": "a.txt"})
    assert r.json()["content"] == "hello"
    assert "SECRET" not in r.text and seen["auth"].startswith("Bearer ghp_")


def test_write_file_updates_with_sha(client, monkeypatch):
    calls = []

    def h(req):
        calls.append((req.method, req.url.path, json.loads(req.content) if req.content else None))
        if req.method == "GET":
            return httpx.Response(200, json={"type": "file", "sha": "old"})
        return httpx.Response(200, json={"commit": {"sha": "newsha"}})

    monkeypatch.setattr(github, "_client_factory", make(h))
    r = client.post("/v1/github/run", json={"action": "write_file", "repo": "KRAN-K/x", "path": "a.txt", "branch": "my-build", "message": "m", "content": "hi"})
    assert r.json() == {"ok": True, "commit": "newsha", "created": False}
    put = calls[-1]
    assert put[0] == "PUT" and put[2]["sha"] == "old" and put[2]["branch"] == "my-build"


def test_bad_paths_and_start_workflow(client, monkeypatch):
    assert client.post("/v1/github/run", json={"action": "read_file", "repo": "KRAN-K/x", "path": "../x"}).status_code == 400
    monkeypatch.setattr(github, "_client_factory", make(lambda req: httpx.Response(204)))
    r = client.post("/v1/github/run", json={"action": "start_workflow", "repo": "KRAN-K/x", "workflow": "android-apk.yml", "ref": "my-build"})
    assert r.json()["ok"] is True
