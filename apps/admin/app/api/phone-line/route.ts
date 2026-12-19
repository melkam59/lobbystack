import { NextResponse } from "next/server";

import { addPhoneLineNumberInTransaction, phoneLineNumbersInTransaction, removePhoneLineNumberInTransaction } from "@callcenter/domain";
import { jsonError } from "@/lib/api-helpers";
import { operatorRoute } from "@/lib/operator-request";
import { askPhoneLines } from "@/lib/phone-lines";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

// The business's own phone lines: numbers from a phone company's SIP trunk, such as Ethio Telecom's.
export const GET = operatorRoute(async ({ businessId, transaction }) => {
  const numbers = await transaction(async (tx) => await phoneLineNumbersInTransaction(tx, businessId));
  const saved = await askPhoneLines({ action: "list", businessId }).catch(() => ({ available: false, lines: [] }));
  const lines = numbers.flatMap((number) => {
    const line = saved.lines?.find((candidate) => candidate.id === number.id);
    return [{ id: number.id, agentId: number.agentId, number: number.e164, host: line?.host ?? "", proxy: line?.proxy ?? "", username: line?.username ?? "", authUsername: line?.authUsername ?? "" }];
  });
  return NextResponse.json({ available: Boolean(saved.available), lines });
});

// Connects a line, or with `phoneNumberId` changes one's details.
export const POST = operatorRoute(async ({ businessId, body, transaction }) => {
  const number = text(body.number).replace(/[\s()-]/g, "");
  const host = text(body.host);
  const username = text(body.username);
  const proxy = text(body.proxy);
  const authUsername = text(body.authUsername);
  const password = typeof body.password === "string" ? body.password : "";
  const agentId = text(body.agentId);
  const phoneNumberId = text(body.phoneNumberId);
  if (!/^\+[0-9]{7,15}$/.test(number)) return jsonError("Write the number with + and the country code.", 400, "invalid_number");
  if (!host || !UUID.test(phoneNumberId || agentId)) return jsonError("The line's details aren't complete.", 400, "invalid_line");
  if (!(await askPhoneLines({ action: "list", businessId })).available) return jsonError("Phone lines aren't available.", 409, "phone_lines_unavailable");
  try {
    // The worker saves inside the transaction, so a line it refuses leaves no number behind.
    const id = await transaction(async (tx) => {
      const existing = phoneNumberId ? (await phoneLineNumbersInTransaction(tx, businessId)).find((line) => line.id === phoneNumberId && line.e164 === number)?.id : await addPhoneLineNumberInTransaction(tx, { businessId, agentId, e164: number });
      if (!existing) throw jsonError("That number isn't available.", 409, "number_unavailable");
      await askPhoneLines({ action: "save", line: { id: existing, businessId, number, host, proxy, username, authUsername, password } });
      return existing;
    }, { minimumRole: "business_admin" });
    return NextResponse.json({ id });
  } catch (error) {
    if ((error as { status?: number }).status === 400 && !(error instanceof Response)) return jsonError("The line's details aren't valid.", 400, "invalid_line");
    throw error;
  }
});

export const DELETE = operatorRoute(async ({ businessId, body, transaction }) => {
  const phoneNumberId = text(body.phoneNumberId);
  if (!UUID.test(phoneNumberId)) return jsonError("phoneNumberId is required.", 400);
  const removed = await transaction(async (tx) => await removePhoneLineNumberInTransaction(tx, { businessId, phoneNumberId }), { minimumRole: "business_admin" });
  if (removed) await askPhoneLines({ action: "remove", id: phoneNumberId, businessId });
  return NextResponse.json({ removed });
});
