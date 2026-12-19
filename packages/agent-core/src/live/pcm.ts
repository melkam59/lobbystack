// Raw 16-bit little-endian mono PCM, the only audio format Gemini's live API speaks.

/** Gemini takes the caller's audio at this rate. */
export const GEMINI_INPUT_RATE = 16_000;
/** Gemini answers at this rate, which is also the rate the call controller measures. */
export const GEMINI_OUTPUT_RATE = 24_000;

/** How long a chunk of 16-bit PCM lasts. */
export function pcmDurationMs(bytes: number, rate: number): number {
  return (bytes / 2 / rate) * 1_000;
}

/** The level of a chunk of 16-bit PCM. */
export function pcmLevel(pcm: Buffer): number {
  const samples = Math.floor(pcm.length / 2);
  if (!samples) return 0;
  let sum = 0;
  for (let index = 0; index < samples; index += 1) {
    const sample = pcm.readInt16LE(index * 2);
    sum += sample * sample;
  }
  return Math.sqrt(sum / samples);
}

/** The caller's 16 kHz audio at 24 kHz: three samples for every two, so the controller's measurements hold. */
export function upsample16To24(pcm: Buffer): Buffer {
  const samples = Math.floor(pcm.length / 2);
  const total = Math.floor((samples * 3) / 2);
  const output = Buffer.allocUnsafe(total * 2);
  for (let index = 0; index < total; index += 1) {
    const position = (index * 2) / 3;
    const before = Math.floor(position);
    const left = pcm.readInt16LE(before * 2);
    const right = before + 1 < samples ? pcm.readInt16LE((before + 1) * 2) : left;
    output.writeInt16LE(Math.round(left + (right - left) * (position - before)), index * 2);
  }
  return output;
}

/** A phone line's 8 kHz audio at 16 kHz: each sample, then the midpoint to the next. */
export function upsample8To16(pcm: Buffer): Buffer {
  const samples = Math.floor(pcm.length / 2);
  const output = Buffer.allocUnsafe(samples * 4);
  for (let index = 0; index < samples; index += 1) {
    const left = pcm.readInt16LE(index * 2);
    const right = index + 1 < samples ? pcm.readInt16LE((index + 1) * 2) : left;
    output.writeInt16LE(left, index * 4);
    output.writeInt16LE(Math.round((left + right) / 2), index * 4 + 2);
  }
  return output;
}

/** The agent's 24 kHz audio at a phone line's 8 kHz: the average of every three samples. */
export function downsample24To8(pcm: Buffer): Buffer {
  const total = Math.floor(pcm.length / 6);
  const output = Buffer.allocUnsafe(total * 2);
  for (let index = 0; index < total; index += 1) {
    const at = index * 6;
    output.writeInt16LE(Math.round((pcm.readInt16LE(at) + pcm.readInt16LE(at + 2) + pcm.readInt16LE(at + 4)) / 3), index * 2);
  }
  return output;
}
