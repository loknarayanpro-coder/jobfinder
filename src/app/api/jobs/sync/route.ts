import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";
import { isServiceRoleConfigured } from "@/lib/env";
import { recomputeMatchesForUser, runJobSourcesSync } from "@/lib/jobs/service";
import { enqueueJob, QUEUE_NAMES } from "@/lib/queues/bullmq";
import { recordAuditLog } from "@/lib/security/audit";

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 10 });
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  if (!isServiceRoleConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY is required on the server to ingest and normalize job listings." },
      { status: 503 }
    );
  }

  const quota = await checkQuota(user.id, "job_search");
  if (!quota.allowed) {
    return NextResponse.json(
      { error: `Daily job search quota (${quota.limit}) reached on your ${quota.planCode} plan.` },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const sourceId = typeof body.sourceId === "string" ? body.sourceId : undefined;
  const query = typeof body.query === "string" ? body.query.slice(0, 100) : undefined;
  const asyncMode = body.async === true;

  await incrementDailyUsage(user.id, "job_search");

  if (asyncMode) {
    const queued = await enqueueJob(
      QUEUE_NAMES.JOB_DISCOVERY,
      { type: "sync_source", sourceId, query },
      `sync-${user.id}-${Date.now()}`
    );
    if (queued.queued) {
      await enqueueJob(
        QUEUE_NAMES.JOB_MATCHING,
        { type: "match_user", userId: user.id },
        `match-${user.id}-${Date.now()}`
      );
      return NextResponse.json({ mode: "queued", jobId: queued.jobId }, { status: 202 });
    }
  }

  try {
    const syncResult = await runJobSourcesSync({ sourceId, query });
    const matchResult = await recomputeMatchesForUser(user.id);

    await supabase.from("agent_activity_logs").insert({
      user_id: user.id,
      action: "jobs.sync",
      status: "success",
      description: `Synced ${syncResult.totalUpserted} real job listings across ${syncResult.results.length} sources and scored ${matchResult.matchedCount} matches (${matchResult.highMatchCount} above threshold).`,
      metadata: {
        totalFetched: syncResult.totalFetched,
        highMatchCount: matchResult.highMatchCount,
      },
    });

    await recordAuditLog({
      userId: user.id,
      actorType: "user",
      action: "jobs.sync",
      resourceType: "job_sources",
      metadata: { totalUpserted: syncResult.totalUpserted },
    });

    return NextResponse.json({
      mode: "sync",
      ...syncResult,
      ...matchResult,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Job sync failed." },
      { status: 500 }
    );
  }
}
