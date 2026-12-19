import { Resampler } from "./resampler";

// The worker takes 16 kHz and sends 24 kHz, both 16-bit mono PCM.
const MICROPHONE_RATE = 16_000;
const VOICE_RATE = 24_000;
const FRAME_SAMPLES = (MICROPHONE_RATE * 40) / 1_000;
// A connection this far behind drops microphone audio instead of delaying it.
const MAX_WAITING_BYTES = 64 * 1024;
// How much the first audio after a pause waits, so a late piece doesn't leave a gap.
const PLAYBACK_CUSHION_SECONDS = 0.08;

// Served from apps/admin/public.
const MICROPHONE_WORKLET_PATH = "/brand/call-microphone.js";

export type SocketVoiceHandlers = {
  /** The agent's voice. It plays silence until the agent speaks. */
  onVoice: (stream: MediaStream) => void;
  /** Session events, in the same format as GPT-Live's data channel. */
  onEvent: (data: string) => void;
  onState: (state: "connected" | "failed") => void;
};

/**
 * A call whose audio goes through our own server over a WebSocket. Calls on
 * Gemini use it, because Gemini has no WebRTC for browsers.
 */
export class SocketVoiceConnection {
  private readonly context: AudioContext;
  private readonly socket: WebSocket;
  private readonly speaker: MediaStreamAudioDestinationNode;
  private readonly microphone: MediaStreamAudioSourceNode;
  private readonly toServer: Resampler;
  private readonly toSpeaker: Resampler;
  private readonly playing = new Set<AudioBufferSourceNode>();
  private frame = new Int16Array(FRAME_SAMPLES);
  private frameLength = 0;
  private playUntil = 0;
  private closed = false;

  constructor(url: URL, microphone: MediaStream, private readonly handlers: SocketVoiceHandlers) {
    this.context = new AudioContext({ latencyHint: "interactive" });
    this.speaker = this.context.createMediaStreamDestination();
    this.microphone = this.context.createMediaStreamSource(microphone);
    this.toServer = new Resampler(this.context.sampleRate, MICROPHONE_RATE);
    this.toSpeaker = new Resampler(VOICE_RATE, this.context.sampleRate);
    void this.context.resume().catch(() => undefined);

    this.socket = new WebSocket(url);
    this.socket.binaryType = "arraybuffer";
    this.socket.onopen = () => void this.capture();
    this.socket.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (this.closed) return;
      if (data instanceof ArrayBuffer) this.play(new Int16Array(data));
      else if (typeof data === "string") this.receive(data);
    };
    this.socket.onclose = () => {
      if (!this.closed) handlers.onState("failed");
    };
  }

  get readyState(): "open" | "closed" {
    return this.socket.readyState === WebSocket.OPEN ? "open" : "closed";
  }

  send(data: string): void {
    this.socket.send(data);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.stopPlaying();
    this.microphone.disconnect();
    this.socket.close();
    void this.context.close().catch(() => undefined);
  }

  private receive(data: string): void {
    const type = readType(data);
    if (type === "audio.clear") this.stopPlaying();
    else if (type === "session.started") {
      this.handlers.onVoice(this.speaker.stream);
      this.handlers.onState("connected");
    } else this.handlers.onEvent(data);
  }

  private async capture(): Promise<void> {
    const node = await this.createCaptureNode();
    if (this.closed) return;
    this.microphone.connect(node);
    // Browsers only run a node that leads to the output. It writes nothing there.
    node.connect(this.context.destination);
  }

  private async createCaptureNode(): Promise<AudioNode> {
    try {
      await this.context.audioWorklet.addModule(MICROPHONE_WORKLET_PATH);
      const node = new AudioWorkletNode(this.context, "call-microphone", { channelCount: 1, channelCountMode: "explicit" });
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => this.hear(data);
      return node;
    } catch {
      // A page that doesn't have the worklet, or a browser without any, still has this older way.
      const node = this.context.createScriptProcessor(1024, 1, 1);
      node.onaudioprocess = (event) => this.hear(event.inputBuffer.getChannelData(0));
      return node;
    }
  }

  private hear(samples: Float32Array): void {
    if (this.closed) return;
    for (const sample of this.toServer.push(samples)) {
      this.frame[this.frameLength] = Math.max(-1, Math.min(1, sample)) * 32_767;
      this.frameLength += 1;
      if (this.frameLength < FRAME_SAMPLES) continue;
      if (this.socket.readyState === WebSocket.OPEN && this.socket.bufferedAmount < MAX_WAITING_BYTES) this.socket.send(this.frame);
      this.frame = new Int16Array(FRAME_SAMPLES);
      this.frameLength = 0;
    }
  }

  private play(pcm: Int16Array): void {
    const samples = this.toSpeaker.push(Float32Array.from(pcm, (sample) => sample / 32_768));
    if (!samples.length) return;
    const buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate);
    buffer.copyToChannel(samples, 0);
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.speaker);
    source.onended = () => this.playing.delete(source);
    if (this.playUntil < this.context.currentTime) this.playUntil = this.context.currentTime + PLAYBACK_CUSHION_SECONDS;
    source.start(this.playUntil);
    this.playing.add(source);
    this.playUntil += buffer.duration;
  }

  private stopPlaying(): void {
    for (const source of this.playing) source.stop();
    this.playing.clear();
    this.playUntil = 0;
  }
}

function readType(data: string): unknown {
  try {
    return (JSON.parse(data) as { type?: unknown } | null)?.type;
  } catch {
    return undefined;
  }
}
