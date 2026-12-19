import { redisSnapshotCache, type SnapshotCacheClient } from "@callcenter/domain";

import { getRedis } from "./redis";

export const getAdminSnapshotCache = (): SnapshotCacheClient => redisSnapshotCache(getRedis);
