import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { interviewPrepRequestSchema } from "@/lib/validation/schemas";
import { generateInterviewQuestionsWithAI, OpenAINotConfiguredError } from "@/lib/ai/openai-service";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const [interviews, progress] = await Promise.all([
    dbQuery(
      `SELECT i.*,
              CASE WHEN a.id IS NOT NULL THEN json_build_object('status', a.status, 'jobs', json_build_object('title', j.title, 'company', j.company)) ELSE NULL END as applications
       FROM public.interviews i
       LEFT JOIN public.applications a ON a.id = i.application_id
       LEFT JOIN public.jobs j ON j.id = a.job_id
       WHERE i.user_id = $1
       ORDER BY i.scheduled_at ASC NULLS LAST`,
      [user.id]
    ),
    dbQuery("SELECT * FROM public.interview_prep_progress WHERE user_id = $1 ORDER BY updated_at DESC", [user.id]),
  ]);

  return NextResponse.json({ interviews, progress });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 20 });
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => null);
  if (body?.action === "schedule") {
    const interview = await dbQueryOne(
      `INSERT INTO public.interviews (user_id, application_id, job_id, company, role_title, scheduled_at, interview_type, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        user.id,
        body.applicationId || null,
        body.jobId || null,
        String(body.company || "").slice(0, 150),
        String(body.roleTitle || "").slice(0, 150),
        body.scheduledAt || null,
        body.interviewType || "technical",
        String(body.notes || "").slice(0, 2000),
      ]
    );
    return NextResponse.json({ interview }, { status: 201 });
  }

  const parsed = interviewPrepRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
  }

  const quota = await checkQuota(user.id, "ai_request");
  if (!quota.allowed) {
    return NextResponse.json({ error: `Daily AI quota (${quota.limit}) reached.` }, { status: 429 });
  }

  let { company, roleTitle, jobDescription } = parsed.data;
  if (parsed.data.jobId) {
    const job = await dbQueryOne<any>(
      "SELECT company, title, description FROM public.jobs WHERE id = $1",
      [parsed.data.jobId]
    );
    if (job) {
      company = company || job.company;
      roleTitle = roleTitle || job.title;
      jobDescription = jobDescription || job.description;
    }
  }

  try {
    const generated = await generateInterviewQuestionsWithAI({
      category: parsed.data.category,
      company,
      roleTitle,
      jobDescription,
      count: parsed.data.count,
    });
    await incrementDailyUsage(user.id, "ai_request");
    return NextResponse.json({ questions: generated.questions });
  } catch (err) {
    if (err instanceof OpenAINotConfiguredError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to generate questions." }, { status: 500 });
  }
}
