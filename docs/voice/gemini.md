# Browser calls on Gemini

Set `VOICE_PROVIDER=gemini` and `GEMINI_API_KEY` on admin and worker, and browser calls run on Gemini's live API instead of GPT-Live. `LIVE_PROTOTYPE_ENABLED=true` stays required. `GEMINI_LIVE_MODEL` picks another model; the default is `gemini-live-1`. Phone calls still need OpenAI.

## How a call works

1. The browser asks `POST /api/voice/live/session` for a call, as it does for GPT-Live. The admin checks access, limits and minutes, records the call, and attaches the worker. The response has a `socketUrl` with a token that works once.
2. The browser opens that WebSocket. Next.js can't answer one, so `brand/live-socket.cjs`, loaded before the admin server, passes it to the worker's `/internal/live/socket`.
3. The worker connects to Gemini and carries the audio both ways: 16 kHz from the browser, 24 kHz to it, both 16-bit mono PCM. Gemini's key never reaches the browser.

`GeminiSideband` (`packages/agent-core/src/live/geminiSideband.ts`) turns Gemini's messages into the sideband events `LiveCallController` already handles, so greetings, the goodbye, the silence timeout, transcripts and tools work as they do on GPT-Live. GPT-Live's delegation is a function Gemini calls, `delegate_to_backend`.

## What differs from GPT-Live

- Calls have no recording. OpenAI keeps GPT-Live's; Gemini keeps none.
- Each voice an operator picks maps to a Gemini voice in `geminiVoices.ts`. The dashboard's previews are still OpenAI's.
- A call ends if its worker stops, because the worker carries the audio.
- The local dev server doesn't load `brand/live-socket.cjs`, so test Gemini calls on a built server.

## Text and knowledge search

Gemini's OpenAI-compatible endpoint can run the rest. Set `AI_CHAT_BASE_URL` and `AI_EMBEDDING_BASE_URL` to `https://generativelanguage.googleapis.com/v1beta/openai`, with `AI_CHAT_MODEL=gemini-helium` and `AI_EMBEDDING_MODEL=gemini-embedding-001`. `brand/server/set-gemini-key.sh` writes all of these. Knowledge indexed with another embedding model has to be indexed again.
