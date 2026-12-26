import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { interviewPrepRequestSchema } from "@/lib/validation/schemas";
import { generateInterviewQuestionsWithAI, OpenAINotConfiguredError } from "@/lib/ai/openai-service";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const [{ data: interviews }, { data: progress }] = await Promise.all([
    supabase
      .from("interviews")
      .select("*, applications(status, jobs(title, company))")
      .eq("user_id", user.id)
      .order("scheduled_at", { ascending: true, nullsFirst: false }),
    supabase
      .from("interview_prep_progress")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false }),
  ]);

  return NextResponse.json({
    interviews: interviews ?? [],
    progress: progress ?? [],
  });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 20 });
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => null);

  // Branch A: schedule an interview on an application
  if (body?.action === "schedule") {
    const { data, error } = await supabase
      .from("interviews")
      .insert({
        user_id: user.id,
        application_id: body.applicationId || null,
        job_id: body.jobId || null,
        company: String(body.company || "").slice(0, 150),
        role_title: String(body.roleTitle || "").slice(0, 150),
        scheduled_at: body.scheduledAt || null,
        interview_type: body.interviewType || "technical",
        notes: String(body.notes || "").slice(0, 2000),
      })
      .select("*")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ interview: data }, { status: 201 });
  }

  // Branch B: generate AI interview preparation questions
  const parsed = interviewPrepRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const quota = await checkQuota(user.id, "ai_request");
  if (!quota.allowed) {
    return NextResponse.json(
      { error: `Daily AI quota (${quota.limit}) reached on your ${quota.planCode} plan.` },
      { status: 429 }
    );
  }

  let jobDescription = parsed.data.jobDescription;
  let company = parsed.data.company;
  let roleTitle = parsed.data.roleTitle;

  if (parsed.data.jobId) {
    const { data: job } = await supabase
      .from("jobs")
      .select("company, title, description")
      .eq("id", parsed.data.jobId)
      .maybeSingle();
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
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate interview questions." },
      { status: 500 }
    );
  }
}
