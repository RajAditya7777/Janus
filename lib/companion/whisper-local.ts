"use client";

import type { SpeechToText } from "./voice";
import { VoiceActivityDetector } from "./voice-server";

/**
 * Speech-to-text that runs entirely in the visitor's browser: OpenAI's Whisper (base.en, quantised)
 * on WebAssembly via transformers.js, inside a Web Worker so the page never freezes.
 *
 * Why: the Web Speech API in Chromium sends audio to Google's speech servers, which only the real
 * Chrome app (and Edge, with Microsoft's) can reach. Embedded browsers, Electron apps, Brave, Arc…
 * report a "network" error. Whisper here needs no server and no key; audio never leaves the device.
 * The one cost is a one-time model download (~75 MB), cached by the browser afterwards.
 *
 * The library is loaded from a pinned CDN build inside the worker, so it never touches the Next
 * bundle (its WebAssembly runtime does not bundle cleanly).
 */

const LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js";
/**
 * base.en (~75 MB) by default. NEXT_PUBLIC_WHISPER_MODEL=Xenova/whisper-small.en (~250 MB) is
 * noticeably better on Indian-English and other strong accents, at the cost of a bigger download.
 */
const MODEL = process.env.NEXT_PUBLIC_WHISPER_MODEL || "Xenova/whisper-base.en";

const WORKER_SRC = `
import { pipeline, env } from "${LIB}";
env.allowLocalModels = false;
let asr = null;
const files = new Map();
async function hasGpu() {
  try { return !!(navigator.gpu && (await navigator.gpu.requestAdapter())); } catch { return false; }
}
async function load() {
  if (asr) return asr;
  // WebGPU is several times faster; WebAssembly works everywhere.
  const opts = (await hasGpu())
    ? { device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "q4" } }
    : { device: "wasm", dtype: "q8" };
  try {
    asr = await make(opts);
  } catch (e) {
    if (opts.device !== "webgpu") throw e;
    asr = await make({ device: "wasm", dtype: "q8" });
  }
  postMessage({ type: "ready", device: opts.device });
  return asr;
}
function make(opts) {
  return pipeline("automatic-speech-recognition", "${MODEL}", {
    ...opts,
    progress_callback: (p) => {
      if (p.status === "progress" && p.total) {
        files.set(p.file, [p.loaded, p.total]);
        let loaded = 0, total = 0;
        for (const [l, t] of files.values()) { loaded += l; total += t; }
        postMessage({ type: "progress", progress: total ? loaded / total : 0 });
      }
    },
  });
}
onmessage = async (e) => {
  const { id, kind, audio } = e.data;
  try {
    const run = await load();
    if (kind === "load") return postMessage({ type: "loaded", id });
    const out = await run(audio, { chunk_length_s: 30 });
    postMessage({ type: "result", id, text: (out.text || "").trim() });
  } catch (err) {
    postMessage({ type: "error", id, message: String(err && err.message || err) });
  }
};
`;

export type ModelStatus = { state: "idle" | "loading" | "ready" | "error"; progress: number; message?: string };

type Listener = (s: ModelStatus) => void;

let worker: Worker | null = null;
let status: ModelStatus = { state: "idle", progress: 0 };
const listeners = new Set<Listener>();
const pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();
let nextId = 1;

function setStatus(s: ModelStatus) {
  status = s;
  listeners.forEach((l) => l(s));
}

export function onModelStatus(l: Listener) {
  listeners.add(l);
  l(status);
  return () => listeners.delete(l);
}

export const localWhisperSupported = () =>
  typeof window !== "undefined" && typeof Worker !== "undefined" && typeof WebAssembly !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

function getWorker(): Worker {
  if (worker) return worker;
  const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" }));
  worker = new Worker(url, { type: "module" });
  worker.onmessage = (e: MessageEvent<{ type: string; id?: number; text?: string; progress?: number; message?: string }>) => {
    const m = e.data;
    if (m.type === "progress") setStatus({ state: "loading", progress: m.progress ?? 0 });
    else if (m.type === "ready") setStatus({ state: "ready", progress: 1 });
    else if (m.type === "loaded" && m.id) pending.get(m.id)?.resolve("");
    else if (m.type === "result" && m.id) pending.get(m.id)?.resolve(m.text ?? "");
    else if (m.type === "error") {
      console.warn("[whisper]", m.message);
      // A failed transcription is not a failed model: only loading errors change the status.
      if (status.state !== "ready") setStatus({ state: "error", progress: 0, message: m.message });
      if (m.id) pending.get(m.id)?.reject(new Error(m.message));
    }
    if (m.id && m.type !== "progress") pending.delete(m.id);
  };
  worker.onerror = (e) => {
    console.warn("[whisper] worker failed:", e.message);
    setStatus({ state: "error", progress: 0, message: e.message });
  };
  return worker;
}

function call(kind: "load" | "transcribe", audio?: Float32Array): Promise<string> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, kind, audio }, audio ? [audio.buffer] : []);
  });
}

/** Start downloading the model (idempotent). */
export function preloadWhisper() {
  if (status.state === "idle" || status.state === "error") {
    setStatus({ state: "loading", progress: 0 });
    void call("load").catch(() => {});
  }
}

/** Raw samples at any rate → 16 kHz mono → text. */
export async function transcribePcm(samples: Float32Array, sampleRate: number): Promise<string> {
  preloadWhisper();
  let pcm = samples;
  if (sampleRate !== 16_000) {
    const frames = Math.ceil((samples.length * 16_000) / sampleRate);
    const off = new OfflineAudioContext(1, frames, 16_000);
    const buf = off.createBuffer(1, samples.length, sampleRate);
    buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
    const src = off.createBufferSource();
    src.buffer = buf;
    src.connect(off.destination);
    src.start();
    pcm = new Float32Array((await off.startRendering()).getChannelData(0));
  }
  return cleanTranscript(await call("transcribe", pcm));
}

/**
 * Microphone → voice activity detection → Whisper in the tab. Audio is captured continuously into
 * a short rolling buffer, so the first syllables (spoken before the detector is sure it is speech)
 * are kept: "What does Janus do?" instead of "…Janus do?".
 */
export class LocalSpeechToText implements SpeechToText {
  readonly supported = localWhisperSupported();
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  onStateChange?: (listening: boolean) => void;
  onError?: SpeechToText["onError"];
  onLevel?: (level: number) => void;

  /**
   * While this returns true (Jano is talking or showing something), speech is also checked about once
   * a second *before* it ends, so "Okay Jano" interrupts straight away instead of after the pause.
   */
  spotWhile?: () => boolean;
  /** Does this partial transcript contain the wake word? */
  isWake?: (text: string) => boolean;
  /** The wake word was just heard mid-speech. The full sentence still arrives through onFinal. */
  onSpot?: () => void;
  private recent: { data: Float32Array; voiced: boolean }[] = [];
  private spotBusy = false;
  private transcribing = 0;
  /** Someone is speaking right now, or what they just said is still being turned into text. */
  get hearing() {
    return !!this.clip || this.transcribing > 0;
  }
  private spotAt = 0;

  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private node: ScriptProcessorNode | null = null;
  private vad: VoiceActivityDetector;
  /** Background noise level, learned while nobody is speaking (a fan, traffic, an AC). */
  private noiseFloor = 0.008;
  private active = false;
  private preroll: Float32Array[] = [];
  private clip: Float32Array[] | null = null;
  private busy = Promise.resolve();
  /** Bumped by every start() and stop(), so a slow microphone can't open after it was stopped. */
  private attempt = 0;
  /** Bumped by stop(): a transcription still running for an older turn is thrown away. */
  private turn = 0;

  /** continuous=false (default): one question per tap. The mic closes as soon as you stop talking. */
  /** `transcribe`: send clips elsewhere (e.g. a server Whisper) instead of the in-browser model. */
  constructor(private readonly opts: { continuous?: boolean; transcribe?: (samples: Float32Array, rate: number) => Promise<string> } = {}) {
    // Always-on listening keeps clips short, so a wake word in a noisy room is still heard quickly.
    this.vad = new VoiceActivityDetector({ threshold: 0.02, minSpeechMs: 160, endSilenceMs: 700, maxUtteranceMs: opts.continuous ? 8_000 : 20_000 });
  }

  async start() {
    if (!this.supported) return this.onError?.("unsupported");
    if (this.active) return;
    if (!this.opts.transcribe) preloadWhisper();
    const attempt = ++this.attempt;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      // Stopped (or started again) while the browser was still opening the microphone: let this one go.
      if (attempt !== this.attempt) return stream.getTracks().forEach((t) => t.stop());
      this.stream = stream;
    } catch (e) {
      if (attempt !== this.attempt) return;
      const name = (e as DOMException).name;
      return this.onError?.(name === "NotAllowedError" || name === "SecurityError" ? "not-allowed" : "other", name);
    }
    this.active = true;
    this.onStateChange?.(true);
    this.ctx = new AudioContext();
    // Chrome may start audio suspended until the visitor clicks or types; resume as soon as it can.
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
      const kick = () => {
        void this.ctx?.resume().catch(() => {});
        window.removeEventListener("pointerdown", kick);
        window.removeEventListener("keydown", kick);
      };
      window.addEventListener("pointerdown", kick);
      window.addEventListener("keydown", kick);
    }
    // Headphones plugged in, another app grabbing the microphone…: carry on instead of going deaf.
    const ctx = this.ctx;
    ctx.onstatechange = () => {
      if (this.ctx === ctx && this.active && ctx.state !== "running" && ctx.state !== "closed") void ctx.resume().catch(() => {});
    };
    if (this.opts.continuous) {
      const track = this.stream.getAudioTracks()[0];
      if (track)
        track.onended = () => {
          if (this.ctx !== ctx) return;
          this.release();
          void this.start();
        };
    }
    const rate = this.ctx.sampleRate;
    const source = this.ctx.createMediaStreamSource(this.stream);
    // ScriptProcessor is deprecated but universally available and needs no separate module file.
    this.node = this.ctx.createScriptProcessor(2048, 1, 1);
    const frameMs = (2048 / rate) * 1000;
    const prerollFrames = Math.ceil(600 / frameMs);
    const spotFrames = Math.ceil(3_000 / frameMs);
    this.node.onaudioprocess = (e) => {
      if (!this.active) return;
      const data = new Float32Array(e.inputBuffer.getChannelData(0));
      let sum = 0;
      for (const v of data) sum += v * v;
      const rms = Math.sqrt(sum / data.length);
      this.onLevel?.(Math.min(1, rms * 8));
      // Learn the room's background noise only from frames that are clearly not speech, and let it
      // rise slowly (fall quickly), so the start of a soft "Hey Jano" never raises the bar on itself.
      const threshold = Math.max(0.018, Math.min(0.09, this.noiseFloor * 2.4));
      if (!this.clip && rms < threshold) {
        const k = rms > this.noiseFloor ? 0.015 : 0.08;
        this.noiseFloor = this.noiseFloor * (1 - k) + rms * k;
      }
      const ev = this.vad.push(rms, frameMs, threshold);
      this.recent.push({ data, voiced: rms >= threshold });
      if (this.recent.length > spotFrames) this.recent.shift();
      if (this.clip) this.clip.push(data);
      else {
        this.preroll.push(data);
        if (this.preroll.length > prerollFrames) this.preroll.shift();
      }
      if (ev === "start") {
        this.clip = [...this.preroll, data];
        this.preroll = [];
        this.onInterim?.("…");
      } else if (ev === "end" && this.clip) {
        const parts = this.clip;
        this.clip = null;
        const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
        let o = 0;
        for (const p of parts) {
          all.set(p, o);
          o += p.length;
        }
        this.finish(all, rate);
        if (!this.opts.continuous) this.release();
      } else if (this.clip) this.spot(rate, frameMs);
    };
    source.connect(this.node);
    // The node must reach the destination to run; route it through a muted gain so nothing is heard.
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.node.connect(mute).connect(this.ctx.destination);
  }

  /** Someone is talking over Jano: is it "Okay Jano"? Looks at the last 3 seconds, one check at a time. */
  private spot(rate: number, frameMs: number) {
    const { transcribe } = this.opts;
    if (!transcribe || !this.onSpot || this.spotBusy || !this.spotWhile?.() || performance.now() - this.spotAt < 700) return;
    if (this.recent.filter((f) => f.voiced).length * frameMs < 550) return; // not enough speech for the name yet
    this.spotAt = performance.now();
    this.spotBusy = true;
    const frames = this.recent.map((f) => f.data);
    const samples = new Float32Array(frames.reduce((n, f) => n + f.length, 0));
    let o = 0;
    for (const f of frames) {
      samples.set(f, o);
      o += f.length;
    }
    const clip = this.clip!;
    const from = Math.max(0, clip.length - frames.length);
    const turn = this.turn;
    transcribe(samples, rate)
      .then((text) => {
        if (turn !== this.turn || !text || !this.isWake?.(text) || !this.spotWhile?.()) return;
        // Still the same sentence: drop what was picked up before the name and give the rest its full time.
        if (this.clip === clip) {
          this.clip = clip.slice(from);
          this.vad.extend();
        }
        this.onSpot?.();
      })
      .catch(() => {})
      .finally(() => (this.spotBusy = false));
  }

  private finish(clip: Float32Array, rate: number) {
    if (clip.length < rate * 0.4) return; // under 0.4 s: a click, not words
    // A little silence on both sides: speech models drop very short words (a quick "Jano") that
    // start or end right at the edge of the recording.
    const lead = Math.round(rate * 0.35);
    const tail = Math.round(rate * 0.35);
    const samples = new Float32Array(lead + clip.length + tail);
    samples.set(clip, lead);
    const turn = this.turn;
    this.onInterim?.("Transcribing…");
    this.transcribing++;
    // One transcription at a time, in order.
    this.busy = this.busy.then(async () => {
      try {
        const text = this.opts.transcribe ? fixAccentMishearings(await this.opts.transcribe(samples, rate)) : await transcribePcm(samples, rate);
        if (turn !== this.turn) return; // the visitor pressed stop meanwhile
        this.onInterim?.("");
        if (text) this.onFinal?.(text);
        else this.onError?.("no-speech");
      } catch (e) {
        if (turn !== this.turn) return;
        this.onInterim?.("");
        this.onError?.("other", (e as Error).message);
      } finally {
        this.transcribing--;
      }
    });
  }

  /** Stop and discard anything still being transcribed. */
  stop() {
    this.turn++;
    this.attempt++;
    this.onInterim?.("");
    this.release();
  }

  /** Close the microphone (a finished clip may still be transcribing). */
  private release() {
    this.active = false;
    this.node?.disconnect();
    this.node = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close();
    this.ctx = null;
    this.vad.reset();
    this.clip = null;
    this.preroll = [];
    this.recent = [];
    this.onLevel?.(0);
    this.onStateChange?.(false);
  }
}

/** Whisper hallucinates on silence ("Thank you.", "[BLANK_AUDIO]"); those must become nothing. */
export function cleanTranscript(text: string): string {
  const t = text.replace(/\[[^\]]*\]|\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  if (/^(thank you\.?|thanks for watching[.!]?|you\.?|\.+|bye\.?)$/i.test(t)) return "";
  return fixAccentMishearings(t);
}

/**
 * Words speech models commonly mishear on this site, especially with an Indian-English accent
 * (retroflex t/d, "v"/"w", dropped schwas). Each rule only fires in freight context, so ordinary
 * speech is left alone.
 */
export function fixAccentMishearings(text: string): string {
  return text
    .replace(/\b(janice|janis|genus|jenus|jainas|jaynus|janes|jeanus|gen us|jan us)\b/gi, "Janus")
    .replace(/\b(fright|fraight|freit|frate)(?=\s+(forward\w*|intelligence|settlement|finance|rates?|invoices?|data|operations?))/gi, "freight")
    .replace(/\b(?:look|cook|brook|hook) me (?:at )?(a|the) (?=demo\b)/gi, "book me $1 ")
    .replace(/\bsettle ?ment\b/gi, "settlement")
    .replace(/\bcargo ?wise\b/gi, "CargoWise")
    .replace(/\b(mersk|marsk|maersk line)\b/gi, "Maersk")
    .replace(/\b(receive ?ables|receivable s)\b/gi, "receivables")
    .replace(/\b(in voice|in-voice)(?=s?\b)/gi, "invoice")
    .replace(/\b(demmo|dimo|deemo)\b/gi, "demo")
    .replace(/\b(wark|vork)(?=ing capital)/gi, "work")
    .replace(/\bwor?king capital\b/gi, "working capital");
}
