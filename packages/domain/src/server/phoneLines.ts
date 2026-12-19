import { and, asc, eq } from "drizzle-orm";

import { phoneNumbers, type DatabaseTransaction } from "@callcenter/db";

/** The carrier of a number that reaches us over the business's own SIP trunk, such as Ethio Telecom's. */
export const SIP_TRUNK_CARRIER = "sip_trunk";

/** The business's numbers on its own phone lines. */
export async function phoneLineNumbersInTransaction(tx: DatabaseTransaction, businessId: string): Promise<Array<{ id: string; e164: string; agentId: string }>> {
  return await tx.select({ id: phoneNumbers.id, e164: phoneNumbers.e164, agentId: phoneNumbers.agentId }).from(phoneNumbers)
    .where(and(eq(phoneNumbers.businessId, businessId), eq(phoneNumbers.carrier, SIP_TRUNK_CARRIER), eq(phoneNumbers.status, "active"))).orderBy(asc(phoneNumbers.createdAt));
}

/** Gives an agent a number on the business's own phone line. Returns null when another business or agent has the number. */
export async function addPhoneLineNumberInTransaction(tx: DatabaseTransaction, input: { businessId: string; agentId: string; e164: string }): Promise<string | null> {
  const added = await tx.insert(phoneNumbers).values({ businessId: input.businessId, agentId: input.agentId, e164: input.e164, providerPhoneId: `sip:${input.e164}`, carrier: SIP_TRUNK_CARRIER, voiceEnabled: true, smsEnabled: false, status: "active" }).onConflictDoNothing().returning({ id: phoneNumbers.id });
  return added[0]?.id ?? null;
}

/** Takes a phone line's number away from the business. Returns whether it had one. */
export async function removePhoneLineNumberInTransaction(tx: DatabaseTransaction, input: { businessId: string; phoneNumberId: string }): Promise<boolean> {
  const removed = await tx.update(phoneNumbers).set({ status: "reclaimed", providerPhoneId: null, updatedAt: new Date() })
    .where(and(eq(phoneNumbers.id, input.phoneNumberId), eq(phoneNumbers.businessId, input.businessId), eq(phoneNumbers.carrier, SIP_TRUNK_CARRIER), eq(phoneNumbers.status, "active"))).returning({ id: phoneNumbers.id });
  return removed.length > 0;
}
