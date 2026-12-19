import { EventEmitter } from "node:events";

import type { SidebandWS } from "openai/resources/live/sideband/ws";
import WebSocket, { type RawData } from "ws";

import { CALL_CONTROL, DELEGATE_FUNCTION, type GeminiSessionConfig } from "./geminiSession";
import { GEMINI_INPUT_RATE, GEMINI_OUTPUT_RATE, pcmDurationMs, pcmLevel, upsample16To24 } from "./pcm";

const GEMINI_LIVE_URL = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

const TICK_MS = 40;
// Gemini writes audio faster than it plays. The worker hands it to the browser
// this far ahead, so an interruption leaves little to throw away and the
// transcript holds only words the caller could hear.
const PLAYOUT_LEAD_MS = 250;
const PLAYOUT_CHUNK_BYTES = (GEMINI_OUTPUT_RATE / 10) * 2;
// The controller's level for speech on 16-bit PCM.
const VOICE_LEVEL = 400;
// Quiet this long ends a stretch of the caller's speech.
const VOICE_GAP_MS = 700;
// A command waits for the agent to finish its sentence, this long at most.
const PROMPT_WAIT_MS = 4_000;
const PROMPT_GAP_MS = 1_000;
const BROWSER_JOIN_MS = 20_000;
// The browser sends audio all the time, muted or not, so this much silence on the wire is a lost connection.
const BROWSER_GONE_MS = 20_000;
// Gemini closes a session after 120 seconds with no client message.
const KEEP_ALIVE_MS = 20_000;
// Audio may run this far ahead of the clock before the rest is dropped.
const INPUT_BURST_MS = 5_000;
const MAX_INPUT_BYTES = GEMINI_INPUT_RATE * 2;
const HELD_INPUT_CHUNKS = 75;
const MAX_FAILED_CONNECTS = 3;
// Leave this much of Gemini's notice before it drops a connection.
const REPLACE_MARGIN_MS = 3_000;
const BROWSER_BUFFER_BYTES = 1024 * 1024;

type FunctionCall = { id?: string; name?: string; args?: Record<string, unknown> };
type GeminiMessage = {
  setupComplete?: unknown;
  serverContent?: {
    modelTurn?: { parts?: Array<{ inlineData?: { data?: string } }> };
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    interrupted?: boolean;
    turnComplete?: boolean;
  };
  toolCall?: { functionCalls?: FunctionCall[] };
  sessionResumptionUpdate?: { newHandle?: string; resumable?: boolean };
  goAway?: { timeLeft?: string };
};

type ClientEvent = { type: string; event_id?: string; delegation_id?: string | null; content?: string };
type Playout = { kind: "audio"; pcm: Buffer } | { kind: "text"; text: string };
type Prompt = { content: string; since: number; sent: () => void };

export type GeminiSidebandOptions = {
  sessionId: string;
  apiKey: string;
  model: string;
  config: Promise<GeminiSessionConfig>;
  /** Opens the connection to Gemini. Tests pass their own. */
  connect?: () => WebSocket;
};

/**
 * Runs a browser call on Gemini's live API and speaks the call controller's
 * language. OpenAI carries a call's audio itself and gives the worker a
 * sideband of events. Gemini has one WebSocket for everything, so the worker
 * carries the audio between it and the browser, and this class turns Gemini's
 * messages into the sideband events LiveCallController listens for and the
 * controller's commands into Gemini's.
 */
export class GeminiSideband extends EventEmitter {
  /** The controller waits for "open" here, as on OpenAI's sideband. */
  readonly socket = new EventEmitter();
  private upstream: WebSocket | undefined;
  private browser: WebSocket | undefined;
  private config: GeminiSessionConfig | undefined;
  // Gemini accepted the setup, so messages can go out.
  private ready = false;
  // Counts connections. A function call belongs to the one it came on.
  private epoch = 0;
  private failedConnects = 0;
  private resumeHandle: string | undefined;
  private replaceAt: number | undefined;
  private startedAt: number | undefined;
  private closed = false;
  private readonly createdAt = performance.now();
  private readonly timer: ReturnType<typeof setInterval>;
  private eventIds = 0;

  private readonly playout: Playout[] = [];
  // Where the audio handed to the browser ends, and the words that go with it, on the session clock.
  private playedUntilMs = 0;
  private wordsUntilMs = 0;
  private generating = false;

  private readonly prompts: Prompt[] = [];
  private lastPromptAt = Number.NEGATIVE_INFINITY;
  private readonly calls = new Map<string, { name: string; epoch: number }>();
  // Answers that came while a connection was being replaced.
  private readonly held: Array<() => void> = [];
  private heldInput: Buffer[] = [];

  private inputMs = 0;
  private lastInputAt = performance.now();
  private lastSentAt = performance.now();
  private voiceStartMs = 0;
  private voiceEndMs = 0;
  private callerWordsUntilMs = 0;

  constructor(private readonly options: GeminiSidebandOptions) {
    super();
    this.timer = setInterval(() => this.tick(), TICK_MS);
    this.timer.unref();
    options.config.then((config) => {
      if (this.closed) return;
      this.config = config;
      this.connect();
    }, () => this.shut("setup_failed"));
  }

  /** This session as the controller's socket. It implements the part of SidebandWS the controller uses. */
  asSideband(): SidebandWS {
    return this as unknown as SidebandWS;
  }

  /** Connects the caller's browser, or a phone line that behaves like one. False when one is already connected or the call is over. */
  join(browser: WebSocket): boolean {
    if (this.closed || this.browser) return false;
    this.browser = browser;
    this.lastInputAt = performance.now();
    browser.on("message", (data, isBinary) => {
      this.lastInputAt = performance.now();
      if (isBinary) this.callerAudio(toBuffer(data));
      else if (readType(data) === "session.close") this.shut("close_requested");
    });
    browser.on("close", () => this.shut("remote_hangup"));
    browser.on("error", () => this.shut("connection_lost"));
    this.startWhenReady();
    return true;
  }

  /** A command from the call controller, in the sideband's format. */
  send(event: ClientEvent): void {
    if (this.closed) return;
    if (event.type === "session.close") {
      // The controller is still setting up its wait for session.closed.
      queueMicrotask(() => this.shut("close_requested"));
      return;
    }
    const acknowledge = () => {
      if (event.event_id) this.publish(event.type.replace(/\.append$/u, ".appended"), { client_event_id: event.event_id });
    };
    const content = event.content ?? "";
    const answered = event.delegation_id && event.event_id === `answer_${event.delegation_id}` ? this.calls.get(event.delegation_id) : undefined;
    const silent = event.type === "session.thinking.append";
    if (answered) {
      this.calls.delete(event.delegation_id!);
      this.answer(event.delegation_id!, answered, content, silent);
      queueMicrotask(acknowledge);
    } else if (silent) {
      // Background notes. Gemini has no way to take one without stopping its
      // own speech, and it hears interruptions itself, so they end here.
      queueMicrotask(acknowledge);
    } else {
      this.prompts.push({ content, since: performance.now(), sent: acknowledge });
    }
  }

  /** The controller is done with the call. */
  close(_reason?: { code?: number; reason?: string }): void {
    this.shut("close_requested");
  }

  private now(): number {
    return this.startedAt === undefined ? 0 : performance.now() - this.startedAt;
  }

  // The controller sorts repeats out on "event", before the event's own listeners.
  private publish(type: string, fields: Record<string, unknown>, options: { audio?: boolean } = {}): void {
    const event = { type, ...(options.audio ? {} : { event_id: `${this.options.sessionId}_${++this.eventIds}` }), ...fields };
    this.emit("event", event);
    this.emit(type, event);
  }

  private tellBrowser(event: Record<string, unknown>): void {
    if (this.browser?.readyState === WebSocket.OPEN) this.browser.send(JSON.stringify(event));
  }

  private connect(): void {
    const epoch = ++this.epoch;
    this.ready = false;
    this.generating = false;
    this.replaceAt = undefined;
    const upstream = this.options.connect?.() ?? new WebSocket(GEMINI_LIVE_URL, { headers: { "x-goog-api-key": this.options.apiKey }, handshakeTimeout: 10_000 });
    this.upstream = upstream;
    const current = () => this.epoch === epoch && !this.closed;
    upstream.on("open", () => {
      if (!current()) return;
      upstream.send(JSON.stringify(this.setupMessage()));
      this.socket.emit("open");
    });
    upstream.on("message", (data) => {
      if (!current()) return;
      let message: GeminiMessage;
      try {
        message = JSON.parse(toBuffer(data).toString("utf8")) as GeminiMessage;
      } catch {
        return;
      }
      this.handle(message);
    });
    // "close" follows every error, with the reason.
    upstream.on("error", (error) => console.error(`[live] ${this.options.sessionId} Gemini connection error`, error.message));
    upstream.on("close", (code, reason) => {
      if (!current()) return;
      console.warn(`[live] ${this.options.sessionId} Gemini closed the connection with code ${code}`, reason.toString("utf8").slice(0, 300));
      this.failedConnects += 1;
      // A session that started can only go on from its handle.
      const canRetry = this.failedConnects < MAX_FAILED_CONNECTS && code !== 1007 && (this.startedAt === undefined || this.resumeHandle !== undefined);
      if (canRetry) this.connect();
      else this.shut("connection_lost");
    });
  }

  private setupMessage(): unknown {
    return {
      setup: {
        model: `models/${this.options.model}`,
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: this.config!.voiceName } } },
        },
        systemInstruction: { parts: [{ text: this.config!.instructions }] },
        tools: [{
          functionDeclarations: [{
            name: DELEGATE_FUNCTION,
            description: "Hands the caller's request to the backend, which can look up information, book, change or save things, take messages and end the call. Its result says what to tell the caller.",
            parameters: {
              type: "OBJECT",
              properties: { request: { type: "STRING", description: "The caller's request in full, in the caller's language, with every detail they gave." } },
              required: ["request"],
            },
          }],
        }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        // Without these a session ends after 15 minutes, and a dropped connection ends the call.
        contextWindowCompression: { slidingWindow: {} },
        sessionResumption: this.resumeHandle ? { handle: this.resumeHandle } : {},
      },
    };
  }

  private sendUpstream(message: unknown): void {
    if (!this.ready || this.upstream?.readyState !== WebSocket.OPEN) return;
    this.lastSentAt = performance.now();
    this.upstream.send(JSON.stringify(message));
  }

  private handle(message: GeminiMessage): void {
    if (message.setupComplete) {
      this.ready = true;
      this.failedConnects = 0;
      for (const pcm of this.heldInput.splice(0)) this.sendAudio(pcm);
      for (const run of this.held.splice(0)) run();
      this.startWhenReady();
    }
    const update = message.sessionResumptionUpdate;
    if (update?.resumable && update.newHandle) this.resumeHandle = update.newHandle;
    if (message.goAway) this.replaceAt = performance.now() + Math.max(0, seconds(message.goAway.timeLeft) * 1_000 - REPLACE_MARGIN_MS);

    const content = message.serverContent;
    if (content) {
      if (content.inputTranscription?.text) this.callerWords(content.inputTranscription.text);
      for (const part of content.modelTurn?.parts ?? []) {
        if (!part.inlineData?.data) continue;
        this.generating = true;
        this.playout.push({ kind: "audio", pcm: Buffer.from(part.inlineData.data, "base64") });
      }
      if (content.outputTranscription?.text) this.playout.push({ kind: "text", text: content.outputTranscription.text });
      if (content.interrupted) this.stopPlayout();
      if (content.interrupted || content.turnComplete) this.generating = false;
    }
    for (const call of message.toolCall?.functionCalls ?? []) this.delegate(call);
    this.play();
  }

  private startWhenReady(): void {
    if (this.startedAt !== undefined || !this.ready || !this.browser || this.closed) return;
    this.startedAt = performance.now();
    this.publish("session.started", { session: { id: this.options.sessionId, model: this.options.model } });
    this.tellBrowser({ type: "session.started" });
  }

  private delegate(call: FunctionCall): void {
    if (!call.id) return;
    this.calls.set(call.id, { name: call.name ?? DELEGATE_FUNCTION, epoch: this.epoch });
    const request = typeof call.args?.request === "string" ? call.args.request.trim().slice(0, 2_000) : "";
    this.publish("session.delegation.created", { delegation: { id: call.id, ...(request ? { request } : {}) }, offset_ms: Math.round(this.now()) });
  }

  private answer(id: string, call: { name: string; epoch: number }, content: string, silent: boolean): void {
    if (!this.ready) {
      this.held.push(() => this.answer(id, call, content, silent));
      return;
    }
    if (call.epoch === this.epoch) {
      // Gemini speaks an answer once it finishes what it's saying, and keeps a silent one for later.
      this.sendUpstream({ toolResponse: { functionResponses: [{ id, name: call.name, response: { result: content }, scheduling: silent ? "SILENT" : "WHEN_IDLE" }] } });
    } else if (!silent) {
      // The call was made on a connection that's gone, so its id means nothing on this one.
      this.prompts.push({ content: `The backend's result for the caller's request, to tell them now: ${content}`, since: performance.now(), sent: () => undefined });
    }
  }

  private callerAudio(pcm: Buffer): void {
    if (this.startedAt === undefined || pcm.length < 2 || pcm.length % 2 || pcm.length > MAX_INPUT_BYTES) return;
    const durationMs = pcmDurationMs(pcm.length, GEMINI_INPUT_RATE);
    const now = this.now();
    // A browser plays its microphone in real time. Anything much faster isn't a caller.
    if (this.inputMs + durationMs > now + INPUT_BURST_MS) return;
    this.inputMs += durationMs;
    if (pcmLevel(pcm) >= VOICE_LEVEL) {
      if (!this.voiceEndMs || now - this.voiceEndMs > VOICE_GAP_MS) this.voiceStartMs = Math.max(0, now - durationMs);
      this.voiceEndMs = now;
    }
    if (this.ready) this.sendAudio(pcm);
    else this.heldInput = [...this.heldInput.slice(1 - HELD_INPUT_CHUNKS), pcm];
    this.publish("session.input_audio.append", { audio: upsample16To24(pcm).toString("base64") }, { audio: true });
  }

  private sendAudio(pcm: Buffer): void {
    this.sendUpstream({ realtimeInput: { audio: { data: pcm.toString("base64"), mimeType: `audio/pcm;rate=${GEMINI_INPUT_RATE}` } } });
  }

  // Gemini's transcripts have no position, so the caller's own audio gives it:
  // the words end where their voice last did.
  private callerWords(text: string): void {
    const endMs = Math.max(this.callerWordsUntilMs, this.voiceEndMs || this.now());
    const startMs = Math.min(endMs, Math.max(this.callerWordsUntilMs, this.voiceStartMs));
    this.callerWordsUntilMs = endMs;
    this.publish("session.input_transcript.delta", { delta: text, start_ms: Math.round(startMs), end_ms: Math.round(endMs) });
    this.tellBrowser({ type: "session.input_transcript.delta", delta: text });
  }

  private play(): void {
    if (this.startedAt === undefined) return;
    const now = this.now();
    if (this.playedUntilMs < now && this.playout.length) {
      this.playedUntilMs = now;
      this.wordsUntilMs = now;
    }
    while (this.playout.length) {
      const next = this.playout[0]!;
      if (next.kind === "text") {
        this.playout.shift();
        const endMs = Math.max(this.playedUntilMs, this.wordsUntilMs);
        this.publish("session.output_transcript.delta", { delta: next.text, start_ms: Math.round(this.wordsUntilMs), end_ms: Math.round(endMs) });
        this.tellBrowser({ type: "session.output_transcript.delta", delta: next.text });
        this.wordsUntilMs = endMs;
        continue;
      }
      if (this.playedUntilMs >= now + PLAYOUT_LEAD_MS) return;
      const chunk = next.pcm.subarray(0, PLAYOUT_CHUNK_BYTES);
      if (next.pcm.length > PLAYOUT_CHUNK_BYTES) next.pcm = next.pcm.subarray(PLAYOUT_CHUNK_BYTES);
      else this.playout.shift();
      const startMs = this.playedUntilMs;
      this.playedUntilMs += pcmDurationMs(chunk.length, GEMINI_OUTPUT_RATE);
      if (this.browser?.readyState === WebSocket.OPEN && this.browser.bufferedAmount < BROWSER_BUFFER_BYTES) this.browser.send(chunk, { binary: true });
      this.publish("session.output_audio.delta", { delta: chunk.toString("base64"), start_ms: Math.round(startMs), end_ms: Math.round(this.playedUntilMs) }, { audio: true });
    }
  }

  // The caller spoke over the agent: what hasn't played never will.
  private stopPlayout(): void {
    this.playout.length = 0;
    this.playedUntilMs = Math.min(this.playedUntilMs, this.now());
    this.tellBrowser({ type: "audio.clear" });
  }

  private idle(): boolean {
    return !this.generating && !this.playout.length && this.playedUntilMs <= this.now();
  }

  private tick(): void {
    if (this.closed) return;
    const at = performance.now();
    if (!this.browser) {
      if (at - this.createdAt > BROWSER_JOIN_MS) this.shut("connection_lost");
      return;
    }
    if (at - this.lastInputAt > BROWSER_GONE_MS) {
      this.shut("connection_lost");
      return;
    }
    this.play();
    const prompt = this.prompts[0];
    if (prompt && this.ready && at - this.lastPromptAt > PROMPT_GAP_MS && (this.idle() || at - prompt.since > PROMPT_WAIT_MS)) {
      this.prompts.shift();
      this.lastPromptAt = at;
      this.sendUpstream({ realtimeInput: { text: `${CALL_CONTROL} ${prompt.content}` } });
      prompt.sent();
    }
    if (this.ready && at - this.lastSentAt > KEEP_ALIVE_MS) this.sendAudio(Buffer.alloc((GEMINI_INPUT_RATE / 10) * 2));
    // Swap a connection Gemini is about to drop while nobody is being answered, or at the last moment.
    if (this.replaceAt !== undefined && this.resumeHandle && ((this.idle() && !this.calls.size) || at > this.replaceAt)) {
      const old = this.upstream;
      this.connect();
      old?.close(1000);
    }
  }

  private shut(reason: string): void {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.timer);
    const usage = { seconds: Math.round(this.now()) / 1_000 };
    this.tellBrowser({ type: "session.closed", reason });
    this.browser?.close(1000);
    // Closing a socket that is still connecting raises an error, which its listener logs.
    this.upstream?.close(1000);
    this.publish("session.closed", { reason, usage, session: { id: this.options.sessionId, model: this.options.model } });
  }
}

function toBuffer(data: RawData): Buffer {
  if (Buffer.isBuffer(data)) return data;
  return Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data);
}

function readType(data: RawData): unknown {
  try {
    return (JSON.parse(toBuffer(data).toString("utf8")) as { type?: unknown } | null)?.type;
  } catch {
    return undefined;
  }
}

/** A protobuf duration such as "57s", in seconds. */
function seconds(duration: string | undefined): number {
  const value = Number.parseFloat(duration ?? "");
  return Number.isFinite(value) ? value : 0;
}
