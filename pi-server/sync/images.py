"""Picture maker: the `image` tool asks the Pi, the Pi asks the Perchance container, the picture is
kept in /data/images under a random name and handed back as a link.

The Perchance container (pi-server/perchance) drives a hidden browser against perchance.org, so it
depends on that site and can break when it changes. Nothing here holds a key or a login.
"""
import base64
import os
import re
import secrets
from typing import Callable, Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from auth import User, verify_token

router = APIRouter()

PERCHANCE_URL = os.environ.get("PERCHANCE_URL", "http://perchance:8000").rstrip("/")
IMAGES_DIR = os.environ.get("IMAGES_DIR", "/data/images")
PUBLIC_URL = os.environ.get("PUBLIC_URL", "https://ai.2pct.app").rstrip("/")
NAME = re.compile(r"^[a-f0-9]{32}\.(jpg|png|webp)$")

# Tests replace this.
_client_factory: Callable[[], httpx.AsyncClient] = lambda: httpx.AsyncClient(timeout=httpx.Timeout(240, connect=10))


class Make(BaseModel):
    prompt: str = Field(min_length=1, max_length=2000)
    negative_prompt: Optional[str] = Field(default=None, max_length=1000)
    style: Optional[str] = Field(default=None, max_length=80)
    aspect_ratio: Optional[str] = Field(default=None, max_length=20)


@router.get("/v1/image/status")
async def status(user: User = Depends(verify_token)) -> dict:
    try:
        async with _client_factory() as c:
            r = await c.get(f"{PERCHANCE_URL}/v1/health", timeout=8)
        return {"configured": True, "ready": r.status_code == 200}
    except Exception:
        return {"configured": True, "ready": False}


@router.post("/v1/image/generate")
async def generate(body: Make, user: User = Depends(verify_token)) -> dict:
    payload: dict = {"prompt": body.prompt, "num_images": 1, "response_format": "b64"}
    for k in ("negative_prompt", "style", "aspect_ratio"):
        v = getattr(body, k)
        if v:
            payload[k] = v
    try:
        async with _client_factory() as c:
            r = await c.post(f"{PERCHANCE_URL}/api/v1/generate", json=payload)
    except Exception:
        raise HTTPException(503, "The picture maker is not running on the Pi")
    if r.status_code != 200:
        raise HTTPException(502, "The picture maker could not make that picture")
    try:
        item = r.json()["images"][0]
        data = base64.b64decode(item["b64"])
    except Exception:
        raise HTTPException(502, "The picture maker sent nothing back")
    if len(data) < 500:
        raise HTTPException(502, "The picture maker sent nothing back")
    ext = "png" if data[:4] == b"\x89PNG" else "webp" if data[8:12] == b"WEBP" else "jpg"
    name = f"{secrets.token_hex(16)}.{ext}"
    os.makedirs(IMAGES_DIR, exist_ok=True)
    with open(os.path.join(IMAGES_DIR, name), "wb") as f:
        f.write(data)
    return {"url": f"{PUBLIC_URL}/v1/image/{name}", "name": name}


# Open on purpose: a chat shows the picture with a plain link, and the name is a random 128-bit
# value nobody can guess.
@router.get("/v1/image/{name}")
def fetch(name: str) -> FileResponse:
    if not NAME.match(name):
        raise HTTPException(404, "Not found")
    path = os.path.join(IMAGES_DIR, name)
    if not os.path.isfile(path):
        raise HTTPException(404, "Not found")
    return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})
