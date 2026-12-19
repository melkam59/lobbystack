import { agentVoices, demoSnapshot } from "@callcenter/shared";
import { describe, expect, it } from "vitest";

import { buildGeminiSessionConfig, DELEGATE_FUNCTION, geminiLiveModel, isGeminiSession, newGeminiSessionId, usesGeminiVoice } from "./geminiSession";
import { GEMINI_VOICES } from "./geminiVoices";

describe("Gemini sessions", () => {
  it("run only when the voice provider is Gemini", () => {
    expect(usesGeminiVoice({ VOICE_PROVIDER: " Gemini " })).toBe(true);
    expect(usesGeminiVoice({})).toBe(false);
    expect(usesGeminiVoice({ VOICE_PROVIDER: "openai" })).toBe(false);
  });

  it("take the model from the environment", () => {
    expect(geminiLiveModel({})).toBe("gemini-live-1");
    expect(geminiLiveModel({ GEMINI_LIVE_MODEL: "models/gemini-live-2" })).toBe("gemini-live-2");
  });

  it("are told apart from OpenAI's by their id", () => {
    expect(isGeminiSession(newGeminiSessionId())).toBe(true);
    expect(isGeminiSession("live_123")).toBe(false);
  });

  it("give Gemini the receptionist's instructions, the delegate function and a voice", () => {
    const config = buildGeminiSessionConfig(demoSnapshot);
    expect(config.instructions).toContain(demoSnapshot.displayName);
    expect(config.instructions).toContain(DELEGATE_FUNCTION);
    expect(Object.values(GEMINI_VOICES)).toContain(config.voiceName);
  });

  it("have a voice for every voice an operator can pick", () => {
    for (const voice of agentVoices) expect(GEMINI_VOICES[voice]).toMatch(/^[A-Z][a-z]+$/);
  });
});
