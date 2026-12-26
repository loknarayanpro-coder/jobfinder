import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { applicationCreateSchema } from "@/lib/validation/schemas";
import {
  buildApplicationFormAnswers,
  evaluateApplicationPolicy,
} from "@/lib/automation/policy-engine";
import { getDailyUsage, getUserPlanAndLimits, incrementDailyUsage } from "@/lib/billing/plan-guard";
import { recordAuditLog } from "@/lib/security/audit";
import type { JobRecord, ProfileRecord } from "@/types/database";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const { data, error } = await supabase
    .from("applications")
    .select(`
      *,
      jobs(id, title, company, location, work_mode, source, application_url, application_method, salary_min, salary_max, salary_currency, posted_at, is_active),
      resumes(id, title, version),
      cover_letters(id, title, tone)
    `)
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const { data: matches } = await supabase
    .from("job_matches")
    .select("job_id, match_score")
    .eq("user_id", user.id);
  const scoreMap = new Map((matches ?? []).map((m) => [m.job_id, m.match_score]));

  const applications = (data ?? []).map((a) => ({
    ...a,
    match_score: scoreMap.get(a.job_id) ?? null,
  }));

  return NextResponse.json({ applications });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 30 });
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = applicationCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const [
    { data: job },
    { data: profile },
    { data: existingApp },
    { data: agentSettings },
    { limits },
    dailyUsed,
  ] = await Promise.all([
    supabase.from("jobs").select("*").eq("id", parsed.data.jobId).maybeSingle(),
    supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("applications")
      .select("id, status")
      .eq("user_id", user.id)
      .eq("job_id", parsed.data.jobId)
      .maybeSingle(),
    supabase.from("agent_settings").select("*").eq("user_id", user.id).maybeSingle(),
    getUserPlanAndLimits(user.id),
    getDailyUsage(user.id, "application_auto"),
  ]);

  if (!job) {
    return NextResponse.json({ error: "Job listing not found." }, { status: 404 });
  }
  if (existingApp) {
    return NextResponse.json(
      {
        error: "Duplicate application prevented: this job is already in your tracker.",
        applicationId: existingApp.id,
      },
      { status: 409 }
    );
  }

  const requestedMode =
    parsed.data.requestedMode ?? agentSettings?.auto_apply_mode ?? "approval_required";

  const attestationsCompleted = Boolean(
    parsed.data.attestations?.accuracy_declaration &&
      parsed.data.attestations?.work_authorization !== undefined &&
      parsed.data.attestations?.sponsorship !== undefined
  );

  const policy = evaluateApplicationPolicy({
    requestedMode,
    job: job as JobRecord,
    alreadyApplied: Boolean(existingApp),
    dailyUsedCount: dailyUsed,
    dailyLimit: Math.min(
      agentSettings?.max_applications_daily ?? limits.max_applications_daily,
      limits.max_applications_daily
    ),
    planAllowsAutoApply: limits.auto_apply_allowed,
    sensitiveAttestationsCompleted: attestationsCompleted,
    profileVerified: Boolean(profile?.verified_facts_confirmed),
    hasResume: Boolean(parsed.data.resumeId),
  });

  const formAnswers =
    parsed.data.formAnswers && parsed.data.formAnswers.length > 0
      ? parsed.data.formAnswers
      : buildApplicationFormAnswers((profile as ProfileRecord) ?? {});

  const status =
    policy.allowedMode === "approval_required"
      ? "awaiting_approval"
      : policy.allowedMode === "automatic" && policy.canAutoSubmit
        ? "preparing"
        : "preparing";

  const idempotencyKey = crypto
    .createHash("sha256")
    .update(`${user.id}:${job.id}`)
    .digest("hex");

  const { data: application, error } = await supabase
    .from("applications")
    .insert({
      user_id: user.id,
      job_id: job.id,
      resume_id: parsed.data.resumeId ?? null,
      cover_letter_id: parsed.data.coverLetterId ?? null,
      status,
      application_mode: policy.allowedMode,
      application_url: job.application_url,
      form_answers: formAnswers,
      sensitive_attestations_completed: attestationsCompleted,
      notes: parsed.data.notes ?? policy.fallbackReason ?? "",
      idempotency_key: idempotencyKey,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (policy.canAutoSubmit) {
    await incrementDailyUsage(user.id, "application_auto");
  }

  await supabase.from("agent_activity_logs").insert({
    user_id: user.id,
    action: "application.prepared",
    status: policy.canAutoSubmit ? "success" : "info",
    description: `Prepared ${job.company} — ${job.title} in ${policy.allowedMode.replace("_", " ")} mode.${policy.fallbackReason ? ` ${policy.fallbackReason}` : ""}`,
    metadata: { applicationId: application.id, mode: policy.allowedMode },
  });

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "application.created",
    resourceType: "application",
    resourceId: application.id,
    metadata: { mode: policy.allowedMode, status },
  });

  return NextResponse.json({ application, policy }, { status: 201 });
}
