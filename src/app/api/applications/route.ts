import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { applicationCreateSchema } from "@/lib/validation/schemas";
import { buildApplicationFormAnswers, evaluateApplicationPolicy } from "@/lib/automation/policy-engine";
import { getDailyUsage, getUserPlanAndLimits, incrementDailyUsage } from "@/lib/billing/plan-guard";
import { recordAuditLog } from "@/lib/security/audit";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";
import type { JobRecord, ProfileRecord } from "@/types/database";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const [rows, matches] = await Promise.all([
    dbQuery(
      `SELECT a.*,
              json_build_object(
                'id', j.id, 'title', j.title, 'company', j.company, 'location', j.location,
                'work_mode', j.work_mode, 'source', j.source, 'application_url', j.application_url,
                'application_method', j.application_method, 'salary_min', j.salary_min,
                'salary_max', j.salary_max, 'salary_currency', j.salary_currency,
                'posted_at', j.posted_at, 'is_active', j.is_active
              ) as jobs,
              CASE WHEN r.id IS NOT NULL THEN json_build_object('id', r.id, 'title', r.title, 'version', r.version) ELSE NULL END as resumes,
              CASE WHEN cl.id IS NOT NULL THEN json_build_object('id', cl.id, 'title', cl.title, 'tone', cl.tone) ELSE NULL END as cover_letters
       FROM public.applications a
       LEFT JOIN public.jobs j ON j.id = a.job_id
       LEFT JOIN public.resumes r ON r.id = a.resume_id
       LEFT JOIN public.cover_letters cl ON cl.id = a.cover_letter_id
       WHERE a.user_id = $1
       ORDER BY a.updated_at DESC`,
      [user.id]
    ),
    dbQuery<{ job_id: string; match_score: number }>(
      "SELECT job_id, match_score FROM public.job_matches WHERE user_id = $1",
      [user.id]
    ),
  ]);

  const scoreMap = new Map(matches.map((m) => [m.job_id, m.match_score]));
  return NextResponse.json({
    applications: rows.map((a: any) => ({ ...a, match_score: scoreMap.get(a.job_id) ?? null })),
  });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 30 });
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = applicationCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
  }

  const [job, profile, existingApp, agentSettings, { limits }, dailyUsed] = await Promise.all([
    dbQueryOne<JobRecord>("SELECT * FROM public.jobs WHERE id = $1", [parsed.data.jobId]),
    dbQueryOne<ProfileRecord>("SELECT * FROM public.profiles WHERE user_id = $1", [user.id]),
    dbQueryOne<{ id: string }>(
      "SELECT id FROM public.applications WHERE user_id = $1 AND job_id = $2",
      [user.id, parsed.data.jobId]
    ),
    dbQueryOne<any>("SELECT * FROM public.agent_settings WHERE user_id = $1", [user.id]),
    getUserPlanAndLimits(user.id),
    getDailyUsage(user.id, "application_auto"),
  ]);

  if (!job) return NextResponse.json({ error: "Job listing not found." }, { status: 404 });
  if (existingApp) {
    return NextResponse.json(
      { error: "Duplicate application prevented: already tracked.", applicationId: existingApp.id },
      { status: 409 }
    );
  }

  const requestedMode = parsed.data.requestedMode ?? agentSettings?.auto_apply_mode ?? "approval_required";
  const attestationsCompleted = Boolean(
    parsed.data.attestations?.accuracy_declaration &&
      parsed.data.attestations?.work_authorization !== undefined &&
      parsed.data.attestations?.sponsorship !== undefined
  );

  const policy = evaluateApplicationPolicy({
    requestedMode,
    job,
    alreadyApplied: Boolean(existingApp),
    dailyUsedCount: dailyUsed,
    dailyLimit: Math.min(agentSettings?.max_applications_daily ?? limits.max_applications_daily, limits.max_applications_daily),
    planAllowsAutoApply: limits.auto_apply_allowed,
    sensitiveAttestationsCompleted: attestationsCompleted,
    profileVerified: Boolean(profile?.verified_facts_confirmed),
    hasResume: Boolean(parsed.data.resumeId),
  });

  const formAnswers =
    parsed.data.formAnswers && parsed.data.formAnswers.length > 0
      ? parsed.data.formAnswers
      : buildApplicationFormAnswers(profile ?? {});
  const status = policy.allowedMode === "approval_required" ? "awaiting_approval" : "preparing";
  const idempotencyKey = crypto.createHash("sha256").update(`${user.id}:${job.id}`).digest("hex");

  const application = await dbQueryOne(
    `INSERT INTO public.applications (
      user_id, job_id, resume_id, cover_letter_id, status, application_mode,
      application_url, form_answers, sensitive_attestations_completed, notes, idempotency_key
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11) RETURNING *`,
    [
      user.id,
      job.id,
      parsed.data.resumeId ?? null,
      parsed.data.coverLetterId ?? null,
      status,
      policy.allowedMode,
      job.application_url,
      JSON.stringify(formAnswers),
      attestationsCompleted,
      parsed.data.notes ?? policy.fallbackReason ?? "",
      idempotencyKey,
    ]
  );

  if (policy.canAutoSubmit) await incrementDailyUsage(user.id, "application_auto");

  await dbQuery(
    `INSERT INTO public.agent_activity_logs (user_id, action, status, description, metadata)
     VALUES ($1, 'application.prepared', $2, $3, $4::jsonb)`,
    [
      user.id,
      policy.canAutoSubmit ? "success" : "info",
      `Prepared ${job.company} — ${job.title} in ${policy.allowedMode.replace("_", " ")} mode.${policy.fallbackReason ? ` ${policy.fallbackReason}` : ""}`,
      JSON.stringify({ applicationId: application?.id, mode: policy.allowedMode }),
    ]
  );

  await recordAuditLog({
    userId: user.id,
    actorType: "user",
    action: "application.created",
    resourceType: "application",
    resourceId: application?.id,
    metadata: { mode: policy.allowedMode, status },
  });

  return NextResponse.json({ application, policy }, { status: 201 });
}
