import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { resumeTailorSchema } from "@/lib/validation/schemas";
import { tailorResumeWithAI, OpenAINotConfiguredError } from "@/lib/ai/openai-service";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";
import type { ProfileRecord } from "@/types/database";

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 20 });
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = resumeTailorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
  }

  const quota = await checkQuota(user.id, "ai_request");
  if (!quota.allowed) {
    return NextResponse.json({ error: `Daily AI request quota (${quota.limit}) reached.` }, { status: 429 });
  }

  const [profile, skillRows, job, countRow] = await Promise.all([
    dbQueryOne<ProfileRecord>("SELECT * FROM public.profiles WHERE user_id = $1", [user.id]),
    dbQuery<{ name: string }>(
      "SELECT s.name FROM public.user_skills us JOIN public.skills s ON s.id = us.skill_id WHERE us.user_id = $1",
      [user.id]
    ),
    dbQueryOne<any>("SELECT * FROM public.jobs WHERE id = $1", [parsed.data.jobId]),
    dbQueryOne<{ count: number }>("SELECT count(*)::int as count FROM public.resumes WHERE user_id = $1", [user.id]),
  ]);

  if (!profile) return NextResponse.json({ error: "Complete your profile first." }, { status: 400 });
  if (!job) return NextResponse.json({ error: "Target job not found." }, { status: 404 });

  try {
    const tailored = await tailorResumeWithAI({
      profile,
      verifiedSkills: skillRows.map((r) => r.name),
      jobTitle: job.title,
      company: job.company,
      jobDescription: job.description,
    });
    await incrementDailyUsage(user.id, "ai_request");

    const resume = await dbQueryOne(
      `INSERT INTO public.resumes (
        user_id, title, structured_data, provenance_map, version,
        is_primary, parent_resume_id, target_job_id, verified_by_user
      ) VALUES ($1,$2,$3::jsonb,$4::jsonb,$5,false,$6,$7,true)
      RETURNING id, title, structured_data, provenance_map, version, is_primary, verified_by_user, created_at, updated_at`,
      [
        user.id,
        parsed.data.title || `${job.company} — ${job.title}`,
        JSON.stringify(tailored.structuredData),
        JSON.stringify({
          ...tailored.provenanceMap,
          keywordCoverageNotes: tailored.keywordCoverageNotes,
          missingKeywordsNotClaimed: tailored.missingKeywordsNotClaimed,
        }),
        (countRow?.count ?? 0) + 1,
        parsed.data.resumeId ?? null,
        job.id,
      ]
    );

    return NextResponse.json(
      {
        resume,
        keywordCoverageNotes: tailored.keywordCoverageNotes,
        missingKeywordsNotClaimed: tailored.missingKeywordsNotClaimed,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof OpenAINotConfiguredError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to tailor resume." }, { status: 500 });
  }
}
