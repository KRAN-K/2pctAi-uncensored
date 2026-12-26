"""Home AI gateway: the 16 GB Pi's AI and free web search for approved Google
accounts, behind the same sign-in as sync, or an access code for people without Google.

  GET  /v1/ai/models            -> Ollama's model list (OpenAI shape)
  POST /v1/ai/chat/completions  -> Ollama's OpenAI-compatible chat, streamed
  GET  /v1/search?q=...         -> DuckDuckGo results (no key, no account)

Ollama itself stays private on the Pi (it has no login). Only this gateway,
which checks the Google token and the approved-email list, is published.
"""
import os
import re
from typing import AsyncIterator, Callable, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

import keepalive
import repos
import routes
from auth import User, verify_access

router = APIRouter()

OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://host.docker.internal:11434").rstrip("/")
VOICE_URL = os.environ.get("VOICE_URL", "http://voice:8000").rstrip("/")
DEFAULT_MODEL = os.environ.get("AI_DEFAULT_MODEL", "huihui_ai/qwen3-abliterated:4b")
# Thinking is off unless the app asks: this model otherwise spends its answer on "thinking" and is slow.
DEFAULT_REASONING = os.environ.get("AI_REASONING", "none")
MAX_BODY = 2 * 1024 * 1024
MAX_SEARCH_RESULTS = 10

# Tests replace these.
_client_factory: Callable[[], httpx.AsyncClient] = lambda: httpx.AsyncClient(timeout=httpx.Timeout(600, connect=10))
_search_fn: Optional[Callable[[str, int], list]] = None


def _search(q: str, n: int) -> list:
    if _search_fn is not None:
        return _search_fn(q, n)
    from ddgs import DDGS

    return list(DDGS().text(q, max_results=n))


@router.get("/v1/models")  # the OpenAI path, so an app can take this as an OpenAI-compatible server
@router.get("/v1/ai/models")
async def models(user: User = Depends(verify_access)):
    async with _client_factory() as c:
        try:
            r = await c.get(f"{OLLAMA_URL}/v1/models")
        except httpx.HTTPError:
            raise HTTPException(502, "the AI on the Pi is not answering")
    data = r.json()
    if r.status_code == 200 and isinstance(data, dict) and isinstance(data.get("data"), list) and routes._allowed(user):
        have = {str(m.get("id")) for m in data["data"] if isinstance(m, dict)}
        data["data"] = routes.route_models(have) + data["data"]
    return JSONResponse(data, status_code=r.status_code)


@router.post("/v1/ai/preload")
async def preload(request: Request, user: User = Depends(verify_access)):
    """Load a model into memory now and keep it there (keep_alive -1 = until the Pi restarts or another model is asked for),
    so the first question does not wait for the load. Body: {"model": "name", "keep_alive": "-1"|"24h"|"0"}; "0" unloads."""
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(400, "bad JSON")
    model = str((body or {}).get("model") or "").strip()
    if not model or len(model) > 200:
        raise HTTPException(400, "model required")
    keep = str((body or {}).get("keep_alive") or "-1")
    if keep not in ("-1", "0") and not re.fullmatch(r"\d{1,4}[smh]", keep):
        raise HTTPException(400, "bad keep_alive")
    ka: object = int(keep) if keep in ("-1", "0") else keep
    # A generate call with no prompt only loads the model.
    async with _client_factory() as c:
        try:
            r = await c.post(f"{OLLAMA_URL}/api/generate", json={"model": model, "keep_alive": ka}, timeout=600)
        except httpx.HTTPError:
            raise HTTPException(502, "the AI on the Pi is not answering")
    if r.status_code != 200:
        raise HTTPException(502, "the AI on the Pi could not load that model")
    return {"ok": True, "model": model, "keep_alive": keep}


def _kept(expires_at: object) -> bool:
    """Ollama marks a model kept with keep_alive -1 by a zero or far-away expiry time."""
    from datetime import datetime, timedelta, timezone

    if not isinstance(expires_at, str) or not expires_at:
        return True
    try:
        t = datetime.fromisoformat(expires_at.replace("Z", "+00:00"))
    except ValueError:
        return False
    if t.year <= 1:
        return True
    return t.astimezone(timezone.utc) - datetime.now(timezone.utc) > timedelta(days=30)


@router.get("/v1/ai/loaded")
async def loaded(user: User = Depends(verify_access)):
    """Which models are in the Pi's memory right now, and which of them are kept there (not just warm for a few minutes)."""
    async with _client_factory() as c:
        try:
            r = await c.get(f"{OLLAMA_URL}/api/ps")
        except httpx.HTTPError:
            raise HTTPException(502, "the AI on the Pi is not answering")
    if r.status_code != 200:
        raise HTTPException(502, "the AI on the Pi is not answering")
    out = [
        {"name": str(m.get("name") or m.get("model") or ""), "kept": _kept(m.get("expires_at"))}
        for m in r.json().get("models", [])
        if isinstance(m, dict)
    ]
    return {"models": out}


def current_default() -> str:
    """The default everyone gets: the one picked in the app (kept on the Pi), else AI_DEFAULT_MODEL."""
    return routes.read_default() or DEFAULT_MODEL


@router.get("/v1/ai/default")
async def default_model(user: User = Depends(verify_access)):
    """The model the Pi offers everyone who has not picked their own."""
    return {"model": current_default()}


class SetDefault(BaseModel):
    model: str = Field(default="", max_length=200)


@router.put("/v1/ai/default")
async def set_default_model(body: SetDefault, user: User = Depends(verify_access)):
    """Make any model the default for everyone: a Pi model, "auto", or "route:<id>" (a hosted one too). Empty puts back the Pi's own."""
    if not routes._allowed(user):
        raise HTTPException(403, "This account may not change the default for everyone.")
    m = body.model.strip()
    if not routes.valid_default(m):
        raise HTTPException(400, "That is not a model the Pi knows.")
    routes.write_default(m)
    return {"model": current_default()}


async def warm_default() -> None:
    """At start, load the default model and keep it (keep_alive -1), so the first question of the day is quick. Best effort."""
    if os.environ.get("AI_WARM_DEFAULT", "1") != "1":
        return
    import asyncio

    if routes.wants_route(current_default()):
        return  # a route is not one Ollama model to load
    for _ in range(12):  # Ollama may still be starting
        try:
            async with _client_factory() as c:
                r = await c.post(f"{OLLAMA_URL}/api/generate", json={"model": current_default(), "keep_alive": -1}, timeout=600)
            if r.status_code == 200:
                return
        except httpx.HTTPError:
            pass
        await asyncio.sleep(20)


@router.get("/v1/ai/installed")
async def installed(user: User = Depends(verify_access)):
    """What is installed on the Pi (name, size, family, quantization), for the app's Models page."""
    async with _client_factory() as c:
        try:
            r = await c.get(f"{OLLAMA_URL}/api/tags")
        except httpx.HTTPError:
            raise HTTPException(502, "the AI on the Pi is not answering")
    if r.status_code != 200:
        raise HTTPException(502, "the AI on the Pi is not answering")
    out = []
    for m in r.json().get("models", []):
        d = m.get("details") or {}
        out.append({
            "name": m.get("name") or m.get("model") or "",
            "size": int(m.get("size") or 0),
            "modified": m.get("modified_at") or "",
            "family": d.get("family") or "",
            "parameters": d.get("parameter_size") or "",
            "quantization": d.get("quantization_level") or "",
        })
    out.sort(key=lambda x: x["name"].lower())
    return {"models": out}


MAX_AUDIO = 25 * 1024 * 1024
DATA_DIR = os.environ.get("DATA_DIR", "/data")


@router.get("/v1/ai/pi-status")
async def pi_status(user: User = Depends(verify_access)):
    """Free space on the Pi's big drive (where the server keeps its data)."""
    import shutil
    try:
        u = shutil.disk_usage(DATA_DIR)
        return {"disk_total": u.total, "disk_free": u.free}
    except OSError:
        return {"disk_total": 0, "disk_free": 0}


@router.get("/v1/ai/voice-status")
async def voice_status(user: User = Depends(verify_access)):
    async with _client_factory() as c:
        try:
            r = await c.get(f"{VOICE_URL}/health", timeout=5)
            return {"available": r.status_code == 200}
        except httpx.HTTPError:
            return {"available": False}


@router.post("/v1/ai/transcribe")
async def transcribe(request: Request, user: User = Depends(verify_access)):
    """Audio in (the body), text out: {"text": "..."}."""
    body = await request.body()
    if not body:
        raise HTTPException(400, "no audio")
    if len(body) > MAX_AUDIO:
        raise HTTPException(413, "audio too long")
    async with _client_factory() as c:
        try:
            r = await c.post(f"{VOICE_URL}/stt", content=body)
        except httpx.HTTPError:
            raise HTTPException(502, "the voice on the Pi is not answering")
    if r.status_code != 200:
        raise HTTPException(502 if r.status_code >= 500 else r.status_code, "the voice could not read that audio: " + str((r.json() if r.headers.get("content-type", "").startswith("application/json") else {}).get("detail", ""))[:300])
    return JSONResponse(r.json())


@router.post("/v1/ai/speak")
async def speak(request: Request, user: User = Depends(verify_access)):
    """{"text": "...", "voice": "af_heart"} in, a wav out."""
    try:
        j = await request.json()
    except Exception:
        raise HTTPException(400, "bad request")
    text = str((j or {}).get("text") or "").strip()
    if not text:
        raise HTTPException(400, "no text")
    payload = {"text": text[:1500]}
    if (j or {}).get("voice"):
        payload["voice"] = str(j["voice"])[:40]
    async with _client_factory() as c:
        try:
            r = await c.post(f"{VOICE_URL}/tts", json=payload)
        except httpx.HTTPError:
            raise HTTPException(502, "the voice on the Pi is not answering")
    if r.status_code != 200:
        raise HTTPException(502, "the voice could not speak that")
    return Response(r.content, media_type="audio/wav")


@router.post("/v1/chat/completions")
@router.post("/v1/ai/chat/completions")
async def chat(request: Request, user: User = Depends(verify_access)):
    try:
        wants_stream = bool((await request.json()).get("stream"))
    except Exception:
        wants_stream = False
    if wants_stream:
        return keepalive.streamed(_chat(request, user))
    return await _chat(request, user)


async def _chat(request: Request, user: User):
    raw = await request.body()
    if len(raw) > MAX_BODY:
        raise HTTPException(413, "request too big")
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(400, "bad JSON")
    if not isinstance(body, dict) or not isinstance(body.get("messages"), list):
        raise HTTPException(400, "messages required")
    body.setdefault("model", current_default())
    print(f"chat model={body['model']} keys={sorted(body)[:20]}", flush=True)
    if routes.wants_route(str(body["model"])):
        async def prepare_pi(b: dict) -> dict:
            b = dict(b)
            b.pop("repo_context", None)
            if body.get("repo_context", True):
                try:
                    extra = await run_in_threadpool(repos.context_for, user, b["messages"])
                except Exception:
                    extra = None
                if extra:
                    b["messages"] = [{"role": "system", "content": extra}] + list(b["messages"])
            if DEFAULT_REASONING and DEFAULT_REASONING != "keep":
                b.setdefault("reasoning_effort", DEFAULT_REASONING)
            return b

        return await routes.chat(user, body, prepare_pi)
    # Your own repos, for the accounts that are set up for them: the best matching pieces go in front of the chat.
    # An app can switch it off for one request with "repo_context": false. The field never reaches Ollama.
    use_repos = body.pop("repo_context", True)
    if use_repos:
        try:
            extra = await run_in_threadpool(repos.context_for, user, body["messages"])
        except Exception:
            extra = None
        if extra:
            body["messages"] = [{"role": "system", "content": extra}] + list(body["messages"])
    if DEFAULT_REASONING and DEFAULT_REASONING != "keep":
        body.setdefault("reasoning_effort", DEFAULT_REASONING)
    # Ollama's pull/delete and everything else is not exposed: this route only chats.
    stream = bool(body.get("stream"))
    client = _client_factory()

    if not stream:
        try:
            r = await client.post(f"{OLLAMA_URL}/v1/chat/completions", json=body)
        except httpx.HTTPError:
            raise HTTPException(502, "the AI on the Pi is not answering")
        finally:
            await client.aclose()
        if r.status_code >= 400:
            print(f"chat upstream {r.status_code}: {r.text[:300]}", flush=True)
        return JSONResponse(r.json(), status_code=r.status_code)

    req = client.build_request("POST", f"{OLLAMA_URL}/v1/chat/completions", json=body)
    try:
        upstream = await client.send(req, stream=True)
    except httpx.HTTPError:
        await client.aclose()
        raise HTTPException(502, "the AI on the Pi is not answering")
    if upstream.status_code >= 400:
        data = await upstream.aread()
        await upstream.aclose()
        await client.aclose()
        print(f"chat upstream {upstream.status_code}: {data[:300]!r}", flush=True)
        return Response(data, status_code=upstream.status_code,
                        media_type=upstream.headers.get("content-type", "application/json"))

    async def pipe() -> AsyncIterator[bytes]:
        try:
            async for chunk in upstream.aiter_raw():
                yield chunk
        finally:
            await upstream.aclose()
            await client.aclose()

    return StreamingResponse(pipe(), status_code=upstream.status_code,
                             media_type=upstream.headers.get("content-type", "text/event-stream"))


@router.get("/v1/search")
def search(q: str = Query(min_length=1, max_length=300), n: int = Query(5, ge=1, le=MAX_SEARCH_RESULTS),
           user: User = Depends(verify_access)):
    try:
        found = _search(q, n)
    except Exception:
        raise HTTPException(502, "search is not available right now")
    return {"query": q, "results": [
        {"title": str(r.get("title", "")), "url": str(r.get("href") or r.get("url", "")), "snippet": str(r.get("body", ""))}
        for r in found
    ]}
