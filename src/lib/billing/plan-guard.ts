import { createAdminClient } from "@/lib/supabase/admin";
import { isServiceRoleConfigured, isSupabaseConfigured } from "@/lib/env";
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

/**
 * Fetches dynamic plan limits from the database (never hardcoded in frontend).
 */
export async function getUserPlanAndLimits(userId: string): Promise<{
  planCode: PlanCode;
  limits: PlanLimits;
  status: string;
}> {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) {
    return { planCode: "free", limits: SAFE_FALLBACK_FREE, status: "active" };
  }
  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("plan_code, status")
    .eq("user_id", userId)
    .maybeSingle();

  const planCode = ((sub?.status === "active" || sub?.status === "trialing"
    ? sub?.plan_code
    : "free") || "free") as PlanCode;

  const { data: limits } = await admin
    .from("plan_limits")
    .select("*")
    .eq("plan_code", planCode)
    .maybeSingle();

  return {
    planCode,
    limits: (limits as PlanLimits) ?? SAFE_FALLBACK_FREE,
    status: sub?.status ?? "active",
  };
}

export async function getDailyUsage(
  userId: string,
  metric: "job_search" | "ai_request" | "application_auto" | "resume_generation"
): Promise<number> {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) return 0;
  const admin = createAdminClient();
  const { data } = await admin
    .from("usage_records")
    .select("count")
    .eq("user_id", userId)
    .eq("metric", metric)
    .eq("period_key", todayPeriodKey())
    .maybeSingle();
  return data?.count ?? 0;
}

export async function incrementDailyUsage(
  userId: string,
  metric: "job_search" | "ai_request" | "application_auto" | "resume_generation"
): Promise<number> {
  if (!isSupabaseConfigured() || !isServiceRoleConfigured()) return 0;
  const admin = createAdminClient();
  const periodKey = todayPeriodKey();
  const current = await getDailyUsage(userId, metric);
  const next = current + 1;
  await admin.from("usage_records").upsert(
    {
      user_id: userId,
      metric,
      period_key: periodKey,
      count: next,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,metric,period_key" }
  );
  return next;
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
