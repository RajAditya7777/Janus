"""
Runs the Janus site itself on the Colab machine, so nothing runs on your Mac but the browser tab.

Don't run this by hand: `npm run colab` (or `sh scripts/colab/start.sh site`) packs the project,
uploads it to /content/janus.tgz together with /content/janus.env (the site's settings), and runs this.

It unpacks the project, installs Node if the machine has none, builds the site, serves it on port 3000
and opens a Cloudflare quick tunnel to it. The site talks to Jano's voice (port 8001) and speech
recognition (port 8000) on the same machine, so there are no extra internet hops.
Prints SITE_URL=https://....trycloudflare.com: open that address in your browser.
"""
import json, os, re, shutil, subprocess, sys, tarfile, time, urllib.request

PORT = 3000
ROOT = "/content/janus"


def sh(cmd, **kw):
    return subprocess.run(cmd, shell=True, **kw)


def log(msg):
    print(msg, flush=True)


for f in ("/content/janus.tgz", "/content/janus.env", "/content/janus.endpoints.json"):
    if not os.path.exists(f):
        sys.exit(f"Missing {f}: run this through `npm run colab`, which uploads it.")

# 1. Node 20+ (Colab sometimes has an old one, or none).
def node_major():
    r = sh("node -v", capture_output=True, text=True)
    m = re.match(r"v(\d+)", r.stdout.strip()) if r.returncode == 0 else None
    return int(m[1]) if m else 0


if node_major() < 20:
    log("Installing Node 22...")
    ver = "v22.12.0"
    url = f"https://nodejs.org/dist/{ver}/node-{ver}-linux-x64.tar.xz"
    sh(f"curl -fsSL {url} -o /content/node.tar.xz && tar -xJf /content/node.tar.xz -C /usr/local --strip-components=1", check=True)
log("Node " + subprocess.run("node -v", shell=True, capture_output=True, text=True).stdout.strip())

# 2. Unpack the project (keeping installed packages and the build cache between restarts).
keep = {}
for d in ("node_modules", ".next"):
    p = f"{ROOT}/{d}"
    if os.path.isdir(p):
        keep[d] = f"/content/_keep_{d}"
        shutil.rmtree(keep[d], ignore_errors=True)
        os.rename(p, keep[d])
shutil.rmtree(ROOT, ignore_errors=True)
os.makedirs(ROOT)
with tarfile.open("/content/janus.tgz") as t:
    t.extractall(ROOT)
for d, p in keep.items():
    os.rename(p, f"{ROOT}/{d}")
shutil.copy("/content/janus.env", f"{ROOT}/.env.local")
shutil.copy("/content/janus.endpoints.json", f"{ROOT}/.voice-endpoints.json")

# 3. Install and build.
log("Installing packages (a few minutes the first time)...")
r = sh("npm ci --no-audit --no-fund --loglevel=error", cwd=ROOT)
if r.returncode != 0:
    log("npm ci failed; trying npm install...")
    sh("npm install --no-audit --no-fund --loglevel=error", cwd=ROOT, check=True)
log("Building the site...")
sh("npx next build --turbopack 2>&1 | tail -8", cwd=ROOT, check=True)

# 4. Serve it and open the tunnel.
sh("pkill -f 'next start' || true; pkill -f 'next-server' || true; pkill -f 'cloudflared.*:%d' || true" % PORT)
time.sleep(2)
subprocess.Popen(f"nohup npx next start -p {PORT} > /content/site.log 2>&1 &", shell=True, cwd=ROOT)
if not os.path.exists("/usr/local/bin/cloudflared"):
    sh("wget -q -O /usr/local/bin/cloudflared https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 && chmod +x /usr/local/bin/cloudflared", check=True)
subprocess.Popen(f"nohup cloudflared tunnel --no-autoupdate --url http://127.0.0.1:{PORT} > /content/site_tunnel.log 2>&1 &", shell=True)

url = None
for _ in range(90):
    time.sleep(2)
    try:
        m = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", open("/content/site_tunnel.log").read())
    except OSError:
        m = None
    if m:
        url = m.group(0)
        break
up = False
for _ in range(60):
    try:
        urllib.request.urlopen(f"http://127.0.0.1:{PORT}/", timeout=3)
        up = True
        break
    except Exception:
        time.sleep(2)
log("\n=== The Janus site is running on Colab ===")
log(f"SITE_URL={url}" if url else "Tunnel address not found yet: cat /content/site_tunnel.log")
log("site responding: " + ("yes" if up else "NOT YET (cat /content/site.log)"))
