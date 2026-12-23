"""Keep a streaming chat alive through Cloudflare.

Cloudflare closes a request that has sent nothing for about 100 seconds. A small model on the Pi can spend longer
than that reading a long prompt before its first word, so the browser sees "Failed to fetch". The answer is
sent from the start as a stream that begins with SSE comments (": ..." lines, which every SSE reader ignores),
and the real answer follows when it is ready.
"""
import asyncio
import json
from typing import AsyncIterator, Awaitable

from fastapi import HTTPException
from fastapi.responses import Response, StreamingResponse

PING = b": still working\n\n"
EVERY = 10.0


def _error_event(status: int, message: str) -> bytes:
    return b"data: " + json.dumps({"error": {"message": message, "code": status}}).encode() + b"\n\n"


def streamed(work: Awaitable[Response], every: float = EVERY) -> StreamingResponse:
    async def gen() -> AsyncIterator[bytes]:
        task = asyncio.ensure_future(work)
        try:
            yield PING
            while True:
                done, _ = await asyncio.wait({task}, timeout=every)
                if done:
                    break
                yield PING
            try:
                res = task.result()
            except HTTPException as e:
                yield _error_event(e.status_code, str(e.detail))
                return
            except Exception as e:  # never leave the browser hanging
                yield _error_event(500, f"the server could not answer: {type(e).__name__}")
                return
            if isinstance(res, StreamingResponse):
                async for chunk in res.body_iterator:
                    yield chunk if isinstance(chunk, bytes) else str(chunk).encode()
            else:
                body = bytes(res.body)
                if res.status_code >= 400:
                    try:
                        message = json.loads(body).get("error") or json.loads(body).get("detail") or body.decode()[:300]
                    except Exception:
                        message = body.decode(errors="replace")[:300]
                    if isinstance(message, dict):
                        message = message.get("message") or json.dumps(message)[:300]
                    yield _error_event(res.status_code, str(message))
                else:
                    yield b"data: " + body + b"\n\ndata: [DONE]\n\n"
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
