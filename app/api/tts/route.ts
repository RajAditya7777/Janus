import { NextResponse } from "next/server";
import { z } from "zod";
import { clientKey, limiter, tooMany } from "@/lib/server/rate-limit";
import { synthesize, ttsEngineFromEnv, voiceConfigFromEnv, VoiceProviderError } from "@/lib/server/voice";
import { sayToWav } from "@/lib/server/tts/macos-say";
import { isSilent, readSaved, saveLine } from "@/lib/server/tts/voice-cache";
import { endpoint } from "@/lib/server/endpoints";

export const runtime = "nodejs";

/** Pet lines are short; the cap keeps cost bounded and stops this being used as a free TTS API. */
const Body = z.object({ text: z.string().trim().min(1).max(600), prefetch: z.boolean().optional(), keep: z.boolean().optional() });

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
const wavResponse = (wav: Uint8Array, fallback = false) =>
  new Response(wav as BodyInit, { headers: { "content-type": "audio/wav", "cache-control": "no-store", ...(fallback ? { "x-voice-fallback": "1" } : {}) } });

/** Text → audio. Any failure is a 5xx, and the browser falls back to its own voice. */
export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const hit = typeof raw?.text === "string" ? cache.get(speechText(raw.text)) : undefined;
  if (hit && raw?.keep !== true) return wavResponse(hit);
  const rl = limiter("tts", { burst: 40, perMinute: 160 }).take(clientKey(req));
  if (!rl.ok) return tooMany(rl.retryAfterMs);
  const engine = ttsEngineFromEnv();
  if (!engine) return NextResponse.json({ ok: false, error: { code: "NOT_CONFIGURED", message: "Server text-to-speech is off" } }, { status: 501 });
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ ok: false, error: { code: "INVALID_INPUT", message: "text must be 1-600 characters" } }, { status: 400 });
  const text = speechText(parsed.data.text);
  if (!text) return NextResponse.json({ ok: false, error: { code: "INVALID_INPUT", message: "nothing to say" } }, { status: 400 });
  try {
    let fallback = false;
    if (engine === "clone") {
      // A fixed line saved on disk: no trip to Colab at all.
      const found = await readSaved(text);
      const saved = found && !isSilent(found) ? found : null;
      if (saved ?? hit) {
        const wav = (saved ?? hit)!;
        if (!saved && parsed.data.keep) await saveLine(text, wav);
        cache.set(text, wav);
        if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
        return wavResponse(wav);
      }
      // Jano's own voice, generated on the Colab GPU. A line Jano is about to say goes to the front of
      // the GPU's queue; if it still isn't ready after a few seconds the Mac voice says it instead (and
      // that stand-in is never cached, so the real voice is used next time). Lines prepared ahead of
      // time ("prefetch") wait longer and never get a stand-in.
      const prefetch = parsed.data.prefetch === true;
      const t0 = Date.now();
      const url = endpoint("VOICE_CLONE_URL") || "http://127.0.0.1:8765";
      const token = endpoint("VOICE_CLONE_TOKEN");
      try {
        const signal = AbortSignal.timeout(prefetch ? 60_000 : Number(process.env.VOICE_CLONE_WAIT_MS) || 9_000);
        const generate = async (line: string) => {
          const res = await fetch(`${url}/tts`, {
            method: "POST",
            headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify({ text: line, prefetch }),
            signal,
          });
          if (!res.ok) throw new Error(`clone HTTP ${res.status}`);
          return new Uint8Array(await res.arrayBuffer());
        };
        let wav = await generate(text);
        // A line too short for the clone comes back silent: a word in front gives it enough to work with.
        if (isSilent(wav)) wav = await generate(`Okay, ${text}`);
        if (isSilent(wav)) throw new Error("silent audio");
        console.info(`[voice] clone${prefetch ? " (ahead)" : ""} ${text.length} chars in ${Date.now() - t0}ms`);
        cache.set(text, wav);
        if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
        if (parsed.data.keep) await saveLine(text, wav);
        return wavResponse(wav);
      } catch (err) {
        if (prefetch) return NextResponse.json({ ok: false, error: { code: "NOT_READY", message: "Not prepared yet" } }, { status: 503 });
        console.warn(`[voice] clone not ready (${(err as Error).message}); the Mac voice says this one`);
        if (process.platform !== "darwin") throw err;
        fallback = true;
      }
    }
    if (engine === "say" || engine === "clone") {
      const t0 = Date.now();
      const wav = new Uint8Array(await sayToWav(text));
      console.info(`[voice] say ${text.length} chars in ${Date.now() - t0}ms`);
      if (fallback) return wavResponse(wav, true);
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
