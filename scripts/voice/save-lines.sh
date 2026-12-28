#!/bin/sh
# npm run voice:save: copies Jano's fixed lines from Colab to this Mac (.voice-cache/), so they play
# instantly and survive restarts. Needs the site (npm run lite) and Colab (npm run colab) running.
# Colab does the generating; this only downloads. Lines already saved are skipped quickly.
cd "$(dirname "$0")/../.."
SITE="${SITE:-http://localhost:3100}"
npx --yes tsx scripts/voice/prewarm-lines.ts | SITE="$SITE" node -e '
let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", async () => {
  const lines = JSON.parse(s); const left = [...lines]; let ok = 0; const failed = [];
  const one = async () => { for (let t; (t = left.shift()); ) { let done = false;
    for (let a = 0; a < 3 && !done; a++) { try {
      const r = await fetch(process.env.SITE + "/api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: t, prefetch: true, keep: true }) });
      done = r.ok && (await r.arrayBuffer()).byteLength > 1000; } catch {}
      if (!done) await new Promise((r) => setTimeout(r, 1500)); }
    if (done) ok++; else failed.push(t); } };
  await Promise.all([one(), one(), one(), one()]);
  console.log(`${ok} of ${lines.length} lines saved on this Mac.`); failed.forEach((f) => console.log("  not saved: " + f));
  process.exit(failed.length ? 1 : 0); });'
