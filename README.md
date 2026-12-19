<p align="center">
  <img src=".github/readme/callcenter-hero.png" width="100%" alt="Digital Construct Call Center dashboard hero image">
</p>

<div align="center">

# Digital Construct Call Center

### The open-source AI receptionist you can self-host, white-label and resell

Digital Construct Call Center answers phone calls and website chats for businesses, books appointments, takes messages and transfers callers to a person. Fork it to run your own receptionist service, with the partner console, booking, phone numbers and billing already built.

[Website](https://callcenter.srv1912542.hstgr.cloud) &middot; [Docs](https://docs.callcenter.srv1912542.hstgr.cloud) &middot; [Quickstart](https://docs.callcenter.srv1912542.hstgr.cloud/self-hosting/quickstart) &middot; [Build on Digital Construct Call Center](https://docs.callcenter.srv1912542.hstgr.cloud/build/architecture) &middot; [Discord](https://discord.gg/WKX4wCTTpJ)

[![License: MIT](https://img.shields.io/badge/license-MIT-111111.svg)](./LICENSE) [![TypeScript](https://img.shields.io/badge/TypeScript-6.x-3178c6.svg)](https://www.typescriptlang.org/) [![PostgreSQL](https://img.shields.io/badge/backend-PostgreSQL-336791.svg)](https://www.postgresql.org/) [![Self-hostable](https://img.shields.io/badge/deploy-self--hostable-7c3aed.svg)](https://docs.callcenter.srv1912542.hstgr.cloud/self-hosting/overview)

[![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/deploy/callcenter)

</div>

<table>
  <tr>
    <td width="50%"><img src=".github/readme/dashboard-light.png" alt="Digital Construct Call Center dashboard Home for a family clinic, with its phone number, booked value, upcoming appointments and follow-ups"></td>
    <td width="50%"><img src=".github/readme/white-label-light.png" alt="The partner console under an agency's own brand, listing six client businesses with their owners and usage this month"></td>
  </tr>
  <tr>
    <td align="center">The dashboard each business sees</td>
    <td align="center">The partner console, under your brand</td>
  </tr>
</table>

## Quickstart

You need Docker and an OpenAI API key.

```bash
curl -fsSL https://raw.githubusercontent.com/melkam59/callcenter/main/scripts/quickstart.sh | bash
```

From a clone, run `./scripts/quickstart.sh` instead. Open `http://localhost:3000`, sign up with the code that arrives in Mailpit at `http://localhost:8025`, and talk to your agent in a browser test call.

Or let your coding agent set it up:

- **Claude Code**: `/plugin marketplace add callcenter/callcenter`, then `/plugin install callcenter@callcenter`
- **Codex**: `codex plugin marketplace add callcenter/callcenter`, then `codex plugin add callcenter@callcenter`

The [quickstart guide](https://docs.callcenter.srv1912542.hstgr.cloud/self-hosting/quickstart) covers phone numbers, Windows and production.

## Why builders use Digital Construct Call Center

- **A finished receptionist.** Calls, booking, messages and transfers work today, so you start from working code.
- **Resell it under your brand.** Each client gets your logo, domain and emails, and pays you through your own Stripe account.
- **Many businesses, one install.** You create, bill and support every client business from the partner console.
- **Self-host it.** Run it with Docker Compose, on Railway or on your own servers, with your own provider accounts.
- **Extend it in TypeScript.** One agent core answers calls and chats, so a tool you add works on every channel.
- **MIT licensed.** You can fork it, change it and sell it.

## Features

### 🏷️ White-label partner console

Partners run their client businesses from one console under their own brand and domain. They set packages and setup fees, bill clients through Stripe Connect, and start new clients from templates or prospect demos.

### ☎️ Phone calls

OpenAI GPT-Live answers inbound calls in 15 languages, on Twilio or Telnyx numbers. It transfers callers to the business or a named employee, and verifies callers before it changes an appointment.

### 📅 Booking

Services, employees, opening hours and closures drive availability. The agent books, reschedules and cancels, syncs with Google Calendar, Cal.com or Calendly, and texts a confirmation and a reminder.

### 📚 Knowledge

The agent answers from text entries, documents and imported website pages. It lists the questions it couldn't answer, so the team can fill the gaps.

### 💬 Website chat and Instagram

The same agent answers a website widget and Instagram direct messages. Incoming texts land in the inbox for the team to answer.

### 🔌 API, CLI and MCP server

A REST API with signed webhooks, the `callcenter` CLI and an MCP server let your product and your AI assistant run each business. Zapier connects it to other apps.

### 📊 Dashboard

Operators review calls, messages, contacts, appointments and analytics in English, French, Spanish or Serbian.

Digital Construct Call Center answers inbound calls only, and it doesn't sync with CRMs.

## Models

Voice runs on OpenAI GPT-Live, which hosts the call audio. Digital Construct Call Center doesn't support other voice models yet. The agent behind every tool call and website chat runs on any OpenAI-compatible endpoint, `gpt-6-luna` by default. See [Models the agent runs on](https://docs.callcenter.srv1912542.hstgr.cloud/build/architecture#models-the-agent-runs-on).

## How Digital Construct Call Center compares

| | Digital Construct Call Center | Closed AI receptionists | Vapi and Retell | Dograh |
| --- | --- | --- | --- | --- |
| Code | MIT, self-hosted or hosted | Hosted, no public code listed | Closed, hosted | BSD 2-Clause, self-hosted or cloud |
| Price | Free to self-host; hosted from $30 a month | $24.95 to $150 a month to start | Vapi: $0.05 a minute plus providers. Retell: $0.07 to $0.31 a minute | Free to self-host |
| Voice models | GPT-Live only | The vendor's | Your choice, GPT-Live included | Your choice |
| Booking and numbers | Built in | Built in | Calendar tools and numbers; you build the rest | Your telephony account; you build the rest |
| Resell under your brand | Partner console | ElevenLabs Reception: no. Frontdesk: from $500 a month | Retell's dashboard can't be rebranded | You build it |

Closed AI receptionists are [ElevenLabs Reception](https://callcenter.srv1912542.hstgr.cloud/blog/elevenlabs-reception-alternative/), [Smith.ai](https://callcenter.srv1912542.hstgr.cloud/blog/smith-ai-alternative/), [Upfirst](https://callcenter.srv1912542.hstgr.cloud/blog/upfirst-alternative/) and [Frontdesk](https://callcenter.srv1912542.hstgr.cloud/blog/my-ai-front-desk-alternative/). Prices come from the vendors' pages, with the dates checked in our comparison posts and in the [Vapi](https://callcenter.srv1912542.hstgr.cloud/blog/vapi-alternative/) and [white-label platform](https://callcenter.srv1912542.hstgr.cloud/blog/white-label-ai-voice-agent-platforms/) posts. We checked [Retell's pricing](https://www.retellai.com/pricing) and [Dograh's README](https://github.com/dograh-hq/dograh) on November 27, 2026.

## MCP server

Connect Claude, ChatGPT, Cursor or any MCP client to a business at `https://app.callcenter.srv1912542.hstgr.cloud/api/mcp`, or `/api/mcp` on your own domain.

```bash
claude mcp add --transport http callcenter https://app.callcenter.srv1912542.hstgr.cloud/api/mcp
```

The [MCP server guide](https://docs.callcenter.srv1912542.hstgr.cloud/ai/mcp) lists the tools, scopes and limits.

## Architecture

Digital Construct Call Center is a TypeScript monorepo on PostgreSQL and Redis:

| Path | What it holds |
| --- | --- |
| `apps/admin` | Next.js dashboard, partner console, HTTP API and MCP server |
| `apps/worker` | Queued jobs and every live call |
| `packages/agent-core` | The agent shared by calls and chats, with its tools |
| `packages/domain` | Business operations such as booking, messages and billing |
| `packages/db` | Schema, migrations and row-level security |
| `packages/providers` | Twilio, Telnyx, calendar, email and embedding adapters |

[Build on Digital Construct Call Center](https://docs.callcenter.srv1912542.hstgr.cloud/build/architecture) explains how a call runs, and [Add a capability to the agent](https://docs.callcenter.srv1912542.hstgr.cloud/build/add-a-capability) walks through a new tool. The [ADRs](docs/adr) record the main decisions.

## Run it yourself, or let Digital Construct Call Center host it

| | For one business | For your clients, under your brand |
| --- | --- | --- |
| **Run it yourself** | Free under MIT. [Support](https://callcenter.srv1912542.hstgr.cloud/pricing/self-hosted/): $25 or $100 a month per business | Free under MIT. [Support](https://callcenter.srv1912542.hstgr.cloud/white-label/#self-hosted-tiers): $199 or $499 a month |
| **Digital Construct Call Center hosts it** | [Digital Construct Call Center Cloud](https://callcenter.srv1912542.hstgr.cloud/pricing/): free with 30 minutes a month, then $30 or $100 a month | [White Label](https://callcenter.srv1912542.hstgr.cloud/white-label/): free, then $49, $199 or $499 a month |

Annual billing takes 20% off each paid plan. Self-hosters get community help on [Discord](https://discord.gg/WKX4wCTTpJ) and GitHub, and pay their own OpenAI and carrier bills.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md), and use the terms in [GLOSSARY.md](./GLOSSARY.md). Run `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build` before you open a pull request.

## License

Digital Construct Call Center is licensed under the [MIT License](./LICENSE).
