import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { coverLetterGenerateSchema } from "@/lib/validation/schemas";
import { generateCoverLetterWithAI, OpenAINotConfiguredError } from "@/lib/ai/openai-service";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";
import { dbQuery, dbQueryOne } from "@/lib/db/pool";
import type { ProfileRecord } from "@/types/database";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const coverLetters = await dbQuery(
    "SELECT * FROM public.cover_letters WHERE user_id = $1 ORDER BY created_at DESC",
    [auth.ctx.user.id]
  );
  return NextResponse.json({ coverLetters });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 20 });
  if (auth.error) return auth.error;
  const { user } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = coverLetterGenerateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
  }

  const quota = await checkQuota(user.id, "ai_request");
  if (!quota.allowed) {
    return NextResponse.json({ error: `Daily AI request quota (${quota.limit}) reached.` }, { status: 429 });
  }

  const [profile, skillRows] = await Promise.all([
    dbQueryOne<ProfileRecord>("SELECT * FROM public.profiles WHERE user_id = $1", [user.id]),
    dbQuery<{ name: string }>(
      "SELECT s.name FROM public.user_skills us JOIN public.skills s ON s.id = us.skill_id WHERE us.user_id = $1",
      [user.id]
    ),
  ]);
  if (!profile) return NextResponse.json({ error: "Complete your profile first." }, { status: 400 });

  try {
    const generated = await generateCoverLetterWithAI({
      profile,
      verifiedSkills: skillRows.map((r) => r.name),
      company: parsed.data.company,
      jobTitle: parsed.data.jobTitle,
      jobDescription: parsed.data.jobDescription,
      tone: parsed.data.tone,
    });
    await incrementDailyUsage(user.id, "ai_request");

    const coverLetter = await dbQueryOne(
      `INSERT INTO public.cover_letters (user_id, job_id, resume_id, title, company, job_title, tone, content)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        user.id,
        parsed.data.jobId ?? null,
        parsed.data.resumeId ?? null,
        `${parsed.data.company} — ${parsed.data.jobTitle}`,
        parsed.data.company,
        parsed.data.jobTitle,
        parsed.data.tone,
        generated.content,
      ]
    );
    return NextResponse.json(
      { coverLetter, subject: generated.subject, highlightedFacts: generated.highlightedFacts },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof OpenAINotConfiguredError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to generate cover letter." }, { status: 500 });
  }
}
