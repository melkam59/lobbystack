import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";

import { describe, expect, it } from "vitest";

import { createPhoneLines, parsePhoneLine, PHONE_LINES_PATH, renderGatewaySettings } from "./phoneLines";

const line = { id: "11111111-2222-3333-4444-555555555555", businessId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", number: "+251111234567", host: "sip.example.et:5060", proxy: "", username: "user1", authUsername: "", password: "pa;ss" };

async function post(lines: ReturnType<typeof createPhoneLines>, body: unknown, token = "internal") {
  const request = Object.assign(new PassThrough(), { url: PHONE_LINES_PATH, method: "POST", headers: { "x-internal-service-token": token } });
  request.end(JSON.stringify(body));
  let status = 0;
  let text = "";
  const response = { writeHead: (code: number) => { status = code; }, end: (data: string) => { text = data; } };
  expect(await lines.handle(request as unknown as IncomingMessage, response as unknown as ServerResponse)).toBe(true);
  return { status, body: JSON.parse(text) as Record<string, unknown> };
}

describe("parsePhoneLine", () => {
  it("accepts a line with or without a login", () => {
    expect(parsePhoneLine(line)).toEqual(line);
    expect(parsePhoneLine({ ...line, username: "", password: "" })).toMatchObject({ username: "" });
  });

  it("refuses values that would change the gateway's settings", () => {
    expect(parsePhoneLine({ ...line, host: "sip.example.et\n[evil]" })).toBeUndefined();
    expect(parsePhoneLine({ ...line, username: "a]b" })).toBeUndefined();
    expect(parsePhoneLine({ ...line, password: "a\nb" })).toBeUndefined();
    expect(parsePhoneLine({ ...line, number: "0911234567" })).toBeUndefined();
    expect(parsePhoneLine({ ...line, password: "" })).toBeUndefined();
    expect(parsePhoneLine({ ...line, proxy: "10.0.0.1;lr" })).toBeUndefined();
  });
});

describe("renderGatewaySettings", () => {
  it("writes the trunk, its login and the route to the agent", () => {
    const files = renderGatewaySettings({ lines: [line], token: "tok", publicAddress: "203.0.113.9", workerUrl: "http://127.0.0.1:3302", audioAddress: "127.0.0.1:3303" });
    const name = "line-11111111222233334444555555555555";
    expect(files["pjsip.conf"]).toContain(`[${name}]\ntype=endpoint\ncontext=from-${name}`);
    expect(files["pjsip.conf"]).toContain("contact=sip:sip.example.et:5060");
    expect(files["pjsip.conf"]).toContain("match=sip.example.et\n");
    expect(files["pjsip.conf"]).toContain("password=pa\\;ss");
    expect(files["pjsip.conf"]).toContain("external_media_address=203.0.113.9");
    expect(files["pjsip.conf"]).not.toContain("[tester]");
    expect(files["extensions.conf"]).toContain(`[from-${name}]\nexten => _X.,1,Gosub(agent,s,1(\${EXTEN},+251111234567))`);
    expect(files["extensions.conf"]).toContain("token=tok&to=${URIENCODE(${ARG1})}&line=${URIENCODE(${ARG2})}");
  });

  it("sends an IMS trunk through its proxy and logs in with its own name", () => {
    const files = renderGatewaySettings({ lines: [{ ...line, host: "ims.example.et", proxy: "10.20.30.40:5060", username: "+251111234567", authUsername: "+251111234567@ims.example.et" }], token: "tok", workerUrl: "http://127.0.0.1:3302", audioAddress: "127.0.0.1:3303" });
    expect(files["pjsip.conf"]).toContain("from_domain=ims.example.et\noutbound_proxy=sip:10.20.30.40:5060\\;lr");
    expect(files["pjsip.conf"]).toContain("qualify_frequency=30\noutbound_proxy=sip:10.20.30.40:5060\\;lr");
    expect(files["pjsip.conf"]).toContain("match=10.20.30.40\n");
    expect(files["pjsip.conf"]).toContain("username=+251111234567@ims.example.et");
    expect(files["pjsip.conf"]).toContain("client_uri=sip:+251111234567@ims.example.et\noutbound_proxy=sip:10.20.30.40:5060\\;lr");
  });

  it("leaves the login out for a trunk that trusts the server's address", () => {
    const files = renderGatewaySettings({ lines: [{ ...line, username: "", password: "" }], token: "tok", testPassword: "secret", workerUrl: "http://127.0.0.1:3302", audioAddress: "127.0.0.1:3303" });
    expect(files["pjsip.conf"]).not.toContain("type=registration");
    expect(files["pjsip.conf"]).toContain("[tester-auth]");
    expect(files["extensions.conf"]).toContain("[from-tester]");
  });
});

describe("createPhoneLines", () => {
  it("saves a line, lists it without its password and removes it", async () => {
    const dir = await mkdtemp(join(tmpdir(), "phone-lines-"));
    const lines = createPhoneLines({ SIP_CONFIG_DIR: dir, SIP_GATEWAY_TOKEN: "tok", INTERNAL_SERVICE_TOKEN: "internal" });
    await lines.start();
    expect(await readFile(join(dir, "pjsip.conf"), "utf8")).toContain("[transport-udp]");

    expect((await post(lines, { action: "save", line }, "wrong")).status).toBe(401);
    expect((await post(lines, { action: "save", line: { ...line, host: "bad host" } })).status).toBe(400);
    expect((await post(lines, { action: "save", line })).status).toBe(200);
    expect(await readFile(join(dir, "pjsip.conf"), "utf8")).toContain("username=user1");

    expect((await post(lines, { action: "list", businessId: line.businessId })).body).toEqual({ available: true, lines: [{ id: line.id, number: line.number, host: line.host, proxy: "", username: "user1", authUsername: "" }] });
    expect((await post(lines, { action: "list", businessId: "other" })).body).toEqual({ available: true, lines: [] });

    expect((await post(lines, { action: "remove", id: line.id, businessId: line.businessId })).status).toBe(200);
    expect(await readFile(join(dir, "pjsip.conf"), "utf8")).not.toContain("username=user1");
  });

  it("answers that lines aren't available without a gateway", async () => {
    const lines = createPhoneLines({ INTERNAL_SERVICE_TOKEN: "internal" });
    expect((await post(lines, { action: "list", businessId: line.businessId })).body).toEqual({ available: false, lines: [] });
  });
});
