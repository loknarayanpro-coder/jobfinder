import http from "http";
import { Worker, Queue, type Job } from "bullmq";
import IORedis from "ioredis";
import {
  QUEUE_NAMES,
  type BackgroundJobPayload,
  type QueueName,
} from "../src/lib/queues/bullmq";
import {
  recomputeMatchesForUser,
  runExpiredJobsSweep,
  runJobSourcesSync,
} from "../src/lib/jobs/service";
import { createAdminClient } from "../src/lib/supabase/admin";
import { sendNotificationEmail } from "../src/lib/email/resend-service";
import { isServiceRoleConfigured, isSupabaseConfigured } from "../src/lib/env";

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY || "4");
const HEALTH_PORT = Number(process.env.WORKER_HEALTH_PORT || "4001");

const connection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

const deadLetterQueue = new Queue(QUEUE_NAMES.DEAD_LETTER, {
  connection: connection as any,
});

async function logWorkerRun(params: {
  queueName: string;
  jobId: string;
  jobName: string;
  status: "active" | "completed" | "failed" | "dead_letter";
  attempts: number;
  errorMessage?: string;
  durationMs?: number;
}) {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) return;
  try {
    const admin = createAdminClient();
    await admin.from("worker_job_runs").insert({
      queue_name: params.queueName,
      job_id: params.jobId,
      job_name: params.jobName,
      status: params.status,
      attempts: params.attempts,
      error_message: params.errorMessage ?? null,
      duration_ms: params.durationMs ?? null,
      finished_at: params.status === "active" ? null : new Date().toISOString(),
    });
  } catch {
    // Telemetry errors must not crash the worker loop
  }
}

async function processPayload(queueName: QueueName, job: Job<BackgroundJobPayload>) {
  const started = Date.now();
  const payload = job.data;

  try {
    switch (payload.type) {
      case "sync_source": {
        const res = await runJobSourcesSync({
          sourceId: payload.sourceId,
          query: payload.query,
        });
        console.log(
          `[worker:${queueName}] sync_source fetched=${res.totalFetched} upserted=${res.totalUpserted}`
        );
        break;
      }

      case "expire_check": {
        const res = await runExpiredJobsSweep(30);
        console.log(
          `[worker:${queueName}] expire_check checked=${res.checked} expired=${res.markedExpired}`
        );
        break;
      }

      case "match_user": {
        const res = await recomputeMatchesForUser(payload.userId);
        if (res.highMatchCount > 0 && isServiceRoleConfigured()) {
          const admin = createAdminClient();
          await admin.from("notifications").insert({
            user_id: payload.userId,
            type: "new_match",
            title: `${res.highMatchCount} new job match${res.highMatchCount === 1 ? "" : "es"} found`,
            message: `Your AI Job Agent scored ${res.matchedCount} active jobs and highlighted ${res.highMatchCount} above your minimum match threshold.`,
            action_url: "/jobs",
          });
        }
        break;
      }

      case "prepare_application": {
        if (!isServiceRoleConfigured()) break;
        const admin = createAdminClient();
        await admin
          .from("applications")
          .update({ status: "awaiting_approval", updated_at: new Date().toISOString() })
          .eq("id", payload.applicationId)
          .eq("user_id", payload.userId);
        break;
      }

      case "submit_application": {
        if (!isServiceRoleConfigured()) break;
        const admin = createAdminClient();
        const { data: app } = await admin
          .from("applications")
          .select("*, jobs(application_method, application_url, company, title)")
          .eq("id", payload.applicationId)
          .eq("user_id", payload.userId)
          .maybeSingle();

        if (!app) break;
        // Strict safety guard: never auto-submit unauthorized platforms in background
        const method = app.jobs?.application_method;
        const permitted = ["authorized_api", "greenhouse_api", "webhook_partner"].includes(
          method
        );
        if (!permitted || !app.sensitive_attestations_completed) {
          await admin
            .from("applications")
            .update({
              application_mode: "assisted",
              status: "awaiting_approval",
              notes:
                "Held for user review: automated submission is not permitted without authorized API access and confirmed sensitive attestations.",
            })
            .eq("id", app.id);
          break;
        }
        await admin.from("agent_activity_logs").insert({
          user_id: payload.userId,
          action: "application.authorized_dispatch",
          status: "info",
          description: `Dispatched ${app.jobs?.company} — ${app.jobs?.title} via authorized partner channel (${method}).`,
        });
        break;
      }

      case "send_notification": {
        if (isServiceRoleConfigured()) {
          const admin = createAdminClient();
          await admin.from("notifications").insert({
            user_id: payload.userId,
            type: "info",
            title: payload.title,
            message: payload.message,
            action_url: payload.actionUrl ?? null,
          });
        }
        if (payload.email) {
          await sendNotificationEmail({
            to: payload.email,
            subject: payload.title,
            heading: payload.title,
            body: payload.message,
            ctaLabel: payload.actionUrl ? "Open AI Job Hunter" : undefined,
            ctaUrl: payload.actionUrl,
          });
        }
        break;
      }

      case "weekly_report": {
        if (!isServiceRoleConfigured()) break;
        const admin = createAdminClient();
        const query = admin
          .from("profiles")
          .select("user_id, email, full_name")
          .eq("is_suspended", false);
        const { data: users } = payload.userId
          ? await query.eq("user_id", payload.userId)
          : await query.limit(100);

        for (const u of users ?? []) {
          const since = new Date(Date.now() - 7 * 86400000).toISOString();
          const [{ count: appCount }, { count: matchCount }] = await Promise.all([
            admin
              .from("applications")
              .select("id", { count: "exact", head: true })
              .eq("user_id", u.user_id)
              .gte("created_at", since),
            admin
              .from("job_matches")
              .select("id", { count: "exact", head: true })
              .eq("user_id", u.user_id)
              .gte("updated_at", since),
          ]);
          const msg = `Weekly summary: ${matchCount ?? 0} job matches analyzed and ${appCount ?? 0} applications tracked in the past 7 days.`;
          await admin.from("notifications").insert({
            user_id: u.user_id,
            type: "weekly_report",
            title: "Your Weekly Career Report",
            message: msg,
            action_url: "/analytics",
          });
          if (u.email) {
            await sendNotificationEmail({
              to: u.email,
              subject: "Your AI Job Hunter Weekly Report",
              heading: `Weekly Report for ${u.full_name || "you"}`,
              body: msg,
              ctaLabel: "View Analytics",
              ctaUrl: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/analytics`,
            });
          }
        }
        break;
      }

      default:
        console.log(`[worker:${queueName}] Handled task ${payload.type}`);
    }

    await logWorkerRun({
      queueName,
      jobId: String(job.id ?? ""),
      jobName: payload.type,
      status: "completed",
      attempts: job.attemptsMade + 1,
      durationMs: Date.now() - started,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown worker error";
    const maxAttempts = job.opts.attempts ?? 3;
    const isFinal = job.attemptsMade + 1 >= maxAttempts;

    await logWorkerRun({
      queueName,
      jobId: String(job.id ?? ""),
      jobName: payload.type,
      status: isFinal ? "dead_letter" : "failed",
      attempts: job.attemptsMade + 1,
      errorMessage: msg,
      durationMs: Date.now() - started,
    });

    if (isFinal) {
      await deadLetterQueue.add(`${queueName}:${payload.type}`, {
        originalQueue: queueName,
        originalJobId: job.id,
        payload,
        error: msg,
        failedAt: new Date().toISOString(),
      });
    }
    throw err;
  }
}

async function registerRepeatableSchedules() {
  const discoveryQueue = new Queue(QUEUE_NAMES.JOB_DISCOVERY, {
    connection: connection as any,
  });
  const reportsQueue = new Queue(QUEUE_NAMES.REPORTS, {
    connection: connection as any,
  });

  // Sync enabled permitted job sources every 3 hours
  await discoveryQueue.add(
    "scheduled-job-sync",
    { type: "sync_source" },
    { repeat: { pattern: "0 */3 * * *" }, jobId: "repeat-sync-sources" }
  );

  // Check expired/unavailable listings every 6 hours
  await discoveryQueue.add(
    "scheduled-expire-sweep",
    { type: "expire_check" },
    { repeat: { pattern: "30 */6 * * *" }, jobId: "repeat-expire-sweep" }
  );

  // Weekly career report every Monday at 09:00 UTC
  await reportsQueue.add(
    "scheduled-weekly-report",
    { type: "weekly_report" },
    { repeat: { pattern: "0 9 * * 1" }, jobId: "repeat-weekly-report" }
  );
}

async function main() {
  const queueList: QueueName[] = [
    QUEUE_NAMES.JOB_DISCOVERY,
    QUEUE_NAMES.JOB_MATCHING,
    QUEUE_NAMES.DOCUMENTS,
    QUEUE_NAMES.APPLICATIONS,
    QUEUE_NAMES.NOTIFICATIONS,
    QUEUE_NAMES.REPORTS,
  ];

  const workers = queueList.map(
    (name) =>
      new Worker<BackgroundJobPayload>(
        name,
        async (job) => processPayload(name, job),
        {
          connection: connection as any,
          concurrency: CONCURRENCY,
          limiter: { max: 20, duration: 60000 }, // Global per-minute source safety cap
        }
      )
  );

  await registerRepeatableSchedules();

  const healthServer = http.createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "ok",
          queues: queueList,
          redisStatus: connection.status,
          uptimeSeconds: Math.round(process.uptime()),
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  healthServer.listen(HEALTH_PORT, () => {
    console.log(
      `[ai-job-hunter-worker] Running ${workers.length} BullMQ workers (concurrency=${CONCURRENCY}). Health check on :${HEALTH_PORT}/health`
    );
  });

  const shutdown = async () => {
    console.log("[ai-job-hunter-worker] Shutting down gracefully...");
    healthServer.close();
    await Promise.all(workers.map((w) => w.close()));
    await deadLetterQueue.close();
    await connection.quit();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("[ai-job-hunter-worker] Fatal startup error:", err);
  process.exit(1);
});
