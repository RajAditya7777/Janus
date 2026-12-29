"use client";

import { BrowserSpeechToText, VOICE_LOCALE } from "./voice";
import { LocalSpeechToText } from "./whisper-local";
import { serverTranscribe } from "./stt-server";

/**
 * Hands-free wake word: "Okay Jano", "Hey Jano", "Hello Jano"… The listener keeps the microphone
 * open in the background (only after the visitor switches it on) and hands everything said after
 * the name to the pet. Speech recognisers spell an unfamiliar name many ways, especially with an
 * Indian-English accent ("Jaanu", "Janu", "Juno", "Yano"), so all of those count.
 */

/**
 * The name by sound, not spelling: recognisers have never seen "Jano", so it comes back as Jenna,
 * Geno, Gino, Juno, Janu, Yano, Jonah… Anything shaped j/g/y + vowel + n (+ vowel) after a greeting counts.
 */
const NAME = "(?:(?:j|g|y|dj|ch|sh|z)[aeiouy]{1,2}h?r?n{1,2}[aeiouy]{0,2}h?(?:'s)?|jan[ -]?oh?|john[ -]?oh?|jean[ -]?o)";
const GREETING = "(?:ok(?:ay)?|o\\.?k\\.?|hey|hay|hei|heya|hi|hii|hai|hiya|hello|hallo|helo|hullo|hulo|yo)";
const WAKE_RE = new RegExp(`\\b${GREETING}[\\s,.!-]*${NAME}\\b[\\s,.!?-]*`, "i");
/** Just the name, as the first word and said on its own ("Jano." / "Jano, what is Janus?"). */
const NAME_ONLY_RE = new RegExp(`^\\W*${NAME}(?:[,.!?]+\\s*|\\s*$)`, "i");

/** "Okay Jano, what does Janus do?" → { woke: true, rest: "what does Janus do?" } */
export function parseWake(text: string): { woke: boolean; rest: string } {
  const m = WAKE_RE.exec(text) ?? NAME_ONLY_RE.exec(text);
  if (!m) return { woke: false, rest: "" };
  return { woke: true, rest: text.slice(m.index + m[0].length).trim() };
}

/** A greeting plus the name, anywhere in the text (never the bare name): safe to act on mid-sentence. */
export const hasWakePhrase = (text: string) => WAKE_RE.test(text);

export type WakeEngine = "browser" | "local" | "server";

export class WakeListener {
  private rec: BrowserSpeechToText | LocalSpeechToText;
  private running = false;
  /** Every final transcript; the owner decides whether it's the wake word or the question after it. */
  onHeard?: (text: string) => void;
  /** "Transcribing…" and other progress while a phrase is being recognised. */
  onInterim?: (text: string) => void;
  onLevel?: (level: number) => void;
  onError?: (kind: string) => void;
  /** The microphone really opened or closed. */
  onLive?: (live: boolean) => void;
  /** "Okay Jano" heard while `spotWhile` holds (Jano is talking): the visitor is interrupting. */
  onSpot?: () => void;
  spotWhile?: () => boolean;

  constructor(engine: WakeEngine) {
    this.rec =
      engine === "server"
        ? new LocalSpeechToText({ continuous: true, transcribe: serverTranscribe })
        : engine === "local"
          ? new LocalSpeechToText({ continuous: true })
          : new BrowserSpeechToText({ continuous: true, persistent: true, lang: VOICE_LOCALE });
    // The same open microphone hears both the name and the question, so nothing is clipped
    // by switching microphones in between.
    this.rec.onFinal = (t) => this.onHeard?.(t);
    this.rec.onInterim = (t) => {
      this.onInterim?.(t);
      // The browser's own recogniser reports words as they are spoken.
      if (engine === "browser" && this.spotWhile?.() && hasWakePhrase(t)) this.onSpot?.();
    };
    this.rec.onStateChange = (on) => this.onLive?.(on);
    if (this.rec instanceof LocalSpeechToText) {
      this.rec.spotWhile = () => !!this.spotWhile?.();
      this.rec.isWake = hasWakePhrase;
      this.rec.onSpot = () => this.onSpot?.();
    }
    (this.rec as { onLevel?: (l: number) => void }).onLevel = (l) => this.onLevel?.(l);
    this.rec.onError = (kind) => {
      if (kind === "other" && engine === "server") return this.onError?.("other");
      if (kind === "not-allowed" || kind === "unsupported" || kind === "network") {
        this.running = false;
        this.onError?.(kind);
      }
    };
  }

  get supported() {
    return this.rec.supported;
  }

  /** True while the background microphone is really open. */
  get active() {
    return this.running;
  }

  /** The visitor is speaking, or was a moment ago and the words are not known yet. */
  get hearing() {
    return this.rec instanceof LocalSpeechToText && this.rec.hearing;
  }

  start() {
    if (this.running) return;
    this.running = true;
    void this.rec.start();
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    this.rec.stop();
  }
}
