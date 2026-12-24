import json

import httpx
import pytest
from fastapi.testclient import TestClient

import app as app_module
import gateway
from auth import User, verify_access, verify_token
from store import Store


def make_client(handler):
    return lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "g.db")))
    app_module.app.dependency_overrides[verify_access] = lambda: User("u1", "doug@example.com")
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
    assert r.status_code == 200 and r.content.startswith(b": still working") and r.content.endswith(sse)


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



# ---- access codes -----------------------------------------------------------
import hashlib


def _codes_file(tmp_path, monkeypatch, entries):
    f = tmp_path / "codes.txt"
    f.write_text("\n".join(f"{n}:{hashlib.sha256(c.encode()).hexdigest()}" for n, c in entries) + "\n")
    monkeypatch.setenv("ACCESS_CODES_FILE", str(f))
    import auth
    auth._codes_cache.update(mtime=None, codes={})


@pytest.fixture()
def open_client(tmp_path, monkeypatch):
    """No dependency override: the real access check runs."""
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "o.db")))
    app_module.app.dependency_overrides.clear()
    return TestClient(app_module.app)


def test_a_good_code_chats_through_the_openai_path(open_client, tmp_path, monkeypatch):
    _codes_file(tmp_path, monkeypatch, [("doug", "a1" * 24)])
    monkeypatch.setattr(gateway, "_client_factory", make_client(
        lambda req: httpx.Response(200, json={"choices": [{"message": {"content": "hi"}}]})))
    r = open_client.post("/v1/chat/completions", headers={"Authorization": "Bearer " + "a1" * 24},
                         json={"messages": [{"role": "user", "content": "yo"}]})
    assert r.status_code == 200


def test_models_answers_on_the_openai_path_too(open_client, tmp_path, monkeypatch):
    _codes_file(tmp_path, monkeypatch, [("doug", "b2" * 24)])
    monkeypatch.setattr(gateway, "_client_factory", make_client(lambda req: httpx.Response(200, json={"data": []})))
    r = open_client.get("/v1/models", headers={"Authorization": "Bearer " + "b2" * 24})
    assert r.status_code == 200 and r.json() == {"data": []}


def test_a_wrong_code_and_no_code_are_refused(open_client, tmp_path, monkeypatch):
    _codes_file(tmp_path, monkeypatch, [("doug", "c3" * 24)])
    assert open_client.get("/v1/models", headers={"Authorization": "Bearer " + "d4" * 24}).status_code == 401
    assert open_client.get("/v1/models").status_code == 401


def test_no_codes_file_means_no_code_gets_in(open_client, monkeypatch):
    monkeypatch.delenv("ACCESS_CODES_FILE", raising=False)
    import auth
    auth._codes_cache.update(mtime=None, codes={})
    assert open_client.get("/v1/models", headers={"Authorization": "Bearer " + "e5" * 24}).status_code == 401


def test_a_code_does_not_open_sync(open_client, tmp_path, monkeypatch):
    _codes_file(tmp_path, monkeypatch, [("doug", "f6" * 24)])
    r = open_client.get("/v1/pull", headers={"Authorization": "Bearer " + "f6" * 24})
    assert r.status_code in (401, 503)


def test_a_code_cannot_pull_or_delete_models(open_client, tmp_path, monkeypatch):
    _codes_file(tmp_path, monkeypatch, [("doug", "07" * 24)])
    h = {"Authorization": "Bearer " + "07" * 24}
    assert open_client.post("/api/pull", headers=h, json={}).status_code == 404
    assert open_client.delete("/api/delete", headers=h).status_code in (404, 405)


def test_thinking_is_off_by_default_and_the_app_can_turn_it_on(client, monkeypatch):
    seen = []
    monkeypatch.setattr(gateway, "_client_factory", make_client(
        lambda req: (seen.append(json.loads(req.content)), httpx.Response(200, json={"choices": []}))[1]))
    client.post("/v1/chat/completions", json={"messages": [{"role": "user", "content": "x"}]})
    client.post("/v1/chat/completions", json={"messages": [{"role": "user", "content": "x"}], "reasoning_effort": "high"})
    assert seen[0]["reasoning_effort"] == "none"
    assert seen[1]["reasoning_effort"] == "high"


def test_privacy_and_terms_pages_are_public(client, monkeypatch):
    monkeypatch.setenv("CONTACT_EMAIL", "owner@example.com")
    for path in ("/privacy", "/terms"):
        r = client.get(path)
        assert r.status_code == 200
        assert "text/html" in r.headers["content-type"]
    assert "Google API Services User Data" in client.get("/privacy").text
    assert "mailto:owner@example.com" in client.get("/terms").text
    assert "mailto:owner@example.com" in client.get("/privacy").text


def test_legal_pages_without_a_contact_setting_still_say_where_to_write(client, monkeypatch):
    monkeypatch.delenv("CONTACT_EMAIL", raising=False)
    assert "contact address on the 2%Ai home page" in client.get("/privacy").text


def test_the_contact_address_cannot_inject_html(client, monkeypatch):
    monkeypatch.setenv("CONTACT_EMAIL", 'a@b.c"><script>x</script>')
    assert "<script>x</script>" not in client.get("/terms").text


def test_every_module_app_imports_is_copied_into_the_image():
    import pathlib, re
    here = pathlib.Path(__file__).resolve().parent.parent
    copied = set(re.search(r"^COPY (.+) \./$", (here / "Dockerfile").read_text(), re.M).group(1).split())
    needed = {p.name for p in here.glob("*.py")}
    assert needed <= copied, needed - copied


def test_installed_lists_what_is_on_the_pi(client, monkeypatch):
    monkeypatch.setattr(gateway, "_client_factory", make_client(lambda req: httpx.Response(200, json={"models": [
        {"name": "qwen3:8b", "size": 5200000000, "modified_at": "2026-12-17T10:00:00Z",
         "details": {"family": "qwen3", "parameter_size": "8.2B", "quantization_level": "Q4_K_M"}},
        {"name": "a:1b", "size": 1, "details": {}}]})))
    got = client.get("/v1/ai/installed").json()["models"]
    assert [m["name"] for m in got] == ["a:1b", "qwen3:8b"]
    assert got[1] == {"name": "qwen3:8b", "size": 5200000000, "modified": "2026-12-17T10:00:00Z",
                      "family": "qwen3", "parameters": "8.2B", "quantization": "Q4_K_M"}


def test_installed_when_the_ai_is_down_is_502(client, monkeypatch):
    def boom(req):
        raise httpx.ConnectError("down")
    monkeypatch.setattr(gateway, "_client_factory", make_client(boom))
    assert client.get("/v1/ai/installed").status_code == 502


def test_voice_status_transcribe_speak(client, monkeypatch):
    def handler(req):
        p = req.url.path
        if p == "/health": return httpx.Response(200, json={"ok": True})
        if p == "/stt": return httpx.Response(200, json={"text": "hi"})
        if p == "/tts": return httpx.Response(200, content=b"RIFF")
        return httpx.Response(404)
    monkeypatch.setattr(gateway, "_client_factory", make_client(handler))
    assert client.get("/v1/ai/voice-status").json() == {"available": True}
    assert client.post("/v1/ai/transcribe", content=b"a").json() == {"text": "hi"}
    assert client.post("/v1/ai/transcribe", content=b"").status_code == 400
    r = client.post("/v1/ai/speak", json={"text": "yo"})
    assert r.content == b"RIFF" and r.headers["content-type"] == "audio/wav"
    assert client.post("/v1/ai/speak", json={"text": " "}).status_code == 400


def test_voice_down(client, monkeypatch):
    def boom(req): raise httpx.ConnectError("x")
    monkeypatch.setattr(gateway, "_client_factory", make_client(boom))
    assert client.get("/v1/ai/voice-status").json() == {"available": False}
    assert client.post("/v1/ai/transcribe", content=b"a").status_code == 502
    assert client.post("/v1/ai/speak", json={"text": "x"}).status_code == 502


def test_pi_status_reports_disk(client, tmp_path, monkeypatch):
    monkeypatch.setattr(gateway, "DATA_DIR", str(tmp_path))
    j = client.get("/v1/ai/pi-status").json()
    assert j["disk_total"] > 0 and 0 < j["disk_free"] <= j["disk_total"]


def test_preload_loads_and_keeps(client, monkeypatch):
    seen = {}
    def handler(req):
        seen["path"] = req.url.path
        seen["body"] = json.loads(req.content)
        return httpx.Response(200, json={"done": True})
    monkeypatch.setattr(gateway, "_client_factory", make_client(handler))
    assert client.post("/v1/ai/preload", json={"model": "a:7b"}).json()["keep_alive"] == "-1"
    assert seen == {"path": "/api/generate", "body": {"model": "a:7b", "keep_alive": -1}}
    assert client.post("/v1/ai/preload", json={"model": "a:7b", "keep_alive": "0"}).status_code == 200
    assert client.post("/v1/ai/preload", json={"model": "a:7b", "keep_alive": "forever"}).status_code == 400
    assert client.post("/v1/ai/preload", json={}).status_code == 400


def test_chat_puts_repo_context_first_and_can_skip_it(client, monkeypatch):
    seen = {}

    def handler(req):
        seen["body"] = json.loads(req.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": "ok"}}]})

    monkeypatch.setattr(gateway, "_client_factory", make_client(handler))
    monkeypatch.setattr(gateway.repos, "context_for", lambda user, messages: "REPO TEXT")
    client.post("/v1/ai/chat/completions", json={"messages": [{"role": "user", "content": "yo"}]})
    assert seen["body"]["messages"][0] == {"role": "system", "content": "REPO TEXT"}
    assert "repo_context" not in seen["body"]
    client.post("/v1/ai/chat/completions", json={"repo_context": False, "messages": [{"role": "user", "content": "yo"}]})
    assert seen["body"]["messages"] == [{"role": "user", "content": "yo"}] and "repo_context" not in seen["body"]


def test_loaded_says_which_models_are_kept(client, monkeypatch):
    far = "2318-01-01T00:00:00Z"
    soon = "2099-01-01T00:00:00Z"
    def handler(req):
        assert req.url.path == "/api/ps"
        return httpx.Response(200, json={"models": [
            {"name": "a:4b", "expires_at": far},
            {"name": "b:7b", "expires_at": "2000-01-01T00:00:00Z"},
            {"name": "c:1b", "expires_at": "0001-01-01T00:00:00Z"},
        ]})
    monkeypatch.setattr(gateway, "_client_factory", make_client(handler))
    got = {m["name"]: m["kept"] for m in client.get("/v1/ai/loaded").json()["models"]}
    assert got == {"a:4b": True, "b:7b": False, "c:1b": True}


def test_default_model_is_offered(client):
    assert client.get("/v1/ai/default").json()["model"] == gateway.DEFAULT_MODEL
