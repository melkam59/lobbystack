import { EventEmitter } from "node:events";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type WebSocket from "ws";

import { GeminiSideband } from "./geminiSideband";

/** One end of a WebSocket, with what was sent on it. */
class FakeSocket extends EventEmitter {
  readyState = 1;
  bufferedAmount = 0;
  readonly sent: Array<string | Buffer> = [];
  readonly close = vi.fn();
  send(data: string | Buffer): void {
    this.sent.push(data);
  }
  json(): Array<Record<string, any>> {
    return this.sent.filter((data) => typeof data === "string").map((data) => JSON.parse(data as string));
  }
  audio(): Buffer[] {
    return this.sent.filter((data): data is Buffer => Buffer.isBuffer(data));
  }
  receive(message: unknown): void {
    this.emit("message", Buffer.from(JSON.stringify(message)), false);
  }
}

const speech = (milliseconds: number, level = 2_000) => Buffer.from(new Int16Array(milliseconds * 16).fill(level).buffer);
const voice = (milliseconds: number) => ({ serverContent: { modelTurn: { parts: [{ inlineData: { data: Buffer.alloc(milliseconds * 48).toString("base64") } }] } } });

async function startCall() {
  const connections: FakeSocket[] = [];
  const sideband = new GeminiSideband({
    sessionId: "gemini_1",
    apiKey: "key",
    model: "gemini-live-1",
    config: Promise.resolve({ instructions: "Be kind.", voiceName: "Kore" }),
    connect: () => {
      const socket = new FakeSocket();
      connections.push(socket);
      return socket as unknown as WebSocket;
    },
  });
  const events: Array<Record<string, any>> = [];
  sideband.on("event", (event) => events.push(event));
  await vi.advanceTimersByTimeAsync(0);
  const gemini = connections[0]!;
  gemini.emit("open");
  const browser = new FakeSocket();
  return {
    sideband, connections, gemini, browser, events,
    of: (type: string) => events.filter((event) => event.type === type),
    begin: () => {
      gemini.receive({ setupComplete: {} });
      expect(sideband.join(browser as unknown as WebSocket)).toBe(true);
    },
  };
}

describe("GeminiSideband", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "performance", "Date"] });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("sets the session up, and starts the call once Gemini and the browser are both there", async () => {
    const call = await startCall();
    expect(call.gemini.json()[0]).toMatchObject({ setup: { model: "models/gemini-live-1", systemInstruction: { parts: [{ text: "Be kind." }] }, generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } } } } });
    call.gemini.receive({ setupComplete: {} });
    expect(call.of("session.started")).toHaveLength(0);
    expect(call.sideband.join(call.browser as unknown as WebSocket)).toBe(true);
    expect(call.of("session.started")).toHaveLength(1);
    expect(call.browser.json()).toEqual([{ type: "session.started" }]);
    expect(call.sideband.join(new FakeSocket() as unknown as WebSocket)).toBe(false);
  });

  it("passes the caller's audio to Gemini, and their words to the controller and the captions", async () => {
    const call = await startCall();
    call.begin();
    await vi.advanceTimersByTimeAsync(40);
    const pcm = speech(40);
    call.browser.emit("message", pcm, true);
    expect(call.gemini.json().at(-1)).toEqual({ realtimeInput: { audio: { data: pcm.toString("base64"), mimeType: "audio/pcm;rate=16000" } } });
    expect(Buffer.from(call.of("session.input_audio.append")[0]!.audio, "base64")).toHaveLength(pcm.length * 1.5);
    call.gemini.receive({ serverContent: { inputTranscription: { text: "ሰላም" } } });
    expect(call.of("session.input_transcript.delta")[0]).toMatchObject({ delta: "ሰላም", start_ms: 0, end_ms: 40 });
    expect(call.browser.json().at(-1)).toEqual({ type: "session.input_transcript.delta", delta: "ሰላም" });
  });

  it("drops audio that arrives much faster than anyone can speak", async () => {
    const call = await startCall();
    call.begin();
    for (let second = 0; second < 20; second += 1) call.browser.emit("message", speech(1_000), true);
    expect(call.gemini.json().filter((message) => message.realtimeInput)).toHaveLength(5);
  });

  it("plays the agent's voice in real time, and throws the rest away when the caller speaks over it", async () => {
    const call = await startCall();
    call.begin();
    call.gemini.receive(voice(2_000));
    expect(call.browser.audio()).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(400);
    expect(call.browser.audio().length).toBeLessThanOrEqual(7);
    call.gemini.receive({ serverContent: { interrupted: true } });
    const played = call.browser.audio().length;
    expect(call.browser.json().at(-1)).toEqual({ type: "audio.clear" });
    await vi.advanceTimersByTimeAsync(2_000);
    expect(call.browser.audio()).toHaveLength(played);
  });

  it("turns Gemini's function call into a delegation, and the answer into its result", async () => {
    const call = await startCall();
    call.begin();
    call.gemini.receive({ toolCall: { functionCalls: [{ id: "fn_1", name: "delegate_to_backend", args: { request: "Book Friday at 3" } }] } });
    expect(call.of("session.delegation.created")[0]).toMatchObject({ delegation: { id: "fn_1", request: "Book Friday at 3" } });
    call.sideband.send({ type: "session.context.append", event_id: "answer_fn_1", delegation_id: "fn_1", content: "Booked for Friday at 3." });
    await vi.advanceTimersByTimeAsync(0);
    expect(call.gemini.json().at(-1)).toEqual({ toolResponse: { functionResponses: [{ id: "fn_1", name: "delegate_to_backend", response: { result: "Booked for Friday at 3." }, scheduling: "WHEN_IDLE" }] } });
    expect(call.of("session.context.appended")[0]).toMatchObject({ client_event_id: "answer_fn_1" });
  });

  it("sends a command as call control, after the agent's sentence", async () => {
    const call = await startCall();
    call.begin();
    call.gemini.receive(voice(600));
    call.gemini.receive({ serverContent: { turnComplete: true } });
    call.sideband.send({ type: "session.context.append", event_id: "greeting", content: "Greet the caller." });
    await vi.advanceTimersByTimeAsync(300);
    expect(call.gemini.json().some((message) => message.realtimeInput?.text)).toBe(false);
    await vi.advanceTimersByTimeAsync(600);
    expect(call.gemini.json().filter((message) => message.realtimeInput?.text)).toEqual([{ realtimeInput: { text: "[call control] Greet the caller." } }]);
    expect(call.of("session.context.appended")).toHaveLength(1);
  });

  it("goes on from the session's handle when Gemini drops the connection", async () => {
    const call = await startCall();
    call.begin();
    call.gemini.receive({ sessionResumptionUpdate: { newHandle: "handle_1", resumable: true } });
    call.gemini.emit("close", 1011, Buffer.from(""));
    expect(call.connections).toHaveLength(2);
    call.connections[1]!.emit("open");
    expect(call.connections[1]!.json()[0]).toMatchObject({ setup: { sessionResumption: { handle: "handle_1" } } });
    call.connections[1]!.receive({ setupComplete: {} });
    expect(call.of("session.started")).toHaveLength(1);
    expect(call.of("session.closed")).toHaveLength(0);
  });

  it("gives up when Gemini refuses the setup", async () => {
    const call = await startCall();
    call.gemini.emit("close", 1007, Buffer.from("API key not valid"));
    expect(call.connections).toHaveLength(1);
    expect(call.of("session.closed")).toEqual([expect.objectContaining({ reason: "connection_lost" })]);
  });

  it("closes once, with the time the call took, when the caller hangs up or never connects", async () => {
    const call = await startCall();
    call.begin();
    await vi.advanceTimersByTimeAsync(3_000);
    call.browser.receive({ type: "session.close" });
    call.browser.emit("close");
    expect(call.of("session.closed")).toEqual([expect.objectContaining({ reason: "close_requested", usage: { seconds: 3 } })]);
    expect(call.browser.json().at(-1)).toEqual({ type: "session.closed", reason: "close_requested" });
    expect(call.gemini.close).toHaveBeenCalled();

    const alone = await startCall();
    alone.gemini.receive({ setupComplete: {} });
    await vi.advanceTimersByTimeAsync(21_000);
    expect(alone.of("session.closed")).toEqual([expect.objectContaining({ reason: "connection_lost", usage: { seconds: 0 } })]);
  });
});
