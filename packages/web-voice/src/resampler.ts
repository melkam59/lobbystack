/**
 * Changes the sample rate of audio that arrives in pieces. It remembers where
 * the last piece stopped, so the joins make no clicks.
 */
export class Resampler {
  private readonly step: number;
  // Going up: the last sample of the piece before, and where the next output falls.
  private previous = 0;
  private position = 0;
  // Going down: the part of an output sample gathered so far.
  private sum = 0;
  private filled = 0;

  constructor(from: number, to: number) {
    this.step = from / to;
  }

  push(input: Float32Array): Float32Array<ArrayBuffer> {
    if (!input.length) return new Float32Array(0);
    return Float32Array.from(this.step > 1 ? this.average(input) : this.interpolate(input));
  }

  private interpolate(input: Float32Array): number[] {
    const output: number[] = [];
    while (Math.floor(this.position) + 1 < input.length) {
      const before = Math.floor(this.position);
      const left = before < 0 ? this.previous : input[before]!;
      output.push(left + (input[before + 1]! - left) * (this.position - before));
      this.position += this.step;
    }
    this.previous = input[input.length - 1]!;
    this.position -= input.length;
    return output;
  }

  // Averaging everything an output sample covers keeps hiss out of the voice.
  private average(input: Float32Array): number[] {
    const output: number[] = [];
    for (const sample of input) {
      let left = 1;
      while (this.filled + left >= this.step) {
        const taken = this.step - this.filled;
        output.push((this.sum + sample * taken) / this.step);
        left -= taken;
        this.sum = 0;
        this.filled = 0;
      }
      this.sum += sample * left;
      this.filled += left;
    }
    return output;
  }
}
