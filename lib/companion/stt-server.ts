"use client";

/**
 * Speech recognition on a server instead of in the browser: the recorder's clip (16-bit mono WAV)
 * goes to our /api/stt route, which forwards it to an OpenAI-compatible transcription endpoint,
 * e.g. Whisper large-v3 running on a Colab GPU (scripts/colab/stt_server.py). Keys stay server-side.
 */

function pcmToWav(samples: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i]!)) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}

/** Linear resample to 16 kHz: Whisper's native rate, and a third of the upload size of 48 kHz. */
function to16k(samples: Float32Array, rate: number): Float32Array {
  if (rate <= 16_000) return samples;
  const ratio = rate / 16_000;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const x = i * ratio;
    const j = Math.floor(x);
    out[i] = samples[j]! + ((samples[j + 1] ?? samples[j]!) - samples[j]!) * (x - j);
  }
  return out;
}

export async function serverTranscribe(samples: Float32Array, rate: number): Promise<string> {
  const form = new FormData();
  form.set("audio", new File([pcmToWav(to16k(samples, rate), Math.min(rate, 16_000))], "speech.wav", { type: "audio/wav" }));
  // The Colab tunnel sometimes drops one request: try once more before giving up on it.
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("/api/stt", { method: "POST", body: form, signal: AbortSignal.timeout(9_000) }).catch(() => null);
    const data = (await res?.json().catch(() => ({}))) as { ok?: boolean; text?: string } | undefined;
    if (res?.ok && data?.ok) return data.text ?? "";
    // 4xx (bad audio, rate limit) won't get better by retrying.
    if (attempt >= 1 || (res && res.status < 500)) throw new Error(`stt ${res?.status ?? "network"}`);
  }
}
