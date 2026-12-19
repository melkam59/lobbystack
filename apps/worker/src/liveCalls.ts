import { randomUUID, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Socket } from "node:net";
import type { Duplex } from "node:stream";

import { buildGeminiSessionConfig, callerIsDone, callerIsLeaving, closeLiveSession, createAgentModel, createConversationAgent, geminiLiveModel, GeminiSideband, isGeminiSession, PhoneLine, LIVE_MODEL_ATTEMPT_TIMEOUT_MS, LiveCallController, liveDelegationEnvironment, liveLanguage, SessionEventIds, SILENCE_CHECK_IN_MS, SILENCE_TIMEOUT_MS, supportsStructuredLiveAnswers, WRAP_UP_MAX_MS, type AgentChannel, type CallControl, type KeypadPasscodeCheck, type LiveCallSetup, type LiveCallSummary, withCallLanguage, withSafetyIdentifier } from "@callcenter/agent-core";
import {
  blockLiveCaller,
  checkNumberTrialMinutes,
  extendLiveCallReservation,
  finishLiveCall,
  getBusinessSnapshotForAgent,
  isConcurrentCallLimitError,
  lastLiveCallSequence,
  markLiveCallMediaStarted,
  orphanedLiveCallSeconds,
  prepareLiveCallTransfer,
  recordLiveCallTransferResult,
  resolveBusinessByPhone,
  startLivePhoneCall,
  saveLiveCallTurn,
  type DomainContext,
  type OpenLiveCall,
} from "@callcenter/domain";
import { renewVoicePresenceGateway, updateVoicePresence } from "@callcenter/jobs";
import { MAX_PHONE_CALL_MS, normalizeAppointmentChangePolicy, runtimeLocales, type RuntimeLocale } from "@callcenter/shared";
import OpenAI from "openai";
import { WebSocketServer, type WebSocket } from "ws";

import { recordLiveCallLatency, recordLiveDelegation, recordLiveDelegationGeneration } from "./liveCallTelemetry";

export const LIVE_ATTACH_PATH = "/internal/live/attach";
/** Ends a browser session with session.close, for the admin, which has no sideband. */
export const LIVE_END_PATH = "/internal/live/end";
/** Where the browser's side of a Gemini call connects, through the dashboard's own address. */
export const LIVE_SOCKET_PATH = "/internal/live/socket";
/** Where the SIP gateway asks for a phone call to be answered. Its answer is the id the call's audio connects with. */
export const SIP_INCOMING_PATH = "/internal/sip/incoming";
// The gateway's answer when no agent takes the call.
const SIP_REFUSED = "refused";
// A gateway that connects says which call it carries within this long.
const PHONE_LINE_ID_MS = 5_000;
const MAX_BODY_BYTES = 16 * 1024;
// A browser sends 40 milliseconds of audio at a time, and one kind of short text.
const MAX_SOCKET_MESSAGE_BYTES = 32 * 1024;

/** Where the call came from: a phone number (SIP) or a browser (WebRTC). */
type LiveChannel = Extract<AgentChannel, "voice" | "web_voice">;

type AttachRequest = {
  sessionId: string;
  businessId: string;
  callId: string;
  channel: LiveChannel;
  /** The call's agent, from calls.agent_id. An attach from an admin that predates agents has none, and the default agent answers. */
  agentId?: string;
  /** The call's own conversation, where messages taken on the call are filed. */
  conversationId?: string;
  callerPhone?: string;
  /**
   * The minutes the call reserved so far, absent on an unlimited plan. The
   * call ends by then unless a phone call's top-up grows them, and never runs
   * past MAX_PHONE_CALL_MS.
   */
  maxDurationMs?: number;
  /** Prospect demos only answer questions and take messages. */
  intakeOnly?: boolean;
  /** The language the caller picked before the call, as on the landing site's demo. */
  language?: RuntimeLocale;
  /**
   * A retried webhook delivery's re-attach: the call may be under way, so
   * turns are numbered after the saved ones and a call with a transcript gets
   * no greeting.
   */
  resume?: boolean;
  /** Lets the caller's browser connect its audio to a Gemini call, once. */
  socketToken?: string;
  /** Set when this worker took the call over after its owner died. Never parsed from HTTP. */
  recovery?: OpenLiveCall;
};

/**
 * What recovering an open call did: re-attached to it, finished it, left it
 * to the worker holding its lock or still saving its turns, or skipped it
 * (shutting down, no OpenAI key, or no Redis to lock with).
 */
export type LiveRecoveryOutcome = "attached" | "finished" | "owned" | "skipped";

// A call that saved a turn this recently has a live worker, even if its lock
// lapsed, so recovery leaves it alone.
const RECENT_ACTIVITY_MS = 45_000;
// A recovery's hangup gives up after this long, so a hanging OpenAI can't
// hold up the job or a drain.
const RECOVERY_HANGUP_TIMEOUT_MS = 5_000;
// How often a drain looks for calls that became active after its timeout.
const DRAIN_POLL_MS = 100;
// A drain leaves time after its timeout for the goodbye, finalization and
// closing the database pools before the platform kills the process.
const DRAIN_MARGIN_MS = WRAP_UP_MAX_MS + 5_000;
// A failed transcript or finish write waits this long, then tries once more.
const WRITE_RETRY_DELAY_MS = 1_000;
const PRESENCE_INTERVAL_MS = 10_000;
// A live session sends events as soon as a sideband connects, so a re-attach
// that hears nothing for this long has found the session gone.
const RECOVERY_EVENT_WAIT_MS = 5_000;
// One worker answers each session. The lock outlives a crashed owner by this long.
const ATTACH_LOCK_MS = 30_000;
// The Redis client queues commands while disconnected instead of failing, so
// an attach waits this long for the lock at most, then goes ahead without it.
const ATTACH_LOCK_WAIT_MS = 500;

// OpenAI bills 15 seconds when it creates a WebRTC session and credits it
// against talk time once the session runs, so a browser call never costs less.
const WEBRTC_MINIMUM_SECONDS = 15;

/**
 * The seconds OpenAI bills for a call. OpenAI confirms them in session.closed.
 * Without that, the latest usage update can lag the real end, so the larger of
 * it and our own measurement stands in.
 */
export function providerSeconds(summary: Pick<LiveCallSummary, "billedSeconds" | "durationMs" | "usageConfirmed">, channel: LiveChannel, gemini = false): number {
  if (summary.usageConfirmed && summary.billedSeconds !== undefined) return summary.billedSeconds;
  const measured = Math.max(summary.durationMs / 1000, summary.billedSeconds ?? 0);
  return channel === "web_voice" && !gemini ? Math.max(WEBRTC_MINIMUM_SECONDS, measured) : measured;
}

/** A shared lock, so duplicate attaches on different worker instances answer a session once. */
export type AttachLock = {
  set(key: string, value: string, mode: "PX", milliseconds: number, condition: "NX"): Promise<string | null>;
  /** Runs RENEW_ATTACH_LOCK or RELEASE_ATTACH_LOCK. */
  eval(script: string, numKeys: number, ...args: Array<string | number>): Promise<unknown>;
};

/**
 * Renews the attach lock while ARGV[1] still holds it, and takes back a lock
 * that expired. Returns 0 when another owner holds it. KEYS[1] is the lock,
 * ARGV[2] its lifetime in milliseconds.
 */
export const RENEW_ATTACH_LOCK = `
local holder = redis.call('GET', KEYS[1])
if holder == ARGV[1] then return redis.call('PEXPIRE', KEYS[1], ARGV[2]) end
if holder then return 0 end
redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2], 'NX')
return 1`;

/** Deletes the attach lock only while ARGV[1] holds it, so a worker never frees a lock another worker took over. */
export const RELEASE_ATTACH_LOCK = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

/**
 * How long a shutdown lets calls finish on their own before it wraps them up.
 * Railway sends SIGKILL RAILWAY_DEPLOYMENT_DRAINING_SECONDS after SIGTERM (0 by
 * default), so the drain ends early enough for the goodbyes to fit.
 * LIVE_DRAIN_TIMEOUT_MS overrides it on any platform.
 */
export function liveDrainTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  // A deploy template can leave optional inputs blank, so "" counts as unset.
  const override = Number(env.LIVE_DRAIN_TIMEOUT_MS?.trim() || Number.NaN);
  if (override >= 0) return override;
  const drainingSeconds = Number(env.RAILWAY_DEPLOYMENT_DRAINING_SECONDS?.trim() || 0);
  return drainingSeconds > 0 ? Math.max(0, drainingSeconds * 1_000 - DRAIN_MARGIN_MS) : 0;
}

export function isLivePrototypeEnabled(): boolean {
  return process.env.LIVE_PROTOTYPE_ENABLED === "true";
}

function tokenMatches(presented: string | undefined): boolean {
  return sameSecret(presented, process.env.INTERNAL_SERVICE_TOKEN);
}

function sameSecret(presented: string | null | undefined, expected: string | undefined): boolean {
  if (!expected || !presented) return false;
  const left = Buffer.from(presented);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function readBody(request: IncomingMessage): Promise<string> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new Error("Request body is too large.");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function parseAttachRequest(raw: string): AttachRequest | undefined {
  const body = JSON.parse(raw) as Partial<AttachRequest>;
  if (typeof body.sessionId !== "string" || typeof body.businessId !== "string" || typeof body.callId !== "string") return undefined;
  if (body.channel !== "voice" && body.channel !== "web_voice") return undefined;
  return {
    sessionId: body.sessionId,
    businessId: body.businessId,
    callId: body.callId,
    channel: body.channel,
    ...(typeof body.agentId === "string" ? { agentId: body.agentId } : {}),
    ...(typeof body.conversationId === "string" ? { conversationId: body.conversationId } : {}),
    ...(typeof body.callerPhone === "string" ? { callerPhone: body.callerPhone } : {}),
    ...(typeof body.maxDurationMs === "number" && body.maxDurationMs > 0 ? { maxDurationMs: body.maxDurationMs } : {}),
    ...(body.intakeOnly === true ? { intakeOnly: true } : {}),
    ...(typeof body.language === "string" && (runtimeLocales as readonly string[]).includes(body.language) ? { language: body.language as RuntimeLocale } : {}),
    ...(body.resume === true ? { resume: true } : {}),
    ...(typeof body.socketToken === "string" && body.socketToken ? { socketToken: body.socketToken } : {}),
  };
}

/**
 * A number from the SIP gateway in E.164. Local carriers send national
 * numbers, such as 0911234567, or the country code with no plus.
 */
export function sipPhone(raw: string | null | undefined, countryCode = process.env.SIP_COUNTRY_CODE?.trim() || "251"): string | undefined {
  const value = (raw ?? "").trim();
  const digits = value.replace(/\D/gu, "");
  if (digits.length < 3 || digits.length > 15) return undefined;
  if (value.startsWith("+")) return `+${digits}`;
  if (digits.startsWith("00")) return `+${digits.slice(2)}`;
  if (digits.startsWith("0")) return `+${countryCode}${digits.slice(1)}`;
  if (digits.startsWith(countryCode) && digits.length > countryCode.length + 7) return `+${digits}`;
  return `+${countryCode}${digits}`;
}

function reply(response: ServerResponse, status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): void {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(body));
}

function logError(sessionId: string, what: string) {
  return (error: unknown) => console.error(`[live] ${sessionId} ${what}`, error instanceof Error ? error.message : error);
}

/**
 * Holds every GPT-Live call this worker is running. Next.js records the call
 * and creates or accepts the OpenAI session, then calls this endpoint so the
 * worker holds the sideband for the rest of the call.
 */
export function createLiveCallHandler(input: { domain: DomainContext; attachLock?: AttachLock }) {
  const active = new Map<string, { request: AttachRequest; controller: LiveCallController }>();
  // Gemini calls whose browser hasn't connected its audio yet.
  const awaitingBrowser = new Map<string, { token: string; sideband: GeminiSideband }>();
  // Phone calls the gateway was told to connect, by the id it connects with.
  const awaitingLines = new Map<string, string>();
  const browserSockets = new WebSocketServer({ noServer: true, maxPayload: MAX_SOCKET_MESSAGE_BYTES, perMessageDeflate: false });
  // Sessions whose attach is still loading, so an overlapping duplicate attach
  // doesn't open a second sideband that would answer the same delegations.
  const starting = new Set<string>();
  // Call records still being finalized, so shutdown can wait for them.
  const finishing = new Set<Promise<void>>();
  // Once a shutdown starts, new attaches get 503 so the admin retries them on
  // the next deployment, and the drain waits for calls to end on their own.
  let draining = false;
  let onIdle: (() => void) | undefined;
  const checkIdle = () => { if (!active.size && !starting.size) onIdle?.(); };
  // A pool timeout or a dropped connection under load passes quickly, and both
  // call writes are safe to repeat. A drain has no time left for a second try.
  const retryWrite = async <T>(write: () => Promise<T>): Promise<T> => {
    try {
      return await write();
    } catch (error) {
      if (draining) throw error;
      await new Promise((resolve) => setTimeout(resolve, WRITE_RETRY_DELAY_MS));
      return await write();
    }
  };
  const client = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 }) : undefined;
  // The caller waits in silence while the agent works, so delegation runs on
  // its own reasoning effort (low unless AI_DELEGATION_* says otherwise), and
  // a request with no response in time is cut and retried.
  const model = createAgentModel(liveDelegationEnvironment(), { attemptTimeoutMs: LIVE_MODEL_ATTEMPT_TIMEOUT_MS });
  // Answers come back with the next step in its own field where the endpoint
  // enforces the schema, so a repeated message offer can be dropped.
  const structuredLiveAnswers = supportsStructuredLiveAnswers();
  // The dashboard's live-call count trusts a call only while its owner renews
  // this id, so a crashed worker's calls stop counting.
  // Each attach replays the session's last 3 seconds of sideband events, so
  // a controller started for a session again, such as a retried delivery's
  // re-attach after the first controller closed, skips the ones handled.
  const sessionEventIds = new SessionEventIds();
  const presenceOwner = `worker:${randomUUID()}`;
  let presenceTimer: ReturnType<typeof setInterval> | undefined;

  function setPresence(request: AttachRequest, isActive: boolean): void {
    void updateVoicePresence({ businessId: request.businessId, callId: request.callId, active: isActive, gatewayId: presenceOwner }).catch(logError(request.sessionId, "presence update failed"));
  }

  // The dashboard shows "unavailable" rather than 0 unless some owner has a
  // fresh heartbeat, so renew it even with no calls running.
  function renewPresence(): void {
    void renewVoicePresenceGateway(presenceOwner).catch(logError("-", "presence renewal failed"));
    for (const { request, controller } of active.values()) {
      setPresence(request, true);
      // A lock that expired, for example while Redis was down, is taken back
      // before the recovery job reads it as a dead owner. If a recovery got
      // there first, two sidebands would answer every request, so this worker
      // lets the call go and the new owner finishes it.
      void input.attachLock?.eval(RENEW_ATTACH_LOCK, 1, attachLockKey(request.sessionId), presenceOwner, ATTACH_LOCK_MS).then((held) => {
        if (held) return;
        console.warn(JSON.stringify({ event: "live.detached", sessionId: request.sessionId, callId: request.callId, channel: request.channel, note: "Another worker took the call over, so this one closed its sideband without hanging up." }));
        controller.detach();
      }).catch(logError(request.sessionId, "attach lock renewal failed"));
    }
  }

  /**
   * Takes the session's attach lock: true when this worker took it, false
   * when another owner holds it, undefined when Redis didn't answer in time.
   */
  async function takeAttachLock(sessionId: string): Promise<boolean | undefined> {
    if (!input.attachLock) return undefined;
    let waitTimer: ReturnType<typeof setTimeout> | undefined;
    return await Promise.race([
      input.attachLock.set(attachLockKey(sessionId), presenceOwner, "PX", ATTACH_LOCK_MS, "NX").then((result) => result === "OK"),
      new Promise<never>((_resolve, reject) => { waitTimer = setTimeout(() => reject(new Error("Redis didn't answer in time.")), ATTACH_LOCK_WAIT_MS); }),
    ]).catch((error: unknown) => {
      logError(sessionId, "attach lock unavailable")(error);
      return undefined;
    }).finally(() => clearTimeout(waitTimer));
  }

  const attachLockKey = (sessionId: string) => `live-attach:${sessionId}`;
  const releaseAttachLock = (sessionId: string) => void input.attachLock?.eval(RELEASE_ATTACH_LOCK, 1, attachLockKey(sessionId), presenceOwner).catch(() => undefined);
  if (isLivePrototypeEnabled() && process.env.REDIS_URL) {
    presenceTimer = setInterval(renewPresence, PRESENCE_INTERVAL_MS);
    presenceTimer.unref();
    renewPresence();
  }

  async function attach(request: AttachRequest): Promise<void> {
    if (!model) throw new Error("A text model is required for live calls.");
    if (isGeminiSession(request.sessionId)) {
      if (!process.env.GEMINI_API_KEY || !request.socketToken) throw new Error("GEMINI_API_KEY and a socket token are required for Gemini calls.");
    } else if (!client) throw new Error("OPENAI_API_KEY is required for live calls.");
    if (active.has(request.sessionId) || starting.has(request.sessionId)) return;
    // Counted from here, so a drain that starts during the lock wait waits for this call.
    starting.add(request.sessionId);
    try {
      // Another worker instance may already hold this session's sideband.
      // Without Redis, fall back to this process's own check.
      if (input.attachLock && (await takeAttachLock(request.sessionId)) === false) return;
      await startCall(request, client, model);
    } catch (error) {
      releaseAttachLock(request.sessionId);
      throw error;
    } finally {
      starting.delete(request.sessionId);
      checkIdle();
    }
  }

  /**
   * Takes over a call whose worker died. Only the worker that takes the attach
   * lock acts, so a call whose owner still renews its lock, or that another
   * worker is recovering, is left alone, and so is one that saved a turn in
   * the last 45 seconds. A phone call past its reservation asks for one more
   * slice; a call still past its reserved length is hung up, and any other
   * is re-attached. A re-attach finishes the call with its best known
   * length when the session answers the connection with silence and a hangup
   * goes through; when it can't connect at all, the next run tries again.
   */
  async function recover(orphan: OpenLiveCall): Promise<LiveRecoveryOutcome> {
    const gemini = isGeminiSession(orphan.sessionId);
    if (draining || (!client && !gemini) || !model || !input.attachLock) return "skipped";
    if (active.has(orphan.sessionId) || starting.has(orphan.sessionId)) return "owned";
    if (Date.now() - orphan.lastActivityAt.getTime() < RECENT_ACTIVITY_MS) return "owned";
    starting.add(orphan.sessionId);
    try {
      // Unlike an attach from the admin, a recovery never goes ahead without the lock.
      const taken = await takeAttachLock(orphan.sessionId);
      if (taken !== true) return taken === false ? "owned" : "skipped";
      // A drain that started during the lock wait would only end the call
      // again, so the next deployment takes it instead.
      if (draining) {
        releaseAttachLock(orphan.sessionId);
        return "skipped";
      }
      // The worker carried a Gemini call's audio, so the call ended with it.
      if (gemini) {
        await finishOrphan(orphan, "session_gone");
        releaseAttachLock(orphan.sessionId);
        return "finished";
      }
      // Nobody tops the reservation up once its owner died, so a call that ran
      // past it asks for one more slice before it's hung up.
      const elapsedMs = Date.now() - orphan.startedAt.getTime();
      if (orphan.slicedReservation && orphan.reservedSeconds * 1_000 <= elapsedMs) orphan = { ...orphan, reservedSeconds: orphan.reservedSeconds + await extendLiveCallReservation(input.domain, { businessId: orphan.businessId, callId: orphan.callId }) };
      const remainingMs = orphan.reservedSeconds * 1_000 - elapsedMs;
      if (remainingMs <= 0) {
        await hangUpOrphan(client!, orphan);
        await finishOrphan(orphan, "past_reservation");
        releaseAttachLock(orphan.sessionId);
        return "finished";
      }
      await startCall({
        sessionId: orphan.sessionId,
        businessId: orphan.businessId,
        callId: orphan.callId,
        channel: orphan.channel,
        ...(orphan.agentId ? { agentId: orphan.agentId } : {}),
        ...(orphan.conversationId ? { conversationId: orphan.conversationId } : {}),
        ...(orphan.callerPhone ? { callerPhone: orphan.callerPhone } : {}),
        maxDurationMs: remainingMs,
        ...(orphan.intakeOnly ? { intakeOnly: true } : {}),
        recovery: orphan,
      }, client, model);
      return "attached";
    } catch (error) {
      releaseAttachLock(orphan.sessionId);
      throw error;
    } finally {
      starting.delete(orphan.sessionId);
      checkIdle();
    }
  }

  /**
   * Ends an orphan's session within RECOVERY_HANGUP_TIMEOUT_MS: a SIP hangup
   * for a phone call, session.close for a browser call, which has no hangup
   * and never fails. Harmless when the session already ended. Resolves false
   * when the hangup failed.
   */
  async function hangUpOrphan(client: OpenAI, orphan: OpenLiveCall): Promise<boolean> {
    if (orphan.channel === "web_voice") {
      await closeLiveSession(client, orphan.sessionId, RECOVERY_HANGUP_TIMEOUT_MS);
      return true;
    }
    return await client.live.sessions.hangup(orphan.sessionId, { timeout: RECOVERY_HANGUP_TIMEOUT_MS }).then(() => true, (error: unknown) => {
      logError(orphan.sessionId, "recovery hangup failed")(error);
      return false;
    });
  }

  // Finishes a call nobody can measure any more, with its best known length.
  async function finishOrphan(orphan: OpenLiveCall, reason: "session_gone" | "past_reservation"): Promise<void> {
    const measuredSeconds = orphanedLiveCallSeconds(orphan);
    const completed = await finishLiveCall(input.domain, {
      businessId: orphan.businessId,
      callId: orphan.callId,
      seconds: providerSeconds({ durationMs: measuredSeconds * 1_000, usageConfirmed: false }, orphan.channel, isGeminiSession(orphan.sessionId)),
      measuredSeconds,
      end: "connection_lost",
      endedAt: new Date(orphan.startedAt.getTime() + measuredSeconds * 1_000),
      channel: orphan.channel,
      // OpenAI may still have the session stored, ended or not. Gemini stores none.
      ...(isGeminiSession(orphan.sessionId) ? {} : { recording: { sessionId: orphan.sessionId } }),
    });
    console.info(JSON.stringify({ event: "live.orphan_finished", sessionId: orphan.sessionId, callId: orphan.callId, channel: orphan.channel, reason, measuredSeconds, completed }));
  }

  async function startCall(request: AttachRequest, client: OpenAI | undefined, model: NonNullable<ReturnType<typeof createAgentModel>>): Promise<void> {
    // OpenAI replays only the last 3 seconds to a new sideband, so it connects
    // first and the business loads alongside.
    // Every attach is for a call that started, so an agent archived since then
    // still finishes it. GPT-Live already speaks with that agent's voice and
    // instructions, and they can't change during a session.
    const snapshotLoad = getBusinessSnapshotForAgent(input.domain, { businessId: request.businessId, agentId: request.agentId, underWay: true });
    const phone = request.channel === "voice";
    const gemini = isGeminiSession(request.sessionId);
    const call = { businessId: request.businessId, callId: request.callId };
    const telemetryCall = { ...call, channel: request.channel, ...(request.conversationId ? { conversationId: request.conversationId } : {}) };
    const recovery = request.recovery;
    // A phone call with a reservation grows it a slice at a time while it
    // runs. The domain stops it at the plan's minutes and at MAX_PHONE_CALL_MS.
    const topUp = phone && (recovery ? recovery.slicedReservation : request.maxDurationMs !== undefined)
      ? async () => (await extendLiveCallReservation(input.domain, call)) * 1_000
      : undefined;
    // A recovered call, or a retried delivery's re-attach, numbers its turns
    // after the ones already saved. Only a resume reads them here, so a first
    // attach makes no extra query. A failed read numbers from 1, as before.
    const savedTurns: Promise<number> = recovery ? Promise.resolve(recovery.lastSequence)
      : request.resume ? lastLiveCallSequence(input.domain, call).catch((error: unknown) => { logError(request.sessionId, "saved transcript not read")(error); return 0; })
      : Promise.resolve(0);
    let controller: LiveCallController | undefined;
    let sessionAlive = false;

    const callControl: CallControl = {
      // The tool returns at once, so its answer reaches GPT-Live; the call
      // ends after the agent has said goodbye. A caller who is done can
      // still say more first, and the call goes on. Spam and abuse end anyway.
      hangup: async (reason) => {
        if (reason === "abuse" && phone) await blockLiveCaller(input.domain, call);
        controller?.end(reason);
      },
      // The tool returns at once with an answer GPT-Live announces; the REFER
      // goes out once the announcement has played, and onTransfer records how it went.
      ...(phone ? {
        transfer: async (destination: string) => {
          // A Gemini phone call has no carrier to move it yet.
          if (gemini) return false;
          // Checked before reserving, so a skipped transfer neither uses an attempt
          // nor overwrites the state of the transfer already under way.
          if (!controller?.canTransfer() || !(await prepareLiveCallTransfer(input.domain, { ...call, destination }))) return false;
          // False when the call started ending meanwhile, so GPT-Live doesn't announce a transfer.
          return controller.transferAfterAnnouncement(`tel:${destination}`);
        },
        // Keypad presses reach only this sideband, so the controller takes the PIN.
        collectPasscode: async (check: KeypadPasscodeCheck) => controller?.collectPasscode(check) ?? false,
      } : {}),
    };
    // In order, so a quick answer never lands before the referral it follows.
    let transferWrites = Promise.resolve();

    const setup: Promise<LiveCallSetup> = Promise.all([snapshotLoad, savedTurns]).then(([loaded, saved]) => {
      if (!loaded) throw new Error("The business has no published snapshot.");
      // A caller who picked a language before the call hears the greeting in it.
      const snapshot = withCallLanguage(loaded, request.language);
      const agent = createConversationAgent({
        model,
        context: {
          domain: input.domain,
          snapshot,
          channel: request.channel,
          callId: request.callId,
          ...(request.conversationId ? { conversationId: request.conversationId } : {}),
          callControl,
          ...(request.callerPhone ? { callerPhone: request.callerPhone } : {}),
          ...(request.intakeOnly ? { intakeOnly: true } : {}),
        },
        directToolAnswers: true,
        structuredLiveAnswers,
      });
      // The agent adds the business's safety identifier itself; the end-of-call checks need it too.
      const checkModel = withSafetyIdentifier(model, request.businessId);
      const callerDone = async (conversation: string, abortSignal: AbortSignal) => {
        const startedAt = performance.now();
        const done = await callerIsDone(checkModel, conversation, abortSignal);
        console.info(JSON.stringify({ event: "live.caller_done_check", sessionId: request.sessionId, done, ms: Math.round(performance.now() - startedAt) }));
        return done;
      };
      const callerLeaving = async (conversation: string, abortSignal: AbortSignal) => {
        const startedAt = performance.now();
        const leaving = await callerIsLeaving(checkModel, conversation, abortSignal);
        console.info(JSON.stringify({ event: "live.missed_goodbye_check", sessionId: request.sessionId, leaving, ms: Math.round(performance.now() - startedAt) }));
        return leaving;
      };
      // A recovered call, or one with a saved transcript, is already under
      // way, so the greeting fallback must not fire.
      return { agent, callerDone, callerLeaving, language: liveLanguage(snapshot), ...(phone && normalizeAppointmentChangePolicy(snapshot.appointmentChangePolicy).verificationMode === "passcode_required" ? { maskKeypad: true } : {}), ...(recovery || saved > 0 ? {} : { greeting: snapshot.greeting }) };
    });

    const finish = async (summary: LiveCallSummary) => {
      if (recovery && !sessionAlive) {
        // The session answered the connection with silence, so it's gone once
        // a hangup goes through. A connection that never opened, or a failed
        // hangup, leaves the call to the next recovery run. The reserved
        // length bounds those retries: past it, recover() hangs up and finishes.
        if (summary.closeReason === "no_session_events" && (await hangUpOrphan(client!, recovery))) return await finishOrphan(recovery, "session_gone");
        console.warn(JSON.stringify({ event: "live.recovery_deferred", sessionId: request.sessionId, callId: request.callId, closeReason: summary.closeReason, note: "The next recovery run tries again." }));
        return;
      }
      // A recovered call ran from its original start. OpenAI's usage in
      // session.closed covers the whole session, so it still decides when present.
      const durationMs = recovery ? Date.now() - recovery.startedAt.getTime() : summary.durationMs;
      const seconds = providerSeconds({ ...summary, durationMs }, request.channel, gemini);
      // Only the write that finishes the call queues the recording copy, so a
      // late retry that re-attaches to an ended call doesn't copy it twice.
      const completed = await finishLiveCall(input.domain, {
        ...call,
        seconds,
        measuredSeconds: durationMs / 1000,
        end: summary.end,
        channel: request.channel,
        ...(gemini ? {} : { recording: { sessionId: request.sessionId } }),
        ...(phone && summary.sessionModel ? { confirmedModel: summary.sessionModel } : {}),
      });
      // A recovered call missed its start, so its latency would mislead.
      if (completed && !recovery) recordLiveCallLatency(input.domain, telemetryCall, summary);
      // A trial that used its minutes forwards the next caller to the owner instead of a busy signal.
      if (completed) void checkNumberTrialMinutes(input.domain, { businessId: call.businessId }).catch(logError(request.sessionId, "trial minutes check failed"));
    };

    let connect: (() => ReturnType<GeminiSideband["asSideband"]>) | undefined;
    if (gemini) {
      const sideband = new GeminiSideband({
        sessionId: request.sessionId,
        apiKey: process.env.GEMINI_API_KEY!,
        model: geminiLiveModel(),
        config: snapshotLoad.then((loaded) => {
          if (!loaded) throw new Error("The business has no published snapshot.");
          return buildGeminiSessionConfig(withCallLanguage(loaded, request.language), request.channel);
        }),
      });
      awaitingBrowser.set(request.sessionId, { token: request.socketToken!, sideband });
      connect = () => sideband.asSideband();
    }

    controller = new LiveCallController({
      ...(client ? { client } : {}),
      ...(connect ? { connect } : {}),
      sessionId: request.sessionId,
      // A Gemini phone call ends as a browser call does: closing its session hangs up the line.
      phone: phone && !gemini,
      setup,
      handledEventIds: sessionEventIds.for(request.sessionId),
      silenceCheckInMs: SILENCE_CHECK_IN_MS,
      silenceTimeoutMs: SILENCE_TIMEOUT_MS,
      maxDurationMs: Math.min(request.maxDurationMs ?? MAX_PHONE_CALL_MS, MAX_PHONE_CALL_MS),
      ...(topUp ? { topUp } : {}),
      onStarted: () => void markLiveCallMediaStarted(input.domain, call).catch(logError(request.sessionId, "media start not recorded")),
      onGreeting: (greeting) => console.info(JSON.stringify({ event: "live.greeting", sessionId: request.sessionId, ...greeting })),
      onTurn: (turn) => void savedTurns.then((saved) => retryWrite(() => saveLiveCallTurn(input.domain, { ...call, ...turn, sequence: turn.sequence + saved }))).catch(logError(request.sessionId, "transcript save failed")),
      onTimeout: (reason) => void controller!.wrapUp(reason),
      onTransfer: (state) => {
        if (state === "referring") return;
        transferWrites = transferWrites.then(() => recordLiveCallTransferResult(input.domain, { ...call, state })).catch(logError(request.sessionId, "transfer state not recorded"));
      },
      onDelegation: (timing) => {
        console.info(JSON.stringify({ event: "live.delegation", sessionId: request.sessionId, agentMs: timing.agentMs, totalMs: timing.totalMs, queueMs: timing.queueMs, tools: timing.tools, modelSteps: timing.modelSteps, directAnswer: timing.directAnswer, stepMs: timing.stepMs, toolMs: timing.toolMs, failed: timing.failed, superseded: timing.superseded, unansweredQuestion: timing.unansweredQuestion }));
        recordLiveDelegation(input.domain, telemetryCall, timing);
        recordLiveDelegationGeneration(input.domain, telemetryCall, timing);
      },
      onClose: (summary) => {
        active.delete(request.sessionId);
        awaitingBrowser.delete(request.sessionId);
        if (request.socketToken) awaitingLines.delete(request.socketToken);
        // A detached call belongs to the worker that took it over, with its
        // presence, attach lock and call record.
        if (summary.closeReason === "detached") {
          checkIdle();
          return;
        }
        setPresence(request, false);
        console.info(JSON.stringify({ event: "live.closed", sessionId: summary.sessionId, channel: request.channel, durationMs: summary.durationMs, billedSeconds: summary.billedSeconds, usageConfirmed: summary.usageConfirmed, closeReason: summary.closeReason, end: summary.end, delegations: summary.delegations.length, outputAudio: summary.outputAudio, inputAudio: summary.inputAudio, lateAttach: summary.lateAttach, firstEventMs: summary.firstEventMs }));
        const pending = retryWrite(() => finish(summary)).catch(logError(request.sessionId, "finish failed"));
        finishing.add(pending);
        // The lock outlives the finish, so a recovery job can't take an
        // ending call and finalize it with estimated seconds.
        void pending.finally(() => {
          finishing.delete(pending);
          releaseAttachLock(request.sessionId);
        });
        // After `finishing` has the record, so a drain waits for it.
        checkIdle();
      },
      ...(recovery ? {
        firstEventTimeoutMs: RECOVERY_EVENT_WAIT_MS,
        onFirstEvent: () => {
          sessionAlive = true;
          console.info(JSON.stringify({ event: "live.recovered", sessionId: request.sessionId, callId: request.callId, channel: request.channel, gapMs: Date.now() - recovery.lastActivityAt.getTime(), remainingMs: request.maxDurationMs, note: "Delegations during the gap went unanswered." }));
        },
      } : {}),
    });
    active.set(request.sessionId, { request, controller });
    setPresence(request, true);
    controller.start();
    // Without the business the call can't go on; the controller ends the
    // session, and the admin records the failed attach.
    await setup;
  }

  /** Ends a browser session: over its sideband when this worker holds it, otherwise over a new one. */
  async function endSession(sessionId: string): Promise<void> {
    const call = active.get(sessionId);
    if (call) {
      call.controller.endSession();
      return;
    }
    // A Gemini session lives in its worker, so there is nothing left to close.
    if (client && !isGeminiSession(sessionId)) await closeLiveSession(client, sessionId);
  }

  /**
   * Answers a phone call the SIP gateway holds: finds the business by the
   * dialled number, records the call and starts its Gemini session. Returns
   * the id the gateway connects the audio with, or undefined to refuse it.
   */
  async function answerPhoneCall(call: { to: string[]; from?: string | undefined; sipCallId?: string | undefined }): Promise<string | undefined> {
    if (draining || !process.env.GEMINI_API_KEY) return undefined;
    let dialled: string | undefined;
    let businessId: string | null = null;
    for (const candidate of call.to) {
      businessId = await resolveBusinessByPhone(input.domain, candidate);
      if (businessId) {
        dialled = candidate;
        break;
      }
    }
    if (!businessId || !dialled) {
      console.info("[live] phone call for a number no business has", JSON.stringify({ dialled: call.to }));
      return undefined;
    }
    const sessionId = `gemini_${randomUUID()}`;
    const lineId = randomUUID();
    let started: Awaited<ReturnType<typeof startLivePhoneCall>>;
    try {
      started = await startLivePhoneCall(input.domain, { businessId, sessionId, from: call.from, to: dialled, sipCallId: call.sipCallId, liveModel: geminiLiveModel() });
    } catch (error) {
      const outOfMinutes = error !== null && typeof error === "object" && "code" in error && error.code === "voice_limit_reached";
      if (!outOfMinutes && !isConcurrentCallLimitError(error)) throw error;
      return undefined;
    }
    const record = { businessId, callId: started.callId };
    if (started.blocked) {
      await finishLiveCall(input.domain, { ...record, seconds: 0, end: "blocked_contact" });
      return undefined;
    }
    try {
      await attach({ sessionId, ...record, conversationId: started.conversationId, channel: "voice", socketToken: lineId, ...(started.agentId ? { agentId: started.agentId } : {}), ...(call.from ? { callerPhone: call.from } : {}), ...(started.maxDurationMs !== undefined ? { maxDurationMs: started.maxDurationMs } : {}) });
    } catch (error) {
      await finishLiveCall(input.domain, { ...record, seconds: 0, end: "setup_failed" }).catch(logError(sessionId, "finish failed"));
      throw error;
    }
    awaitingLines.set(lineId, sessionId);
    return lineId;
  }

  /** The gateway's audio connection for a phone call. Its first frame names the call. */
  function handlePhoneLine(socket: Socket): void {
    const line = new PhoneLine(socket);
    const giveUp = setTimeout(() => socket.destroy(), PHONE_LINE_ID_MS);
    line.once("close", () => clearTimeout(giveUp));
    line.once("id", (lineId: string) => {
      clearTimeout(giveUp);
      const sessionId = awaitingLines.get(lineId);
      const waiting = sessionId ? awaitingBrowser.get(sessionId) : undefined;
      awaitingLines.delete(lineId);
      if (!sessionId || !waiting) {
        socket.destroy();
        return;
      }
      awaitingBrowser.delete(sessionId);
      // The line has the parts of a browser's socket that the session uses.
      if (!waiting.sideband.join(line as unknown as WebSocket)) line.close();
    });
  }

  async function handleSipIncoming(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const text = (status: number, body: string) => {
      response.writeHead(status, { "content-type": "text/plain" });
      response.end(body);
    };
    try {
      const form = new URLSearchParams(await readBody(request));
      if (request.method !== "POST" || !sameSecret(form.get("token"), process.env.SIP_GATEWAY_TOKEN)) return text(401, SIP_REFUSED);
      // A trunk with one number may send its own name for it, so that number is tried too.
      const to = [...new Set([sipPhone(form.get("to")), sipPhone(form.get("line")), sipPhone(process.env.SIP_NUMBER)].filter((phone): phone is string => phone !== undefined))];
      const lineId = await answerPhoneCall({ to, from: sipPhone(form.get("from")), sipCallId: form.get("call")?.slice(0, 200) || undefined });
      text(200, lineId ?? SIP_REFUSED);
    } catch (error) {
      logError("-", "phone call not answered")(error);
      text(200, SIP_REFUSED);
    }
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path === SIP_INCOMING_PATH && isLivePrototypeEnabled()) {
      await handleSipIncoming(request, response);
      return true;
    }
    if ((path !== LIVE_ATTACH_PATH && path !== LIVE_END_PATH) || !isLivePrototypeEnabled()) return false;
    if (request.method !== "POST") {
      reply(response, 405, { error: "Method not allowed." });
      return true;
    }
    if (!tokenMatches(request.headers["x-internal-service-token"] as string | undefined)) {
      reply(response, 401, { error: "Unauthorized." });
      return true;
    }
    if (path === LIVE_END_PATH) {
      try {
        const sessionId = (JSON.parse(await readBody(request)) as { sessionId?: unknown }).sessionId;
        if (typeof sessionId !== "string" || !sessionId) {
          reply(response, 400, { error: "sessionId is required." });
          return true;
        }
        await endSession(sessionId);
        reply(response, 202, { ok: true });
      } catch (error) {
        logError("-", "end failed")(error);
        reply(response, 500, { error: "End failed." });
      }
      return true;
    }
    try {
      const body = parseAttachRequest(await readBody(request));
      // Checked after the body is read, so an attach that passes is in
      // `starting` before a drain can look. Closing the connection keeps the
      // admin's retry from reusing it to reach this instance again.
      if (draining) {
        reply(response, 503, { error: "This worker is shutting down." }, { connection: "close" });
        return true;
      }
      if (!body) {
        reply(response, 400, { error: "sessionId, businessId, callId and channel are required." });
        return true;
      }
      await attach(body);
      reply(response, 202, { ok: true });
    } catch (error) {
      logError("-", "attach failed")(error);
      reply(response, 500, { error: "Attach failed." });
    }
    return true;
  }

  /**
   * Connects a browser's audio to its Gemini call. The token came with the
   * attach, and only the response that started the call carries it. It works once.
   */
  function handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const url = new URL(request.url ?? "/", "http://localhost");
    const sessionId = url.searchParams.get("session") ?? "";
    const waiting = url.pathname === LIVE_SOCKET_PATH ? awaitingBrowser.get(sessionId) : undefined;
    if (!waiting || !sameSecret(url.searchParams.get("token"), waiting.token)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }
    awaitingBrowser.delete(sessionId);
    browserSockets.handleUpgrade(request, socket, head, (browser) => {
      if (!waiting.sideband.join(browser)) browser.close(1000);
    });
  }

  return {
    handle,
    handleUpgrade,
    handlePhoneLine,
    recover,
    activeCalls: () => active.size,
    /**
     * Stops taking attaches and lets calls end on their own for up to
     * `timeoutMs`, then asks each remaining call to say goodbye and ends it.
     * Resolves once every call record is finalized, so the database pools
     * can close after it.
     */
    drain: async (timeoutMs: number) => {
      draining = true;
      if (active.size || starting.size) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        await new Promise<void>((resolve) => { onIdle = resolve; timer = setTimeout(resolve, timeoutMs); });
        clearTimeout(timer);
      }
      // An attach still taking its lock at the timeout becomes active after
      // it, so wrap up until no call is left. wrapUp is idempotent, and
      // onClose puts each record in `finishing` before the call leaves
      // `active`. New attaches get 503 and recovery skips while draining, so
      // this ends once the last call has said goodbye.
      while (active.size || starting.size) {
        for (const call of active.values()) void call.controller.wrapUp("service_restart");
        await new Promise((resolve) => setTimeout(resolve, DRAIN_POLL_MS));
      }
      // Calls still running need their presence and attach lock renewed until here.
      if (presenceTimer) clearInterval(presenceTimer);
      await Promise.allSettled([...finishing]);
    },
  };
}
