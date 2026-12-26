import Redis from "ioredis";

interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

let redisClient: Redis | null = null;

function getRedis(): Redis | null {
  if (!process.env.REDIS_URL) return null;
  if (!redisClient) {
    redisClient = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      enableOfflineQueue: false,
    });
    redisClient.on("error", () => {
      // Fail open to memory limiter cleanly if Redis is temporarily unavailable
    });
  }
  return redisClient;
}

/**
 * Fixed-window rate limiter backed by Redis when available, falling back to
 * an in-process map for single-node local development.
 */
export async function checkRateLimit(
  key: string,
  limit = 60,
  windowSeconds = 60
): Promise<RateLimitResult> {
  const now = Date.now();
  const bucketKey = `rl:${key}`;

  const redis = getRedis();
  if (redis) {
    try {
      if (redis.status === "wait") {
        await redis.connect();
      }
      const count = await redis.incr(bucketKey);
      if (count === 1) {
        await redis.expire(bucketKey, windowSeconds);
      }
      const ttl = await redis.ttl(bucketKey);
      return {
        allowed: count <= limit,
        limit,
        remaining: Math.max(0, limit - count),
        resetAt: now + Math.max(ttl, 1) * 1000,
      };
    } catch {
      // Fall through to memory bucket
    }
  }

  const existing = memoryBuckets.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowSeconds * 1000;
    memoryBuckets.set(bucketKey, { count: 1, resetAt });
    return { allowed: true, limit, remaining: Math.max(0, limit - 1), resetAt };
  }

  existing.count += 1;
  memoryBuckets.set(bucketKey, existing);
  return {
    allowed: existing.count <= limit,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
  };
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}
