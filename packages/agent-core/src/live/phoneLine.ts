import { EventEmitter } from "node:events";
import type { Socket } from "node:net";

import { downsample24To8, upsample8To16 } from "./pcm";

// Asterisk's AudioSocket: one byte for the kind, two for the length, then the payload.
const HANGUP = 0x00;
const ID = 0x01;
const AUDIO = 0x10;
const HEADER_BYTES = 3;
// 20 milliseconds of 8 kHz 16-bit audio, the size Asterisk plays without gaps.
const FRAME_BYTES = 320;
const FRAME_MS = 20;
// Asterisk plays what it's given as it arrives, so audio goes out this far ahead of the clock at most.
const LEAD_MS = 60;
const MAX_QUEUED_BYTES = 8_000 * 2 * 30;
// A line that stops sending while the caller is quiet gets silence in its place after this long, so the session hears a steady stream.
const QUIET_LINE_MS = 100;
const SILENCE = Buffer.alloc(16_000 * 2 * FRAME_MS / 1_000);
const OPEN = 1;
const CLOSED = 3;

/**
 * A phone call's audio from the SIP gateway, shaped like the browser's
 * WebSocket so GeminiSideband can join it: the caller's audio comes out of
 * "message" at 16 kHz, and the agent's 24 kHz audio goes in through send().
 * The gateway speaks 8 kHz, in frames paced to the clock.
 */
export class PhoneLine extends EventEmitter {
  readyState = OPEN;
  private received: Buffer = Buffer.alloc(0);
  private queued: Buffer = Buffer.alloc(0);
  private sentUntil = 0;
  private id: string | undefined;
  private heardAt = 0;
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(private readonly socket: Socket) {
    super();
    socket.setNoDelay(true);
    socket.on("data", (data: Buffer) => this.read(data));
    socket.on("error", () => this.ended());
    socket.on("close", () => this.ended());
    this.timer = setInterval(() => {
      this.pace();
      if (this.id && this.readyState === OPEN && performance.now() - this.heardAt > QUIET_LINE_MS) this.emit("message", SILENCE, true);
    }, FRAME_MS);
    this.timer.unref();
  }

  get bufferedAmount(): number {
    return this.socket.writableLength;
  }

  /** The agent's audio as binary, or one of the browser's text events. Only "audio.clear" means something to a phone. */
  send(data: Buffer | string, options?: { binary?: boolean }): void {
    if (this.readyState !== OPEN) return;
    if (typeof data === "string" || !options?.binary) {
      if (String(data).includes('"audio.clear"')) this.queued = Buffer.alloc(0);
      return;
    }
    if (this.queued.length < MAX_QUEUED_BYTES) this.queued = Buffer.concat([this.queued, downsample24To8(data)]);
    this.pace();
  }

  /** Hangs the call up once the audio already queued has gone out. */
  close(_code?: number): void {
    if (this.readyState !== OPEN) return;
    this.readyState = CLOSED;
    clearInterval(this.timer);
    while (this.queued.length) this.writeFrame();
    this.socket.end(frame(HANGUP, Buffer.alloc(0)));
  }

  private read(data: Buffer): void {
    this.received = this.received.length ? Buffer.concat([this.received, data]) : data;
    while (this.received.length >= HEADER_BYTES) {
      const length = this.received.readUInt16BE(1);
      if (this.received.length < HEADER_BYTES + length) return;
      const kind = this.received[0];
      const payload = this.received.subarray(HEADER_BYTES, HEADER_BYTES + length);
      this.received = this.received.subarray(HEADER_BYTES + length);
      if (kind === ID && length === 16 && !this.id) {
        const hex = payload.toString("hex");
        this.id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
        this.emit("id", this.id);
      } else if (kind === AUDIO && this.id) {
        if (length < 2 || length % 2) continue;
        this.heardAt = performance.now();
        this.emit("message", upsample8To16(payload), true);
      } else if (kind === HANGUP) {
        this.socket.destroy();
        return;
      }
    }
  }

  private pace(): void {
    if (this.readyState !== OPEN) return;
    const now = performance.now();
    if (this.sentUntil < now) this.sentUntil = now;
    while (this.queued.length && this.sentUntil < now + LEAD_MS) this.writeFrame();
  }

  private writeFrame(): void {
    let audio = this.queued.subarray(0, FRAME_BYTES);
    this.queued = this.queued.subarray(audio.length);
    // The last part of a sentence, filled out with silence.
    if (audio.length < FRAME_BYTES) audio = Buffer.concat([audio, Buffer.alloc(FRAME_BYTES - audio.length)]);
    this.sentUntil += FRAME_MS;
    this.socket.write(frame(AUDIO, audio));
  }

  private ended(): void {
    clearInterval(this.timer);
    if (this.readyState !== OPEN) return;
    this.readyState = CLOSED;
    this.emit("close");
  }
}

function frame(kind: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(HEADER_BYTES);
  header[0] = kind;
  header.writeUInt16BE(payload.length, 1);
  return Buffer.concat([header, payload]);
}
