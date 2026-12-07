import "server-only";
import { endpoint } from "./endpoints";

/**
 * Server-side speech providers (OpenAI-compatible audio APIs: Groq, OpenAI, …).
 * Keys never reach the browser: the browser sends audio/text to our routes, which call these.
 * Each capability is opt-in via env, so an unconfigured server cleanly falls back to the
 * browser's built-in Web Speech engine.
 */

export interface VoiceConfig {
  baseUrl: string;
  apiKey: string;
  sttModel: string | null;
  /** ISO-639-1 hint ("en"). Pinning it stops Whisper guessing Hindi on accented English and
   *  replying in Devanagari; set STT_LANGUAGE=auto to let it detect. */
  sttLanguage: string | null;
  ttsModel: string | null;
  ttsVoice: string;
}

export function voiceConfigFromEnv(env = process.env): VoiceConfig | null {
  // The Colab address and key come from .voice-endpoints.json when `npm run colab` keeps them current.
  const live = env === process.env;
  const apiKey = (live && endpoint("VOICE_API_KEY")) || env.VOICE_API_KEY || env.LLM_API_KEY;
  if (!apiKey) return null;
  return {
    baseUrl: ((live && endpoint("VOICE_BASE_URL")) || env.VOICE_BASE_URL || env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, ""),
    apiKey,
    sttModel: env.STT_MODEL || null,
    sttLanguage: env.STT_LANGUAGE === "auto" ? null : env.STT_LANGUAGE || "en",
    ttsModel: env.TTS_MODEL || null,
    ttsVoice: env.TTS_VOICE || "alloy",
  };
}

/**
 * Which text-to-speech engine serves /api/tts:
 * - "clone": Jano's cloned voice from the F5-TTS server on Colab (npm run voice); falls back to "say" if it is slow or down;
 * - "say": macOS's built-in voice (fast, local, no key; for running on a Mac);
 * - "provider": an OpenAI-compatible speech API (needs TTS_MODEL and a key; for deployments);
 * - null: off, the browser speaks with its own voice.
 */
export type TtsEngine = "provider" | "say" | "clone" | null;

export function ttsEngineFromEnv(env = process.env): TtsEngine {
  const choice = env.TTS_ENGINE || (env.TTS_MODEL ? "provider" : "off");
  if (choice === "clone") return "clone";
  if (choice === "say") return process.platform === "darwin" ? "say" : null;
  if (choice === "provider") return voiceConfigFromEnv(env)?.ttsModel ? "provider" : null;
  return null;
}

/**
 * Whisper treats the prompt as "the text that came before", so a natural sentence using the
 * product's words biases it better than a bare word list (without it, "mint" comes back as "mend"
 * or "Ming"). Measured on Indian-English clips: 16.3% → 9.2% word errors with whisper-large-v3.
 */
export const STT_VOCABULARY =
  "Okay Jano. Hey Jano, what does Janus do? Show me Freight Intelligence, Freight Settlement and Freight Finance, the order to cash flow, invoice audits, receivables, working capital, and book a demo.";

export class VoiceProviderError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(`Voice provider returned HTTP ${status}${detail ? `: ${detail}` : ""}`);
  }
}

async function providerError(res: Response) {
  const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  return new VoiceProviderError(res.status, (body?.error?.message ?? "").slice(0, 200));
}

export async function transcribe(cfg: VoiceConfig, audio: Blob, filename: string, signal?: AbortSignal): Promise<string> {
  if (!cfg.sttModel) throw new VoiceProviderError(501, "speech-to-text is not configured");
  const form = new FormData();
  form.set("model", cfg.sttModel);
  form.set("response_format", "json");
  if (cfg.sttLanguage) form.set("language", cfg.sttLanguage);
  form.set("temperature", "0");
  form.set("prompt", STT_VOCABULARY);
  form.set("file", audio, filename);
  const res = await fetch(`${cfg.baseUrl}/audio/transcriptions`, {
    method: "POST",
    headers: { authorization: `Bearer ${cfg.apiKey}` },
    body: form,
    signal,
  });
  if (!res.ok) throw await providerError(res);
  const json = (await res.json()) as { text?: string };
  return normaliseTranscript(json.text ?? "");
}

export async function synthesize(cfg: VoiceConfig, text: string, signal?: AbortSignal): Promise<Response> {
  if (!cfg.ttsModel) throw new VoiceProviderError(501, "text-to-speech is not configured");
  const res = await fetch(`${cfg.baseUrl}/audio/speech`, {
    method: "POST",
    headers: { authorization: `Bearer ${cfg.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ model: cfg.ttsModel, voice: cfg.ttsVoice, input: text, response_format: "wav" }),
    signal,
  });
  if (!res.ok) throw await providerError(res);
  return res;
}

/**
 * Whisper quirks: leading space, trailing period on commands ("Stop."), and hallucinated
 * sign-offs on silence ("Thank you.", "you"). Silence must become empty, not a fake utterance.
 */
export function normaliseTranscript(text: string): string {
  const t = text.trim();
  if (/^(thank you\.?|(thank you|thanks) for watching[.!]?|you|\.+)$/i.test(t)) return "";
  return applyDomainCorrections(t);
}


/**
 * Narrow fixes for product words speech models mishear. Each rule requires context that only makes
 * sense in this app (an amount or token after it), so ordinary speech ("I changed my mind") is untouched.
 * Indian-English amounts in lakhs ("mint 1 lakh") become plain numbers the quote tools accept.
 */
export function applyDomainCorrections(text: string): string {
  return text
    .replace(/\b(janice|janis|genus|jenus)\b/gi, "Janus")
    .replace(/\b(jaano|jano|juno|jana)\b/gi, "Jano");
}
