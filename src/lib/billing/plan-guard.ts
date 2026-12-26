import { dbQuery, dbQueryOne, isDatabaseConfigured } from "@/lib/db/pool";
import type { PlanCode, PlanLimits } from "@/types/database";

const SAFE_FALLBACK_FREE: PlanLimits = {
  plan_code: "free",
  display_name: "Free",
  price_inr_monthly: 0,
  max_job_searches_daily: 5,
  max_ai_requests_daily: 10,
  max_applications_daily: 0,
  max_resumes: 2,
  auto_apply_allowed: false,
  interview_prep_allowed: false,
  analytics_level: "basic",
  features: [],
};

function todayPeriodKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getUserPlanAndLimits(userId: string): Promise<{
  planCode: PlanCode;
  limits: PlanLimits;
  status: string;
}> {
  if (!isDatabaseConfigured()) {
    return { planCode: "free", limits: SAFE_FALLBACK_FREE, status: "active" };
  }
  const sub = await dbQueryOne<{ plan_code: string; status: string }>(
    "SELECT plan_code, status FROM public.subscriptions WHERE user_id = $1",
    [userId]
  );

  const planCode = ((sub?.status === "active" || sub?.status === "trialing"
    ? sub?.plan_code
    : "free") || "free") as PlanCode;

  const limits = await dbQueryOne<PlanLimits>(
    "SELECT * FROM public.plan_limits WHERE plan_code = $1",
    [planCode]
  );

  return {
    planCode,
    limits: limits ?? SAFE_FALLBACK_FREE,
    status: sub?.status ?? "active",
  };
}

export async function getDailyUsage(
  userId: string,
  metric: "job_search" | "ai_request" | "application_auto" | "resume_generation"
): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const row = await dbQueryOne<{ count: number }>(
    `SELECT count FROM public.usage_records
     WHERE user_id = $1 AND metric = $2 AND period_key = $3`,
    [userId, metric, todayPeriodKey()]
  );
  return row?.count ?? 0;
}

export async function incrementDailyUsage(
  userId: string,
  metric: "job_search" | "ai_request" | "application_auto" | "resume_generation"
): Promise<number> {
  if (!isDatabaseConfigured()) return 0;
  const rows = await dbQuery<{ count: number }>(
    `INSERT INTO public.usage_records (user_id, metric, period_key, count, updated_at)
     VALUES ($1, $2, $3, 1, now())
     ON CONFLICT (user_id, metric, period_key)
     DO UPDATE SET count = public.usage_records.count + 1, updated_at = now()
     RETURNING count`,
    [userId, metric, todayPeriodKey()]
  );
  return rows[0]?.count ?? 1;
}

export async function checkQuota(
  userId: string,
  metric: "job_search" | "ai_request" | "application_auto"
): Promise<{ allowed: boolean; used: number; limit: number; planCode: PlanCode }> {
  const { planCode, limits } = await getUserPlanAndLimits(userId);
  const used = await getDailyUsage(userId, metric);
  const limit =
    metric === "job_search"
      ? limits.max_job_searches_daily
      : metric === "ai_request"
        ? limits.max_ai_requests_daily
        : limits.max_applications_daily;
  return {
    allowed: used < limit,
    used,
    limit,
    planCode,
  };
}
