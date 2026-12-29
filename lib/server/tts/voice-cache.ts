import "server-only";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Jano's fixed lines (greetings, tours, booking questions), generated once on the Colab GPU and kept as
 * WAV files in .voice-cache/ (git-ignored). They then play at once, with no trip to Colab, also right
 * after the site or Colab restarts. Filled by `npm run voice:save`. Only those fixed lines are kept on
 * disk: anything with a visitor's name or email in it stays in memory. Delete the folder after changing
 * the voice.
 */
const DIR = path.join(process.cwd(), ".voice-cache");
const MAX_FILES = 1_000;
const fileFor = (text: string) => path.join(DIR, `${createHash("sha1").update(text).digest("hex")}.wav`);

export async function readSaved(text: string): Promise<Uint8Array | null> {
  try {
    return new Uint8Array(await readFile(fileFor(text)));
  } catch {
    return null;
  }
}

export async function saveLine(text: string, wav: Uint8Array): Promise<void> {
  await mkdir(DIR, { recursive: true });
  if ((await readdir(DIR)).length >= MAX_FILES) return;
  const file = fileFor(text);
  await writeFile(`${file}.tmp`, wav);
  await rename(`${file}.tmp`, file); // never leaves half a file behind
}

/** The clone sometimes returns pure silence for very short lines ("On my way!"). Peak of a 16-bit WAV under 2%. */
export function isSilent(wav: Uint8Array): boolean {
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  for (let i = 44; i + 1 < wav.byteLength; i += 2) if (Math.abs(v.getInt16(i, true)) > 655) return false;
  return true;
}
