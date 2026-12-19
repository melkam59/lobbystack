import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import type { JobEnvelope } from "@callcenter/contracts";
import { postNumberReleasedInTransaction, postProductUpdates } from "@callcenter/domain";
import type { ProductUpdateEntry } from "@callcenter/shared";

const mocks = vi.hoisted(() => ({ reason: "trial" as string | null }));

/** Each update answers with the claimed number: the first marks it reclaiming, the second reclaimed. */
const tx = {
  update: () => ({ set: () => ({ where: () => ({ returning: async () => [{ id: "number-1", providerPhoneId: null, carrier: "twilio", e164: "+15145550100", reclaimReason: mocks.reason }] }) }) }),
};

vi.mock("@callcenter/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("@callcenter/db")>(),
  withBusinessTransaction: async (_db: unknown, _scope: unknown, callback: (inner: unknown) => unknown) => await callback(tx),
}));
vi.mock("@callcenter/domain", async (importOriginal) => ({
  ...await importOriginal<typeof import("@callcenter/domain")>(),
  postNumberReleasedInTransaction: vi.fn(async () => undefined),
  postProductUpdates: vi.fn(async () => ["multiple-agents"]),
}));

import { handleJob } from "./handlers";

afterEach(() => { vi.clearAllMocks(); });

const job = (type: JobEnvelope["type"], businessId: string, payload: Record<string, unknown> = {}): JobEnvelope => ({ jobId: randomUUID(), type, queue: "maintenance", businessId, payload, trace: {}, idempotencyKey: `${type}:${businessId}`, scheduled: true });

describe("phoneNumber.reclaim release", () => {
  it.each([["trial", true], ["subscription_ended", false]])("tells the bell when a number a %s gave up is released", async (reason, trial) => {
    mocks.reason = reason;
    const businessId = randomUUID();
    await expect(handleJob(job("phoneNumber.reclaim", businessId, { phoneNumberId: "number-1" }), { domain: { db: {} as never } })).resolves.toMatchObject({ status: "completed" });
    expect(postNumberReleasedInTransaction).toHaveBeenCalledWith(tx, { businessId, phoneNumberId: "number-1", e164: "+15145550100", trial });
  });

  it("releases a replaced number quietly", async () => {
    mocks.reason = "replacement";
    await expect(handleJob(job("phoneNumber.reclaim", randomUUID(), { phoneNumberId: "number-1" }), { domain: { db: {} as never } })).resolves.toMatchObject({ status: "completed" });
    expect(postNumberReleasedInTransaction).not.toHaveBeenCalled();
  });
});

describe("notification.productUpdates", () => {
  it("posts the changelog entries the worker was given to the business's bell", async () => {
    const businessId = randomUUID();
    const entries: ProductUpdateEntry[] = [{ slug: "multiple-agents", pubDate: "2026-11-11T00:00:00.000Z", dashboardHref: "/agents", copy: { en: { title: "T", description: "D", href: "https://callcenter.srv1912542.hstgr.cloud/changelog/" } } }];
    const domain = { db: {} as never };
    await expect(handleJob(job("notification.productUpdates", businessId), { domain, productUpdates: entries })).resolves.toEqual({ status: "completed", entityId: `${businessId}:1` });
    expect(postProductUpdates).toHaveBeenCalledWith(domain, { businessId, entries });
  });

  it("bundles no product updates of its own", async () => {
    vi.mocked(postProductUpdates).mockResolvedValueOnce([]);
    const businessId = randomUUID();
    await expect(handleJob(job("notification.productUpdates", businessId), { domain: { db: {} as never } })).resolves.toMatchObject({ status: "skipped" });
    const [, input] = vi.mocked(postProductUpdates).mock.calls[0]!;
    expect(input.entries).toEqual([]);
  });
});
