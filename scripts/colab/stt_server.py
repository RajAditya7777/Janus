"""
Whisper speech recognition for Jano, on a Colab GPU.

Serves an OpenAI-compatible POST /v1/audio/transcriptions (the shape the site's /api/stt route
already speaks) with faster-whisper large-v3, which handles Indian-English and other accents far
better than the small in-browser model. A Cloudflare quick tunnel gives it a public HTTPS URL.

Run it from your Mac with the official Colab CLI:
    colab new --gpu T4 -s jano-stt
    colab exec -s jano-stt -f scripts/colab/stt_server.py
It prints the URL and token to put in .env.local:
    VOICE_BASE_URL=https://<something>.trycloudflare.com/v1
    VOICE_API_KEY=<token>
    STT_MODEL=large-v3
    STT_LANGUAGE=en
Stop it with:  colab stop -s jano-stt
"""

import os
import re
import secrets
import subprocess
import sys
import textwrap
import time

MODEL = os.environ.get("JANO_STT_MODEL", "large-v3")
PORT = 8000
TOKEN = os.environ.get("JANO_STT_TOKEN") or secrets.token_urlsafe(24)

subprocess.run([sys.executable, "-m", "pip", "install", "-q", "faster-whisper==1.1.1", "fastapi", "uvicorn[standard]", "python-multipart",
                # CTranslate2 needs CUDA 12 cuBLAS/cuDNN, which newer Colab images don't ship.
                "nvidia-cublas-cu12", "nvidia-cudnn-cu12==9.*"], check=True)
# nvidia.* are namespace packages (no __file__): find the folders holding the shared libraries.
NV_LIBS = ":".join(sorted({os.path.dirname(p) for p in subprocess.run(
    "find / -path /proc -prune -o \\( -name 'libcublas.so.12' -o -name 'libcudnn.so.9' \\) -print 2>/dev/null",
    shell=True, capture_output=True, text=True).stdout.split()}))
print("CUDA 12 libraries:", NV_LIBS or "not found")
SERVER_ENV = {**os.environ, "LD_LIBRARY_PATH": NV_LIBS + ":" + os.environ.get("LD_LIBRARY_PATH", "")}
if not os.path.exists("/usr/local/bin/cloudflared"):
    subprocess.run(["wget", "-q", "-O", "/usr/local/bin/cloudflared", "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"], check=True)
    os.chmod("/usr/local/bin/cloudflared", 0o755)

server = textwrap.dedent(
    f'''
    import io, tempfile, wave
    import numpy as np
    from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
    from faster_whisper import WhisperModel

    model = WhisperModel("{MODEL}", device="cuda", compute_type="float16")

    def wav_to_float32(data):
        with wave.open(io.BytesIO(data)) as w:
            rate, ch, width = w.getframerate(), w.getnchannels(), w.getsampwidth()
            pcm = w.readframes(w.getnframes())
        if width != 2:
            return None
        x = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
        if ch > 1:
            x = x.reshape(-1, ch).mean(axis=1)
        if rate != 16000:
            n = int(len(x) * 16000 / rate)
            x = np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.float32)
        return x
    app = FastAPI()

    @app.get("/health")
    def health():
        return {{"ok": True, "model": "{MODEL}"}}

    @app.post("/v1/audio/transcriptions")
    async def transcribe(
        file: UploadFile = File(...),
        model_name: str = Form("{MODEL}", alias="model"),
        language: str = Form("en"),
        prompt: str = Form(""),
        response_format: str = Form("json"),
        temperature: float = Form(0.0),
        authorization: str = Header(""),
    ):
        if authorization != "Bearer {TOKEN}":
            raise HTTPException(status_code=401, detail="bad token")
        data = await file.read()
        # The site sends 16-bit PCM WAV: decode it with numpy, so no ffmpeg/PyAV version issues.
        audio = wav_to_float32(data) if data[:4] == b"RIFF" else None
        if audio is None:
            with tempfile.NamedTemporaryFile(suffix=".audio") as f:
                f.write(data)
                f.flush()
                audio = f.name
        # The browser already cuts each clip to the speech, so the extra voice filter is only for long
        # recordings: on a short "Jano" it can throw away the whole word.
        long_clip = not isinstance(audio, str) and len(audio) > 16000 * 4
        segments, _ = model.transcribe(
            audio, language=language or "en", initial_prompt=prompt or None,
            beam_size=5, vad_filter=long_clip, temperature=temperature,
        )
        text = " ".join(s.text.strip() for s in segments).strip()
        return {{"text": text}}
    '''
)
with open("/content/jano_stt.py", "w") as fh:
    fh.write(server)

subprocess.run("pkill -f 'uvicorn jano_stt' || true", shell=True)
time.sleep(2)
subprocess.Popen(["nohup", sys.executable, "-m", "uvicorn", "jano_stt:app", "--host", "127.0.0.1", "--port", str(PORT), "--app-dir", "/content"],
                 stdout=open("/content/stt.log", "w"), stderr=subprocess.STDOUT, env=SERVER_ENV)
if os.environ.get("JANO_KEEP_TUNNEL") and os.path.exists("/content/tunnel.log"):
    print("Restarted the server; keeping the existing tunnel.")
    sys.exit(0)
tunnel = subprocess.Popen(["nohup", "cloudflared", "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{PORT}"],
                          stdout=open("/content/tunnel.log", "w"), stderr=subprocess.STDOUT)

url = None
for _ in range(90):
    time.sleep(2)
    m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", open("/content/tunnel.log").read())
    if m:
        url = m.group(0)
        break

print("\n=== Jano STT is starting (the model loads in about a minute) ===")
print(f"VOICE_BASE_URL={url}/v1" if url else "Tunnel URL not found yet: cat /content/tunnel.log")
print(f"VOICE_API_KEY={TOKEN}")
print(f"STT_MODEL={MODEL}")
print("STT_LANGUAGE=en")
