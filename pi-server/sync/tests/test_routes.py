import json

import httpx
import pytest
from fastapi.testclient import TestClient

import app as app_module
import gateway
import repos
import routes
from auth import User, verify_access, verify_token
from store import Store

OR = "https://openrouter.ai/api/v1"


@pytest.fixture()
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "g.db")))
    monkeypatch.setattr(routes, "DATA_DIR", str(tmp_path / "routes"))
    monkeypatch.setattr(repos, "DATA_DIR", str(tmp_path / "repos"))
    monkeypatch.setenv("REPOS_ALLOWED_EMAILS", "doug@example.com")
    routes._installing.clear()
    user = {"u": User("u1", "doug@example.com")}
    app_module.app.dependency_overrides[verify_token] = lambda: user["u"]
    app_module.app.dependency_overrides[verify_access] = lambda: user["u"]
    calls = []
    state = {"or_status": 200, "installed": ["huihui_ai/qwen2.5-coder-abliterate:7b", "huihui_ai/qwen3-abliterated:8b"]}

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": n} for n in state["installed"]]})
        body = json.loads(req.content or b"{}")
        calls.append((str(req.url), body.get("model"), req.headers.get("authorization"), body.get("reasoning_effort"), [m["role"] for m in body.get("messages", [])]))
        if req.url.host == "openrouter.ai":
            if state["or_status"] != 200:
                return httpx.Response(state["or_status"], json={"error": "limit"})
            return httpx.Response(200, json={"choices": [{"message": {"content": "from openrouter"}}]})
        return httpx.Response(200, json={"choices": [{"message": {"content": "from pi"}}]})

    monkeypatch.setattr(routes, "_client_factory", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    monkeypatch.setattr(gateway, "_client_factory", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    yield TestClient(app_module.app), calls, state, user
    app_module.app.dependency_overrides.clear()


def ask(c, model="auto"):
    return c.post("/v1/ai/chat/completions", json={"model": model, "messages": [{"role": "user", "content": "hi"}]})


def test_list_shows_state_and_never_the_key(env):
    c, _, _, _ = env
    assert c.put("/v1/routes/venice-or/key", json={"key": "sk-or-SECRET"}).status_code == 200
    r = c.get("/v1/routes")
    assert "SECRET" not in r.text
    by = {x["id"]: x for x in r.json()["routes"]}
    assert by["venice-or"]["state"] == "manual" and by["venice-or"]["has_key"] is True
    assert by["coder-7b"]["state"] == "ready" and by["qwen3-4b"]["state"] == "not-installed"


def test_auto_starts_at_the_top_and_hands_off_at_90_percent(env):
    c, calls, _, _ = env
    c.put("/v1/routes/venice-or/key", json={"key": "k1"})
    c.patch("/v1/routes/venice-or", json={"free_only": True})
    c.patch("/v1/routes/venice-or", json={"limit": 10})
    for _ in range(9):
        assert ask(c).json()["choices"][0]["message"]["content"] == "from openrouter"
    # 9 of 10 used: 90%, the next one goes to the Pi
    r = ask(c)
    assert r.json()["choices"][0]["message"]["content"] == "from pi"
    assert r.headers["x-route"] == "coder-7b"
    assert calls[-1][1] == "huihui_ai/qwen2.5-coder-abliterate:7b"
    st = {x["id"]: x for x in c.get("/v1/routes").json()["routes"]}
    assert st["venice-or"]["state"] == "used-up" and st["venice-or"]["used"] == 9


def test_a_limit_error_hands_off_and_stays_off_for_the_day(env):
    c, calls, state, _ = env
    c.put("/v1/routes/venice-or/key", json={"key": "k1"})
    c.patch("/v1/routes/venice-or", json={"free_only": True})
    state["or_status"] = 429
    assert ask(c).headers["x-route"] == "coder-7b"
    n = len(calls)
    assert ask(c).headers["x-route"] == "coder-7b"
    assert len(calls) == n + 1  # the hosted one was not asked again


def test_order_can_be_changed_and_off_entries_are_skipped(env):
    c, _, _, _ = env
    c.put("/v1/routes/order", json={"order": ["qwen3-8b", "coder-7b"]})
    assert ask(c).headers["x-route"] == "qwen3-8b"
    c.patch("/v1/routes/qwen3-8b", json={"enabled": False})
    assert ask(c).headers["x-route"] == "coder-7b"


def test_a_chosen_route_does_not_hand_off(env):
    c, _, state, _ = env
    c.put("/v1/routes/venice-or/key", json={"key": "k1"})
    c.patch("/v1/routes/venice-or", json={"free_only": True})
    state["or_status"] = 429
    assert ask(c, "route:venice-or").status_code == 429
    assert ask(c, "route:qwen3-8b").headers["x-route"] == "qwen3-8b"


def test_hosted_never_gets_repo_context_and_pi_does_not_get_hosted_key(env):
    c, calls, _, _ = env
    c.put("/v1/routes/venice-or/key", json={"key": "k1"})
    c.patch("/v1/routes/venice-or", json={"free_only": True})
    ask(c)
    url, model, auth, reasoning, roles = calls[-1]
    assert url.startswith(OR) and auth == "Bearer k1" and reasoning is None and roles == ["user"]
    c.patch("/v1/routes/venice-or", json={"enabled": False})
    ask(c)
    assert calls[-1][2] is None and calls[-1][3] == "none"


def test_only_the_owner_account_can_use_routes_and_models_list(env):
    c, _, _, user = env
    user["u"] = User("u2", "other@example.com")
    assert c.get("/v1/routes").status_code == 403
    assert ask(c).status_code == 403


def test_add_and_remove_a_hosted_route(env):
    c, _, _, _ = env
    assert c.post("/v1/routes", json={"name": "My Host", "base_url": "http://x", "model": "m"}).status_code == 400
    rid = c.post("/v1/routes", json={"name": "My Host", "base_url": "https://h.example/v1", "model": "m", "limit": 100}).json()["id"]
    assert c.patch("/v1/routes/coder-7b", json={"protected": True}).status_code == 200
    assert c.delete("/v1/routes/coder-7b").status_code == 409
    assert c.delete(f"/v1/routes/{rid}").status_code == 200
    assert rid not in [x["id"] for x in c.get("/v1/routes").json()["routes"]]
    assert c.patch("/v1/routes/coder-7b", json={"protected": False}).status_code == 200
    assert c.delete("/v1/routes/coder-7b").status_code == 200
    ids = [x["id"] for x in c.get("/v1/routes").json()["routes"]]
    assert "coder-7b" not in ids and "qwen3-8b" in ids


def test_long_plain_chat_gets_a_handoff_without_changing_original():
    messages = [{"role": "system", "content": "Be concise"}] + [
        {"role": "user" if i % 2 == 0 else "assistant", "content": f"turn {i} " + "x" * 2500}
        for i in range(20)
    ]
    result = routes.handoff_messages(messages)
    assert result[0] == messages[0]
    assert result[-10:] == messages[-10:]
    assert "Earlier conversation excerpts" in result[1]["content"]
    assert len(messages) == 21
    assert sum(len(m["content"]) for m in result) < sum(len(m["content"]) for m in messages)


def test_handoff_preserves_tool_and_image_messages():
    messages = [{"role": "user", "content": "x" * 4000} for _ in range(15)]
    messages.append({"role": "tool", "content": "result"})
    assert routes.handoff_messages(messages) == messages
    messages[-1] = {"role": "user", "content": [{"type": "text", "text": "hi"}]}
    assert routes.handoff_messages(messages) == messages


def test_auto_skips_unconfirmed_hosted_routes(env):
    c, calls, _, _ = env
    c.put("/v1/routes/venice-or/key", json={"key": "k1"})
    assert ask(c).headers["x-route"] == "coder-7b"
    assert all("openrouter.ai" not in url for url, *_ in calls)
    assert ask(c, "route:venice-or").headers["x-route"] == "venice-or"
    c.patch("/v1/routes/venice-or", json={"free_only": True})
    assert ask(c).headers["x-route"] == "venice-or"
    c.patch("/v1/routes/venice-or", json={"model": "another-model"})
    assert ask(c).headers["x-route"] == "coder-7b"


def test_browser_may_reorder_routes_cors():
    from fastapi.testclient import TestClient
    import app as appmod
    r = TestClient(appmod.app).options(
        "/v1/routes/order",
        headers={"Origin": "https://2pct.app", "Access-Control-Request-Method": "PUT",
                 "Access-Control-Request-Headers": "authorization,content-type"})
    assert r.status_code == 200
    assert "PUT" in r.headers["access-control-allow-methods"]


def test_default_for_everyone_can_be_set_and_cleared(tmp_path, monkeypatch):
    import app as app_module
    import gateway
    from auth import User, verify_access
    from fastapi.testclient import TestClient

    monkeypatch.setattr(routes, "DATA_DIR", str(tmp_path / "r"))
    monkeypatch.setattr(routes, "_allowed", lambda u: u.email == "doug@example.com")
    app_module.app.dependency_overrides[verify_access] = lambda: User("u1", "doug@example.com")
    try:
        c = TestClient(app_module.app)
        assert c.get("/v1/ai/default").json()["model"] == gateway.DEFAULT_MODEL
        assert c.put("/v1/ai/default", json={"model": "route:uncensoredlabs"}).json()["model"] == "route:uncensoredlabs"
        assert c.get("/v1/ai/default").json()["model"] == "route:uncensoredlabs"
        assert c.put("/v1/ai/default", json={"model": "route:nope"}).status_code == 400
        assert c.put("/v1/ai/default", json={"model": "a b;rm"}).status_code == 400
        assert c.put("/v1/ai/default", json={"model": "huihui_ai/qwen3-abliterated:8b"}).status_code == 200
        assert c.put("/v1/ai/default", json={"model": ""}).json()["model"] == gateway.DEFAULT_MODEL
        app_module.app.dependency_overrides[verify_access] = lambda: User("u2", "other@example.com")
        assert c.put("/v1/ai/default", json={"model": "auto"}).status_code == 403
    finally:
        app_module.app.dependency_overrides.clear()
