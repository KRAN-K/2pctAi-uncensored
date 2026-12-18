import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient
import voice

c = TestClient(voice.app)


def test_stt_returns_text(monkeypatch):
    monkeypatch.setattr(voice, "transcribe", lambda p: "hello there")
    assert c.post("/stt", content=b"abc").json() == {"text": "hello there"}


def test_stt_empty_and_failure(monkeypatch):
    assert c.post("/stt", content=b"").status_code == 400
    def boom(p): raise RuntimeError("x")
    monkeypatch.setattr(voice, "transcribe", boom)
    assert c.post("/stt", content=b"abc").status_code == 422


def test_tts(monkeypatch):
    seen = {}
    def fake(t, v): seen["a"] = (t, v); return b"RIFFwav"
    monkeypatch.setattr(voice, "synthesize", fake)
    r = c.post("/tts", json={"text": " hi ", "voice": "af_bella"})
    assert r.content == b"RIFFwav" and r.headers["content-type"] == "audio/wav"
    assert seen["a"] == ("hi", "af_bella")
    assert c.post("/tts", json={"text": ""}).status_code == 400
    assert c.post("/tts", json={"text": "x", "voice": "../etc"}).status_code == 400
