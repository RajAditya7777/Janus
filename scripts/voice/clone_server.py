#!/usr/bin/env python
"""
Local text-to-speech server in Jano's cloned voice (F5-TTS, zero-shot, from ~/Documents/Projects/voice).

The model loads once and stays warm, so each line takes seconds instead of a minute. Next.js calls it
through /api/tts (TTS_ENGINE=clone). Run it with:   npm run voice

  POST /tts  {"text": "..."}  ->  audio/wav
  GET  /health
"""
import hashlib
import io
import os
import re
import sys
import threading
import time

VOICE_HOME = os.environ.get("VOICE_HOME", os.path.expanduser("~/Documents/Projects/voice"))
BUNDLE = os.path.join(VOICE_HOME, "voice_model")
PORT = int(os.environ.get("VOICE_PORT", "8765"))
NFE = int(os.environ.get("VOICE_NFE", "8"))  # fewer steps = faster (about 9s a sentence on Apple GPU at 8)
CACHE_DIR = os.path.expanduser("~/.cache/janus-voice")
os.makedirs(CACHE_DIR, exist_ok=True)
SPEED = float(os.environ.get("VOICE_SPEED", "1.0"))

import numpy as np
import soundfile as sf
import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel

from f5_tts.api import F5TTS

ref_wav = os.path.join(BUNDLE, "reference.wav")
ref_txt = open(os.path.join(BUNDLE, "reference.txt")).read().strip()

print("loading F5-TTS …", flush=True)
t0 = time.time()
tts = F5TTS(model="F5TTS_v1_Base")  # picks MPS / CUDA / CPU
print(f"model ready in {time.time() - t0:.1f}s on {tts.device}", flush=True)

lock = threading.Lock()  # one generation at a time
cache: dict[str, bytes] = {}
waiting = 0  # live requests in flight: the warm-up pauses for them
app = FastAPI()


def cache_path(text: str) -> str:
    return os.path.join(CACHE_DIR, hashlib.sha1(f"{NFE}|{SPEED}|{text}".encode()).hexdigest() + ".wav")


def synth(text: str) -> bytes:
    """Cached on disk, so a line is only ever generated once (and survives restarts)."""
    hit = cache.get(text)
    if hit:
        return hit
    path = cache_path(text)
    if os.path.exists(path):
        cache[text] = open(path, "rb").read()
        return cache[text]
    t = time.time()
    with lock:
        wav, sr, _ = tts.infer(ref_file=ref_wav, ref_text=ref_txt, gen_text=text, nfe_step=NFE, speed=SPEED, remove_silence=False, show_info=lambda *_: None, progress=None)
    buf = io.BytesIO()
    sf.write(buf, np.asarray(wav), sr, format="WAV", subtype="PCM_16")
    data = buf.getvalue()
    open(path, "wb").write(data)
    cache[text] = data
    if len(cache) > 400:
        cache.pop(next(iter(cache)))
    print(f"{len(text)} chars in {time.time() - t:.1f}s", flush=True)
    return data


def prewarm():
    """Generates the pet's most common lines in the background, so they play instantly."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "prewarm.txt")
    if not os.path.exists(path):
        return
    for line in open(path).read().splitlines():
        line = clean(line)
        if not line or line.startswith("#"):
            continue
        while waiting:
            time.sleep(0.5)
        try:
            synth(line)
        except Exception as e:  # a bad line must not stop the rest
            print("prewarm failed:", e, flush=True)
    print("prewarm done", flush=True)


class Body(BaseModel):
    text: str


def clean(t: str) -> str:
    t = re.sub(r"\s+", " ", t).strip()
    return t[:600]


@app.get("/health")
def health():
    return {"ok": True, "device": str(tts.device)}


@app.post("/tts")
def speak(body: Body):
    text = clean(body.text)
    if not text:
        raise HTTPException(400, "empty text")
    global waiting
    waiting += 1
    try:
        return Response(synth(text), media_type="audio/wav")
    finally:
        waiting -= 1

if __name__ == "__main__":
    threading.Thread(target=prewarm, daemon=True).start()
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
