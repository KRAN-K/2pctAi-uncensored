"""Relay a signed-in user's own request to their own cloud AI provider.

  POST /v1/relay  {"url", "method", "headers", "body"}  -> the provider's own
  response, streamed back byte for byte (status, content-type and all).

Why this exists: the website runs as a page in the browser, and a browser
refuses to let a page talk to another site directly unless that site opts in
(CORS). Most AI providers never opt in, because they expect to be called from
a server, not a browser tab. The desktop app doesn't have this problem (it
talks to providers through its own Rust helper, outside the browser's rules),
so a provider that works in the Windows app can still fail on the website.
This endpoint is the website's equivalent of that helper: the browser asks
THIS Pi (which it is already allowed to talk to) to make the real call, and
hands back whatever the provider said.

Only a signed-in device may use it (same Google sign-in as chat/project
sync), and only to a public https address — never to anything on the home
network, the Pi itself, or a cloud metadata address. Only the headers an
OpenAI-compatible call actually needs (Authorization, Content-Type, Accept)
are forwarded; nothing else the browser sent (cookies included) goes out.
"""
import ipaddress
import socket
from typing import AsyncIterator, Callable, Optional
from urllib.parse import urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from auth import User, verify_token

router = APIRouter()

MAX_BODY = 2 * 1024 * 1024
# A provider call can stream for a while (a long chat answer); the connect
# itself should fail fast if the host is unreachable.
TIMEOUT = httpx.Timeout(600, connect=10)
FORWARD_REQUEST_HEADERS = {"authorization", "content-type", "accept"}
# Hop-by-hop / framing headers: never copy these from the upstream response,
# httpx/uvicorn set their own for this hop.
DROP_RESPONSE_HEADERS = {
    "content-length", "content-encoding", "transfer-encoding", "connection",
    "keep-alive", "upgrade", "set-cookie",
}

# Tests replace this.
_client_factory: Callable[[], httpx.AsyncClient] = lambda: httpx.AsyncClient(timeout=TIMEOUT)
_resolve: Callable[[str], list] = lambda host: [i[4][0] for i in socket.getaddrinfo(host, None)]


def _public_host(host: str) -> bool:
    try:
        ips = _resolve(host)
    except Exception:
        return False
    if not ips:
        return False
    for ip in ips:
        a = ipaddress.ip_address(ip.split("%")[0])
        if a.is_private or a.is_loopback or a.is_link_local or a.is_reserved or a.is_multicast or a.is_unspecified:
            return False
    return True


def _check_url(url: str) -> None:
    p = urlparse(url)
    if p.scheme != "https" or not p.hostname or p.username or p.password:
        raise HTTPException(400, "only a plain https address can be relayed")
    if not _public_host(p.hostname):
        raise HTTPException(403, "that address is closed to the relay (it is inside the home network, or does not exist)")


class RelayRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2000)
    method: str = "GET"
    headers: dict[str, str] = Field(default_factory=dict)
    body: Optional[str] = None


@router.post("/v1/relay")
async def relay(req: RelayRequest, user: User = Depends(verify_token)) -> StreamingResponse:
    method = req.method.upper()
    if method not in ("GET", "POST"):
        raise HTTPException(400, "only GET or POST can be relayed")
    if req.body and len(req.body.encode("utf-8", errors="ignore")) > MAX_BODY:
        raise HTTPException(413, "that request is too large to relay")
    _check_url(req.url)

    out_headers = {k: v for k, v in req.headers.items() if k.lower() in FORWARD_REQUEST_HEADERS}

    client = _client_factory()
    try:
        upstream_ctx = client.stream(method, req.url, headers=out_headers, content=req.body)
        upstream = await upstream_ctx.__aenter__()
    except httpx.HTTPError as e:
        await client.aclose()
        raise HTTPException(502, f"the provider did not answer: {e}")

    async def body() -> "AsyncIterator[bytes]":
        try:
            async for chunk in upstream.aiter_bytes():
                yield chunk
        finally:
            await upstream_ctx.__aexit__(None, None, None)
            await client.aclose()

    resp_headers = {k: v for k, v in upstream.headers.items() if k.lower() not in DROP_RESPONSE_HEADERS}
    return StreamingResponse(
        body(),
        status_code=upstream.status_code,
        headers=resp_headers,
        media_type=upstream.headers.get("content-type"),
    )
