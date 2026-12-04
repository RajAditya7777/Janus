import { NextResponse } from "next/server";
import { z } from "zod";
import { clientKey, limiter, tooMany } from "@/lib/server/rate-limit";
import { synthesize, ttsEngineFromEnv, voiceConfigFromEnv, VoiceProviderError } from "@/lib/server/voice";
import { sayToWav } from "@/lib/server/tts/macos-say";

export const runtime = "nodejs";

/** Pet lines are short; the cap keeps cost bounded and stops this being used as a free TTS API. */
const Body = z.object({ text: z.string().trim().min(1).max(600) });

/** Plain words only: no emoji, symbols or markdown read aloud. */
const speechText = (t: string) =>
  t
    .replace(/[\p{Extended_Pictographic}‍️]/gu, "")
    .replace(/[*_#`>|~]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** The pup repeats the same journey lines a lot: keep recent audio so they play instantly. */
const cache = new Map<string, Uint8Array>();
const CACHE_MAX = 300;
const wavResponse = (wav: Uint8Array) => new Response(wav as BodyInit, { headers: { "content-type": "audio/wav", "cache-control": "no-store" } });

/** Text → audio. Any failure is a 5xx, and the browser falls back to its own voice. */
export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const hit = typeof raw?.text === "string" ? cache.get(speechText(raw.text)) : undefined;
  if (hit) return wavResponse(hit);
  const rl = limiter("tts", { burst: 40, perMinute: 160 }).take(clientKey(req));
  if (!rl.ok) return tooMany(rl.retryAfterMs);
  const engine = ttsEngineFromEnv();
  if (!engine) return NextResponse.json({ ok: false, error: { code: "NOT_CONFIGURED", message: "Server text-to-speech is off" } }, { status: 501 });
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ ok: false, error: { code: "INVALID_INPUT", message: "text must be 1-600 characters" } }, { status: 400 });
  const text = speechText(parsed.data.text);
  if (!text) return NextResponse.json({ ok: false, error: { code: "INVALID_INPUT", message: "nothing to say" } }, { status: 400 });
  try {
    if (engine === "clone") {
      // Jano's own voice. A line not generated yet takes several seconds, so after a short wait the
      // Mac voice speaks instead; the clone finishes in the background and plays instantly next time.
      const t0 = Date.now();
      const url = process.env.VOICE_CLONE_URL || "http://127.0.0.1:8765";
      try {
        const res = await fetch(`${url}/tts`, { method: "POST", headers: { "content-type": "application/json", ...(process.env.VOICE_CLONE_TOKEN ? { authorization: `Bearer ${process.env.VOICE_CLONE_TOKEN}` } : {}) }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(Number(process.env.VOICE_CLONE_WAIT_MS) || 12_000) });
        if (!res.ok) throw new Error(`clone HTTP ${res.status}`);
        const wav = new Uint8Array(await res.arrayBuffer());
        console.info(`[voice] clone ${text.length} chars in ${Date.now() - t0}ms`);
        cache.set(text, wav);
        if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
        return wavResponse(wav);
      } catch (err) {
        console.warn(`[voice] clone unavailable (${(err as Error).message}); using the Mac voice`);
        if (process.platform !== "darwin") throw err;
      }
    }
    if (engine === "say" || engine === "clone") {
      const t0 = Date.now();
      const wav = new Uint8Array(await sayToWav(text));
      console.info(`[voice] say ${text.length} chars in ${Date.now() - t0}ms`);
      cache.set(text, wav);
      if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
      return wavResponse(wav);
    }
    const upstream = await synthesize(voiceConfigFromEnv()!, text, AbortSignal.timeout(15_000));
    return new Response(upstream.body, { headers: { "content-type": upstream.headers.get("content-type") ?? "audio/wav", "cache-control": "no-store" } });
  } catch (err) {
    const status = err instanceof VoiceProviderError ? err.status : 502;
    console.error(`[voice] tts (${engine}) failed:`, (err as Error).message);
    return NextResponse.json({ ok: false, error: { code: "TTS_FAILED", message: "Couldn't synthesize speech" } }, { status: status === 429 ? 429 : 502 });
  }
}
