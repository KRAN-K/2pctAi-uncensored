import asyncio
import json

from fastapi import HTTPException
from fastapi.responses import JSONResponse, StreamingResponse

import keepalive


def collect(resp):
    async def go():
        out = b""
        async for c in resp.body_iterator:
            out += c
        return out
    return asyncio.run(go())


def test_pings_first_and_while_waiting_then_passes_the_stream():
    async def slow():
        await asyncio.sleep(0.25)

        async def inner():
            yield b"data: hello\n\n"
        return StreamingResponse(inner(), media_type="text/event-stream")
    out = collect(keepalive.streamed(slow(), every=0.1))
    assert out.startswith(keepalive.PING) and out.count(keepalive.PING) >= 2
    assert out.endswith(b"data: hello\n\n")


def test_errors_become_an_event_not_a_dropped_connection():
    async def nope():
        raise HTTPException(429, "that model is used up for today")
    out = collect(keepalive.streamed(nope(), every=0.1))
    assert b"used up for today" in out and b'"code": 429' in out

    async def bad():
        return JSONResponse({"error": {"message": "model not found"}}, status_code=404)
    out = collect(keepalive.streamed(bad(), every=0.1))
    assert b"model not found" in out and b'"code": 404' in out
