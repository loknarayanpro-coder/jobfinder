import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { getSystemStatusSummary } from "@/lib/env";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (auth.error) return auth.error;

  const today = new Date().toISOString().slice(0, 10);
  const [
    totalUsersRow, activeJobsRow, totalAppsRow, failedJobsRow,
    users, sources, workerRuns, usageRow, plans,
  ] = await Promise.all([
    dbQueryOne<{ c: number }>("SELECT count(*)::int as c FROM public.profiles"),
    dbQueryOne<{ c: number }>("SELECT count(*)::int as c FROM public.jobs WHERE is_active = true"),
    dbQueryOne<{ c: number }>("SELECT count(*)::int as c FROM public.applications"),
    dbQueryOne<{ c: number }>("SELECT count(*)::int as c FROM public.worker_job_runs WHERE status IN ('failed','dead_letter')"),
    dbQuery<any>("SELECT * FROM public.admin_user_directory ORDER BY created_at DESC LIMIT 50"),
    dbQuery("SELECT * FROM public.job_sources ORDER BY name ASC"),
    dbQuery("SELECT * FROM public.worker_job_runs ORDER BY started_at DESC LIMIT 25"),
    dbQueryOne<{ c: number }>(
      "SELECT coalesce(sum(count),0)::int as c FROM public.usage_records WHERE metric='ai_request' AND period_key=$1",
      [today]
    ),
    dbQuery("SELECT * FROM public.plan_limits ORDER BY price_inr_monthly ASC"),
  ]);

  return NextResponse.json({
    metrics: {
      totalUsers: totalUsersRow?.c ?? 0,
      activeUsers: users.filter((u) => !u.is_suspended).length,
      jobsIndexed: activeJobsRow?.c ?? 0,
      applicationsProcessed: totalAppsRow?.c ?? 0,
      aiRequestsToday: usageRow?.c ?? 0,
      failedBackgroundJobs: failedJobsRow?.c ?? 0,
    },
    systemStatus: getSystemStatusSummary(),
    users,
    sources,
    workerRuns,
    plans,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (auth.error) return auth.error;
  const body = await request.json().catch(() => ({}));

  if (body.action === "toggle_suspend" && typeof body.userId === "string") {
    const user = await dbQueryOne(
      "UPDATE public.profiles SET is_suspended=$2, suspension_reason=$3 WHERE user_id=$1 RETURNING user_id, is_suspended",
      [body.userId, Boolean(body.suspend), body.suspend ? String(body.reason || "Policy review") : null]
    );
    return NextResponse.json({ user });
  }

  if (body.action === "update_plan_limits" && typeof body.planCode === "string") {
    const sets: string[] = ["updated_at = now()"];
    const vals: unknown[] = [body.planCode];
    let idx = 2;
    for (const key of ["max_job_searches_daily", "max_ai_requests_daily", "max_applications_daily", "max_resumes", "price_inr_monthly"]) {
      if (typeof body[key] === "number" && body[key] >= 0) { vals.push(body[key]); sets.push(`${key} = $${idx++}`); }
    }
    if (typeof body.auto_apply_allowed === "boolean") { vals.push(body.auto_apply_allowed); sets.push(`auto_apply_allowed = $${idx++}`); }
    const plan = await dbQueryOne(
      `UPDATE public.plan_limits SET ${sets.join(", ")} WHERE plan_code = $1 RETURNING *`,
      vals
    );
    return NextResponse.json({ plan });
  }

  return NextResponse.json({ error: "Unsupported admin action." }, { status: 400 });
}
