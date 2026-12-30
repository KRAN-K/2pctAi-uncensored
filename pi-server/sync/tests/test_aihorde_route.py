"""AI Horde as a Pi route: a submit/poll job queue, not a normal
chat.completions endpoint, so it gets its own branch in routes.chat()
rather than the generic reverse-proxy used by every other hosted route.

Pinned here:
 - it shows up in /v1/routes and the model list with no key at all
 - a chat through it submits, polls until done, and returns an OpenAI-shaped
   chat completion with the generated text
 - a configured key is sent; without one, the anonymous key is used
 - a faulted job surfaces as an error instead of an empty reply
 - in "auto" mode a faulted/failed aihorde entry hands off instead of raising
"""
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


@pytest.fixture()
def env(tmp_path, monkeypatch):
    monkeypatch.setattr(app_module, "_store", Store(str(tmp_path / "g.db")))
    monkeypatch.setattr(routes, "DATA_DIR", str(tmp_path / "routes"))
    monkeypatch.setattr(repos, "DATA_DIR", str(tmp_path / "repos"))
    monkeypatch.setenv("REPOS_ALLOWED_EMAILS", "doug@example.com")
    # The poll loop really sleeps between checks; skip the wait in tests.
    monkeypatch.setattr(routes.asyncio, "sleep", lambda *_: _noop())
    routes._installing.clear()
    user = {"u": User("u1", "doug@example.com")}
    app_module.app.dependency_overrides[verify_token] = lambda: user["u"]
    app_module.app.dependency_overrides[verify_access] = lambda: user["u"]

    calls = []
    state = {"submit_status": 202, "poll_sequence": None, "poll_index": 0}

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.host == "aihorde.net":
            body = json.loads(req.content or b"{}") if req.content else {}
            calls.append((req.method, str(req.url), dict(req.headers), body))
            if req.url.path == "/api/v2/generate/text/async":
                if state["submit_status"] != 202:
                    return httpx.Response(state["submit_status"], json={"message": "no worker available"})
                return httpx.Response(202, json={"id": "job-1", "kudos": 5})
            if req.url.path == "/api/v2/generate/text/status/job-1":
                seq = state["poll_sequence"] or [{"done": True, "faulted": False, "generations": [{"text": "hi there", "state": "ok"}]}]
                i = min(state["poll_index"], len(seq) - 1)
                state["poll_index"] += 1
                return httpx.Response(200, json=seq[i])
        if req.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": "huihui_ai/qwen2.5-coder-abliterate:7b"}]})
        return httpx.Response(200, json={"choices": [{"message": {"content": "from pi"}}]})

    monkeypatch.setattr(routes, "_client_factory", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    monkeypatch.setattr(gateway, "_client_factory", lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)))
    yield TestClient(app_module.app), calls, state, user
    app_module.app.dependency_overrides.clear()


async def _noop():
    return None


def ask(c, model="route:aihorde"):
    return c.post("/v1/ai/chat/completions", json={"model": model, "messages": [{"role": "user", "content": "hi"}]})


def test_appears_in_the_route_list_and_models_with_no_key(env):
    c, _, _, _ = env
    routes_list = {x["id"]: x for x in c.get("/v1/routes").json()["routes"]}
    assert routes_list["aihorde"]["state"] == "ready"
    assert routes_list["aihorde"]["has_key"] is False
    model_ids = [m["id"] for m in routes.route_models()]
    assert "route:aihorde" in model_ids


def test_a_chat_submits_polls_and_returns_the_text(env):
    c, calls, _, _ = env
    r = ask(c)
    assert r.status_code == 200
    assert r.headers["x-route"] == "aihorde"
    assert r.json()["choices"][0]["message"]["content"] == "hi there"

    submit = calls[0]
    assert submit[0] == "POST" and submit[1].endswith("/generate/text/async")
    assert submit[2]["apikey"] == routes.AIHORDE_ANON_KEY  # no key set -> anonymous
    assert submit[3]["prompt"].strip().endswith("Assistant:")
    assert "User: hi" in submit[3]["prompt"]
    assert "models" not in submit[3]  # no model pinned -> any worker may take it

    poll = calls[1]
    assert poll[0] == "GET" and poll[1].endswith("/generate/text/status/job-1")
    assert "apikey" not in poll[2]  # the how-to: reading status needs no key


def test_a_configured_key_is_sent_instead_of_the_anonymous_one(env):
    c, calls, _, _ = env
    assert c.put("/v1/routes/aihorde/key", json={"key": "my-real-key"}).status_code == 200
    ask(c)
    assert calls[0][2]["apikey"] == "my-real-key"


def test_a_pinned_model_is_sent(env):
    c, calls, _, _ = env
    assert c.patch("/v1/routes/aihorde", json={"model": "koboldai/fairseq-dense-13B"}).status_code == 200
    ask(c)
    assert calls[0][3]["models"] == ["koboldai/fairseq-dense-13B"]


def test_a_faulted_job_is_an_error_for_a_chosen_route(env):
    c, _, state, _ = env
    state["poll_sequence"] = [{"done": False, "faulted": True}]
    r = ask(c)
    assert r.status_code == 502


def test_auto_hands_off_past_a_faulted_aihorde(env):
    c, _, state, _ = env
    state["poll_sequence"] = [{"done": False, "faulted": True}]
    r = ask(c, "auto")
    # Falls through to the first Pi entry instead of raising.
    assert r.json()["choices"][0]["message"]["content"] == "from pi"


def test_submit_rejection_is_an_error_not_an_empty_reply(env):
    c, _, state, _ = env
    state["submit_status"] = 400
    r = ask(c)
    assert r.status_code == 502
