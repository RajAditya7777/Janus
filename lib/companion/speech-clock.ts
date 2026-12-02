"use client";

/**
 * Where the pet's voice is right now, so the speech bubble reveals words in step with the audio
 * instead of on its own timer. The voice engine reports each audio piece as it starts playing
 * (which characters it covers and how long it lasts); the bubble interpolates inside the piece.
 *
 * A tiny external store: the bubble reads it from requestAnimationFrame, so nothing re-renders
 * 60 times a second.
 */

interface Clock {
  text: string;
  /** Characters fully spoken before the current piece. */
  from: number;
  /** End of the current piece (exclusive). */
  to: number;
  /** performance.now() when the current piece started playing, or 0 before audio starts. */
  start: number;
  ms: number;
  done: boolean;
}

let clock: Clock = { text: "", from: 0, to: 0, start: 0, ms: 0, done: true };

/** A new line begins: nothing is spoken yet. */
export function speechBegin(text: string) {
  clock = { text, from: 0, to: 0, start: 0, ms: 0, done: false };
}

/** An audio piece covering text[from, to) just started playing and lasts `ms`. */
export function speechPart(text: string, from: number, to: number, ms: number) {
  if (clock.text !== text) return;
  clock = { ...clock, from, to, start: performance.now(), ms: Math.max(1, ms) };
}

/** The line finished (or was cut): show all of it. */
export function speechEnd(text: string) {
  if (clock.text === text) clock = { ...clock, from: text.length, to: text.length, done: true };
}

/** How many characters of `text` the voice has reached. Unknown text counts as fully spoken. */
export function spokenChars(text: string): number {
  if (clock.text !== text || clock.done) return text.length;
  if (!clock.start) return 0;
  const k = Math.min(1, (performance.now() - clock.start) / clock.ms);
  return clock.from + (clock.to - clock.from) * k;
}

/** True while audio for the current line is actually playing (not while it is still being synthesised). */
export function voicePlaying(): boolean {
  return !clock.done && clock.start > 0 && performance.now() - clock.start < clock.ms + 150;
}
