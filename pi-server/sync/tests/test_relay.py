import httpx
import pytest
from fastapi.testclient import TestClient

import app as app_module
import relay
from auth import User, verify_token
from store import Store


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "g.db")))
    app_module.app.dependency_overrides[verify_token] = lambda: User("u1", "doug@example.com")
    monkeypatch.setattr(relay, "_resolve", lambda host: ["10.0.0.5"] if host == "intranet.local" else ["93.184.216.34"])
    yield TestClient(app_module.app)
    app_module.app.dependency_overrides.clear()


def use(monkeypatch, handler):
    monkeypatch.setattr(relay, "_client_factory", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))


def test_relays_a_provider_call_and_its_status(client, monkeypatch):
    seen = {}

    def h(r):
        seen["auth"] = r.headers.get("authorization")
        seen["body"] = r.content
        return httpx.Response(200, json={"ok": True}, headers={"content-type": "application/json"})

    use(monkeypatch, h)
    r = client.post("/v1/relay", json={
        "url": "https://api.xkiro.com/v1/models",
        "method": "POST",
        "headers": {"Authorization": "Bearer sk-abc", "Cookie": "sneaky=1"},
        "body": '{"hi":1}',
    })
    assert r.status_code == 200 and r.json() == {"ok": True}
    assert seen["auth"] == "Bearer sk-abc"
    assert seen["body"] == b'{"hi":1}'


def test_drops_headers_outside_the_allowlist(client, monkeypatch):
    seen = {}

    def h(r):
        seen["headers"] = dict(r.headers)
        return httpx.Response(200, text="ok")

    use(monkeypatch, h)
    client.post("/v1/relay", json={
        "url": "https://api.xkiro.com/v1/models",
        "headers": {"Cookie": "sneaky=1", "X-Forwarded-For": "1.2.3.4"},
    })
    assert "cookie" not in seen["headers"] and "x-forwarded-for" not in seen["headers"]


def test_carries_the_upstream_error_status(client, monkeypatch):
    use(monkeypatch, lambda r: httpx.Response(401, json={"error": "bad key"}))
    r = client.post("/v1/relay", json={"url": "https://api.xkiro.com/v1/models"})
    assert r.status_code == 401 and r.json() == {"error": "bad key"}


@pytest.mark.parametrize("url", [
    "http://api.xkiro.com/v1/models",
    "https://intranet.local/secret",
    "https://user:pw@api.xkiro.com/v1/models",
])
def test_closed_addresses(client, monkeypatch, url):
    use(monkeypatch, lambda r: httpx.Response(200, text="no"))
    assert client.post("/v1/relay", json={"url": url}).status_code in (400, 403)


def test_only_get_and_post_are_relayed(client, monkeypatch):
    use(monkeypatch, lambda r: httpx.Response(200, text="no"))
    r = client.post("/v1/relay", json={"url": "https://api.xkiro.com/v1/models", "method": "DELETE"})
    assert r.status_code == 400


def test_requires_sign_in(client, monkeypatch):
    app_module.app.dependency_overrides.clear()
    use(monkeypatch, lambda r: httpx.Response(200, text="no"))
    r = client.post("/v1/relay", json={"url": "https://api.xkiro.com/v1/models"})
    assert r.status_code == 401
