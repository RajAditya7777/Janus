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

/** Text → audio. Any failure is a 5xx, and the browser falls back to its own voice. */
export async function POST(req: Request) {
  const rl = limiter("tts", { burst: 20, perMinute: 80 }).take(clientKey(req));
  if (!rl.ok) return tooMany(rl.retryAfterMs);
  const engine = ttsEngineFromEnv();
  if (!engine) return NextResponse.json({ ok: false, error: { code: "NOT_CONFIGURED", message: "Server text-to-speech is off" } }, { status: 501 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: { code: "INVALID_INPUT", message: "text must be 1-600 characters" } }, { status: 400 });
  const text = speechText(parsed.data.text);
  if (!text) return NextResponse.json({ ok: false, error: { code: "INVALID_INPUT", message: "nothing to say" } }, { status: 400 });
  try {
    if (engine === "say") {
      const t0 = Date.now();
      const wav = await sayToWav(text);
      console.info(`[voice] say ${text.length} chars in ${Date.now() - t0}ms`);
      return new Response(new Uint8Array(wav), { headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
    }
    const upstream = await synthesize(voiceConfigFromEnv()!, text, AbortSignal.timeout(15_000));
    return new Response(upstream.body, { headers: { "content-type": upstream.headers.get("content-type") ?? "audio/wav", "cache-control": "no-store" } });
  } catch (err) {
    const status = err instanceof VoiceProviderError ? err.status : 502;
    console.error(`[voice] tts (${engine}) failed:`, (err as Error).message);
    return NextResponse.json({ ok: false, error: { code: "TTS_FAILED", message: "Couldn't synthesize speech" } }, { status: status === 429 ? 429 : 502 });
  }
}
