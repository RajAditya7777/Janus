"use client";

/**
 * Voice diagnostics, on localhost and the Colab tunnel address only: the page reports each voice step ("line fetched in 2.1 s",
 * "play refused") to the dev server's log as `[client] …`, so a problem seen in a real browser can be
 * traced exactly. Event names and timings only: no audio, nothing typed or personal beyond the first
 * words of the line Jano is saying.
 */

const queue: string[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
const t0 = typeof performance !== "undefined" ? performance.now() : 0;
const enabled = () => typeof window !== "undefined" && /^(localhost|127\.0\.0\.1|[a-z0-9-]+\.trycloudflare\.com)$/.test(window.location.hostname);

export function dbg(event: string) {
  if (!enabled()) return;
  queue.push(`${((performance.now() - t0) / 1000).toFixed(1)}s ${event}`);
  if (!timer) timer = setTimeout(flush, 800);
}

function flush() {
  timer = null;
  if (!queue.length) return;
  const body = JSON.stringify({ ua: navigator.userAgent.replace(/^.*\) /, "").slice(0, 60), events: queue.splice(0) });
  if (!navigator.sendBeacon?.("/api/debug", new Blob([body], { type: "application/json" }))) void fetch("/api/debug", { method: "POST", body, keepalive: true }).catch(() => {});
}

if (typeof window !== "undefined") window.addEventListener("pagehide", flush);
