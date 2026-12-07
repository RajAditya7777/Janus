#!/bin/sh
# npm run colab: starts Jano's voice and speech recognition on Colab and keeps them going. The site
# itself runs on your Mac (npm run lite). To run the site on Colab as well: COLAB_SITE=1 npm run colab
# Leave it running while you use Jano. It checks every 3 minutes, keeps the session active, and
# restarts whatever Colab took away (the site picks up new addresses by itself).
# Ctrl+C stops the Colab session (frees the GPU).
cd "$(dirname "$0")/../.."
START="sh scripts/colab/start.sh"
CLI="${COLAB_BIN:-$HOME/.local/bin/colab}"
SESSION="${COLAB_SESSION:-jano-stt}"
CERT="$(ls -d "$HOME"/.local/share/uv/tools/google-colab-cli/lib/python*/site-packages/certifi/cacert.pem 2>/dev/null | head -1)"
[ -n "$CERT" ] && export SSL_CERT_FILE="$CERT"

stop() {
  echo
  echo "Stopping the Colab session..."
  $START stop
  exit 0
}
trap stop INT TERM

url() { python3 -c "import json,sys; print(json.load(open('.voice-endpoints.json')).get(sys.argv[1], ''))" "$1" 2>/dev/null; }
up() { [ -n "$1" ] && [ "$(curl -s -o /dev/null -w '%{http_code}' -m 10 "$1/health")" = "200" ]; }
up_site() { [ -n "$1" ] && [ "$(curl -s -o /dev/null -w '%{http_code}' -m 10 "$1/api/voice")" = "200" ]; }

# Start only what isn't already running (re-running this never disturbs healthy servers).
V="$(url VOICE_CLONE_URL)"; S="$(url VOICE_BASE_URL)"; S="${S%/v1}"
if up "$V"; then echo "Jano's voice is already running."; else $START voice || echo "The voice server didn't start; trying again in 3 minutes."; fi
if up "$S"; then echo "Speech recognition is already running."; else $START stt || echo "Speech recognition didn't start; trying again in 3 minutes."; fi
if [ -n "$COLAB_SITE" ]; then
  W="$(url SITE_URL)"
  if [ -n "$W" ] && up_site "$W"; then echo "The site is already running."; else $START site || echo "The site didn't start; trying again in 3 minutes."; fi
  echo
  echo "Open Janus here:  $(url SITE_URL)"
fi
echo
echo "Watching Colab. Leave this running while you use Jano; Ctrl+C stops Colab."

while true; do
  sleep 180 &
  wait $!
  V="$(url VOICE_CLONE_URL)"
  S="$(url VOICE_BASE_URL)"
  S="${S%/v1}"
  W="$(url SITE_URL)"
  if up "$V" && up "$S" && { [ -z "$COLAB_SITE" ] || up_site "$W"; }; then
    "$CLI" exec --timeout 60 -s "$SESSION" -f scripts/colab/keepalive.py >/dev/null 2>&1 || true
    continue
  fi
  echo "$(date +%H:%M)  Colab dropped something: restarting it..."
  up "$V" || $START voice || echo "  voice restart failed; will retry"
  up "$S" || $START stt || echo "  speech recognition restart failed; will retry"
  if [ -n "$COLAB_SITE" ]; then
    up_site "$W" || { $START site && echo "  The site is back at: $(url SITE_URL)"; } || echo "  site restart failed; will retry"
  fi
done
