"""Listen and speak for the home AI. Only the sync server talks to this.

POST /stt   raw audio body (webm, wav, mp3 ...)  ->  {"text": "..."}
POST /tts   {"text": "...", "voice": "af_heart"}  ->  audio/wav
GET  /health
The models load on first use and are kept; the Kokoro files are fetched once
into /models.
"""
import io
import logging
import os
import threading
import tempfile
import urllib.request
from typing import Any, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse, Response

MODELS = os.environ.get("VOICE_MODELS", "/models")
WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "small.en")
DEFAULT_VOICE = os.environ.get("VOICE_DEFAULT", "af_heart")
KOKORO_BASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
KOKORO_FILES = ("kokoro-v1.0.int8.onnx", "voices-v1.0.bin")
MAX_AUDIO = 25 * 1024 * 1024
MAX_TEXT = 1500

log = logging.getLogger("voice")
logging.basicConfig(level=logging.INFO)
app = FastAPI()
_whisper: Any = None
_kokoro: Any = None


def _load_whisper() -> Any:
    global _whisper
    if _whisper is None:
        from faster_whisper import WhisperModel
        _whisper = WhisperModel(WHISPER_MODEL, device="cpu", compute_type="int8", download_root=MODELS)
    return _whisper


def _load_kokoro() -> Any:
    global _kokoro
    if _kokoro is None:
        from kokoro_onnx import Kokoro
        paths = []
        for name in KOKORO_FILES:
            p = os.path.join(MODELS, name)
            if not os.path.exists(p):
                urllib.request.urlretrieve(KOKORO_BASE + name, p + ".part")
                os.replace(p + ".part", p)
            paths.append(p)
        _kokoro = Kokoro(*paths)
    return _kokoro


def _decode(path: str):
    """Any browser recording to 16 kHz mono floats, with ffmpeg (the image has it)."""
    import subprocess
    import numpy as np
    out = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
        capture_output=True, timeout=60, check=True,
    ).stdout
    return np.frombuffer(out, dtype=np.float32)


def transcribe(path: str) -> str:
    segments, _ = _load_whisper().transcribe(_decode(path), language="en", vad_filter=True, beam_size=1)
    return " ".join(s.text.strip() for s in segments).strip()


def synthesize(text: str, voice: str) -> bytes:
    import soundfile as sf
    samples, rate = _load_kokoro().create(text, voice=voice, speed=1.0, lang="en-us")
    buf = io.BytesIO()
    sf.write(buf, samples, rate, format="WAV")
    return buf.getvalue()


def _warm() -> None:
    """Fetch and load both models at start, so the first talk is quick and a failure shows in the log."""
    for name, fn in (("whisper", _load_whisper), ("kokoro", _load_kokoro)):
        try:
            fn()
            log.info("%s ready", name)
        except Exception:
            log.exception("%s failed to load", name)


@app.on_event("startup")
def _start() -> None:
    if os.environ.get("VOICE_WARM", "1") == "1":
        threading.Thread(target=_warm, daemon=True).start()


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/stt")
async def stt(request: Request):
    body = await request.body()
    if not body:
        raise HTTPException(400, "no audio")
    if len(body) > MAX_AUDIO:
        raise HTTPException(413, "audio too long")
    with tempfile.NamedTemporaryFile(suffix=".audio") as f:
        f.write(body)
        f.flush()
        try:
            text = transcribe(f.name)
        except Exception as e:
            log.exception("transcribe failed")
            raise HTTPException(422, "could not read that audio: %s: %s" % (type(e).__name__, str(e)[:200]))
    return {"text": text}


@app.post("/tts")
async def tts(request: Request):
    try:
        j = await request.json()
    except Exception:
        raise HTTPException(400, "bad request")
    text = str(j.get("text") or "").strip()
    voice: Optional[str] = j.get("voice") or DEFAULT_VOICE
    if not text:
        raise HTTPException(400, "no text")
    if len(text) > MAX_TEXT:
        text = text[:MAX_TEXT]
    if not str(voice).replace("_", "").isalnum():
        raise HTTPException(400, "bad voice")
    try:
        wav = synthesize(text, str(voice))
    except Exception as e:
        log.exception("speak failed")
        raise HTTPException(500, "could not speak that: %s: %s" % (type(e).__name__, str(e)[:200]))
    return Response(wav, media_type="audio/wav")
