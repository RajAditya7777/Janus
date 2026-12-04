import { NextResponse } from "next/server";
import { ttsEngineFromEnv, voiceConfigFromEnv } from "@/lib/server/voice";

export const runtime = "nodejs";

/** Last reachability check of the speech-recognition server, so pages don't each wait for it. */
let sttCheck: { at: number; ok: boolean; url: string } | null = null;

/**
 * Is the speech-recognition server really up? A Colab session expires and its tunnel goes with it;
 * advertising a dead server made the first "Hey Jano"s vanish while the browser found out the hard
 * way. Any HTTP answer from the server (even 401/404) counts as up; no answer, a timeout or a
 * Cloudflare "tunnel gone" (5xx) counts as down.
 */
async function sttReachable(baseUrl: string): Promise<boolean> {
  if (sttCheck && sttCheck.url === baseUrl && Date.now() - sttCheck.at < 30_000) return sttCheck.ok;
  const health = `${baseUrl.replace(/\/v1\/?$/, "")}/health`;
  let ok = false;
  try {
    const res = await fetch(health, { signal: AbortSignal.timeout(2_500), cache: "no-store" });
    ok = res.status < 500;
  } catch {
    ok = false;
  }
  sttCheck = { at: Date.now(), ok, url: baseUrl };
  if (!ok) console.warn(`[voice] speech-recognition server not reachable (${health}); browsers will use their own recognition`);
  return ok;
}

/** Tells the browser which server voice engines exist, so it can pick adapters (else Web Speech). */
export async function GET() {
  const engine = ttsEngineFromEnv();
  const cfg = voiceConfigFromEnv();
  const stt = Boolean(cfg?.sttModel) && (await sttReachable(cfg!.baseUrl));
  return NextResponse.json({ stt, tts: engine !== null, ttsEngine: engine });
}
