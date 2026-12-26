import { Queue } from "bullmq";
import IORedis from "ioredis";
import { isRedisConfigured } from "@/lib/env";

export const QUEUE_NAMES = {
  JOB_DISCOVERY: "job-discovery",
  JOB_MATCHING: "job-matching",
  DOCUMENTS: "document-generation",
  APPLICATIONS: "application-automation",
  NOTIFICATIONS: "notifications",
  REPORTS: "career-reports",
  DEAD_LETTER: "dead-letter",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export type BackgroundJobPayload =
  | { type: "sync_source"; sourceId?: string; query?: string }
  | { type: "expire_check" }
  | { type: "match_user"; userId: string }
  | { type: "tailor_resume"; userId: string; jobId: string; resumeId?: string }
  | { type: "generate_cover_letter"; userId: string; jobId: string; tone: "professional" | "concise" | "enthusiastic" }
  | { type: "prepare_application"; userId: string; applicationId: string }
  | { type: "submit_application"; userId: string; applicationId: string }
  | { type: "sync_application_status"; userId: string }
  | { type: "send_notification"; userId: string; title: string; message: string; email?: string; actionUrl?: string }
  | { type: "weekly_report"; userId?: string };

let sharedConnection: IORedis | null = null;
const queueCache = new Map<string, Queue>();

function getConnection(): IORedis | null {
  if (!isRedisConfigured()) return null;
  if (!sharedConnection) {
    sharedConnection = new IORedis(process.env.REDIS_URL!, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      lazyConnect: true,
    });
    sharedConnection.on("error", () => {
      // Handled gracefully by callers checking enqueue result
    });
  }
  return sharedConnection;
}

export function getQueue(name: QueueName): Queue | null {
  const conn = getConnection();
  if (!conn) return null;
  if (!queueCache.has(name)) {
    queueCache.set(
      name,
      new Queue(name, {
        connection: conn as any,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: "exponential", delay: 5000 },
          removeOnComplete: { age: 86400, count: 500 },
          removeOnFail: { age: 604800, count: 1000 },
        },
      })
    );
  }
  return queueCache.get(name)!;
}

/**
 * Safely enqueues a background job with an idempotency jobId.
 * Returns { queued: false } cleanly when Redis isn't configured so callers
 * can execute synchronously inside dev/serverless environments.
 */
export async function enqueueJob(
  queueName: QueueName,
  payload: BackgroundJobPayload,
  idempotencyKey?: string
): Promise<{ queued: boolean; jobId?: string; reason?: string }> {
  const queue = getQueue(queueName);
  if (!queue) {
    return { queued: false, reason: "REDIS_URL not configured" };
  }
  try {
    const job = await queue.add(payload.type, payload, {
      jobId: idempotencyKey,
    });
    return { queued: true, jobId: job.id };
  } catch (err) {
    return {
      queued: false,
      reason: err instanceof Error ? err.message : "Failed to enqueue job",
    };
  }
}
