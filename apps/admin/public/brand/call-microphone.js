// Hands the microphone's audio to the page during a call on Gemini (packages/web-voice/src/socketVoiceConnection.ts).
// The dashboard's security policy only runs scripts from its own files, so this can't be built in the page.
registerProcessor("call-microphone", class extends AudioWorkletProcessor {
  process([input]) {
    if (input[0]) this.port.postMessage(input[0].slice());
    return true;
  }
});
