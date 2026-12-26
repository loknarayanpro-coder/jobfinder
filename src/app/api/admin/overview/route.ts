import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { isServiceRoleConfigured, getSystemStatusSummary } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Admin system overview endpoint.
 * Explicitly restricted to users with `app_metadata.role === 'admin'`.
 * NEVER returns private user resumes, cover letters, or integration secrets.
 */
export async function GET(request: Request) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (auth.error) return auth.error;

  if (!isServiceRoleConfigured()) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY required for admin overview." },
      { status: 503 }
    );
  }

  const admin = createAdminClient();
  const [
    { count: totalUsers },
    { count: activeJobs },
    { count: totalApplications },
    { count: failedWorkerJobs },
    { data: users },
    { data: sources },
    { data: workerRuns },
    { data: usage },
    { data: plans },
  ] = await Promise.all([
    admin.from("profiles").select("id", { count: "exact", head: true }),
    admin.from("jobs").select("id", { count: "exact", head: true }).eq("is_active", true),
    admin.from("applications").select("id", { count: "exact", head: true }),
    admin
      .from("worker_job_runs")
      .select("id", { count: "exact", head: true })
      .in("status", ["failed", "dead_letter"]),
    admin
      .from("admin_user_directory")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
    admin.from("job_sources").select("*").order("name", { ascending: true }),
    admin
      .from("worker_job_runs")
      .select("*")
      .order("started_at", { ascending: false })
      .limit(25),
    admin
      .from("usage_records")
      .select("metric, count")
      .eq("period_key", new Date().toISOString().slice(0, 10)),
    admin.from("plan_limits").select("*").order("price_inr_monthly", { ascending: true }),
  ]);

  const aiUsageToday = (usage ?? [])
    .filter((u) => u.metric === "ai_request")
    .reduce((acc, u) => acc + u.count, 0);

  return NextResponse.json({
    metrics: {
      totalUsers: totalUsers ?? 0,
      activeUsers: (users ?? []).filter((u) => !u.is_suspended).length,
      jobsIndexed: activeJobs ?? 0,
      applicationsProcessed: totalApplications ?? 0,
      aiRequestsToday: aiUsageToday,
      failedBackgroundJobs: failedWorkerJobs ?? 0,
    },
    systemStatus: getSystemStatusSummary(),
    users: users ?? [],
    sources: sources ?? [],
    workerRuns: workerRuns ?? [],
    plans: plans ?? [],
  });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request, { requireAdmin: true });
  if (auth.error) return auth.error;

  const admin = createAdminClient();
  const body = await request.json().catch(() => ({}));

  if (body.action === "toggle_suspend" && typeof body.userId === "string") {
    const { data, error } = await admin
      .from("profiles")
      .update({
        is_suspended: Boolean(body.suspend),
        suspension_reason: body.suspend ? String(body.reason || "Policy review") : null,
      })
      .eq("user_id", body.userId)
      .select("user_id, is_suspended")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ user: data });
  }

  if (body.action === "update_plan_limits" && typeof body.planCode === "string") {
    const updates: Record<string, unknown> = {};
    for (const key of [
      "max_job_searches_daily",
      "max_ai_requests_daily",
      "max_applications_daily",
      "max_resumes",
      "price_inr_monthly",
    ]) {
      if (typeof body[key] === "number" && body[key] >= 0) {
        updates[key] = body[key];
      }
    }
    if (typeof body.auto_apply_allowed === "boolean") {
      updates.auto_apply_allowed = body.auto_apply_allowed;
    }
    const { data, error } = await admin
      .from("plan_limits")
      .update(updates)
      .eq("plan_code", body.planCode)
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ plan: data });
  }

  return NextResponse.json({ error: "Unsupported admin action." }, { status: 400 });
}
