import base64

import httpx
import pytest
from fastapi.testclient import TestClient

import app as app_module
import images
from auth import User, verify_token
from store import Store

JPG = b"\xff\xd8\xff" + b"x" * 1000


def make(handler):
    return lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "g.db")))
    monkeypatch.setattr(images, "IMAGES_DIR", str(tmp_path / "img"))
    app_module.app.dependency_overrides[verify_token] = lambda: User("u1", "doug@example.com")
    yield TestClient(app_module.app)
    app_module.app.dependency_overrides.clear()


def test_make_and_fetch(client, monkeypatch):
    seen = {}

    def h(req):
        seen["body"] = req.content
        return httpx.Response(200, json={"images": [{"b64": base64.b64encode(JPG).decode()}]})

    monkeypatch.setattr(images, "_client_factory", make(h))
    r = client.post("/v1/image/generate", json={"prompt": "a red fox", "style": "Cinematic"})
    assert r.status_code == 200
    assert b"a red fox" in seen["body"] and b"Cinematic" in seen["body"]
    name = r.json()["name"]
    assert r.json()["url"].endswith("/v1/image/" + name)
    got = client.get("/v1/image/" + name)
    assert got.status_code == 200 and got.content == JPG


def test_fetch_rejects_odd_names(client):
    assert client.get("/v1/image/..%2Fsync.db").status_code in (404, 422)
    assert client.get("/v1/image/abc.jpg").status_code == 404


def test_maker_down_is_503(client, monkeypatch):
    def h(req):
        raise httpx.ConnectError("no")

    monkeypatch.setattr(images, "_client_factory", make(h))
    assert client.post("/v1/image/generate", json={"prompt": "x"}).status_code == 503


def test_empty_answer_is_502(client, monkeypatch):
    monkeypatch.setattr(images, "_client_factory", make(lambda req: httpx.Response(200, json={"images": []})))
    assert client.post("/v1/image/generate", json={"prompt": "x"}).status_code == 502
