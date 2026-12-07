"""
Jano's cloned voice (F5-TTS, F5TTS_v1_Base) on a Colab GPU, so nothing heavy runs on your Mac.

Don't run this by hand: `npm run voice` uploads the reference clip from your voice bundle, runs this
on the same Colab GPU session as speech recognition, and writes the address into .env.local.

What it does on Colab:
- loads F5-TTS once (plus one warm-up sentence), then serves POST /tts {"text": "..."} -> audio/wav
  and GET /health, behind a Cloudflare quick tunnel and a bearer token;
- uses the voice bundle's primary reference clip and its exact transcript, uploaded as
  /content/jano_voice_primary.wav + .txt;
- writes numbers as words first ("1:30 pm" -> "one thirty p.m."), which F5-TTS pronounces far better;
- one sentence at a time on the GPU (a lock), and recent lines cached, so repeated lines are instant.
On a T4 a short sentence takes about two seconds (16 steps).

Licence: the F5-TTS weights are CC-BY-NC (non-commercial).
"""
import os, re, secrets, subprocess, sys, textwrap, time

PORT = 8001  # speech recognition uses 8000 on the same machine
# Refinement steps per sentence: 16 is about twice as fast as F5-TTS's default 32, with a small
# quality difference. Raise it (JANO_VOICE_STEPS=32) for the best quality at the cost of speed.
STEPS = int(os.environ.get("JANO_VOICE_STEPS", "16"))
TOKEN = os.environ.get("JANO_VOICE_TOKEN") or secrets.token_urlsafe(24)
REF = "/content/jano_voice_primary"  # .wav + .txt, uploaded by `npm run voice`

for f in (f"{REF}.wav", f"{REF}.txt"):
    if not os.path.exists(f):
        sys.exit(f"Missing {f}: run this through `npm run voice`, which uploads the reference clip.")

subprocess.run([sys.executable, "-m", "pip", "install", "-q", "f5-tts==1.2.0", "num2words", "fastapi", "uvicorn[standard]", "soundfile"], check=True)
if not os.path.exists("/usr/local/bin/cloudflared"):
    subprocess.run(["wget", "-q", "-O", "/usr/local/bin/cloudflared", "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64"], check=True)
    os.chmod("/usr/local/bin/cloudflared", 0o755)

server = textwrap.dedent(
    f'''
    import io, re, threading
    import numpy as np, soundfile as sf
    from fastapi import FastAPI, Header, HTTPException
    from fastapi.responses import Response
    from num2words import num2words
    from pydantic import BaseModel
    from f5_tts.api import F5TTS

    REF_WAV = "{REF}.wav"
    REF_TXT = open("{REF}.txt").read().strip()

    def words(n):
        return num2words(int(n))

    def minutes(mm):
        return "" if mm == "00" else (" oh " + words(mm) if mm.startswith("0") else " " + words(mm))

    def speakable(t):
        """Numbers as words, the way F5-TTS says them best ("1:30 pm" -> "one thirty p.m.")."""
        t = re.sub(r"\\b(\\d{{1,2}}):(\\d{{2}})\\s*([ap])\\.?\\s?m\\b\\.?", lambda m: words(m[1]) + minutes(m[2]) + " " + m[3].lower() + ".m.", t, flags=re.I)
        t = re.sub(r"\\b(\\d{{1,2}})\\s*([ap])\\.?\\s?m\\b\\.?", lambda m: words(m[1]) + " " + m[2].lower() + ".m.", t, flags=re.I)
        t = re.sub(r"\\b(\\d{{1,2}}):(\\d{{2}})\\b", lambda m: words(m[1]) + (minutes(m[2]) or " o'clock"), t)
        t = re.sub(r"\\$\\s?(\\d{{1,3}}(?:,\\d{{3}})+|\\d+)", lambda m: words(m[1].replace(",", "")) + " dollars", t)
        t = re.sub(r"(\\d+(?:\\.\\d+)?)\\s?%", lambda m: num2words(float(m[1]) if "." in m[1] else int(m[1])) + " percent", t)
        t = re.sub(r"\\b\\d[\\d,]*\\.\\d+\\b", lambda m: num2words(float(m[0].replace(",", ""))), t)
        t = re.sub(r"\\b\\d[\\d,]*\\b", lambda m: words(m[0].replace(",", "")), t)
        return re.sub(r"\\s+", " ", t).strip()

    tts = F5TTS(model="F5TTS_v1_Base")

    def synth(text):
        wav, sr, _ = tts.infer(ref_file=REF_WAV, ref_text=REF_TXT, gen_text=text, nfe_step={STEPS}, remove_silence=False, show_info=lambda *_: None, progress=None)
        buf = io.BytesIO()
        sf.write(buf, np.asarray(wav), sr, format="WAV", subtype="PCM_16")
        return buf.getvalue()

    synth("Hi, I'm Jano.")  # warm-up: the first sentence is the slow one

    # One GPU, one sentence at a time, in priority order: a line Jano is about to say (0), then the next
    # lines of what it is doing right now (1), then the bulk list of common lines (2). Pre-generation
    # never delays what the visitor hears. The same text is only generated once: later requests wait
    # for it, and can move it up the queue.
    cache, jobs, order = {{}}, {{}}, [0]
    cond = threading.Condition()

    def submit(text, prio):
        with cond:
            if text in cache:
                return None
            job = jobs.get(text)
            if job is None:
                order[0] += 1
                job = jobs[text] = {{"prio": prio, "seq": order[0], "done": threading.Event()}}
                cond.notify()
            else:
                job["prio"] = min(job["prio"], prio)  # wanted sooner now: move it up
            return job

    def worker():
        while True:
            with cond:
                while not jobs:
                    cond.wait()
                text, job = min(jobs.items(), key=lambda kv: (kv[1]["prio"], kv[1]["seq"]))
            try:
                wav = synth(text)
                with cond:
                    cache[text] = wav
                    if len(cache) > 800:
                        cache.pop(next(iter(cache)))
            except Exception as e:  # keep serving; this line just fails
                print("synth failed:", e, flush=True)
            with cond:
                jobs.pop(text, None)
            job["done"].set()

    threading.Thread(target=worker, daemon=True).start()

    app = FastAPI()

    class Body(BaseModel):
        text: str
        prefetch: bool = False

    class Lines(BaseModel):
        lines: list[str]

    def check(authorization):
        if authorization != "Bearer {TOKEN}":
            raise HTTPException(401, "bad token")

    @app.get("/health")
    def health():
        return {{"ok": True, "voice": "F5TTS_v1_Base", "cached": len(cache), "queued": len(jobs)}}

    @app.post("/tts")
    def speak(body: Body, authorization: str = Header("")):
        check(authorization)
        text = speakable(re.sub(r"\\s+", " ", body.text).strip()[:600])
        if not text:
            raise HTTPException(400, "empty text")
        job = submit(text, 1 if body.prefetch else 0)
        if job is not None:
            job["done"].wait(timeout=120)
        if text not in cache:
            raise HTTPException(503, "not ready")
        return Response(cache[text], media_type="audio/wav")

    @app.post("/prewarm")
    def prewarm(body: Lines, authorization: str = Header("")):
        """Prepare common lines in the background (behind anything Jano needs right now)."""
        check(authorization)
        n = 0
        for line in body.lines[:1000]:
            text = speakable(re.sub(r"\\s+", " ", line).strip()[:600])
            if text and submit(text, 2) is not None:
                n += 1
        return {{"queued": n}}
    '''
)
open("/content/jano_voice_server.py", "w").write(server)

subprocess.run("pkill -f 'uvicorn jano_voice_server' || true; pkill -f 'cloudflared.*:%d' || true" % PORT, shell=True)
time.sleep(2)
subprocess.Popen(["nohup", sys.executable, "-m", "uvicorn", "jano_voice_server:app", "--host", "127.0.0.1", "--port", str(PORT), "--app-dir", "/content"],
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
print("\n=== Jano's voice is starting (the model loads in a minute or two) ===")
print(f"VOICE_CLONE_URL={url}" if url else "Tunnel URL not found yet: cat /content/voice_tunnel.log")
print(f"VOICE_CLONE_TOKEN={TOKEN}")
