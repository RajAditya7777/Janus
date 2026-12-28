import { NextResponse } from "next/server";
import { transcribe, ttsEngineFromEnv, voiceConfigFromEnv, type VoiceConfig } from "@/lib/server/voice";

export const runtime = "nodejs";

/** Last reachability check of the speech-recognition server, so pages don't each wait for it. */
let sttCheck: { at: number; ok: boolean; url: string } | null = null;

/**
 * Is the speech-recognition server really up? A Colab session expires and its tunnel goes with it.
 * Any HTTP answer from the server (even 401/404) counts as up; no answer, a timeout or a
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
  if (!ok) console.warn(`[voice] speech-recognition server not reachable (${health})`);
  return ok;
}

/**
 * After sitting idle the speech server takes about three seconds for its first phrase instead of one. A
 * page load (and the click that opens the microphone) sends it a second of near-silence first, so the
 * visitor's first "Okay Jano" is answered as fast as the rest.
 */
let warmedAt = 0;
function warm(cfg: VoiceConfig) {
  if (Date.now() - warmedAt < 15_000) return;
  warmedAt = Date.now();
  const n = 16_000;
  const wav = Buffer.alloc(44 + n * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + n * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(n, 24);
  wav.writeUInt32LE(n * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round((Math.random() - 0.5) * 40), 44 + i * 2);
  transcribe(cfg, new Blob([wav], { type: "audio/wav" }), "warm.wav", AbortSignal.timeout(15_000)).catch(() => {});
}

/** Tells the browser which server voice engines exist, so it can pick adapters (else Web Speech). */
export async function GET() {
  const engine = ttsEngineFromEnv();
  const cfg = voiceConfigFromEnv();
  // Answered straight away: waiting for the check here (and treating one slow answer as "no speech server")
  // sent browsers to their own recognition, which Dia and Brave don't have. The check only informs the log
  // and `sttReady`; a page that can't reach the server says so and keeps trying.
  const stt = Boolean(cfg?.sttModel);
  const known = sttCheck?.url === cfg?.baseUrl ? sttCheck?.ok : undefined;
  if (stt) {
    void sttReachable(cfg!.baseUrl);
    warm(cfg!);
  }
  return NextResponse.json({ stt, tts: engine !== null, ttsEngine: engine, sttReady: known });
}
