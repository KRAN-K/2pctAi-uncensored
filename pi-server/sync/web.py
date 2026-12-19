"""Read a web page for the chat (the website has no way to do it from the browser).

  GET /v1/web/fetch?url=...  -> {"url", "status", "title", "text", "truncated"}

Only http and https, never an address inside the Pi's own network (localhost, 192.168.x, the cloud's
metadata address and so on, checked after the name is looked up and again on every redirect). The page
is read as text; scripts, styles and menus are dropped. Only approved accounts (same sign-in as the AI).
This only reads: nothing here logs in, posts or clicks.
"""
import ipaddress
import socket
from html.parser import HTMLParser
from typing import Callable
from urllib.parse import urljoin, urlparse

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.concurrency import run_in_threadpool

from auth import User, verify_access

router = APIRouter()

MAX_BYTES = 3 * 1024 * 1024
MAX_TEXT = 40_000
MAX_REDIRECTS = 4
SKIP_TAGS = {"script", "style", "noscript", "svg", "nav", "footer", "header", "form", "iframe", "template"}
BLOCK_TAGS = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "pre", "table"}

# Tests replace these.
_client_factory: Callable[[], httpx.AsyncClient] = lambda: httpx.AsyncClient(timeout=httpx.Timeout(20, connect=8), headers={"User-Agent": "Mozilla/5.0 (compatible; 2pctai-pi)"})
_resolve: Callable[[str], list] = lambda host: [i[4][0] for i in socket.getaddrinfo(host, None)]


def _public(host: str) -> bool:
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


def _check(url: str) -> str:
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname or p.username or p.password:
        raise HTTPException(400, "only plain http or https addresses can be read")
    if p.port not in (None, 80, 443, 8080, 8443):
        raise HTTPException(400, "that port is not allowed")
    if not _public(p.hostname):
        raise HTTPException(403, "that address is closed to the AI (it is inside the home network, or does not exist)")
    return url


class _Text(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.title = ""
        self._skip = 0
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        if tag in SKIP_TAGS:
            self._skip += 1
        elif tag == "title":
            self._in_title = True
        elif tag in BLOCK_TAGS:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in SKIP_TAGS and self._skip:
            self._skip -= 1
        elif tag == "title":
            self._in_title = False
        elif tag in BLOCK_TAGS:
            self.parts.append("\n")

    def handle_data(self, data):
        if self._in_title:
            self.title += data.strip()
        elif not self._skip and data.strip():
            self.parts.append(data)


def to_text(html: str) -> tuple[str, str]:
    p = _Text()
    p.feed(html)
    lines = [" ".join(l.split()) for l in "".join(p.parts).splitlines()]
    out: list[str] = []
    for l in lines:
        if l and (not out or out[-1] != l):
            out.append(l)
    return p.title[:200], "\n".join(out)


async def _get(url: str) -> tuple[httpx.Response, bytes, str]:
    async with _client_factory() as c:
        for _ in range(MAX_REDIRECTS + 1):
            _check(url)
            try:
                async with c.stream("GET", url, follow_redirects=False) as r:
                    if r.status_code in (301, 302, 303, 307, 308) and r.headers.get("location"):
                        url = urljoin(url, r.headers["location"])
                        continue
                    ctype = r.headers.get("content-type", "").lower()
                    if ctype and not any(t in ctype for t in ("text/", "json", "xml", "xhtml")):
                        raise HTTPException(415, "that address is a file, not a page")
                    buf = bytearray()
                    async for chunk in r.aiter_bytes():
                        buf += chunk
                        if len(buf) > MAX_BYTES:
                            break
                    return r, bytes(buf[:MAX_BYTES]), url
            except httpx.HTTPError:
                raise HTTPException(502, "the page did not answer")
    raise HTTPException(502, "too many redirects")


@router.get("/v1/web/fetch")
async def fetch(url: str = Query(min_length=8, max_length=2000), max_chars: int = Query(MAX_TEXT, ge=500, le=MAX_TEXT),
                user: User = Depends(verify_access)) -> dict:
    r, raw, final = await _get(url)
    text_raw = raw.decode(r.encoding or "utf-8", errors="replace")
    ctype = r.headers.get("content-type", "").lower()
    if "html" in ctype or text_raw.lstrip()[:15].lower().startswith(("<!doctype", "<html")):
        title, text = await run_in_threadpool(to_text, text_raw)
    else:
        title, text = "", text_raw
    return {"url": final, "status": r.status_code, "title": title, "text": text[:max_chars], "truncated": len(text) > max_chars}
