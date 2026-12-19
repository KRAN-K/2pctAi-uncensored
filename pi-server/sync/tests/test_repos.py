import io
import tarfile

import httpx
import pytest
from fastapi.testclient import TestClient

import app as app_module
import repos
from auth import User, verify_token
from store import Store


def make_tar(files: dict) -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for name, data in files.items():
            b = data if isinstance(data, bytes) else data.encode()
            ti = tarfile.TarInfo("KRAN-K-x-abc/" + name)
            ti.size = len(b)
            tf.addfile(ti, io.BytesIO(b))
    return buf.getvalue()


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "g.db")))
    tf = tmp_path / "tok.txt"
    tf.write_text("ghp_SECRETSECRETSECRET\n")
    monkeypatch.setattr(repos, "TOKEN_FILE", str(tf))
    monkeypatch.setattr(repos, "DATA_DIR", str(tmp_path / "repos"))
    monkeypatch.setattr(repos, "_run_in_thread", False)
    monkeypatch.setenv("REPOS_ALLOWED_EMAILS", "doug@example.com")
    repos._state.update({"running": False, "error": "", "last_sync": 0, "progress": ""})
    app_module.app.dependency_overrides[verify_token] = lambda: User("u1", "doug@example.com")
    yield TestClient(app_module.app)
    app_module.app.dependency_overrides.clear()


def handler(req: httpx.Request) -> httpx.Response:
    assert req.headers["authorization"].startswith("Bearer ghp_")
    if req.url.path == "/user/repos":
        return httpx.Response(200, json=[
            {"full_name": "KRAN-K/x", "owner": {"login": "KRAN-K"}, "default_branch": "main", "pushed_at": "t1", "private": True, "description": "the x app"},
            {"full_name": "other/y", "owner": {"login": "other"}, "default_branch": "main", "pushed_at": "t1", "private": False},
        ])
    if req.url.path.startswith("/repos/KRAN-K/x/tarball"):
        return httpx.Response(200, content=make_tar({
            "src/lock.kt": "fun unlockDoor() { relay.open() }\n// the locksmith door controller",
            "node_modules/a.js": "ignore me",
            ".env": "SECRET=1",
            "logo.png": b"\x89PNG\x00\x00",
        }))
    return httpx.Response(404)


def test_sync_search_and_context(client, monkeypatch):
    monkeypatch.setattr(repos, "_client_factory", lambda: httpx.Client(transport=httpx.MockTransport(handler)))
    assert client.post("/v1/repos/sync").json()["started"] is True
    st = client.get("/v1/repos/status").json()
    assert st["error"] == "" and st["running"] is False
    assert [r["name"] for r in st["repos"]] == ["KRAN-K/x"] and st["repos"][0]["files"] == 1
    hits = client.post("/v1/repos/search", json={"query": "how does unlockDoor work"}).json()["results"]
    assert hits and hits[0]["path"] == "src/lock.kt"
    assert repos.search("ignore me") == []  # node_modules skipped
    assert repos.search("SECRET") == []  # .env skipped
    ctx = repos.context_for(User("u1", "doug@example.com"), [{"role": "user", "content": "explain unlockDoor"}])
    assert "KRAN-K/src" not in ctx and "KRAN-K/x/src/lock.kt" in ctx and "the x app" in ctx
    assert "SECRETSECRET" not in ctx


def test_other_accounts_get_nothing(client, monkeypatch):
    monkeypatch.setattr(repos, "_client_factory", lambda: httpx.Client(transport=httpx.MockTransport(handler)))
    client.post("/v1/repos/sync")
    assert repos.context_for(User("u2", "family@example.com"), [{"role": "user", "content": "unlockDoor"}]) is None
    app_module.app.dependency_overrides[verify_token] = lambda: User("u2", "family@example.com")
    assert client.post("/v1/repos/sync").status_code == 403
    assert client.get("/v1/repos/status").json()["repos"] == []


def test_unchanged_repo_is_skipped_and_errors_hide_token(client, monkeypatch):
    calls = {"tar": 0}

    def h(req):
        if "tarball" in req.url.path:
            calls["tar"] += 1
        return handler(req)

    monkeypatch.setattr(repos, "_client_factory", lambda: httpx.Client(transport=httpx.MockTransport(h)))
    client.post("/v1/repos/sync")
    client.post("/v1/repos/sync")
    assert calls["tar"] == 1
    monkeypatch.setattr(repos, "_client_factory", lambda: httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(401))))
    client.post("/v1/repos/sync")
    err = client.get("/v1/repos/status").json()["error"]
    assert "401" in err and "SECRET" not in err


def test_daily_pull_is_due_after_a_day_and_survives_restart(client, monkeypatch):
    monkeypatch.setattr(repos, "_client_factory", lambda: httpx.Client(transport=httpx.MockTransport(handler)))
    assert repos.daily_due() is True  # never pulled
    client.post("/v1/repos/sync")
    assert repos.daily_due() is False
    repos._state["last_sync"] = 0  # a restart forgets memory, not the index file
    assert repos.last_sync_time() > 0 and repos.daily_due() is False
    import time
    assert repos.daily_due(time.time() + 25 * 3600) is True


def test_sync_only_the_chosen_repos(client, monkeypatch):
    seen = []

    def h(req):
        seen.append(req.url.path)
        return handler(req)

    monkeypatch.setattr(repos, "_client_factory", lambda: httpx.Client(transport=httpx.MockTransport(h)))
    assert client.post("/v1/repos/sync", json={"repos": []}).json()["started"] is False
    assert not any("tarball" in p for p in seen)
    assert client.post("/v1/repos/sync", json={"repos": ["KRAN-K/x"]}).json()["started"] is True
    assert any("tarball" in p for p in seen)
    assert [r["name"] for r in client.get("/v1/repos/status").json()["repos"]] == ["KRAN-K/x"]
    # Asking for just one never removes the rest.
    assert client.post("/v1/repos/sync", json={"repos": ["KRAN-K/nope"]}).json()["started"] is True
    assert [r["name"] for r in client.get("/v1/repos/status").json()["repos"]] == ["KRAN-K/x"]
