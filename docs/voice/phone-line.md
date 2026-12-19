# Phone calls over your own SIP trunk

A phone company that isn't Twilio or Telnyx, such as Ethio Telecom, hands over a SIP trunk: a server address, and a username and password or an allowed IP address. `brand/server/phone-line.sh` connects one to the agent. Calls on it run on Gemini, so `GEMINI_API_KEY` must be set (see [gemini.md](gemini.md)).

## How a call works

1. The trunk sends the call to the `sip` service in `brand/server/docker-compose.yml`, an Asterisk container on the host's network.
2. Asterisk posts the dialled number and the caller's number to the worker's `/internal/sip/incoming` with `SIP_GATEWAY_TOKEN`. The worker finds the business that has the number, records the call as any phone call, starts a Gemini session and answers with an id. It answers `refused` when no business has the number, the caller is blocked, or the business is out of minutes, and the caller hears a busy tone.
3. Asterisk answers and opens an AudioSocket connection to the worker's `SIP_AUDIO_PORT` with that id. `PhoneLine` (`packages/agent-core/src/live/phoneLine.ts`) carries the audio: 8 kHz from the line, resampled for Gemini both ways.

From there the call is a Gemini call: `GeminiSideband` and `LiveCallController` run it as they run a browser call.

## Setting it up

Run `phone-line.sh` on the server. It asks for the number, the trunk's details and whether to turn on a test login for a softphone, gives the number to a business, writes Asterisk's settings into `sip/` and starts the gateway. Run it again to change anything. `phone-line.sh status` shows whether the trunk registered, and `phone-line.sh test` places a silent call from the gateway to the agent.

The number is a `phone_numbers` row with the carrier `sip_trunk`. No carrier adapter exists for it, so the dashboard can't buy, release or re-route it.

Numbers arrive from local carriers in national form. `SIP_COUNTRY_CODE`, 251 unless set, turns them into E.164. A trunk with one number may name it its own way, so the worker also tries `SIP_NUMBER`.

## What it doesn't do yet

- Transfer a call to a staff phone.
- Take keypad presses.
- Send or receive texts.
- Save recordings, as on every Gemini call.
