import { describe, expect, it } from "vitest";

import { Resampler } from "./resampler";

function inPieces(from: number, to: number, input: Float32Array, size: number): number[] {
  const resampler = new Resampler(from, to);
  const output: number[] = [];
  for (let start = 0; start < input.length; start += size) output.push(...resampler.push(input.subarray(start, start + size)));
  return output;
}

describe("Resampler", () => {
  const tone = (rate: number) => Float32Array.from({ length: rate }, (_, index) => Math.sin((2 * Math.PI * 300 * index) / rate));

  it.each([[48_000, 16_000], [44_100, 16_000], [24_000, 48_000], [24_000, 44_100], [16_000, 16_000]])("keeps a tone's length and shape from %i to %i Hz", (from, to) => {
    const output = inPieces(from, to, tone(from), 128);
    expect(Math.abs(output.length - to)).toBeLessThanOrEqual(2);
    const crossings = output.filter((sample, index) => index > 0 && output[index - 1]! < 0 && sample >= 0).length;
    expect(Math.abs(crossings - 300)).toBeLessThanOrEqual(1);
    expect(Math.max(...output)).toBeGreaterThan(0.97);
  });

  it("gives the same audio however it is cut", () => {
    const whole = inPieces(44_100, 16_000, tone(44_100), 44_100);
    const cut = inPieces(44_100, 16_000, tone(44_100), 128);
    expect(cut).toHaveLength(whole.length);
    cut.forEach((sample, index) => expect(sample).toBeCloseTo(whole[index]!, 4));
  });
});
