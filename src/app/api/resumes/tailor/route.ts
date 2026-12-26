import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { resumeTailorSchema } from "@/lib/validation/schemas";
import { tailorResumeWithAI, OpenAINotConfiguredError } from "@/lib/ai/openai-service";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";
import type { ProfileRecord } from "@/types/database";

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 20 });
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = resumeTailorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const quota = await checkQuota(user.id, "ai_request");
  if (!quota.allowed) {
    return NextResponse.json(
      { error: `Daily AI request quota (${quota.limit}) reached on your ${quota.planCode} plan.` },
      { status: 429 }
    );
  }

  const [{ data: profile }, { data: userSkills }, { data: job }, { count }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
      supabase.from("user_skills").select("skills(name)").eq("user_id", user.id),
      supabase.from("jobs").select("*").eq("id", parsed.data.jobId).maybeSingle(),
      supabase.from("resumes").select("id", { count: "exact", head: true }).eq("user_id", user.id),
    ]);

  if (!profile) {
    return NextResponse.json({ error: "Complete your profile first before tailoring a resume." }, { status: 400 });
  }
  if (!job) {
    return NextResponse.json({ error: "Target job not found." }, { status: 404 });
  }

  const verifiedSkills = (userSkills ?? [])
    .map((row: any) => row.skills?.name)
    .filter((n: unknown): n is string => typeof n === "string");

  try {
    const tailored = await tailorResumeWithAI({
      profile: profile as ProfileRecord,
      verifiedSkills,
      jobTitle: job.title,
      company: job.company,
      jobDescription: job.description,
    });

    await incrementDailyUsage(user.id, "ai_request");

    const { data: resume, error } = await supabase
      .from("resumes")
      .insert({
        user_id: user.id,
        title: parsed.data.title || `${job.company} — ${job.title}`,
        structured_data: tailored.structuredData,
        provenance_map: {
          ...tailored.provenanceMap,
          keywordCoverageNotes: tailored.keywordCoverageNotes,
          missingKeywordsNotClaimed: tailored.missingKeywordsNotClaimed,
        },
        version: (count ?? 0) + 1,
        is_primary: false,
        parent_resume_id: parsed.data.resumeId ?? null,
        target_job_id: job.id,
        verified_by_user: true,
      })
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({
      resume,
      keywordCoverageNotes: tailored.keywordCoverageNotes,
      missingKeywordsNotClaimed: tailored.missingKeywordsNotClaimed,
    }, { status: 201 });
  } catch (err) {
    if (err instanceof OpenAINotConfiguredError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to tailor resume." },
      { status: 500 }
    );
  }
}
