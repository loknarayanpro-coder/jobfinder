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
import { dbQuery, dbQueryOne, isDatabaseConfigured } from "../src/lib/db/pool";
import { sendNotificationEmail } from "../src/lib/email/resend-service";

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
  if (!isDatabaseConfigured()) return;
  try {
    await dbQuery(
      `INSERT INTO public.worker_job_runs (queue_name, job_id, job_name, status, attempts, error_message, duration_ms, finished_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        params.queueName,
        params.jobId,
        params.jobName,
        params.status,
        params.attempts,
        params.errorMessage ?? null,
        params.durationMs ?? null,
        params.status === "active" ? null : new Date().toISOString(),
      ]
    );
  } catch {
    // Non-fatal telemetry write
  }
}

async function processPayload(queueName: QueueName, job: Job<BackgroundJobPayload>) {
  const started = Date.now();
  const payload = job.data;

  try {
    switch (payload.type) {
      case "sync_source": {
        const res = await runJobSourcesSync({ sourceId: payload.sourceId, query: payload.query });
        console.log(`[worker:${queueName}] sync_source fetched=${res.totalFetched} upserted=${res.totalUpserted}`);
        break;
      }
      case "expire_check": {
        const res = await runExpiredJobsSweep(30);
        console.log(`[worker:${queueName}] expire_check checked=${res.checked} expired=${res.markedExpired}`);
        break;
      }
      case "match_user": {
        const res = await recomputeMatchesForUser(payload.userId);
        if (res.highMatchCount > 0 && isDatabaseConfigured()) {
          await dbQuery(
            `INSERT INTO public.notifications (user_id, type, title, message, action_url)
             VALUES ($1, 'new_match', $2, $3, '/jobs')`,
            [
              payload.userId,
              `${res.highMatchCount} new job match${res.highMatchCount === 1 ? "" : "es"} found`,
              `Your AI Job Agent scored ${res.matchedCount} active jobs and highlighted ${res.highMatchCount} above your minimum match threshold.`,
            ]
          );
        }
        break;
      }
      case "prepare_application": {
        if (!isDatabaseConfigured()) break;
        await dbQuery(
          "UPDATE public.applications SET status='awaiting_approval', updated_at=now() WHERE id=$1 AND user_id=$2",
          [payload.applicationId, payload.userId]
        );
        break;
      }
      case "submit_application": {
        if (!isDatabaseConfigured()) break;
        const app = await dbQueryOne<any>(
          `SELECT a.id, a.sensitive_attestations_completed, j.application_method, j.company, j.title
           FROM public.applications a
           JOIN public.jobs j ON j.id = a.job_id
           WHERE a.id = $1 AND a.user_id = $2`,
          [payload.applicationId, payload.userId]
        );
        if (!app) break;
        const permitted = ["authorized_api", "greenhouse_api", "webhook_partner"].includes(app.application_method);
        if (!permitted || !app.sensitive_attestations_completed) {
          await dbQuery(
            `UPDATE public.applications
             SET application_mode='assisted', status='awaiting_approval',
                 notes='Held for review: unauthorized channel or missing sensitive attestations.'
             WHERE id=$1`,
            [app.id]
          );
          break;
        }
        await dbQuery(
          `INSERT INTO public.agent_activity_logs (user_id, action, status, description)
           VALUES ($1, 'application.authorized_dispatch', 'info', $2)`,
          [payload.userId, `Dispatched ${app.company} — ${app.title} via authorized partner channel (${app.application_method}).`]
        );
        break;
      }
      case "send_notification": {
        if (isDatabaseConfigured()) {
          await dbQuery(
            `INSERT INTO public.notifications (user_id, type, title, message, action_url)
             VALUES ($1, 'info', $2, $3, $4)`,
            [payload.userId, payload.title, payload.message, payload.actionUrl ?? null]
          );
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
        if (!isDatabaseConfigured()) break;
        const users = payload.userId
          ? await dbQuery<any>("SELECT user_id, email, full_name FROM public.profiles WHERE is_suspended=false AND user_id=$1", [payload.userId])
          : await dbQuery<any>("SELECT user_id, email, full_name FROM public.profiles WHERE is_suspended=false LIMIT 100");
        for (const u of users) {
          const [appRow, matchRow] = await Promise.all([
            dbQueryOne<{ c: number }>("SELECT count(*)::int as c FROM public.applications WHERE user_id=$1 AND created_at >= now() - interval '7 days'", [u.user_id]),
            dbQueryOne<{ c: number }>("SELECT count(*)::int as c FROM public.job_matches WHERE user_id=$1 AND updated_at >= now() - interval '7 days'", [u.user_id]),
          ]);
          const msg = `Weekly summary: ${matchRow?.c ?? 0} job matches analyzed and ${appRow?.c ?? 0} applications tracked in the past 7 days.`;
          await dbQuery(
            `INSERT INTO public.notifications (user_id, type, title, message, action_url)
             VALUES ($1, 'weekly_report', 'Your Weekly Career Report', $2, '/analytics')`,
            [u.user_id, msg]
          );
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
    const isFinal = job.attemptsMade + 1 >= (job.opts.attempts ?? 3);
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
  const discoveryQueue = new Queue(QUEUE_NAMES.JOB_DISCOVERY, { connection: connection as any });
  const reportsQueue = new Queue(QUEUE_NAMES.REPORTS, { connection: connection as any });
  await discoveryQueue.add("scheduled-job-sync", { type: "sync_source" }, { repeat: { pattern: "0 */3 * * *" }, jobId: "repeat-sync-sources" });
  await discoveryQueue.add("scheduled-expire-sweep", { type: "expire_check" }, { repeat: { pattern: "30 */6 * * *" }, jobId: "repeat-expire-sweep" });
  await reportsQueue.add("scheduled-weekly-report", { type: "weekly_report" }, { repeat: { pattern: "0 9 * * 1" }, jobId: "repeat-weekly-report" });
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
      new Worker<BackgroundJobPayload>(name, async (job) => processPayload(name, job), {
        connection: connection as any,
        concurrency: CONCURRENCY,
        limiter: { max: 20, duration: 60000 },
      })
  );
  await registerRepeatableSchedules();
  const healthServer = http.createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", queues: queueList, redisStatus: connection.status, uptimeSeconds: Math.round(process.uptime()) }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  healthServer.listen(HEALTH_PORT, () => {
    console.log(`[ai-job-hunter-worker] Running ${workers.length} BullMQ workers. Health on :${HEALTH_PORT}/health`);
  });
  const shutdown = async () => {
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
