import { redisSnapshotCache, type SnapshotCacheClient } from "@callcenter/domain";

import { createRedisConnection } from "@callcenter/jobs";

let store: ReturnType<typeof createRedisConnection> | undefined;

export function getWorkerSnapshotCache(): SnapshotCacheClient {
  if (!store) {
    store = createRedisConnection({ prefix: process.env.REDIS_PREFIX ?? "callcenter" });
    store.on("error", () => undefined);
  }
  const connection = store;
  return redisSnapshotCache(() => connection);
}
