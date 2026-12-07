"use client";
import { dbg } from "./debug";
/* eslint-disable @typescript-eslint/no-explicit-any -- the Web Speech API has no TS types in lib.dom */

/**
 * Audio layer, deliberately separate from orchestration: the engine only sees these two
 * interfaces. Swap BrowserSpeechToText for a realtime/cloud adapter (Deepgram, OpenAI
 * Realtime, Azure…) by implementing the same interface behind a server-issued token.
 */

export interface SpeechToText {
  readonly supported: boolean;
  start(): void;
  stop(): void;
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  onStateChange?: (listening: boolean) => void;
  onError?: (kind: "not-allowed" | "no-speech" | "network" | "unsupported" | "other", detail?: string) => void;
}

/** Progress reports while speaking: the audio piece covering text[from, to) started and lasts `ms`. */
export interface SpeakHooks {
  onPart?: (from: number, to: number, ms: number) => void;
}

export interface TextToSpeech {
  readonly supported: boolean;
  /** Resolves when speech finishes or is cancelled. */
  speak(text: string, hooks?: SpeakHooks): Promise<void>;
  cancel(): void;
  /** Finish the sentence being spoken, then stop (never mid-word). Optional. */
  wrapUp?(): void;
  /** Prepare a line's audio in the background so it starts without a pause. Optional. */
  prefetch?(text: string, sentences?: number): void;
  readonly speaking: boolean;
}

/**
 * Speech locale for the browser engines. Indian English by default: Chrome's en-IN recogniser is
 * far more accurate on Indian accents than en-US and still handles other English accents.
 * Override with NEXT_PUBLIC_VOICE_LOCALE (e.g. "en-US").
 */
export const VOICE_LOCALE = process.env.NEXT_PUBLIC_VOICE_LOCALE || "en-IN";

// ───────────────────────────── Web Speech: recognition ─────────────────────────────

type RecognitionCtor = new () => {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
};

export class BrowserSpeechToText implements SpeechToText {
  readonly supported: boolean;
  onInterim?: (text: string) => void;
  onFinal?: (text: string) => void;
  onStateChange?: (listening: boolean) => void;
  onError?: SpeechToText["onError"];

  private rec: InstanceType<RecognitionCtor> | null = null;
  private wanted = false;
  private restarts = 0;

  /** `continuous` keeps the mic open (hands-free); the browser still ends sessions on silence, so we restart. */
  /** `persistent` (wake word): keep restarting for as long as it's wanted, not just 20 times. */
  constructor(private readonly opts: { lang?: string; continuous?: boolean; persistent?: boolean } = {}) {
    const w = typeof window !== "undefined" ? (window as any) : {};
    const Ctor: RecognitionCtor | undefined = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    this.supported = Boolean(Ctor);
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = opts.lang ?? VOICE_LOCALE;
    rec.continuous = opts.continuous ?? false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onstart = () => this.onStateChange?.(true);
    rec.onresult = (e: any) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) this.onFinal?.(r[0].transcript.trim());
        else interim += r[0].transcript;
      }
      if (interim) this.onInterim?.(interim.trim());
      this.restarts = 0;
    };
    rec.onerror = (e: any) => {
      const kind = e.error === "not-allowed" || e.error === "service-not-allowed" ? "not-allowed" : e.error === "no-speech" ? "no-speech" : e.error === "network" ? "network" : "other";
      if (kind === "not-allowed") this.wanted = false;
      if (kind !== "no-speech") this.onError?.(kind, e.error);
    };
    rec.onend = () => {
      // Browsers end recognition after silence. Restart while the user still wants hands-free,
      // with a cap so a persistent failure can't spin.
      if (this.wanted && this.opts.continuous && (this.opts.persistent || this.restarts < 20)) {
        this.restarts++;
        // Back off a little if it keeps ending immediately, so a broken session can't spin.
        setTimeout(() => this.wanted && this.safeStart(), Math.min(3_000, 250 + Math.max(0, this.restarts - 20) * 100));
        return;
      }
      this.wanted = false;
      this.onStateChange?.(false);
    };
    this.rec = rec;
  }

  start() {
    if (!this.rec) return this.onError?.("unsupported");
    this.wanted = true;
    this.restarts = 0;
    this.safeStart();
  }

  stop() {
    this.wanted = false;
    this.rec?.abort();
    this.onStateChange?.(false);
  }

  private safeStart() {
    try {
      this.rec?.start();
    } catch {
      /* already started: harmless */
    }
  }
}

// ───────────────────────────── Web Speech: synthesis ─────────────────────────────

export class BrowserTextToSpeech implements TextToSpeech {
  readonly supported = typeof window !== "undefined" && "speechSynthesis" in window;
  private current: SpeechSynthesisUtterance | null = null;
  private resolveCurrent: (() => void) | null = null;
  /** getVoices() is empty until the browser loads its list; only trust "no voices" after that. */
  private voicesChecked = false;
  muted = false;

  constructor() {
    if (!this.supported) return;
    const mark = () => (this.voicesChecked = true);
    window.speechSynthesis.addEventListener?.("voiceschanged", mark);
    // Browsers with voices fire voiceschanged quickly; ones without never do.
    setTimeout(mark, 1_500);
  }

  get speaking() {
    return this.current !== null;
  }

  /** Clear, standard English voices first (the recogniser still listens with VOICE_LOCALE). */
  private pickVoice(): SpeechSynthesisVoice | undefined {
    const voices = window.speechSynthesis.getVoices();
    const preferred = [/Samantha/i, /Google US English/i, /Microsoft (Aria|Jenny)/i, /Ava/i, /Allison/i, /Karen/i, /Daniel/i];
    for (const re of preferred) {
      const v = voices.find((x) => re.test(x.name) && x.lang.startsWith("en"));
      if (v) return v;
    }
    return voices.find((v) => v.lang.startsWith("en") && v.localService) ?? voices.find((v) => v.lang.startsWith("en"));
  }

  speak(text: string, hooks: SpeakHooks = {}): Promise<void> {
    dbg(`BROWSER built-in voice used for "${text.slice(0, 40)}" (muted=${this.muted})`);
    this.cancel();
    // Muted, unsupported, or a browser with no voices installed (embedded previews), where speak()
    // would stay silent and never end: still "take time", so captions stay readable and pacing holds.
    const voiceless = this.supported && window.speechSynthesis.getVoices().length === 0 && this.voicesChecked;
    if (!this.supported || this.muted || voiceless) {
      return new Promise((resolve) => {
        const ms = Math.min(9_000, 900 + text.split(/\s+/).length * 230);
        hooks.onPart?.(0, text.length, ms);
        const timer = setTimeout(resolve, ms);
        this.resolveCurrent = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      const voice = this.pickVoice();
      if (voice) u.voice = voice;
      u.rate = 1.04;
      u.pitch = 1.08;
      // ~2.6 words a second at this rate; word boundaries correct the estimate as it speaks.
      const perChar = 1000 / (14.5 * u.rate);
      let started = false;
      u.onstart = () => {
        started = true;
        hooks.onPart?.(0, text.length, text.length * perChar);
      };
      u.onboundary = (e) => {
        const at = e.charIndex ?? 0;
        hooks.onPart?.(at, text.length, (text.length - at) * perChar);
      };
      const done = () => {
        if (this.current === u) this.current = null;
        this.resolveCurrent = null;
        resolve();
      };
      u.onend = done;
      u.onerror = done;
      this.current = u;
      this.resolveCurrent = done;
      window.speechSynthesis.speak(u);
      // Not started after a moment: the browser is holding speech back (no click on the page yet, as
      // in Dia) or has no working voice. Don't sit silent for many seconds: show the words for a
      // readable time and carry on, so Jano keeps going and starts listening on time.
      setTimeout(() => {
        if (started || this.current !== u) return;
        window.speechSynthesis.cancel();
        window.dispatchEvent(new CustomEvent("companion:audio-blocked", { detail: { blocked: true } }));
        const ms = Math.min(9_000, 900 + text.split(/\s+/).length * 230);
        hooks.onPart?.(0, text.length, ms);
        const t = setTimeout(() => {
          window.dispatchEvent(new CustomEvent("companion:audio-blocked", { detail: { blocked: false } }));
          done();
        }, ms);
        this.resolveCurrent = () => {
          clearTimeout(t);
          done();
        };
      }, 1_500);
      // Chrome bug: long utterances can stall silently. Resolve on a generous timeout.
      setTimeout(() => this.current === u && done(), 4_000 + text.length * 90);
    });
  }

  cancel() {
    if (this.supported) window.speechSynthesis.cancel();
    this.current = null;
    const r = this.resolveCurrent;
    this.resolveCurrent = null;
    r?.();
  }
}

/** Heuristic echo filter: ignore what the mic hears if it's just the companion's own voice. */
export function isLikelyEcho(heard: string, spoken: string | null): boolean {
  if (!spoken) return false;
  const words = heard.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const said = spoken.toLowerCase().replace(/[^a-z0-9 ]/g, " ");
  const overlap = words.filter((w) => said.includes(w)).length / words.length;
  return overlap >= 0.6;
}
