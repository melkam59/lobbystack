import { timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";

export const PHONE_LINES_PATH = "/internal/sip/lines";

/**
 * A phone company's SIP trunk for one number. `id` is the number's row. `host` is the trunk's domain. Some companies,
 * Ethio Telecom among them, send everything through a separate `proxy` and log in with an `authUsername` that differs
 * from the username, such as the number followed by @ and the domain.
 */
export type PhoneLineSettings = { id: string; businessId: string; number: string; host: string; proxy: string; username: string; authUsername: string; password: string };

type GatewaySettings = { lines: PhoneLineSettings[]; token: string; publicAddress?: string; testPassword?: string; workerUrl: string; audioAddress: string };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ADDRESS = /^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$/;
const MAX_BODY_BYTES = 16_384;

/** Checks a line before it goes into the gateway's settings, where a stray character would change them. */
export function parsePhoneLine(input: unknown): PhoneLineSettings | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const { id, businessId, number, host, proxy = "", username = "", authUsername = "", password = "" } = input as Record<string, unknown>;
  if (typeof id !== "string" || !UUID.test(id) || typeof businessId !== "string" || !UUID.test(businessId)) return undefined;
  if (typeof number !== "string" || !/^\+[0-9]{7,15}$/.test(number)) return undefined;
  if (typeof host !== "string" || host.length > 253 || !ADDRESS.test(host)) return undefined;
  if (typeof proxy !== "string" || proxy.length > 253 || (proxy !== "" && !ADDRESS.test(proxy))) return undefined;
  if (typeof authUsername !== "string" || !/^[A-Za-z0-9+._@-]{0,128}$/.test(authUsername) || (authUsername !== "" && !username)) return undefined;
  if (typeof username !== "string" || !/^[A-Za-z0-9+._@-]{0,64}$/.test(username)) return undefined;
  if (typeof password !== "string" || password.length > 128 || /[\u0000-\u001f\u007f]/.test(password) || password !== password.trim()) return undefined;
  if (Boolean(username) !== Boolean(password)) return undefined;
  return { id, businessId, number, host, proxy, username, authUsername, password };
}

/** The gateway's settings files, by name. */
export function renderGatewaySettings({ lines, token, publicAddress, testPassword, workerUrl, audioAddress }: GatewaySettings): Record<string, string> {
  const pjsip = [`[global]
type=global
user_agent=CallCenter

[transport-udp]
type=transport
protocol=udp
bind=0.0.0.0:5060${publicAddress ? `\nexternal_media_address=${publicAddress}\nexternal_signaling_address=${publicAddress}` : ""}
`];
  const dialplan = ["[general]\nstatic=yes\nwriteprotect=yes\n"];
  for (const line of lines) {
    const name = `line-${line.id.replaceAll("-", "")}`;
    const address = line.host.replace(/:[0-9]+$/, "");
    // Asterisk reads ; as the start of a comment. Calls from the company come from its proxy when it has one.
    const viaProxy = line.proxy ? `\noutbound_proxy=sip:${line.proxy}\\;lr` : "";
    pjsip.push(`[${name}]
type=endpoint
context=from-${name}
disallow=all
allow=alaw,ulaw
aors=${name}-aor
direct_media=no
rtp_symmetric=yes
force_rport=yes
rewrite_contact=yes${line.username ? `\noutbound_auth=${name}-auth\nfrom_user=${line.username}` : ""}
from_domain=${address}${viaProxy}

[${name}-aor]
type=aor
contact=sip:${line.host}
qualify_frequency=30${viaProxy}

[${name}-identify]
type=identify
endpoint=${name}
match=${(line.proxy || line.host).replace(/:[0-9]+$/, "")}
`);
    if (line.username) pjsip.push(`[${name}-auth]
type=auth
auth_type=userpass
username=${line.authUsername || line.username}
password=${line.password.replaceAll(";", "\\;")}

[${name}-registration]
type=registration
outbound_auth=${name}-auth
server_uri=sip:${line.host}
client_uri=sip:${line.username}@${line.host}${viaProxy}
contact_user=${line.number.slice(1)}
retry_interval=60
expiration=300
`);
    dialplan.push(`[from-${name}]
exten => _X.,1,Gosub(agent,s,1(\${EXTEN},${line.number}))
exten => _+X.,1,Gosub(agent,s,1(\${EXTEN},${line.number}))
exten => s,1,Gosub(agent,s,1(${line.number},${line.number}))
`);
  }
  const first = lines[0]?.number;
  if (testPassword && first) {
    pjsip.push(`[tester]
type=endpoint
context=from-tester
disallow=all
allow=alaw,ulaw
auth=tester-auth
aors=tester
direct_media=no
rtp_symmetric=yes
force_rport=yes
rewrite_contact=yes

[tester-auth]
type=auth
auth_type=userpass
username=tester
password=${testPassword}

[tester]
type=aor
max_contacts=1
remove_existing=yes
`);
    dialplan.push(`[from-tester]
exten => _X.,1,Gosub(agent,s,1(${first},${first}))
exten => _+X.,1,Gosub(agent,s,1(${first},${first}))
exten => s,1,Gosub(agent,s,1(${first},${first}))
`);
  }
  // Asks the worker to answer. Its reply is the id the call's audio connects with.
  dialplan.push(`[agent]
exten => s,1,Set(CURLOPT(conntimeout)=3)
 same => n,Set(CURLOPT(httptimeout)=10)
 same => n,Set(LINE=\${CURL(${workerUrl}/internal/sip/incoming,token=${token}&to=\${URIENCODE(\${ARG1})}&line=\${URIENCODE(\${ARG2})}&from=\${URIENCODE(\${CALLERID(num)})}&call=\${URIENCODE(\${UNIQUEID})})})
 same => n,GotoIf(\$[\${LEN(\${LINE})} != 36]?busy)
 same => n,Answer()
 same => n,AudioSocket(\${LINE},${audioAddress})
 same => n,Hangup()
 same => n(busy),Hangup(17)
`);
  return {
    "modules.conf": "[modules]\nautoload=yes\nnoload=chan_iax2.so\nnoload=res_hep.so\nnoload=res_hep_pjsip.so\nnoload=res_hep_rtcp.so\n",
    "logger.conf": "[general]\n[logfiles]\nconsole => notice,warning,error\n",
    "rtp.conf": "[general]\nrtpstart=10000\nrtpend=10100\n",
    "pjsip.conf": pjsip.join("\n"),
    "extensions.conf": dialplan.join("\n"),
  };
}

function sameSecret(presented: string | undefined, expected: string | undefined): boolean {
  if (!expected || !presented) return false;
  const left = Buffer.from(presented);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Keeps the phone lines the dashboard connects and writes the SIP gateway's
 * settings from them. The gateway reads the same folder and reloads when a file
 * changes. Passwords stay in that folder and never go back to the dashboard.
 */
export function createPhoneLines(env: NodeJS.ProcessEnv = process.env) {
  const dir = env.SIP_CONFIG_DIR?.trim();
  const token = env.SIP_GATEWAY_TOKEN?.trim();
  const available = Boolean(dir && token && /^[A-Za-z0-9]+$/.test(token));
  let queue: Promise<unknown> = Promise.resolve();

  async function read(): Promise<PhoneLineSettings[]> {
    try {
      const saved = JSON.parse(await readFile(join(dir!, "lines.json"), "utf8")) as { lines?: unknown[] };
      return (saved.lines ?? []).map(parsePhoneLine).filter((line): line is PhoneLineSettings => line !== undefined);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }

  async function put(name: string, content: string): Promise<void> {
    const path = join(dir!, name);
    await writeFile(`${path}.tmp`, content, { mode: 0o600 });
    await rename(`${path}.tmp`, path);
  }

  async function write(lines: PhoneLineSettings[]): Promise<void> {
    await mkdir(dir!, { recursive: true });
    await put("lines.json", JSON.stringify({ lines }));
    const testPassword = env.SIP_TEST_PASSWORD?.trim();
    const files = renderGatewaySettings({
      lines,
      token: token!,
      ...(env.SIP_PUBLIC_ADDRESS?.trim() ? { publicAddress: env.SIP_PUBLIC_ADDRESS.trim() } : {}),
      ...(testPassword && /^[A-Za-z0-9]+$/.test(testPassword) ? { testPassword } : {}),
      workerUrl: env.SIP_WORKER_URL?.trim() || "http://127.0.0.1:3302",
      audioAddress: env.SIP_AUDIO_ADDRESS?.trim() || "127.0.0.1:3303",
    });
    for (const [name, content] of Object.entries(files)) await put(name, content);
  }

  /** One change at a time, so two saves can't write over each other. */
  function change(edit: (lines: PhoneLineSettings[]) => PhoneLineSettings[]): Promise<void> {
    const next = queue.then(async () => await write(edit(await read())));
    queue = next.catch(() => undefined);
    return next;
  }

  function reply(response: ServerResponse, status: number, body: Record<string, unknown>): void {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
    if (new URL(request.url ?? "/", "http://localhost").pathname !== PHONE_LINES_PATH) return false;
    if (request.method !== "POST") return reply(response, 405, { error: "Method not allowed." }), true;
    if (!sameSecret(request.headers["x-internal-service-token"] as string | undefined, env.INTERNAL_SERVICE_TOKEN)) return reply(response, 401, { error: "Unauthorized." }), true;
    try {
      let size = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of request) {
        size += (chunk as Buffer).length;
        if (size > MAX_BODY_BYTES) return reply(response, 413, { error: "Request body is too large." }), true;
        chunks.push(chunk as Buffer);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as { action?: unknown; businessId?: unknown; id?: unknown; line?: unknown };
      if (!available) return reply(response, 200, { available: false, lines: [] }), true;
      if (body.action === "list") {
        const lines = (await read()).filter((line) => line.businessId === body.businessId).map(({ id, number, host, proxy, username, authUsername }) => ({ id, number, host, proxy, username, authUsername }));
        return reply(response, 200, { available: true, lines }), true;
      }
      if (body.action === "save") {
        const line = parsePhoneLine(body.line);
        if (!line) return reply(response, 400, { error: "The line's details aren't valid." }), true;
        await change((lines) => [...lines.filter((saved) => saved.id !== line.id), line]);
        return reply(response, 200, { ok: true }), true;
      }
      if (body.action === "remove") {
        await change((lines) => lines.filter((saved) => saved.id !== body.id || saved.businessId !== body.businessId));
        return reply(response, 200, { ok: true }), true;
      }
      reply(response, 400, { error: "Unknown action." });
    } catch (error) {
      console.error("[phone-lines] request failed", error instanceof Error ? error.message : error);
      reply(response, 500, { error: "The phone line couldn't be saved." });
    }
    return true;
  }

  return {
    available,
    handle,
    /** Writes the settings at boot, so the gateway starts with the saved lines. */
    start: async () => { if (available) await change((lines) => lines); },
  };
}
