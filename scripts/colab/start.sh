#!/bin/sh
# Jano's heavy voice work runs on a Colab GPU, never on the Mac. One session hosts both servers.
#   npm run stt         speech recognition (Whisper large-v3)
#   npm run voice       Jano's cloned voice (F5-TTS), from the voice bundle
#   npm run stt:stop    stop the Colab session (frees the GPU; both servers go)
# Addresses and tokens go straight into .env.local and are never printed.
set -e
cd "$(dirname "$0")/../.."

MODE="${1:-stt}"
CLI="${COLAB_BIN:-$HOME/.local/bin/colab}"
SESSION="${COLAB_SESSION:-jano-stt}"
VOICE_DIR="${VOICE_DIR:-$HOME/Documents/Projects/voice/voice_model}"
[ -x "$CLI" ] || { echo "Colab CLI not found at $CLI (install: uv tool install google-colab-cli)"; exit 1; }
# The CLI's own certificate bundle (macOS Python doesn't trust the system one).
CERT="$(ls -d "$HOME"/.local/share/uv/tools/google-colab-cli/lib/python*/site-packages/certifi/cacert.pem 2>/dev/null | head -1)"
[ -n "$CERT" ] && export SSL_CERT_FILE="$CERT"
quiet() { grep -v -i -E 'token|key|bearer|code|new version|colab update|silence this' || true; }

if [ "$MODE" = "stop" ]; then
  "$CLI" stop -s "$SESSION" 2>&1 | quiet
  exit 0
fi

# Reuse the GPU session if it is still alive (the other server keeps running); else start one.
if "$CLI" sessions 2>/dev/null | grep -q "$SESSION"; then
  echo "Using the running Colab session '$SESSION'."
else
  echo "Starting a Colab GPU session (T4)..."
  "$CLI" new --gpu T4 -s "$SESSION" 2>&1 | quiet
fi

LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT

# Writes NAME=value lines into .env.local (replacing existing ones).
set_env() {
  python3 - "$@" <<'PY'
import os, re, sys
p = ".env.local"
s = open(p).read() if os.path.exists(p) else ""
for pair in sys.argv[1:]:
    name, val = pair.split("=", 1)
    if re.search(rf"(?m)^{name}=", s):
        s = re.sub(rf"(?m)^{name}=.*$", lambda _: f"{name}={val}", s)
    else:
        s = s.rstrip("\n") + f"\n{name}={val}\n"
open(p, "w").write(s)
# The site reads the Colab addresses from here on each request, so it needs no restart.
import json
j = ".voice-endpoints.json"
data = json.load(open(j)) if os.path.exists(j) else {}
for pair in sys.argv[1:]:
    name, val = pair.split("=", 1)
    if name.startswith("VOICE_") or name == "SITE_URL":
        data[name] = val
json.dump(data, open(j, "w"), indent=1)
PY
}

wait_health() {
  printf "Waiting for the model to load"
  i=0
  until [ "$(curl -s -o /dev/null -w '%{http_code}' -m 5 "$1/health")" = "200" ]; do
    i=$((i + 1)); [ $i -gt 72 ] && { echo; echo "Timed out waiting for the server."; exit 1; }
    printf "."; sleep 5
  done
  echo
}

if [ "$MODE" = "site" ]; then
  # The site itself runs on Colab too. It reaches the voice (8001) and speech recognition (8000) on the
  # same machine, so it needs their tokens: start `voice` and `stt` first (npm run colab does).
  python3 - <<'PY' || { echo "Start the voice and speech servers first (npm run colab does this)."; exit 1; }
import json
d = json.load(open(".voice-endpoints.json"))
assert d.get("VOICE_CLONE_TOKEN") and d.get("VOICE_API_KEY")
PY
  PACK="$(mktemp -d)"
  echo "Packing the project..."
  COPYFILE_DISABLE=1 tar -czf "$PACK/janus.tgz" --exclude=node_modules --exclude=.next --exclude=.git --exclude='.env*' --exclude=.voice-endpoints.json --exclude='*.log' --exclude=tsconfig.tsbuildinfo .
  # Settings for the Colab copy: yours, with the voice servers pointed at the same machine.
  python3 - "$PACK" <<'PY'
import json, re, sys
out = sys.argv[1]
d = json.load(open(".voice-endpoints.json"))
env = open(".env.local").read()
local = {
    "VOICE_BASE_URL": "http://127.0.0.1:8000/v1", "VOICE_API_KEY": d["VOICE_API_KEY"],
    "VOICE_CLONE_URL": "http://127.0.0.1:8001", "VOICE_CLONE_TOKEN": d["VOICE_CLONE_TOKEN"],
}
for k, v in local.items():
    env = re.sub(rf"(?m)^{k}=.*\n?", "", env)
    env = env.rstrip("\n") + f"\n{k}={v}\n"
# There is no Mac voice and no local freight backend on Colab.
env = re.sub(r"(?m)^(SAY_VOICE|SAY_RATE)=.*\n?", "", env)
open(f"{out}/janus.env", "w").write(env)
json.dump(local, open(f"{out}/janus.endpoints.json", "w"))
PY
  echo "Uploading to Colab..."
  "$CLI" upload -s "$SESSION" "$PACK/janus.tgz" /content/janus.tgz 2>&1 | quiet
  "$CLI" upload -s "$SESSION" "$PACK/janus.env" /content/janus.env 2>&1 | quiet
  "$CLI" upload -s "$SESSION" "$PACK/janus.endpoints.json" /content/janus.endpoints.json 2>&1 | quiet
  rm -rf "$PACK"
  echo "Building and starting the site on Colab (a few minutes the first time)..."
  "$CLI" exec --timeout 1800 -s "$SESSION" -f scripts/colab/site_server.py > "$LOG" 2>&1 || { echo "The Colab script failed:"; quiet < "$LOG" | tail -20; exit 1; }
  URL="$(grep -m1 '^SITE_URL=' "$LOG" | cut -d= -f2-)"
  [ -n "$URL" ] && [ "$URL" != "None" ] || { echo "Could not read the site address from Colab."; quiet < "$LOG" | tail -12; exit 1; }
  set_env "SITE_URL=$URL"
  printf "Waiting for the site"
  i=0
  until [ "$(curl -s -o /dev/null -w '%{http_code}' -m 8 "$URL/api/voice")" = "200" ]; do
    i=$((i + 1)); [ $i -gt 40 ] && { echo; echo "Timed out waiting for the site."; exit 1; }
    printf "."; sleep 4
  done
  echo
  echo "Open the site:  $URL"
  exit 0
fi

if [ "$MODE" = "voice" ]; then
  # The voice is the bundle's primary reference clip plus its exact transcript (see voice.json).
  REF_WAV="$(python3 -c "import json,os;c=json.load(open(os.path.join('$VOICE_DIR','voice.json')));print(os.path.join('$VOICE_DIR',c['primary_reference']['audio']))")"
  REF_TXT="$(python3 -c "import json,os;c=json.load(open(os.path.join('$VOICE_DIR','voice.json')));print(os.path.join('$VOICE_DIR',c['primary_reference']['text']))")"
  [ -f "$REF_WAV" ] && [ -f "$REF_TXT" ] || { echo "Voice bundle not found in $VOICE_DIR (set VOICE_DIR)."; exit 1; }
  echo "Uploading the reference clip..."
  "$CLI" upload -s "$SESSION" "$REF_WAV" /content/jano_voice_primary.wav 2>&1 | quiet
  "$CLI" upload -s "$SESSION" "$REF_TXT" /content/jano_voice_primary.txt 2>&1 | quiet
  echo "Starting Jano's voice (F5-TTS)..."
  "$CLI" exec --timeout 1200 -s "$SESSION" -f scripts/colab/clone_server.py > "$LOG" 2>&1 || { echo "The Colab script failed:"; quiet < "$LOG" | tail -15; exit 1; }
  URL="$(grep -m1 '^VOICE_CLONE_URL=' "$LOG" | cut -d= -f2-)"
  KEY="$(grep -m1 '^VOICE_CLONE_TOKEN=' "$LOG" | cut -d= -f2-)"
  [ -n "$URL" ] && [ "$URL" != "None" ] && [ -n "$KEY" ] || { echo "Could not read the voice server's address from Colab."; exit 1; }
  set_env "TTS_ENGINE=clone" "VOICE_CLONE_URL=$URL" "VOICE_CLONE_TOKEN=$KEY"
  echo "Updated .env.local."
  wait_health "$URL"
  # One test line, to be sure a WAV really comes back.
  OUT="$(mktemp).wav"
  T0=$(date +%s)
  CODE="$(curl -s -m 120 -o "$OUT" -w '%{http_code}' -X POST "$URL/tts" -H 'content-type: application/json' -H "authorization: Bearer $KEY" -d '{"text":"Hi, I am Jano. Your demo is at 1:30 pm."}')"
  SIZE=$(wc -c < "$OUT" | tr -d ' ')
  if [ "$CODE" = "200" ] && [ "$SIZE" -gt 10000 ]; then
    echo "Test line OK: a $((SIZE / 1024)) KB WAV in $(( $(date +%s) - T0 )) s."
  else
    echo "Test line failed (HTTP $CODE)."; rm -f "$OUT"; exit 1
  fi
  rm -f "$OUT"
  # Prepare the lines Jano says most, in the background on the GPU (behind anything it needs to say).
  LINES="$(mktemp)"
  if npx --yes tsx scripts/voice/prewarm-lines.ts > "$LINES" 2>/dev/null; then
    Q="$(curl -s -m 30 -X POST "$URL/prewarm" -H 'content-type: application/json' -H "authorization: Bearer $KEY" --data-binary @- <<JSON | python3 -c 'import json,sys; print(json.load(sys.stdin).get("queued", 0))' 2>/dev/null || echo 0
{"lines": $(cat "$LINES")}
JSON
)"
    echo "Preparing $Q common lines in the background (a few minutes; they play instantly once ready)."
  fi
  rm -f "$LINES"
else
  echo "Starting the speech server (large-v3, takes a minute or two)..."
  "$CLI" exec --timeout 1200 -s "$SESSION" -f scripts/colab/stt_server.py > "$LOG" 2>&1 || { echo "The Colab script failed:"; quiet < "$LOG" | tail -15; exit 1; }
  URL="$(grep -m1 '^VOICE_BASE_URL=' "$LOG" | cut -d= -f2-)"
  KEY="$(grep -m1 '^VOICE_API_KEY=' "$LOG" | cut -d= -f2-)"
  [ -n "$URL" ] && [ -n "$KEY" ] || { echo "Could not read the server address from Colab."; exit 1; }
  set_env "VOICE_BASE_URL=$URL" "VOICE_API_KEY=$KEY" "STT_MODEL=large-v3" "STT_LANGUAGE=en"
  echo "Updated .env.local."
  wait_health "${URL%/v1}"
fi

echo "Ready. The site picks up the new address by itself."
echo "Stop the Colab session when you're done:  npm run stt:stop"
