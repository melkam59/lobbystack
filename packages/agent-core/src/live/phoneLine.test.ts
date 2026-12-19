import { PassThrough } from "node:stream";
import type { Socket } from "node:net";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PhoneLine } from "./phoneLine";

function frame(kind: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(3);
  header[0] = kind;
  header.writeUInt16BE(payload.length, 1);
  return Buffer.concat([header, payload]);
}

/** A socket whose written bytes can be read back, with the parts of net.Socket the line uses. */
function gateway() {
  const written: Buffer[] = [];
  const socket = new PassThrough() as PassThrough & { setNoDelay: () => void; writableLength: number };
  socket.setNoDelay = () => undefined;
  const write = socket.write.bind(socket);
  socket.write = ((chunk: Buffer) => {
    written.push(chunk);
    return true;
  }) as typeof socket.write;
  socket.end = ((chunk?: Buffer) => {
    if (chunk) written.push(chunk);
    return socket;
  }) as typeof socket.end;
  return { socket: socket as unknown as Socket, written, receive: (data: Buffer) => write(data) };
}

describe("PhoneLine", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("names the call, then passes the caller's audio on at 16 kHz", async () => {
    const { socket, receive } = gateway();
    const line = new PhoneLine(socket);
    const ids: string[] = [];
    const audio: Buffer[] = [];
    line.on("id", (id: string) => ids.push(id));
    line.on("message", (data: Buffer) => audio.push(data));
    const id = Buffer.from("0123456789abcdef0123456789abcdef", "hex");
    const sound = Buffer.from(Int16Array.from([0, 200]).buffer);
    // Split across two reads, as a TCP stream may be.
    const bytes = Buffer.concat([frame(0x01, id), frame(0x10, sound)]);
    receive(bytes.subarray(0, 10));
    receive(bytes.subarray(10));
    await vi.advanceTimersByTimeAsync(1);
    expect(ids).toEqual(["01234567-89ab-cdef-0123-456789abcdef"]);
    expect(audio).toHaveLength(1);
    expect(audio[0]!.length).toBe(8);
  });

  it("sends the agent's audio at 8 kHz in 20 millisecond frames, no faster than it plays", async () => {
    const { socket, written } = gateway();
    const line = new PhoneLine(socket);
    // 200 milliseconds at 24 kHz.
    line.send(Buffer.alloc(24_000 * 2 / 5), { binary: true });
    expect(written.length).toBeLessThanOrEqual(4);
    await vi.advanceTimersByTimeAsync(200);
    expect(written).toHaveLength(10);
    expect(written[0]![0]).toBe(0x10);
    expect(written[0]!.length).toBe(323);
  });

  it("drops queued audio when the caller interrupts, and hangs up on close", async () => {
    const { socket, written } = gateway();
    const line = new PhoneLine(socket);
    line.send(Buffer.alloc(24_000 * 2), { binary: true });
    const sent = written.length;
    line.send(JSON.stringify({ type: "audio.clear" }));
    await vi.advanceTimersByTimeAsync(500);
    expect(written).toHaveLength(sent);
    line.close();
    expect(written.at(-1)).toEqual(Buffer.from([0, 0, 0]));
    expect(line.readyState).toBe(3);
  });
});
