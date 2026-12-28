"""2%Ai sync server: chats, projects, settings and provider API keys for the
approved accounts. Also relays the website's own cloud-provider calls past
providers that refuse browser requests directly (relay.py).

Routes live under /v1 so a reverse proxy can publish them at a path such as
https://2pct.app/sync/ (strip the prefix). Ollama is NOT behind this server.
"""
import os
from typing import Any, Optional

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from auth import User, verify_token
import auth
import gateway
import github
import images
import legal
import relay
import repos
import sessions
import routes
import web
from store import KINDS, MAX_ID_LEN, MAX_ITEM_BYTES, MAX_ITEMS_PER_PUSH, SECRET_CARRYING_KIND, Store, find_secret_key

import json

DB_PATH = os.environ.get("SYNC_DB", "/data/sync.db")
QUOTA_MB = int(os.environ.get("USER_QUOTA_MB", "2048"))

app = FastAPI(title="2%Ai sync", docs_url=None, redoc_url=None)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.environ.get(
        "CORS_ORIGINS", "https://2pct.app,tauri://localhost,http://tauri.localhost,https://tauri.localhost"
    ).split(",") if o.strip()],
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(gateway.router)
app.include_router(github.router)
app.include_router(images.router)
app.include_router(repos.router)
app.include_router(web.router)
app.include_router(routes.router)
app.include_router(relay.router)
app.include_router(legal.router)
app.include_router(sessions.router)


@app.on_event("startup")
def _daily_repo_pull() -> None:
    if os.environ.get("REPOS_DAILY", "1") == "1":
        repos.start_scheduler()


@app.on_event("startup")
async def _warm_default_model() -> None:
    import asyncio

    asyncio.get_event_loop().create_task(gateway.warm_default())


_store: Optional[Store] = None


def store() -> Store:
    global _store
    if _store is None:
        os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
        _store = Store(DB_PATH)
    return _store


auth.set_session_lookup(lambda token: store().session_user(token))


class Item(BaseModel):
    kind: str
    id: str = Field(min_length=1, max_length=MAX_ID_LEN)
    updated_at: int = Field(ge=0)
    deleted: bool = False
    data: Any = None


class PushBody(BaseModel):
    items: list[Item]


@app.get("/healthz")
def healthz() -> dict:
    return {"ok": True}


@app.get("/v1/me")
def me(user: User = Depends(verify_token)) -> dict:
    used = store().usage_bytes(user.sub)
    return {"email": user.email, "used_bytes": used, "quota_bytes": QUOTA_MB * 1024 * 1024}


@app.get("/v1/pull")
def pull(since: int = Query(0, ge=0), limit: int = Query(200, ge=1, le=500), user: User = Depends(verify_token)) -> dict:
    return store().pull(user.sub, since, limit)


@app.post("/v1/push")
def push(body: PushBody, user: User = Depends(verify_token)) -> dict:
    if len(body.items) > MAX_ITEMS_PER_PUSH:
        raise HTTPException(413, f"at most {MAX_ITEMS_PER_PUSH} items per push")
    good: list[dict] = []
    rejected: list[dict] = []
    for it in body.items:
        ref = {"kind": it.kind, "id": it.id}
        if it.kind not in KINDS:
            rejected.append({**ref, "reason": "bad_kind"})
            continue
        if not it.deleted:
            if it.data is None:
                rejected.append({**ref, "reason": "no_data"})
                continue
            if len(json.dumps(it.data, separators=(",", ":"))) > MAX_ITEM_BYTES:
                rejected.append({**ref, "reason": "too_big"})
                continue
            if it.kind != SECRET_CARRYING_KIND:
                hit = find_secret_key(it.data)
                if hit:
                    rejected.append({**ref, "reason": "secret_key_name:" + hit})
                    continue
        good.append({"kind": it.kind, "id": it.id, "updated_at": it.updated_at, "deleted": it.deleted, "data": it.data})
    result = store().push(user.sub, user.email, good, QUOTA_MB * 1024 * 1024)
    result["rejected"] = rejected + result["rejected"]
    return result
