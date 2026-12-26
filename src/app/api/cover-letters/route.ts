import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/security/auth-guard";
import { coverLetterGenerateSchema } from "@/lib/validation/schemas";
import { generateCoverLetterWithAI, OpenAINotConfiguredError } from "@/lib/ai/openai-service";
import { checkQuota, incrementDailyUsage } from "@/lib/billing/plan-guard";
import type { ProfileRecord } from "@/types/database";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const { data, error } = await supabase
    .from("cover_letters")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ coverLetters: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, { rateLimit: 20 });
  if (auth.error) return auth.error;
  const { user, supabase } = auth.ctx;

  const body = await request.json().catch(() => null);
  const parsed = coverLetterGenerateSchema.safeParse(body);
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

  const [{ data: profile }, { data: userSkills }] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("user_skills").select("skills(name)").eq("user_id", user.id),
  ]);

  if (!profile) {
    return NextResponse.json({ error: "Complete your profile before generating a cover letter." }, { status: 400 });
  }

  const verifiedSkills = (userSkills ?? [])
    .map((r: any) => r.skills?.name)
    .filter((n: unknown): n is string => typeof n === "string");

  try {
    const generated = await generateCoverLetterWithAI({
      profile: profile as ProfileRecord,
      verifiedSkills,
      company: parsed.data.company,
      jobTitle: parsed.data.jobTitle,
      jobDescription: parsed.data.jobDescription,
      tone: parsed.data.tone,
    });

    await incrementDailyUsage(user.id, "ai_request");

    const { data: letter, error } = await supabase
      .from("cover_letters")
      .insert({
        user_id: user.id,
        job_id: parsed.data.jobId ?? null,
        resume_id: parsed.data.resumeId ?? null,
        title: `${parsed.data.company} — ${parsed.data.jobTitle}`,
        company: parsed.data.company,
        job_title: parsed.data.jobTitle,
        tone: parsed.data.tone,
        content: generated.content,
      })
      .select("*")
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({
      coverLetter: letter,
      subject: generated.subject,
      highlightedFacts: generated.highlightedFacts,
    }, { status: 201 });
  } catch (err) {
    if (err instanceof OpenAINotConfiguredError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 503 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate cover letter." },
      { status: 500 }
    );
  }
}
