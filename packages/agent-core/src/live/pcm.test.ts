import { describe, expect, it } from "vitest";

import { downsample24To8, pcmDurationMs, pcmLevel, upsample16To24, upsample8To16 } from "./pcm";

const pcm = (...samples: number[]) => Buffer.from(Int16Array.from(samples).buffer);

describe("pcm", () => {
  it("measures length and level", () => {
    expect(pcmDurationMs(1_280, 16_000)).toBe(40);
    expect(pcmLevel(pcm(300, -300, 300, -300))).toBe(300);
    expect(pcmLevel(Buffer.alloc(0))).toBe(0);
  });

  it("turns two samples at 16 kHz into three at 24 kHz", () => {
    const output = upsample16To24(pcm(0, 300, 600, 900));
    expect(Array.from({ length: output.length / 2 }, (_, index) => output.readInt16LE(index * 2))).toEqual([0, 200, 400, 600, 800, 900]);
  });

  it("carries a phone line's audio between 8 kHz and the rates Gemini uses", () => {
    const values = (buffer: Buffer) => Array.from({ length: buffer.length / 2 }, (_, index) => buffer.readInt16LE(index * 2));
    expect(values(upsample8To16(pcm(0, 200, 400)))).toEqual([0, 100, 200, 300, 400, 400]);
    expect(values(downsample24To8(pcm(0, 300, 600, 900, 900, 900, 5)))).toEqual([300, 900]);
  });
});
