"""
Jano's cloned voice (F5-TTS) on a Colab GPU, so nothing heavy runs on your Mac.

On a T4 a sentence takes about a second. Serves POST /tts {"text": "..."} -> audio/wav, behind a
Cloudflare quick tunnel and a bearer token. Run it from your Mac with the Colab CLI:

    colab new --gpu T4 -s jano-voice
    colab upload -s jano-voice ~/Documents/Projects/voice/voice_model/reference.wav /content/reference.wav
    colab upload -s jano-voice ~/Documents/Projects/voice/voice_model/reference.txt /content/reference.txt
    colab exec -s jano-voice -f scripts/colab/clone_server.py

(If `colab upload` is spelled differently in your CLI version, see `colab --help`.) It prints:
    TTS_ENGINE=clone
    VOICE_CLONE_URL=https://<something>.trycloudflare.com
    VOICE_CLONE_TOKEN=<token>
Put those in .env.local. Stop it with:  colab stop -s jano-voice
"""
import os, re, secrets, subprocess, sys, textwrap, time

PORT = 8000
TOKEN = os.environ.get("JANO_VOICE_TOKEN") or secrets.token_urlsafe(24)

subprocess.run([sys.executable, "-m", "pip", "install", "-q", "f5-tts", "fastapi", "uvicorn[standard]", "soundfile"], check=True)
if not os.path.exists("/usr/local/bin/cloudflared"):
    subprocess.run(["wget", "-q", "-O", "/usr/local/bin/cloudflared", "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"], check=True)
    os.chmod("/usr/local/bin/cloudflared", 0o755)

server = textwrap.dedent(
    f'''
    import hashlib, io, re, threading
    import numpy as np, soundfile as sf
    from fastapi import FastAPI, Header, HTTPException
    from fastapi.responses import Response
    from pydantic import BaseModel
    from f5_tts.api import F5TTS

    ref_txt = open("/content/reference.txt").read().strip()
    tts = F5TTS(model="F5TTS_v1_Base")
    lock = threading.Lock()
    cache = {{}}
    app = FastAPI()

    class Body(BaseModel):
        text: str

    @app.get("/health")
    def health():
        return {{"ok": True}}

    @app.post("/tts")
    def speak(body: Body, authorization: str = Header("")):
        if authorization != "Bearer {TOKEN}":
            raise HTTPException(401, "bad token")
        text = re.sub(r"\\s+", " ", body.text).strip()[:600]
        if not text:
            raise HTTPException(400, "empty text")
        if text not in cache:
            with lock:
                wav, sr, _ = tts.infer(ref_file="/content/reference.wav", ref_text=ref_txt, gen_text=text, nfe_step=16, remove_silence=False, show_info=lambda *_: None, progress=None)
            buf = io.BytesIO()
            sf.write(buf, np.asarray(wav), sr, format="WAV", subtype="PCM_16")
            cache[text] = buf.getvalue()
            if len(cache) > 500:
                cache.pop(next(iter(cache)))
        return Response(cache[text], media_type="audio/wav")
    '''
)
open("/content/jano_voice.py", "w").write(server)

subprocess.run("pkill -f 'uvicorn jano_voice' || true", shell=True)
time.sleep(2)
subprocess.Popen(["nohup", sys.executable, "-m", "uvicorn", "jano_voice:app", "--host", "127.0.0.1", "--port", str(PORT), "--app-dir", "/content"],
                 stdout=open("/content/voice.log", "w"), stderr=subprocess.STDOUT)
subprocess.Popen(["nohup", "cloudflared", "tunnel", "--no-autoupdate", "--url", f"http://127.0.0.1:{PORT}"],
                 stdout=open("/content/voice_tunnel.log", "w"), stderr=subprocess.STDOUT)
url = None
for _ in range(90):
    time.sleep(2)
    m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", open("/content/voice_tunnel.log").read())
    if m:
        url = m.group(0)
        break
print("\n=== Jano voice is starting (the model loads in about a minute) ===")
print("TTS_ENGINE=clone")
print(f"VOICE_CLONE_URL={url}" if url else "Tunnel URL not found yet: cat /content/voice_tunnel.log")
print(f"VOICE_CLONE_TOKEN={TOKEN}")
