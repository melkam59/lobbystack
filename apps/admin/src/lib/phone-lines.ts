/** A phone line as the dashboard shows it. Its password never comes back. */
export type PhoneLineSummary = { id: string; number: string; host: string; proxy: string; username: string; authUsername: string };

type WorkerAnswer = { available?: boolean; lines?: PhoneLineSummary[] };

/**
 * Asks the worker, which keeps each line's settings and writes the SIP
 * gateway's from them. `list` answers `available: false` on a deployment
 * without a gateway.
 */
export async function askPhoneLines(body: { action: "list"; businessId: string } | { action: "save"; line: PhoneLineSummary & { businessId: string; password: string } } | { action: "remove"; id: string; businessId: string }): Promise<WorkerAnswer> {
  const token = process.env.INTERNAL_SERVICE_TOKEN;
  if (!token) throw new Error("INTERNAL_SERVICE_TOKEN is not set.");
  const response = await fetch(`${process.env.WORKER_INTERNAL_URL ?? `http://127.0.0.1:${process.env.WORKER_PORT ?? 3002}`}/internal/sip/lines`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-service-token": token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw Object.assign(new Error(`Worker phone line ${body.action} failed with status ${response.status}.`), { status: response.status });
  return await response.json() as WorkerAnswer;
}
