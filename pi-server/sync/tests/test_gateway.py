import json

import httpx
import pytest
from fastapi.testclient import TestClient

import app as app_module
import gateway
from auth import User, verify_token
from store import Store


def make_client(handler):
    return lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "g.db")))
    app_module.app.dependency_overrides[verify_token] = lambda: User("u1", "doug@example.com")
    yield TestClient(app_module.app)
    app_module.app.dependency_overrides.clear()


def test_chat_forwards_and_fills_the_default_model(client, monkeypatch):
    seen = {}

    def handler(req):
        seen["url"] = str(req.url)
        seen["body"] = json.loads(req.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": "hi"}}]})

    monkeypatch.setattr(gateway, "_client_factory", make_client(handler))
    r = client.post("/v1/ai/chat/completions", json={"messages": [{"role": "user", "content": "yo"}]})
    assert r.status_code == 200 and r.json()["choices"][0]["message"]["content"] == "hi"
    assert seen["url"].endswith("/v1/chat/completions")
    assert seen["body"]["model"] == gateway.DEFAULT_MODEL


def test_chat_streams(client, monkeypatch):
    sse = b'data: {"choices":[{"delta":{"content":"a"}}]}\n\ndata: [DONE]\n\n'
    class Body(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield sse

    monkeypatch.setattr(gateway, "_client_factory", make_client(
        lambda req: httpx.Response(200, stream=Body(), headers={"content-type": "text/event-stream"})))
    r = client.post("/v1/ai/chat/completions", json={"stream": True, "messages": [{"role": "user", "content": "x"}]})
    assert r.status_code == 200 and r.content == sse


def test_chat_rejects_bad_requests(client):
    assert client.post("/v1/ai/chat/completions", json={"nope": 1}).status_code == 400
    assert client.post("/v1/ai/chat/completions", content=b"{", headers={"content-type": "application/json"}).status_code == 400


def test_ai_down_is_502(client, monkeypatch):
    def boom(req):
        raise httpx.ConnectError("down")

    monkeypatch.setattr(gateway, "_client_factory", make_client(boom))
    assert client.post("/v1/ai/chat/completions", json={"messages": []}).status_code == 502
    assert client.get("/v1/ai/models").status_code == 502


def test_models(client, monkeypatch):
    monkeypatch.setattr(gateway, "_client_factory", make_client(
        lambda req: httpx.Response(200, json={"data": [{"id": "m1"}]})))
    assert client.get("/v1/ai/models").json()["data"][0]["id"] == "m1"


def test_search_shape_and_limits(client, monkeypatch):
    monkeypatch.setattr(gateway, "_search_fn", lambda q, n: [{"title": "T", "href": "https://x.test", "body": "B"}] * n)
    r = client.get("/v1/search?q=cats&n=2").json()
    assert r["results"] == [{"title": "T", "url": "https://x.test", "snippet": "B"}] * 2
    assert client.get("/v1/search?q=").status_code == 422
    assert client.get("/v1/search?q=a&n=99").status_code == 422


def test_search_failure_is_502(client, monkeypatch):
    def bad(q, n):
        raise RuntimeError("blocked")

    monkeypatch.setattr(gateway, "_search_fn", bad)
    assert client.get("/v1/search?q=a").status_code == 502


def test_gateway_needs_sign_in(monkeypatch):
    app_module.app.dependency_overrides.clear()
    c = TestClient(app_module.app)
    for method, path in [("get", "/v1/ai/models"), ("post", "/v1/ai/chat/completions"), ("get", "/v1/search?q=a")]:
        assert getattr(c, method)(path).status_code == 401
